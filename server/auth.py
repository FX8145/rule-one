import hashlib
import hmac
import secrets
import time
from datetime import datetime
from functools import wraps

from flask import Blueprint, current_app, g, jsonify, request

from . import checks, db, lists
from .errors import Problem

bp = Blueprint("auth", __name__)

KEEP_DAYS, SHORT_HOURS = 90, 16
TRIES, WAIT = 3, 30
LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


COST = 2**15


def hash_secret(secret):
    salt = secrets.token_bytes(16)
    key = hashlib.scrypt(secret.encode(), salt=salt, n=COST, r=8, p=1, maxmem=2**26)
    return salt.hex() + ":" + key.hex()


def same_secret(secret, stored):
    salt, key = stored.split(":")
    got = hashlib.scrypt(secret.encode(), salt=bytes.fromhex(salt), n=COST, r=8, p=1, maxmem=2**26)
    return hmac.compare_digest(got.hex(), key)


NOBODY = hash_secret(secrets.token_hex(8))


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def new_code():
    return "-".join("".join(secrets.choice(LETTERS) for _ in range(4)) for _ in range(3))


def clean_code(code):
    return "".join(c for c in code.upper() if c.isalnum())


def body():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise Problem("The journal could not read that request.")
    return data


def current_user():
    if "user" not in g:
        token = request.cookies.get(current_app.config["COOKIE"])
        g.user = token and db.one(
            "SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?",
            token_hash(token), time.time())
    return g.user


def needs_login(view):
    @wraps(view)
    def inner(*args, **kwargs):
        if not current_user():
            raise Problem("Please log in again.", 401, login=True)
        return view(*args, **kwargs)
    return inner


def laptop_only(message):
    if request.remote_addr not in (None, "127.0.0.1", "::1"):
        raise Problem(message, 403)


def start_session(user_id, keep, payload):
    token, life = secrets.token_urlsafe(32), KEEP_DAYS * 86400 if keep else SHORT_HOURS * 3600
    db.run("DELETE FROM sessions WHERE expires_at < ?", time.time())
    db.run("INSERT INTO sessions VALUES (?, ?, ?)", token_hash(token), user_id, time.time() + life)
    res = jsonify(payload)
    res.set_cookie(current_app.config["COOKIE"], token, max_age=life if keep else None, httponly=True, samesite="Strict", path="/")
    return res


def find_user(name):
    if name:
        return db.one("SELECT * FROM users WHERE name_key = ?", name.casefold())
    rows = db.all("SELECT * FROM users LIMIT 2")
    return rows[0] if len(rows) == 1 else None


def check_wait(key):
    row = db.one("SELECT locked_until FROM login_tries WHERE name_key = ?", key)
    left = row["locked_until"] - time.time() if row else 0
    if left > 0:
        raise Problem("Too many wrong tries.", 429, wait=int(left) + 1)


def wrong_try(key, message):
    row = db.one("SELECT fails FROM login_tries WHERE name_key = ?", key)
    fails = (row["fails"] if row else 0) + 1
    locked = time.time() + WAIT if fails >= TRIES else 0
    db.run("INSERT OR REPLACE INTO login_tries VALUES (?, ?, ?)", key, 0 if locked else fails, locked)
    if locked:
        raise Problem("Too many wrong tries.", 429, wait=WAIT)
    raise Problem(message, 401)


def check_password(password):
    if len(password) < 8:
        raise Problem("Use at least 8 characters.")
    if len(password) > 200:
        raise Problem("Keep the password under 200 characters.")


def secret_text(data, key):
    value = data.get(key)
    return value if isinstance(value, str) else ""


@bp.get("/me")
def me():
    user = current_user()
    if user:
        return jsonify(user=user["name"], first=False, needCode=not user["code_ok"])
    return jsonify(user=None, first=db.one("SELECT 1 FROM users") is None)


@bp.post("/signup")
def signup():
    laptop_only("Create the account on the laptop. Then you can log in here.")
    data = body()
    name, password = checks.text(data, "username", 40), secret_text(data, "password")
    if not name:
        raise Problem("Type your username.")
    check_password(password)
    if find_user(name):
        raise Problem("That username is already used on this laptop.")
    code = new_code()
    pass_hash, code_hash = hash_secret(password), hash_secret(clean_code(code))
    with db.transaction():
        user_id = db.run(
            "INSERT OR IGNORE INTO users (name, name_key, pass_hash, code_hash, hint, created_at, code_ok) VALUES (?,?,?,?,?,?,0)",
            name, name.casefold(), pass_hash, code_hash, checks.text(data, "hint", 200),
            datetime.now().isoformat(timespec="seconds"))
        if not user_id.rowcount:
            raise Problem("That username is already used on this laptop.")
        lists.create_defaults(user_id.lastrowid)
    return start_session(user_id.lastrowid, True, {"user": name, "code": code})


@bp.post("/code/new")
@needs_login
def another_code():
    if g.user["code_ok"]:
        raise Problem("Your recovery code is already saved.", 409)
    code = new_code()
    db.run("UPDATE users SET code_hash = ? WHERE id = ? AND code_ok = 0", hash_secret(clean_code(code)), g.user["id"])
    return jsonify(code=code)


@bp.post("/code/saved")
@needs_login
def code_saved():
    if not g.user["code_ok"] and not same_secret(clean_code(secret_text(body(), "code")), g.user["code_hash"]):
        raise Problem("This code was replaced in another tab. Save the new one.", 409, replaced=True)
    db.run("UPDATE users SET code_ok = 1 WHERE id = ?", g.user["id"])
    return jsonify(ok=True)


@bp.post("/login")
def login():
    data = body()
    name, password = checks.text(data, "username", 40), secret_text(data, "password")
    if not name:
        raise Problem("Type your username.")
    if not password:
        raise Problem("Type your password.")
    key = "login:" + name.casefold()
    check_wait(key)
    user = find_user(name)
    if not same_secret(password, user["pass_hash"] if user else NOBODY) or not user:
        wrong_try(key, "That username or password is not right.")
    db.run("DELETE FROM login_tries WHERE name_key = ?", key)
    return start_session(user["id"], bool(data.get("keep")), {"user": user["name"], "needCode": not user["code_ok"]})


@bp.post("/logout")
def logout():
    db.run("DELETE FROM sessions WHERE token_hash = ?", token_hash(request.cookies.get(current_app.config["COOKIE"], "")))
    res = jsonify(ok=True)
    res.delete_cookie(current_app.config["COOKIE"], path="/", httponly=True, samesite="Strict")
    return res


@bp.post("/forgot/hint")
def hint():
    laptop_only("The password hint is only shown on the laptop.")
    name = checks.text(body(), "username", 40)
    user = find_user(name)
    if not user and not name:
        raise Problem("Type your username first, then press Forgot password.")
    return jsonify(hint=user["hint"] if user else "", username=user["name"] if user else name)


def user_with_code(data):
    name, code = checks.text(data, "username", 40), clean_code(secret_text(data, "code"))
    if not code:
        raise Problem("Type your recovery code.")
    key = "code:" + name.casefold()
    check_wait(key)
    user = find_user(name)
    if not same_secret(code, user["code_hash"] if user else NOBODY) or not user:
        wrong_try(key, "That code is not right.")
    db.run("DELETE FROM login_tries WHERE name_key = ?", key)
    return user


@bp.post("/forgot/check")
def forgot_check():
    user_with_code(body())
    return jsonify(ok=True)


@bp.post("/forgot/reset")
def forgot_reset():
    data = body()
    user, password = user_with_code(data), secret_text(data, "password")
    check_password(password)
    pass_hash, used = hash_secret(password), hash_secret(secrets.token_hex(16))
    with db.transaction():
        db.run("UPDATE users SET pass_hash = ?, code_hash = ?, code_ok = 0 WHERE id = ?", pass_hash, used, user["id"])
        db.run("DELETE FROM sessions WHERE user_id = ?", user["id"])
        db.run("DELETE FROM login_tries WHERE name_key = ?", "login:" + user["name_key"])
    return jsonify(user=user["name"])
