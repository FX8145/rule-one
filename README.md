# Rule One

**Discipline over dopamine.** A day-trading journal that runs only on your own laptop. No cloud, no subscription, no tracking.

### [Try the live demo](https://fx8145.github.io/rule-one/)

It runs in your browser with made-up trades. Nothing you do there is saved.

![Dashboard](docs/screenshots/dashboard.png)

*All screenshots show invented trades.*

## Why

Most journals record what happened. Rule One also makes you write **why**. Every trade needs a written reason and a chart picture, and the reason is locked once the trade closes, so the story cannot be changed to fit the result.

## What it does

- **Add a trade** with a chart (paste, drop or choose), your reason, confidence, setup, rules, mistakes and mood
- **Calculate** net profit after fees and R, the result compared with the planned risk, for shares, futures, forex, options and crypto
- **Report** by time, setup, symbol, reason, mistake and risk
- **Review** each day and week, with a calendar, a daily journal and a weekly review
- **Export** to Excel and PDF
- **Protect** the journal with a login and a one-time recovery code, and keep a silent copy of your trades
- **Fit** any screen from phone to desktop, in light or dark

| Every trade with its reason | Where the money is made and lost |
|---|---|
| ![A trade](docs/screenshots/trade.png) | ![Reports](docs/screenshots/reports.png) |

| Charts | Calendar |
|---|---|
| ![Charts](docs/screenshots/charts.png) | ![Calendar](docs/screenshots/calendar.png) |

![Add trade](docs/screenshots/add-trade.png)

## Start it

You need Windows and [Python 3.12](https://www.python.org/downloads/) or newer.

1. Download this project (**Code**, then **Download ZIP**) and unpack it.
2. In the project folder, run `pip install -r requirements.txt` once.
3. Double-click **Start journal.bat**. The journal opens at http://127.0.0.1:4780.

Keep the black window open while you use the journal. Close it to stop.

For a start icon with the logo, make a shortcut to **Start journal.bat** and choose `web\icon.ico` in its properties, under **Change Icon**.

It is made for and tested on Windows only.

## How it is built

| Layer | Choice | Why |
|---|---|---|
| Server | Python, Flask, Waitress | Small, and easy to run on a laptop |
| Data | SQLite | One file, no database server |
| Screens | Plain JavaScript, HTML and CSS | No framework, no Node, no build step |
| Pictures | Pillow | Checks every upload and makes small copies |
| Excel and PDF | Own writers for both | No Excel or PDF library needed |

Some decisions worth a look:

- **Exact money.** The server calculates prices and profits as decimals and stores them as text, so no digits are lost ([calc.py](server/calc.py)).
- **The server keeps the rules**, whatever the screen does: a locked reason, a stop on the losing side, no trades in the future ([trades.py](server/trades.py)).
- **Unclear numbers are refused.** `6,050` can mean 6050 or 6.050, so the journal asks instead of guessing ([checks.py](server/checks.py)).
- **Passwords** are hashed with scrypt, and three wrong tries mean a 30-second wait ([auth.py](server/auth.py)).
- **Other websites cannot reach it.** Requests from another host or origin are refused, and a content security policy is set ([\_\_init\_\_.py](server/__init__.py)).
- **Two open tabs** never overwrite each other's settings ([settings.py](server/settings.py)).

### Where things are

| Part | What it does |
|---|---|
| `serve.py` | Starts the server. Options: `--open`, `--port`, `--data`, `--backup`, `--downloads`, `--phone` |
| `server/` | The API, one file for each subject |
| `web/pages/` | The screens, as small HTML templates |
| `web/js/` | `app.js` moves between pages and saves, `view.js` draws the templates, `stats.js` does the numbers |
| `web/css/` | Styles. `small.css` is for tablets and phones |
| `tests/` | Automatic tests |
| `demo/` | The live demo: the same screens as `web/`, with `server.js` answering in place of the Python server |

### The templates

- `{{name.part}}` shows a value, always as text.
- `<template if="name">` shows its content when the value is true, and `<template each="list" as="t">` repeats it.
- `<x-dd d="{{x}}">` is a shared part from `parts.html`.
- `@click="{{fn}}"` calls a function. `@change` works on every key press.

## Tests

```
python -m unittest discover tests
```

35 tests cover the profit calculation, the login, the trade rules, settings, exports and the silent copy. They use a temporary journal and never touch your own.

## Your data

- Your trades are in the `data` folder: `journal.db`, `charts` and `photos`. Git ignores this folder, so it is never uploaded with the code.
- While the journal runs, it keeps a copy in `C:\Users\<you>\Rule One backup`, made at the start and every hour, for the last 30 days. It is on the same laptop, so also copy it to a USB stick now and then.
- To restore it, stop the journal, copy the newest `journal <date>.db` into `data` as `journal.db`, and copy `charts` and `photos` too.
- The files are not encrypted. Use BitLocker or Device encryption in Windows for that.
- `--phone` also answers phones on the same Wi-Fi, without encryption. Use it only on a network you trust.

## Not included

Broker import, live prices and trade replay. Trades are typed in by hand.

## About

A personal project, made with AI-assisted development. It is a journal, not financial advice.

[MIT licence](LICENSE)
