import io
import json
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path

from PIL import Image

from server import create_app

HEADERS = {"X-Journal": "1"}
PASSWORD = "only for tests"
YESTERDAY = (date.today() - timedelta(days=1)).isoformat()
TOMORROW = (date.today() + timedelta(days=1)).isoformat()


def picture():
    out = io.BytesIO()
    Image.new("RGB", (320, 180), "#336699").save(out, "PNG")
    return out.getvalue()


class JournalTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        self.data = self.folder / "data"
        self.downloads = self.folder / "downloads"
        self.app = create_app(self.data, self.downloads)
        self.web = self.app.test_client()

    def call(self, method, path, body=None, status=200, web=None):
        res = (web or self.web).open("/api" + path, method=method, json=body, headers=HEADERS)
        self.assertEqual(res.status_code, status, res.get_data(as_text=True))
        return res.get_json()

    def send(self, method, path, body, pictures=(), status=200):
        data = {"data": json.dumps(body)}
        for kind in pictures:
            data[kind] = (io.BytesIO(picture()), kind + ".png")
        res = self.web.open("/api" + path, method=method, data=data, headers=HEADERS)
        self.assertEqual(res.status_code, status, res.get_data(as_text=True))
        return res.get_json()

    def sign_up(self, name="tester"):
        got = self.call("POST", "/signup", {"username": name, "password": PASSWORD, "hint": "a hint"})
        self.code = got["code"]
        self.call("POST", "/code/saved", {"code": self.code})
        self.account = self.call("GET", "/all")["settings"]["accounts"][0]["id"]

    def trade(self, **changes):
        return {
            "symbol": "abc", "side": "Buy", "qty": "100", "entry": "50", "stop": "49", "target": "52",
            "account": self.account, "timeframe": "5 minutes", "setup": "Breakout", "date": YESTERDAY, "time": "09:45",
            "rules": [{"t": "Stop under the base", "ok": True}], "why": "It broke the range with volume.",
            "confidence": 4, "tags": ["Breakout"], "closed": True, "result": "target", "fees": "2.50",
            "exitDate": YESTERDAY, "exitTime": "10:30", "emotion": 3, "mistakes": [],
        } | changes

    def add(self, status=200, pictures=("before",), **changes):
        return self.send("POST", "/trades", self.trade(**changes), pictures, status)
