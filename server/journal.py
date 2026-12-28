from datetime import date
from pathlib import Path

from flask import Blueprint, g, jsonify

from . import auth, checks, db, settings, trades
from .errors import Problem

bp = Blueprint("journal", __name__)

def code_time():
    return max(f.stat().st_mtime for f in Path(__file__).parent.glob("*.py"))


STARTED_WITH = code_time()
DAY = ("levels", "news", "max", "well", "wrong", "next")


@bp.get("/all")
@auth.needs_login
def everything():
    uid = g.user["id"]
    trades.purge_deleted()
    with db.snapshot():
        return read_everything(uid)


def read_everything(uid):
    days = {d.pop("date"): d for d in map(dict, db.all(
        "SELECT date, bias, levels, news, max, well, wrong, next FROM days WHERE user_id = ?", uid))}
    weeks = {w["monday"]: {"rule": w["rule"], "a": bool(w["a"]), "b": bool(w["b"]), "c": bool(w["c"])}
             for w in db.all("SELECT * FROM weeks WHERE user_id = ?", uid)}
    return jsonify(user=g.user["name"], settings=settings.read(g.user), trades=trades.load(uid), days=days, weeks=weeks,
                   stale=code_time() > STARTED_WITH)


@bp.route("/days/<when>", methods=["PUT", "PATCH"])
@auth.needs_login
def save_day(when):
    data, when = auth.body(), checks.day(when)
    if data.get("bias", "") not in ("", "Bullish", "Neutral", "Bearish"):
        raise Problem("Choose Bullish, Neutral or Bearish.")
    save_parts("days", "date", when, {k: checks.text(data, k) for k in ("bias", *DAY) if k in data},
               dict.fromkeys(("bias", *DAY), ""))
    return jsonify(ok=True)


@bp.route("/weeks/<monday>", methods=["PUT", "PATCH"])
@auth.needs_login
def save_week(monday):
    data, monday = auth.body(), checks.day(monday)
    if date.fromisoformat(monday).weekday():
        raise Problem("A week starts on Monday.")
    values = {k: bool(data[k]) for k in "abc" if k in data}
    if "rule" in data:
        values["rule"] = checks.text(data, "rule", 300)
    save_parts("weeks", "monday", monday, values, {"rule": "", "a": False, "b": False, "c": False})
    return jsonify(ok=True)


def save_parts(table, key, when, values, empty):
    uid = g.user["id"]
    with db.transaction():
        db.run(f"INSERT OR IGNORE INTO {table} (user_id, {key}, {', '.join(empty)}) VALUES (?,?{',?' * len(empty)})",
               uid, when, *empty.values())
        if values:
            db.run(f"UPDATE {table} SET {', '.join(k + ' = ?' for k in values)} WHERE user_id = ? AND {key} = ?",
                   *values.values(), uid, when)
