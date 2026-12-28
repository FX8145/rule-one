from flask import Blueprint, g, jsonify

from . import accounts as acc, auth, checks, db, lists
from .calc import CURRENCIES, MARKETS
from .errors import Problem

bp = Blueprint("settings", __name__)


OLD_PAGE = "This page is from before an update. Refresh it, then try again."


def read_setups(uid):
    setups = {s["id"]: {"acc": s["account_id"], "name": s["name"], "rules": []}
              for s in db.all("SELECT * FROM setups WHERE user_id = ? ORDER BY account_id, pos", uid)}
    for r in db.all("SELECT r.* FROM setup_rules r JOIN setups s ON s.id = r.setup_id WHERE s.user_id = ? "
                    "ORDER BY r.pos", uid):
        setups[r["setup_id"]]["rules"].append(r["text"])
    return list(setups.values())


def read(user):
    uid = user["id"]
    labels = db.all("SELECT * FROM labels WHERE user_id = ? ORDER BY pos", uid)
    return {
        "currency": user["currency"], "market": user["market"],
        "accounts": acc.everyone(uid),
        "setups": read_setups(uid),
        "reasons": [x["text"] for x in labels if x["kind"] == "reason"],
        "mistakes": [x["text"] for x in labels if x["kind"] == "mistake"],
    }


@bp.put("/settings")
@auth.needs_login
def old_page():
    raise Problem(OLD_PAGE, 409)


@bp.patch("/settings")
@auth.needs_login
def save():
    data, uid = auth.body(), g.user["id"]
    new, was = data.get("change"), data.get("was")
    if not isinstance(new, dict) or not isinstance(was, dict) or not new or set(new) - set(PARTS):
        raise Problem("The journal could not read that request.")
    new = {k: PARTS[k](v) for k, v in new.items()}
    with db.transaction():
        now = read(db.one("SELECT * FROM users WHERE id = ?", uid))
        if any(was.get(k) != now[k] and new[k] != now[k] for k in new):
            raise Problem("Settings were changed in another tab. They are up to date now, so make your change again.",
                          409, settings=now)
        for k in ("currency", "market"):
            if k in new:
                db.run(f"UPDATE users SET {k} = ? WHERE id = ?", new[k], uid)
        if "setups" in new:
            lists.save_setups(uid, [(s["acc"], s["name"], s["rules"]) for s in new["setups"]])
        for k in ("reasons", "mistakes"):
            if k in new:
                lists.save_labels(uid, k[:-1], new[k])
    return jsonify(settings=now | new)


def one_of(options):
    def check(value):
        if not isinstance(value, str) or value not in options:
            raise Problem("Choose a currency and what you trade from the list.")
        return value
    return check


def check_setups(raw):
    if not isinstance(raw, list) or not all(isinstance(s, dict) for s in raw):
        raise Problem("The journal could not read that request.")
    if any(type(s.get("acc")) is not int for s in raw):
        raise Problem(OLD_PAGE, 409)
    mine = [a["id"] for a in acc.everyone(g.user["id"])]
    if any(s["acc"] not in mine for s in raw):
        raise Problem("That account is not in Settings any more. Refresh the page, then try again.", 409)
    setups = [{"acc": s["acc"], "name": checks.text(s, "name", 60), "rules": checks.words(s.get("rules"), "rules")}
              for s in sorted(raw, key=lambda s: s["acc"])]
    for a in mine:
        names = [s["name"] for s in setups if s["acc"] == a]
        if not 1 <= len(names) <= 60:
            raise Problem("Keep at least one setup in each account, and at most 60.")
        if not all(names) or len(set(names)) != len(names):
            raise Problem("Each setup needs its own name.")
    return setups


PARTS = {
    "currency": one_of(CURRENCIES), "market": one_of(MARKETS), "setups": check_setups,
    "reasons": lambda v: checks.words(v, "reasons", length=60),
    "mistakes": lambda v: [m for m in checks.words(v, "mistakes", length=60) if m != "None"],
}


@bp.post("/setups/rename")
@auth.needs_login
def rename_setup():
    data, uid = auth.body(), g.user["id"]
    account = data.get("account")
    if type(account) is not int:
        raise Problem(OLD_PAGE, 409)
    old, new = checks.text(data, "from", 60), checks.text(data, "to", 60)
    if not new:
        raise Problem("Write a name for the setup.")
    names = [s["name"] for s in db.all("SELECT name FROM setups WHERE user_id = ? AND account_id = ?", uid, account)]
    if old not in names:
        raise Problem("That setup is not in Settings any more.", 404)
    if new.casefold() in [n.casefold() for n in names if n != old]:
        raise Problem("Another setup already has that name.")
    with db.transaction():
        db.run("UPDATE setups SET name = ? WHERE user_id = ? AND account_id = ? AND name = ?", new, uid, account, old)
        db.run("UPDATE trades SET setup = ? WHERE user_id = ? AND account_id = ? AND setup = ?", new, uid, account, old)
    return jsonify(name=new)

