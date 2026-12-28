import sqlite3
import unittest
import zipfile
from contextlib import closing

from helpers import YESTERDAY, JournalTest
from server import backup


class SettingsTest(JournalTest):
    def setUp(self):
        super().setUp()
        self.sign_up()

    def settings(self):
        return self.call("GET", "/all")["settings"]

    def test_an_old_tab_does_not_overwrite_newer_settings(self):
        self.call("PATCH", "/settings", {"change": {"market": "Futures"}, "was": {"market": "Shares"}})
        self.call("PATCH", "/settings", {"change": {"market": "Crypto"}, "was": {"market": "Shares"}}, 409)
        self.assertEqual(self.settings()["market"], "Futures")

    def test_renaming_a_setup_keeps_its_trades(self):
        self.add()
        self.call("POST", "/setups/rename", {"account": self.account, "from": "Breakout", "to": "Range break"})
        self.assertEqual(self.call("GET", "/all")["trades"][0]["setup"], "Range break")

    def test_deleting_an_account_moves_its_trades(self):
        self.add()
        self.call("DELETE", f"/accounts/{self.account}", status=400)
        new = self.call("POST", "/accounts", {"name": "Second"})["id"]
        self.call("DELETE", f"/accounts/{self.account}", status=400)
        self.call("DELETE", f"/accounts/{self.account}?to={new}")
        self.assertEqual(self.call("GET", "/all")["trades"][0]["acc"], new)


class DaysTest(JournalTest):
    def setUp(self):
        super().setUp()
        self.sign_up()

    def test_only_the_changed_part_of_a_day_is_saved(self):
        self.call("PATCH", f"/days/{YESTERDAY}", {"bias": "Bullish", "well": "Waited"})
        self.call("PATCH", f"/days/{YESTERDAY}", {"next": "Size down"})
        day = self.call("GET", "/all")["days"][YESTERDAY]
        self.assertEqual((day["bias"], day["well"], day["next"]), ("Bullish", "Waited", "Size down"))

    def test_a_week_starts_on_monday(self):
        self.call("PATCH", "/weeks/2026-12-21", {"rule": "One setup only"})
        self.call("PATCH", "/weeks/2026-12-22", {"rule": "One setup only"}, 400)


class FilesTest(JournalTest):
    def setUp(self):
        super().setUp()
        self.sign_up()
        self.id = self.add()["id"]

    def test_export_to_excel_and_pdf(self):
        got = self.call("POST", "/export", {
            "kind": "trades", "ids": [self.id], "name": "My trades", "files": {"xl": True, "pdf": True},
            "cols": {"Reason": True, "Fees": True, "Charts": True}})
        self.assertEqual((got["count"], got["net"]), (1, 197.5))
        self.assertTrue(zipfile.is_zipfile(self.downloads / "My trades.xlsx"))
        self.assertTrue((self.downloads / "My trades.pdf").read_bytes().startswith(b"%PDF"))

    def test_the_silent_copy_has_the_trades_and_charts(self):
        folder = self.folder / "copy"
        self.assertTrue(backup.save(self.data, folder))
        [file] = folder.glob("journal *.db")
        with closing(sqlite3.connect(file)) as con:
            self.assertEqual(con.execute("SELECT symbol FROM trades").fetchall(), [("ABC",)])
        self.assertEqual(len(list((folder / "charts").rglob("*.png"))), 1)


if __name__ == "__main__":
    unittest.main()
