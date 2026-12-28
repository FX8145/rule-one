from . import db

SETUPS = {
    "Breakout": ["Tight range for at least 20 minutes", "Volume above average on the break",
                 "Enter on the close above the level", "Stop under the base"],
    "Pullback": ["Clear trend on the 15 minute chart", "Back to the average or a broken level",
                 "Sellers slowed before entry", "Stop under the pullback low"],
    "Resistance": ["Level touched at least twice", "Rejection candle closed", "Index not breaking out",
                   "Stop above the wick"],
    "Opening range": ["Wait for the first 15 minutes", "Range smaller than usual",
                      "Enter on the break, not before", "No second try after a loss"],
}
REASONS = ["Breakout", "Pullback", "Support", "Resistance", "Trend", "Volume", "News"]
MISTAKES = ["Moved stop", "Revenge trade", "Chased entry", "Early exit", "Too large"]


def save_setups(user_id, setups):
    db.run("DELETE FROM setups WHERE user_id = ?", user_id)
    add_setups(user_id, setups)


def add_setups(user_id, setups):
    for i, (account_id, name, rules) in enumerate(setups):
        setup_id = db.run("INSERT INTO setups (user_id, account_id, name, pos) VALUES (?,?,?,?)", user_id, account_id, name, i).lastrowid
        for k, rule in enumerate(rules):
            db.run("INSERT INTO setup_rules VALUES (?,?,?)", setup_id, rule, k)


def save_labels(user_id, kind, items):
    db.run("DELETE FROM labels WHERE user_id = ? AND kind = ?", user_id, kind)
    for i, item in enumerate(items):
        db.run("INSERT INTO labels VALUES (?,?,?,?)", user_id, kind, item, i)


def create_defaults(user_id):
    account_id = db.run("INSERT INTO accounts (user_id, name) VALUES (?, 'Main account')", user_id).lastrowid
    save_setups(user_id, [(account_id, name, rules) for name, rules in SETUPS.items()])
    save_labels(user_id, "reason", REASONS)
    save_labels(user_id, "mistake", MISTAKES)
