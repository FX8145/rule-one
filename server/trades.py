import io
import json
import os
import re
import time
import uuid
from datetime import date, datetime
from decimal import Decimal

from flask import Blueprint, current_app, g, jsonify, request, send_file
from PIL import Image

from . import auth, calc, checks, db
from .errors import Problem

bp = Blueprint("trades", __name__)

KINDS = {"before": "before entry", "during": "during", "after": "after exit"}
IMAGES = {"PNG": ("png", "image/png"), "JPEG": ("jpg", "image/jpeg"), "WEBP": ("webp", "image/webp"),
          "GIF": ("gif", "image/gif"), "BMP": ("bmp", "image/bmp")}
TYPED = ("amount", "breakeven")
WAYS = ("target", "stop", *TYPED)
NEAR = Decimal("0.25")
COSTS = Decimal("0.5")
TIMEFRAMES = ("1 minute", "5 minutes", "15 minutes", "1 hour", "Daily")
UNDO = 60
KEEP_DELETED = 600
THUMB = 640


def as_dict(t):
    risk = calc.risk(*(Decimal(t[k]) for k in ("qty", "entry", "stop", "mult")))
    out = {
        "id": t["id"], "acc": t["account_id"], "status": t["status"], "market": t["market"],
        "unit": t["unit_value"], "mult": float(t["mult"]), "sym": t["symbol"], "side": t["side"], "qty": t["qty"],
        "entry": t["entry"], "stop": t["stop"], "target": t["target"], "date": t["exit_date"] or t["entry_date"],
        "inDate": t["entry_date"], "t": t["entry_time"], "setup": t["setup"], "why": t["why"], "wrong": t["wrong"],
        "conf": t["confidence"], "tf": t["timeframe"], "lesson": t["lesson"], "emo": t["emotion"],
        "tags": [], "mis": [], "rules": [], "charts": {}, "risk": float(risk),
    }
    if t["status"] == "closed":
        net = Decimal(t["net"])
        exact = net if t["result"] in TYPED else calc.exact_profit(
            t["side"], *(Decimal(t[k]) for k in ("qty", "entry", "exit", "mult", "fees")))
        out |= {"result": t["result"], "exit": t["exit"], "exitT": t["exit_time"], "fees": t["fees"], "net": float(net),
                "r": calc.r_multiple(exact, risk), "xwhy": t["exit_why"], "closedAt": t["closed_at"]}
    return out


def load(user_id, trade_id=None):
    with db.snapshot():
        return read_trades(user_id, trade_id)


def read_trades(user_id, trade_id):
    only, args = ("AND t.id = ?", (user_id, trade_id)) if trade_id else ("", (user_id,))
    where = f"FROM trades t WHERE t.user_id = ? AND t.deleted_at IS NULL {only}"
    rows = db.all(f"SELECT t.* {where} ORDER BY t.status, t.exit_date, t.exit_time, t.id", *args)
    out = {t["id"]: as_dict(t) for t in rows}
    inside = f"trade_id IN (SELECT t.id {where})"
    for x in db.all(f"SELECT * FROM trade_reasons WHERE {inside} ORDER BY rowid", *args):
        out[x["trade_id"]]["tags"].append(x["text"])
    for x in db.all(f"SELECT * FROM trade_mistakes WHERE {inside} ORDER BY rowid", *args):
        out[x["trade_id"]]["mis"].append(x["text"])
    for x in db.all(f"SELECT * FROM trade_rules WHERE {inside} ORDER BY pos", *args):
        out[x["trade_id"]]["rules"].append({"t": x["text"], "ok": bool(x["kept"])})
    for x in db.all(f"SELECT * FROM charts WHERE {inside}", *args):
        if (current_app.config["CHARTS"] / x["file"]).exists():
            out[x["trade_id"]]["charts"][x["kind"]] = x["id"]
    return list(out.values())


def reply(trade_id):
    return jsonify(load(g.user["id"], trade_id)[0])


def still(trade_id, status):
    row = db.one("SELECT status FROM trades WHERE id = ? AND deleted_at IS NULL", trade_id)
    if not row or row["status"] != status:
        raise Problem("This trade was changed just now. Refresh the page to see it.", 409)


def find(trade_id, deleted=False):
    row = db.one("SELECT * FROM trades WHERE id = ? AND user_id = ?", trade_id, g.user["id"])
    if not row or (row["deleted_at"] is not None) != deleted:
        raise Problem("That trade is not in the journal.", 404)
    return row


def read_picture(upload):
    raw = upload.read()
    try:
        with Image.open(io.BytesIO(raw)) as im:
            kind = im.format
            im.verify()
    except Exception:
        raise Problem("That file is not a picture the journal can open.") from None
    if kind not in IMAGES:
        raise Problem("Use a PNG, JPG, WEBP, GIF or BMP picture.")
    try:
        with Image.open(io.BytesIO(raw)) as im:
            im.load()
    except Exception:
        raise Problem("That picture is damaged. Take the screenshot again, or choose another file.") from None
    return raw, *IMAGES[kind]


def pictures():
    return {k: read_picture(request.files[k]) for k in KINDS if k in request.files}


def chart_place(t, kind):
    day = date.fromisoformat(t["entry_date"])
    symbol = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "-", t["symbol"])
    name = f"{t['entry_time'].replace(':', '.')} {symbol} {t['side']}, {KINDS[kind]}"
    return f"{day.year}/{day:%m %B}/{day:%d %B}/{name}"


class SavedFiles:

    def __enter__(self):
        self.new, self.old = [], []
        return self

    def write(self, place, ext, raw):
        n = 1
        while True:
            file = f"{place}{f' ({n})' if n > 1 else ''}.{ext}"
            path = current_app.config["CHARTS"] / file
            path.parent.mkdir(parents=True, exist_ok=True)
            try:
                with open(path, "xb") as out:
                    self.new.append(path)
                    out.write(raw)
                return file
            except FileExistsError:
                n += 1

    def add(self, trade_id, kind, picture):
        raw, ext, mime = picture
        t = db.one("SELECT * FROM trades WHERE id = ?", trade_id)
        file = self.write(chart_place(t, kind), ext, raw)
        self.old += db.all("SELECT id, file FROM charts WHERE trade_id = ? AND kind = ?", trade_id, kind)
        db.run("INSERT OR REPLACE INTO charts VALUES (?,?,?,?,?)", uuid.uuid4().hex, trade_id, kind, file, mime)

    def tidy(self, trade_id):
        t = db.one("SELECT * FROM trades WHERE id = ?", trade_id)
        for c in db.all("SELECT * FROM charts WHERE trade_id = ?", trade_id):
            place, path = chart_place(t, c["kind"]), current_app.config["CHARTS"] / c["file"]
            if re.fullmatch(re.escape(place) + r"( \(\d+\))?\.\w+", c["file"]) or not path.exists():
                continue
            db.run("UPDATE charts SET file = ? WHERE id = ?",
                   self.write(place, path.suffix[1:], path.read_bytes()), c["id"])
            self.old.append(c)

    def __exit__(self, failed, *_):
        if failed:
            for p in self.new:
                remove(p)
        else:
            remove_files(self.old, keep=self.new)


def remove(path):
    try:
        path.unlink(missing_ok=True)
        for folder in list(path.parents)[:3]:
            if folder == current_app.config["CHARTS"] or current_app.config["CHARTS"] not in folder.parents:
                break
            folder.rmdir()
    except OSError:
        pass


def small_copy(pic):
    return current_app.config["SMALL"] / f"{pic}.webp"


def remove_files(charts, keep=()):
    for c in charts:
        path = current_app.config["CHARTS"] / c["file"]
        if path not in keep:
            remove(path)
        small_copy(c["id"]).unlink(missing_ok=True)


def organise_charts():
    for c in db.all("SELECT DISTINCT trade_id FROM charts WHERE file NOT LIKE '%/%'"):
        try:
            with SavedFiles() as files, db.transaction():
                files.tidy(c["trade_id"])
            for old in files.old:
                (current_app.config["CHARTS"] / (old["file"] + ".thumb.webp")).unlink(missing_ok=True)
        except OSError as e:
            current_app.logger.warning("A chart could not be moved: %s", e)


def make_small(path, thumb):
    with Image.open(path) as im:
        im = im.convert("RGB")
        im.thumbnail((THUMB, THUMB))
        part = thumb.with_name(f"{thumb.name}.{uuid.uuid4().hex}.part")
        im.save(part, "WEBP", quality=82)
        os.replace(part, thumb)


@bp.get("/charts/<pic>")
@auth.needs_login
def chart(pic):
    row = db.one("SELECT c.* FROM charts c JOIN trades t ON t.id = c.trade_id WHERE c.id = ? AND t.user_id = ?",
                 pic, g.user["id"])
    path = row and current_app.config["CHARTS"] / row["file"]
    if not row or not path.exists():
        raise Problem("That chart is not in the journal.", 404)
    mime = row["mime"]
    if request.args.get("small"):
        thumb = small_copy(pic)
        try:
            if not thumb.exists():
                make_small(path, thumb)
            path, mime = thumb, "image/webp"
        except Exception:
            current_app.logger.warning("No small copy could be made of %s", path)
    res = send_file(path, mimetype=mime)
    res.headers["Cache-Control"] = "private, max-age=31536000, immutable"
    return res


def form():
    try:
        data = json.loads(request.form.get("data", ""))
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise Problem("The journal could not read that request.")
    return data


def not_yet(day, clock, name):
    now = datetime.now()
    if day > now.date().isoformat():
        raise Problem(f"The {name} date is in the future.")
    if (day, clock) > (now.date().isoformat(), f"{now:%H:%M}"):
        raise Problem(f"The {name} time is later than now. Check the time.")


def result_part(data, t):
    way = data.get("result") or "amount"
    if way not in WAYS:
        raise Problem("Choose how the trade closed.")
    typed = checks.text(data, "amount", 30) if way in TYPED else ""
    if way == "breakeven" and not typed:
        typed = "0"
    if way not in TYPED:
        price = Decimal(t[way])
    elif str(data.get("exit") or "").strip():
        price = checks.number(data["exit"], "closing price", positive=True)
    elif typed:
        price = None
    else:
        raise Problem("Type the profit or loss, or the closing price.")
    exit_price = "" if price is None else checks.plain(price)
    if typed:
        net = calc.money(checks.number(typed, "profit or loss", money=True))
        move = None if price is None else calc.exact_profit(
            t["side"], Decimal(t["qty"]), Decimal(t["entry"]), price, Decimal(t["mult"]), Decimal(0))
        risk = calc.risk(*(Decimal(t[k]) for k in ("qty", "entry", "stop", "mult")))
        if way == "breakeven":
            if abs(net) > risk * NEAR or abs(move or 0) > risk * NEAR:
                raise Problem("That is too much for break even. Choose Amount instead.")
        elif net > 0 and move is not None and move < 0:
            raise Problem("The closing price means a loss, but the amount is a profit. Type a minus sign for a loss.")
        elif net < 0 and move is not None and move > 0 and move - net > risk * COSTS:
            raise Problem("The closing price means a profit, but the amount is a loss. Remove the minus sign, or check the closing price.")
        return {"result": way, "exit": exit_price, "fees": "0", "net": checks.plain(net)}
    fees = checks.number(data.get("fees"), "fees", blank="0")
    if fees < 0:
        raise Problem("Write the fees as a number above zero.")
    net = calc.net_profit(t["side"], Decimal(t["qty"]), Decimal(t["entry"]), price, Decimal(t["mult"]), fees)
    return {"result": "" if way == "amount" else way, "exit": exit_price, "fees": checks.plain(fees),
            "net": checks.plain(net)}


def exit_part(data, t):
    money = result_part(data, t)
    exit_date, exit_time = checks.day(data.get("exitDate"), "exit date"), checks.clock(data.get("exitTime"), "exit time")
    if (exit_date, exit_time) < (t["entry_date"], t["entry_time"]):
        raise Problem("The exit is before the entry. Check the dates and times.")
    not_yet(exit_date, exit_time, "exit")
    return money | {
        "exit_date": exit_date, "exit_time": exit_time,
        "exit_why": checks.text(data, "exitWhy"), "lesson": checks.text(data, "lesson"),
        "emotion": checks.one_to_five(data.get("emotion"), "how you felt"),
    }, [m for m in checks.words(data.get("mistakes"), "mistakes") if m != "None"]


def set_closed(trade_id, values, mistakes):
    update(trade_id, values | {"status": "closed", "closed_at": time.time()})
    save_list("trade_mistakes", trade_id, mistakes)


def details(data, user, market):
    symbol = checks.text(data, "symbol", 40).upper()
    if not symbol:
        raise Problem("Add the symbol before saving.")
    if data.get("side") not in ("Buy", "Sell"):
        raise Problem("Choose Buy or Sell.")
    qty, entry, stop, target = (checks.number(data.get(k), n, positive=True) for k, n in
                                (("qty", "size"), ("entry", "entry price"), ("stop", "stop"), ("target", "target")))
    long = data["side"] == "Buy"
    if stop == entry or (stop > entry) == long:
        raise Problem("Move the stop below the entry before saving." if long
                      else "Move the stop above the entry before saving.")
    if target == entry or (target < entry) == long:
        raise Problem("Move the target above the entry before saving." if long
                      else "Move the target below the entry before saving.")
    asks = market in ("Futures", "Options") or calc.needs_rate(market, symbol, user["currency"])
    unit = checks.number(data.get("unit"), "value of one contract or currency", positive=True) if asks else Decimal(1)
    if not db.one("SELECT 1 FROM accounts WHERE id = ? AND user_id = ?", data.get("account"), user["id"]):
        raise Problem("Choose an account.")
    if data.get("timeframe") not in TIMEFRAMES:
        raise Problem("Choose the chart timeframe.")
    rules = data.get("rules")
    if not isinstance(rules, list) or not all(isinstance(r, dict) and isinstance(r.get("t"), str) for r in rules):
        raise Problem("Check the rules.")
    row = {
        "account_id": data["account"], "unit_value": checks.plain(unit),
        "mult": checks.plain(calc.multiplier(market, symbol, unit)), "symbol": symbol, "side": data["side"],
        "qty": checks.plain(qty.normalize()), "entry": checks.plain(entry), "stop": checks.plain(stop),
        "target": checks.plain(target), "entry_date": checks.day(data.get("date")),
        "entry_time": checks.clock(data.get("time"), "entry time"), "setup": checks.text(data, "setup", 60),
        "timeframe": data["timeframe"],
    }
    not_yet(row["entry_date"], row["entry_time"], "entry")
    return row, rules[:60]


def reason(data):
    return {
        "why": checks.text(data, "why"), "wrong": checks.text(data, "wrong"),
        "confidence": checks.one_to_five(data.get("confidence"), "your confidence"),
    }, checks.words(data.get("tags"), "reasons")


def update(trade_id, values):
    db.run(f"UPDATE trades SET {', '.join(k + ' = ?' for k in values)} WHERE id = ?", *values.values(), trade_id)


def save_list(table, trade_id, items):
    db.run(f"DELETE FROM {table} WHERE trade_id = ?", trade_id)
    for item in items:
        db.run(f"INSERT INTO {table} VALUES (?,?)", trade_id, item)


def save_rules(trade_id, rules):
    db.run("DELETE FROM trade_rules WHERE trade_id = ?", trade_id)
    for i, r in enumerate(rules):
        db.run("INSERT INTO trade_rules VALUES (?,?,?,?)", trade_id, r["t"][:200], bool(r.get("ok")), i)


@bp.post("/trades")
@auth.needs_login
def add():
    data, user = form(), g.user
    row, rules = details(data, user, user["market"])
    words, tags = reason(data)
    pics = pictures()
    if not words["why"] and not pics:
        raise Problem("Add your reason and a chart screenshot before saving.")
    if not pics:
        raise Problem("Add a chart screenshot before saving.")
    if not words["why"]:
        raise Problem("Add your reason before saving.")
    row |= words | {"user_id": user["id"], "status": "open", "market": user["market"], "created_at": time.time()}
    closing = exit_part(data, row) if data.get("closed") else None
    with SavedFiles() as files, db.transaction():
        new = db.run(f"INSERT INTO trades ({', '.join(row)}) VALUES ({', '.join('?' * len(row))})", *row.values()).lastrowid
        save_list("trade_reasons", new, tags)
        save_rules(new, rules)
        for kind, pic in pics.items():
            files.add(new, kind, pic)
        if closing:
            set_closed(new, *closing)
    return reply(new)


@bp.put("/trades/<int:trade_id>")
@auth.needs_login
def edit(trade_id):
    t, data = find(trade_id), form()
    closed = t["status"] == "closed"
    row, rules = details(data, g.user, t["market"])
    if closed:
        closing, mistakes = exit_part(data, row)
        row |= closing
    else:
        words, tags = reason(data)
        if not words["why"]:
            raise Problem("Add your reason before saving.")
        row |= words
    pics = pictures()
    if not closed:
        pics.pop("after", None)
    with SavedFiles() as files, db.transaction():
        still(trade_id, t["status"])
        update(trade_id, row)
        save_rules(trade_id, rules)
        save_list("trade_mistakes", trade_id, mistakes) if closed else save_list("trade_reasons", trade_id, tags)
        for kind, pic in pics.items():
            files.add(trade_id, kind, pic)
        files.tidy(trade_id)
    return reply(trade_id)


@bp.post("/trades/<int:trade_id>/close")
@auth.needs_login
def close(trade_id):
    t = find(trade_id)
    if t["status"] != "open":
        raise Problem("This trade is already closed.")
    closing, pics = exit_part(form(), t), pictures()
    with SavedFiles() as files, db.transaction():
        still(trade_id, "open")
        set_closed(trade_id, *closing)
        if "after" in pics:
            files.add(trade_id, "after", pics["after"])
    return reply(trade_id)


@bp.post("/trades/<int:trade_id>/reopen")
@auth.needs_login
def reopen(trade_id):
    t = find(trade_id)
    if t["status"] != "closed" or time.time() - t["closed_at"] > UNDO:
        raise Problem("It is too late to undo this.")
    after = db.one("SELECT id, file FROM charts WHERE trade_id = ? AND kind = 'after'", trade_id)
    others = db.one("SELECT 1 FROM charts WHERE trade_id = ? AND kind != 'after'", trade_id)
    with db.transaction():
        still(trade_id, "closed")
        db.run("UPDATE trades SET status='open', result='', exit=NULL, exit_date=NULL, exit_time=NULL, fees=NULL, net=NULL, "
               "exit_why='', lesson='', emotion=NULL, closed_at=NULL WHERE id = ?", trade_id)
        db.run("DELETE FROM trade_mistakes WHERE trade_id = ?", trade_id)
        if after and others:
            db.run("DELETE FROM charts WHERE trade_id = ? AND kind = 'after'", trade_id)
    if after and others:
        remove_files([after])
    return reply(trade_id)


@bp.patch("/trades/<int:trade_id>")
@auth.needs_login
def change(trade_id):
    find(trade_id)
    data = auth.body()
    with db.transaction():
        if "lesson" in data:
            db.run("UPDATE trades SET lesson = ? WHERE id = ?", checks.text(data, "lesson"), trade_id)
        if "emotion" in data:
            db.run("UPDATE trades SET emotion = ? WHERE id = ?",
                   checks.one_to_five(data["emotion"], "how you felt"), trade_id)
        if isinstance(data.get("rule"), int):
            db.run("UPDATE trade_rules SET kept = ? WHERE trade_id = ? AND pos = ?",
                   bool(data.get("kept")), trade_id, data["rule"])
    return reply(trade_id)


@bp.post("/trades/<int:trade_id>/missing")
@auth.needs_login
def add_missing(trade_id):
    t, data, pics = find(trade_id), form(), pictures()
    have = {c["kind"]: c["file"] for c in db.all("SELECT kind, file FROM charts WHERE trade_id = ?", trade_id)}
    have = {k for k, f in have.items() if (current_app.config["CHARTS"] / f).exists()}
    pics = {k: p for k, p in pics.items() if k not in have}
    why = checks.text(data, "why")
    if not pics and (t["why"] or not why):
        raise Problem("There is nothing missing to add.")
    with SavedFiles() as files, db.transaction():
        if why and not t["why"]:
            db.run("UPDATE trades SET why = ? WHERE id = ? AND why = ''", why, trade_id)
        for kind, pic in pics.items():
            files.add(trade_id, kind, pic)
    return reply(trade_id)


@bp.delete("/trades/<int:trade_id>")
@auth.needs_login
def delete(trade_id):
    find(trade_id)
    purge_deleted()
    db.run("UPDATE trades SET deleted_at = ? WHERE id = ?", time.time(), trade_id)
    return jsonify(ok=True)


@bp.post("/trades/<int:trade_id>/restore")
@auth.needs_login
def restore(trade_id):
    if time.time() - find(trade_id, deleted=True)["deleted_at"] > KEEP_DELETED:
        raise Problem("It is too late to bring this trade back.", 404)
    db.run("UPDATE trades SET deleted_at = NULL WHERE id = ?", trade_id)
    return reply(trade_id)


def purge_deleted():
    old = "deleted_at IS NOT NULL AND deleted_at < ?"
    limit = time.time() - KEEP_DELETED
    files = db.all(f"SELECT c.id, c.file FROM charts c JOIN trades t ON t.id = c.trade_id WHERE t.{old}", limit)
    db.run(f"DELETE FROM trades WHERE {old}", limit)
    remove_files(files)
