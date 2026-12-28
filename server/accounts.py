import base64
import uuid

from flask import Blueprint, current_app, g, jsonify, request, send_file

from . import auth, checks, db, lists, photos, settings, trades
from .errors import Problem

bp = Blueprint("accounts", __name__)
FIELDS = "id, name, broker, balance, photo"
PICTURE = object()


def folder():
    path = current_app.config["DATA"] / "photos"
    path.mkdir(exist_ok=True)
    return path


def everyone(uid):
    return [dict(a) for a in db.all(f"SELECT {FIELDS} FROM accounts WHERE user_id = ? ORDER BY id", uid)]


def find(account_id):
    row = db.one(f"SELECT {FIELDS} FROM accounts WHERE id = ? AND user_id = ?", account_id, g.user["id"])
    if not row:
        raise Problem("That account is not in Settings any more.", 404)
    return row


def form():
    if request.mimetype != "multipart/form-data":
        return auth.body(), None
    request.max_content_length = photos.MAX_UPLOAD
    upload = request.files.get("photo")
    if not upload:
        return trades.form(), None
    with upload.stream as file:
        return trades.form(), photos.square(file)


def fields(data, others):
    name, balance = checks.text(data, "name", 60), checks.text(data, "balance", 30)
    if not name:
        raise Problem("Write a name for the account.")
    if name.casefold() in [a["name"].casefold() for a in others]:
        raise Problem("Another account already has that name.")
    if balance:
        checks.number(balance, "starting balance", money=True)
    return name, checks.text(data, "broker", 60), balance


def save(sql, values, picture, old=""):
    new = uuid.uuid4().hex + ".webp" if picture else ""
    if picture:
        (folder() / new).write_bytes(picture)
    try:
        done = db.run(sql, *(new if v is PICTURE else v for v in values))
    except BaseException:
        if new:
            (folder() / new).unlink(missing_ok=True)
        raise
    if old:
        (folder() / old).unlink(missing_ok=True)
    return done


@bp.post("/accounts")
@auth.needs_login
def add():
    (data, picture), uid = form(), g.user["id"]
    others = everyone(uid)
    if len(others) >= 20:
        raise Problem("The journal can hold 20 accounts.")
    if "name" not in data:
        used, n = {a["name"].casefold() for a in others}, len(others) + 1
        while f"account {n}" in used:
            n += 1
        data = {**data, "name": f"Account {n}"}
    like = data.get("like") if data.get("like") in [a["id"] for a in others] else others[0]["id"]
    with db.transaction():
        new = save("INSERT INTO accounts (user_id, name, broker, balance, photo) VALUES (?,?,?,?,?)",
                   (uid, *fields(data, others), PICTURE), picture).lastrowid
        setups = [s | {"acc": new} for s in settings.read_setups(uid) if s["acc"] == like]
        lists.add_setups(uid, [(new, s["name"], s["rules"]) for s in setups])
    return jsonify({**find(new), "setups": setups})


@bp.put("/accounts/<int:account_id>")
@auth.needs_login
def edit(account_id):
    was, (data, picture) = find(account_id), form()
    values = fields(data, [a for a in everyone(g.user["id"]) if a["id"] != account_id])
    if picture or data.get("noPhoto"):
        save("UPDATE accounts SET name = ?, broker = ?, balance = ?, photo = ? WHERE id = ?",
             (*values, PICTURE, account_id), picture, was["photo"])
    else:
        db.run("UPDATE accounts SET name = ?, broker = ?, balance = ? WHERE id = ?", *values, account_id)
    return jsonify(dict(find(account_id)))


@bp.delete("/accounts/<int:account_id>")
@auth.needs_login
def delete(account_id):
    was, uid = find(account_id), g.user["id"]
    others = [a["id"] for a in everyone(uid) if a["id"] != account_id]
    if not others:
        raise Problem("Keep at least one account.")
    to = request.args.get("to", type=int)
    with db.transaction():
        if to not in others:
            if db.one("SELECT 1 FROM trades WHERE account_id = ? AND deleted_at IS NULL", account_id):
                raise Problem("Choose the account that gets these trades.")
            to = others[0]
        db.run("UPDATE trades SET account_id = ? WHERE account_id = ? AND user_id = ?", to, account_id, uid)
        db.run("DELETE FROM accounts WHERE id = ?", account_id)
    if was["photo"]:
        (folder() / was["photo"]).unlink(missing_ok=True)
    return jsonify(to=to)


@bp.get("/accounts/<int:account_id>/photo")
@auth.needs_login
def photo(account_id):
    name = find(account_id)["photo"]
    if not name or not (folder() / name).exists():
        raise Problem("This account has no picture.", 404)
    res = send_file(folder() / name, mimetype="image/webp")
    res.headers["Cache-Control"] = "private, max-age=31536000, immutable"
    return res


@bp.post("/accounts/preview")
@auth.needs_login
def preview():
    _, picture = form()
    if not picture:
        raise Problem("Choose a picture.")
    return jsonify(image=base64.b64encode(picture).decode())
