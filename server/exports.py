import ctypes
import os
import re
import secrets
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

from flask import Blueprint, current_app, g, jsonify

from . import auth, calc, checks, db, trades, xlsx
from .errors import Problem
from .pdf import HEIGHT, WIDTH, Pdf

bp = Blueprint("exports", __name__)

INK, MUTE, UP, DOWN, LINE = "181817", "52524f", "08694a", "b02a20", "c9c9c5"
LEFT, RIGHT, BOTTOM = 44, WIDTH - 44, HEIGHT - 64
MADE = {}


def downloads_folder():
    if current_app.config["DOWNLOADS"]:
        return Path(current_app.config["DOWNLOADS"])
    try:
        guid = (ctypes.c_byte * 16).from_buffer_copy(bytes.fromhex("90e24d373f126545916439c4925e467b"))
        out = ctypes.c_wchar_p()
        if ctypes.windll.shell32.SHGetKnownFolderPath(guid, 0, None, ctypes.byref(out)) == 0:
            path = Path(out.value)
            ctypes.windll.ole32.CoTaskMemFree(out)
            return path
    except (AttributeError, OSError):
        pass
    return Path.home() / "Downloads"


def free_path(folder, name, ext):
    path, n = folder / f"{name}.{ext}", 2
    while path.exists():
        path, n = folder / f"{name} ({n}).{ext}", n + 1
    return path


def safe_name(name):
    name = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "-", name).strip(" .")[:100].strip(" .")
    if not name or re.fullmatch(r"(?i)(con|prn|aux|nul|com\d|lpt\d)(\..*)?", name):
        raise Problem("Choose another file name.")
    return name


def shown(v, sign):
    a = abs(v)
    small = a < 100 and a != a.to_integral_value()
    text = f"{a:,.2f}" if small else f"{a.quantize(Decimal(1), ROUND_HALF_UP):,}"
    return ("+" if v > 0 else "−" if v < 0 else "") + sign + text


def tone(v):
    return UP if v > 0 else DOWN if v < 0 else MUTE


def nice_day(iso):
    d = date.fromisoformat(iso)
    return f"{d.day} {d:%B %Y}"


def broken(t):
    return bool(t["mis"]) or any(not r["ok"] for r in t["rules"])


def by_day(items):
    days = {}
    for t in items:
        days.setdefault(t["date"], []).append(t)
    return sorted(days.items())


def num(text):
    return Decimal(text)


def trades_sheet(path, items, cols, sign):
    X = xlsx
    table = [
        ("Date", 12, X.DATE, lambda t: date.fromisoformat(t["date"])), ("Time", 8, X.TEXT, lambda t: t["t"]),
        ("Symbol", 14, X.TEXT, lambda t: t["sym"]), ("Side", 7, X.TEXT, lambda t: t["side"]),
        ("Quantity", 10, X.NUM, lambda t: num(t["qty"])), ("Entry", 12, X.NUM, lambda t: num(t["entry"])),
        ("Exit", 12, X.NUM, lambda t: num(t["exit"]) if t["exit"] else None),
        ("Fees", 10, X.MONEY, lambda t: num(t["fees"]), "Fees"), ("Net profit", 14, X.MONEY, lambda t: t["netD"]),
        ("R", 8, X.R, lambda t: round(t["r"], 4)), ("Setup", 16, X.TEXT, lambda t: t["setup"]),
        ("Reason", 50, X.WRAP, lambda t: t["why"], "Reason"),
        ("Mistake", 22, X.WRAP, lambda t: ", ".join(t["mis"]), "Mistake"),
        ("Lesson", 40, X.WRAP, lambda t: t["lesson"], "Lesson"),
    ]
    table = [c for c in table if len(c) == 4 or cols.get(c[4])]
    totals = {"Date": ("Total", None), "Net profit": (sum(t["netD"] for t in items), True),
              "Fees": (sum(num(t["fees"]) for t in items), True)}
    X.write(path, "Trades", [c[:3] for c in table], [[c[3](t) for c in table] for t in items],
            [totals.get(c[0], ("", None)) for c in table], sign)


def days_sheet(path, items, sign):
    X, rows, run = xlsx, [], Decimal(0)
    for iso, ts in by_day(items):
        net, d = sum(t["netD"] for t in ts), date.fromisoformat(iso)
        run += net
        rows.append([d, f"{d:%A}", len(ts), sum(t["netD"] > 0 for t in ts), sum(t["netD"] < 0 for t in ts),
                     sum(map(broken, ts)), net, run])
    columns = [("Date", 12, X.DATE), ("Day", 12, X.TEXT), ("Trades", 9, X.NUM), ("Won", 8, X.NUM), ("Lost", 8, X.NUM),
               ("Rules broken", 13, X.NUM), ("Net profit", 14, X.MONEY), ("Total so far", 14, X.MONEY)]
    total = [("Total", None), ("", None)] + [(sum(r[i] for r in rows), True) for i in range(2, 7)] + [("", None)]
    X.write(path, "Daily totals", columns, rows, total, sign)


def pdf_top(p, title, subtitle, items, sign):
    p.text(LEFT, 64, title, 20, True)
    p.text(RIGHT, 64, subtitle, 10, color=MUTE, right=True)
    p.line(LEFT, 76, RIGHT, INK, 1.5)
    net, n = sum(t["netD"] for t in items), len(items)
    pct = lambda k: f"{k / n * 100:.0f}%"
    boxes = [("Net profit", shown(net, sign), tone(net)), ("Trades", str(n), INK),
             ("Win rate", pct(sum(t["netD"] > 0 for t in items)), INK),
             ("Rules followed", pct(sum(not broken(t) for t in items)), INK)]
    for i, (label, value, color) in enumerate(boxes):
        x = LEFT + i * (RIGHT - LEFT) / 4
        p.text(x, 95, label, 9, color=MUTE)
        p.text(x, 113, value, 14, True, color)
    p.line(LEFT, 124, RIGHT)
    return 124


def trades_pdf(p, y, items, cols, sign):
    pic_w, pic_h = 142, 80
    for t in items:
        pic = cols.get("Charts")
        x = LEFT + (pic_w + 14 if pic else 0)
        width = RIGHT - x
        lines = []
        if cols.get("Reason"):
            lines += [(s, INK) for s in p.wrap(t["why"] or "No reason written", width)]
        if cols.get("Mistake") and t["mis"]:
            lines += [(s, DOWN) for s in p.wrap("Mistake: " + ", ".join(t["mis"]), width)]
        if cols.get("Lesson") and t["lesson"]:
            lines += [(s, INK) for s in p.wrap("Lesson: " + t["lesson"], width)]
        text_h = 34 + 14 * len(lines)
        need = max(pic_h + 4 if pic else 0, min(text_h, 34 + 14 * 6)) + 20
        if y + need > BOTTOM:
            p.page()
            y = 44
        top, page = y + 10, len(p.pages)
        if pic:
            path, missing = chart_file(t), "No chart"
            if path:
                try:
                    p.picture(path, LEFT, top, pic_w, pic_h)
                    missing = ""
                except Exception:
                    current_app.logger.warning("This chart could not be opened: %s", path)
                    missing = "Chart is damaged"
            if missing:
                p.box(LEFT, top, pic_w, pic_h, "e6e6e3")
                p.text(LEFT + (pic_w - p.width(missing, 10)) / 2, top + 44, missing, 10, color=MUTE)
        net = shown(t["netD"], sign)
        room = width - p.width(net, 12, True) - 12
        p.text(x, top + 11, t["sym"], 12, True)
        at = x + p.width(t["sym"], 12, True) + 6
        extra = f"{t['side']} {t['qty']}, {t['setup']}"
        p.text(at, top + 11, p.wrap(extra, max(40, room - at + x))[0], 10, color=MUTE)
        p.text(RIGHT, top + 11, net, 12, True, tone(t["netD"]), right=True)
        info = f"{nice_day(t['date'])}, {t['t']} to {t['exitT']}, {t['entry']} to {t['exit'] or 'no exit price'}"
        info += f", fees {sign}{num(t['fees']):,.2f}" if cols.get("Fees") else ""
        p.text(x, top + 26, p.wrap(info, width, 9)[0], 9, color=MUTE)
        ty = top + 42
        for s, color in lines:
            if ty > BOTTOM:
                p.page()
                ty = 56
            p.text(x, ty, s, 10, color=color)
            ty += 14
        y = max(ty, top + pic_h + 12 if pic and page == len(p.pages) else 0)
        p.line(LEFT, y, RIGHT)


def days_pdf(p, y, items, sign):
    days = [(iso, ts, sum(t["netD"] for t in ts)) for iso, ts in by_day(items)]
    low, high = min(0, *(d[2] for d in days)), max(0, *(d[2] for d in days))
    span, x0, w = (high - low) or 1, LEFT + 190, RIGHT - LEFT - 270
    for iso, ts, net in days:
        if y + 26 > BOTTOM:
            p.page()
            y = 44
        d = date.fromisoformat(iso)
        p.text(LEFT, y + 17, f"{d:%a} {d.day} {d:%B %Y}", 10)
        p.text(LEFT + 130, y + 17, f"{len(ts)} trade{'s' * (len(ts) != 1)}", 10, color=MUTE)
        p.box(x0 + float((min(Decimal(0), net) - low) / span) * w, y + 8, max(0.5, float(abs(net) / span) * w), 10, tone(net))
        p.text(RIGHT, y + 17, shown(net, sign), 10, True, tone(net), right=True)
        y += 26
        p.line(LEFT, y, RIGHT)


def chart_file(t):
    pic = t["charts"].get("after") or t["charts"].get("before") or t["charts"].get("during")
    row = pic and db.one("SELECT file FROM charts WHERE id = ?", pic)
    path = row and current_app.config["CHARTS"] / row["file"]
    return path if path and path.exists() else None


@bp.post("/export")
@auth.needs_login
def export():
    data, sign = auth.body(), calc.SIGNS[g.user["currency"]]
    want, ids, cols = data.get("files") or {}, data.get("ids"), data.get("cols") or {}
    days = data.get("kind") == "days"
    if not isinstance(ids, list) or not isinstance(want, dict) or not isinstance(cols, dict):
        raise Problem("The journal could not read that request.")
    mine = {t["id"]: t for t in trades.load(g.user["id"]) if t["status"] == "closed"}
    exact = {r["id"]: Decimal(r["net"]) for r in db.all(
        "SELECT id, net FROM trades WHERE user_id = ? AND status = 'closed'", g.user["id"])}
    items = [mine[i] | {"netD": exact[i]} for i in dict.fromkeys(x for x in ids if isinstance(x, int)) if i in mine]
    if not items:
        raise Problem("There are no trades to export.")
    if not (want.get("xl") or want.get("pdf")):
        raise Problem("Choose Excel, PDF or both.")
    name, title = safe_name(checks.text(data, "name", 200)), "Daily totals" if days else "Trades"
    folder, made, begun = downloads_folder(), [], []
    net = sum(t["netD"] for t in items)
    try:
        folder.mkdir(parents=True, exist_ok=True)
        if want.get("xl"):
            path = free_path(folder, name, "xlsx")
            begun.append(path)
            days_sheet(path, items, sign) if days else trades_sheet(path, items, cols, sign)
            made.append(("xl", path, 0))
        if want.get("pdf"):
            p = Pdf()
            y = pdf_top(p, title, checks.text(data, "subtitle", 80), items, sign)
            days_pdf(p, y, items, sign) if days else trades_pdf(p, y, items, cols, sign)
            for i in range(len(p.pages)):
                p.text(LEFT, HEIGHT - 32, "Rule One", 9, color=MUTE, page=i)
                p.text(RIGHT, HEIGHT - 32, f"Page {i + 1} of {len(p.pages)}", 9, color=MUTE, right=True, page=i)
            path = free_path(folder, name, "pdf")
            begun.append(path)
            p.save(path, title)
            made.append(("pdf", path, len(p.pages)))
    except Exception as e:
        if isinstance(e, FileExistsError):
            begun.pop()
        for path in begun:
            path.unlink(missing_ok=True)
        if isinstance(e, OSError):
            raise Problem(f"The file could not be saved in {folder}. {e.strerror or ''}".strip()) from None
        raise
    out = []
    for kind, path, pages in made:
        key = secrets.token_urlsafe(12)
        MADE[key] = (g.user["id"], path)
        out.append({"key": key, "kind": kind, "name": path.name, "pages": pages})
    return jsonify(files=out, folder=str(folder), net=float(net), count=len(by_day(items)) if days else len(items))


@bp.post("/export/<key>/open")
@auth.needs_login
def open_file(key):
    auth.laptop_only("The file is on your laptop, in the Downloads folder. Open it there.")
    user, path = MADE.get(key, (None, None))
    if user != g.user["id"] or not path.exists():
        raise Problem("That file is no longer there. Export it again.", 404)
    try:
        os.startfile(path)
    except OSError:
        raise Problem("Windows has no app to open this kind of file.") from None
    return jsonify(ok=True)
