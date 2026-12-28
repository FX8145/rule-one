import sqlite3
from contextlib import contextmanager

from flask import current_app, g

SETUPS = """
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  pos INTEGER NOT NULL,
  UNIQUE (account_id, name)
"""
SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL UNIQUE,
  pass_hash TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  hint TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'US dollar',
  market TEXT NOT NULL DEFAULT 'Shares',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS login_tries (
  name_key TEXT PRIMARY KEY,
  fails INTEGER NOT NULL,
  locked_until REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS accounts (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  balance TEXT NOT NULL DEFAULT '',
  broker TEXT NOT NULL DEFAULT '',
  photo TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS setups (""" + SETUPS + """);
CREATE TABLE IF NOT EXISTS setup_rules (
  setup_id INTEGER NOT NULL REFERENCES setups(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  pos INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS labels (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('reason', 'mistake')),
  text TEXT NOT NULL,
  pos INTEGER NOT NULL,
  PRIMARY KEY (user_id, kind, text)
);
CREATE TABLE IF NOT EXISTS trades (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  status TEXT NOT NULL CHECK (status IN ('open', 'closed')),
  market TEXT NOT NULL,
  unit_value TEXT NOT NULL,
  mult TEXT NOT NULL,
  symbol TEXT NOT NULL,
  side TEXT NOT NULL CHECK (side IN ('Buy', 'Sell')),
  qty TEXT NOT NULL,
  entry TEXT NOT NULL,
  stop TEXT NOT NULL,
  target TEXT NOT NULL,
  entry_date TEXT NOT NULL,
  entry_time TEXT NOT NULL,
  setup TEXT NOT NULL,
  why TEXT NOT NULL,
  wrong TEXT NOT NULL DEFAULT '',
  confidence INTEGER NOT NULL,
  timeframe TEXT NOT NULL,
  result TEXT NOT NULL DEFAULT '',
  exit TEXT, exit_date TEXT, exit_time TEXT, fees TEXT, net TEXT,
  exit_why TEXT NOT NULL DEFAULT '',
  lesson TEXT NOT NULL DEFAULT '',
  emotion INTEGER,
  created_at REAL NOT NULL,
  closed_at REAL,
  deleted_at REAL
);
CREATE INDEX IF NOT EXISTS trades_by_user ON trades(user_id, exit_date);
CREATE TABLE IF NOT EXISTS trade_reasons (
  trade_id INTEGER NOT NULL REFERENCES trades(id) ON DELETE CASCADE,
  text TEXT NOT NULL, PRIMARY KEY (trade_id, text)
);
CREATE TABLE IF NOT EXISTS trade_mistakes (
  trade_id INTEGER NOT NULL REFERENCES trades(id) ON DELETE CASCADE,
  text TEXT NOT NULL, PRIMARY KEY (trade_id, text)
);
CREATE TABLE IF NOT EXISTS trade_rules (
  trade_id INTEGER NOT NULL REFERENCES trades(id) ON DELETE CASCADE,
  text TEXT NOT NULL, kept INTEGER NOT NULL, pos INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS charts (
  id TEXT PRIMARY KEY,
  trade_id INTEGER NOT NULL REFERENCES trades(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('before', 'during', 'after')),
  file TEXT NOT NULL,
  mime TEXT NOT NULL,
  UNIQUE (trade_id, kind)
);
CREATE TABLE IF NOT EXISTS days (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  bias TEXT NOT NULL, levels TEXT NOT NULL, news TEXT NOT NULL, max TEXT NOT NULL,
  well TEXT NOT NULL, wrong TEXT NOT NULL, next TEXT NOT NULL,
  PRIMARY KEY (user_id, date)
);
CREATE TABLE IF NOT EXISTS weeks (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  monday TEXT NOT NULL,
  rule TEXT NOT NULL, a INTEGER NOT NULL, b INTEGER NOT NULL, c INTEGER NOT NULL,
  PRIMARY KEY (user_id, monday)
);
"""


ADDED = [("users", "code_ok", "INTEGER NOT NULL DEFAULT 1"),
         ("accounts", "broker", "TEXT NOT NULL DEFAULT ''"), ("accounts", "photo", "TEXT NOT NULL DEFAULT ''"),
         ("trades", "result", "TEXT NOT NULL DEFAULT ''")]


def columns(con, table):
    return [c["name"] for c in con.execute(f"PRAGMA table_info({table})")]


def setups_per_account(con):
    con.execute("PRAGMA foreign_keys = OFF")
    con.execute("BEGIN IMMEDIATE")
    try:
        rules = {}
        for r in con.execute("SELECT * FROM setup_rules ORDER BY setup_id, pos").fetchall():
            rules.setdefault(r["setup_id"], []).append((r["text"], r["pos"]))
        old = con.execute("SELECT s.*, a.id AS account FROM setups s JOIN accounts a ON a.user_id = s.user_id ORDER BY a.id, s.pos").fetchall()
        con.execute(f"CREATE TABLE setups_new ({SETUPS})")
        con.execute("DELETE FROM setup_rules")
        for s in old:
            new = con.execute("INSERT INTO setups_new (user_id, account_id, name, pos) VALUES (?,?,?,?)", (s["user_id"], s["account"], s["name"], s["pos"])).lastrowid
            con.executemany("INSERT INTO setup_rules VALUES (?,?,?)", [(new, text, pos) for text, pos in rules.get(s["id"], [])])
        con.execute("DROP TABLE setups")
        con.execute("ALTER TABLE setups_new RENAME TO setups")
    except BaseException:
        con.execute("ROLLBACK")
        raise
    con.execute("COMMIT")
    con.execute("PRAGMA foreign_keys = ON")


def connect(path):
    con = sqlite3.connect(path, isolation_level=None, timeout=10)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    return con


def init(app):
    path = app.config["DATA"] / "journal.db"
    app.config["DB"] = path
    con = connect(path)
    con.executescript("BEGIN;" + SCHEMA + "COMMIT;")
    for table, column, definition in ADDED:
        if column not in columns(con, table):
            con.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")
    if "account_id" not in columns(con, "setups"):
        setups_per_account(con)
    con.close()

    @app.teardown_appcontext
    def close(_):
        con = g.pop("db", None)
        if con is not None:
            con.close()


def get():
    if "db" not in g:
        g.db = connect(current_app.config["DB"])
    return g.db


def all(sql, *args):
    return get().execute(sql, args).fetchall()


def one(sql, *args):
    return get().execute(sql, args).fetchone()


def run(sql, *args):
    return get().execute(sql, args)


@contextmanager
def snapshot():
    con = get()
    if con.in_transaction:
        yield
        return
    con.execute("BEGIN")
    try:
        yield
    finally:
        con.execute("ROLLBACK")


@contextmanager
def transaction():
    con = get()
    con.execute("BEGIN IMMEDIATE")
    try:
        yield con
    except BaseException:
        con.execute("ROLLBACK")
        raise
    con.execute("COMMIT")
