import shutil
import sqlite3
import threading
import time
from contextlib import closing
from datetime import date

KEEP, HOUR = 30, 3600


def worth_it(con):
    return any(con.execute(f"SELECT 1 FROM {t} LIMIT 1").fetchone() for t in ("trades", "days", "weeks"))


def copy_new(source, target):
    for file in source.rglob("*"):
        to = target / file.relative_to(source)
        if file.is_file() and not to.exists():
            to.parent.mkdir(parents=True, exist_ok=True)
            part = to.with_name(to.name + ".part")
            shutil.copy2(file, part)
            part.replace(to)


def save(data, folder):
    with closing(sqlite3.connect(f"{(data / 'journal.db').as_uri()}?mode=ro", uri=True, timeout=10)) as con:
        if not worth_it(con):
            return False
        folder.mkdir(parents=True, exist_ok=True)
        part = folder / "journal.part"
        part.unlink(missing_ok=True)
        with closing(sqlite3.connect(part)) as copy:
            con.backup(copy)
    part.replace(folder / f"journal {date.today()}.db")
    for name in ("charts", "photos"):
        copy_new(data / name, folder / name)
    for old in sorted(folder.glob("journal ????-??-??.db"))[:-KEEP]:
        old.unlink()
    return True


def start(data, folder):
    def work():
        while True:
            try:
                save(data, folder)
            except (OSError, sqlite3.Error) as e:
                print(f"The copy of your journal could not be made: {e}", flush=True)
            time.sleep(HOUR)
    threading.Thread(target=work, daemon=True).start()
