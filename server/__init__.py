import mimetypes
import threading
import time
from pathlib import Path
from urllib.parse import urlsplit

from flask import Flask, jsonify, request, send_from_directory
from werkzeug.exceptions import HTTPException

from . import accounts, auth, db, exports, journal, settings, trades
from .errors import Problem

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
LOCAL = {"127.0.0.1", "localhost"}
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/css", ".css")
MAX_UPLOAD = 60 * 1024 * 1024

CSP = (
    "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; "
    "object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
)


def create_app(data_dir=None, downloads=None, cookie="journal_session", phone=None):
    app = Flask(__name__, static_folder=None)
    data = Path(data_dir).resolve() if data_dir else ROOT / "data"
    app.config.update(COOKIE=cookie, DATA=data, CHARTS=data / "charts", SMALL=data / "charts-small", DOWNLOADS=downloads, MAX_CONTENT_LENGTH=MAX_UPLOAD)
    for folder in ("CHARTS", "SMALL"):
        app.config[folder].mkdir(parents=True, exist_ok=True)
    app.config.update(PHONE=phone, PAGE=threading.Event(), PAGE_AT=0)
    app.json.sort_keys = False
    db.init(app)
    with app.app_context():
        trades.purge_deleted()
        trades.organise_charts()

    @app.before_request
    def only_this_laptop():
        if urlsplit("//" + request.host).hostname not in LOCAL | {phone}:
            raise Problem("Open the journal at http://127.0.0.1.", 403)
        if request.method not in ("GET", "HEAD"):
            origin = request.headers.get("Origin")
            if origin and urlsplit(origin).netloc != request.host:
                raise Problem("That request came from another site.", 403)
            if request.headers.get("X-Journal") != "1":
                raise Problem("That request did not come from the journal.", 403)

    @app.after_request
    def headers(res):
        res.headers["Content-Security-Policy"] = CSP
        res.headers["X-Content-Type-Options"] = "nosniff"
        res.headers["Referrer-Policy"] = "no-referrer"
        res.headers.setdefault("Cache-Control", "no-store" if request.path.startswith("/api/") else "no-cache")
        return res

    @app.errorhandler(Problem)
    def problem(e):
        return jsonify(error=e.message, **e.extra), e.status

    @app.errorhandler(HTTPException)
    def http_error(e):
        if e.code == 404 and not request.path.startswith("/api/") and "text/html" in request.headers.get("Accept", ""):
            return send_from_directory(WEB, "404.html"), 404
        text = "That file is too big. Use a picture under 20 MB." if e.code == 413 else e.description
        return jsonify(error=text), e.code

    @app.errorhandler(Exception)
    def crash(e):
        app.logger.exception("Unexpected error")
        return jsonify(error="Something went wrong in the journal. Nothing was changed."), 500

    for part in (auth, trades, journal, settings, accounts, exports):
        app.register_blueprint(part.bp, url_prefix="/api")

    @app.get("/api/ping")
    def ping():
        if "page" in request.args:
            app.config["PAGE_AT"] = time.time()
            app.config["PAGE"].set()
        return jsonify(app="trading-journal", phone=phone, page=time.time() - app.config["PAGE_AT"] < 5)

    @app.get("/")
    def index():
        return send_from_directory(WEB, "index.html")

    @app.get("/<path:name>")
    def files(name):
        return send_from_directory(WEB, name)

    return app
