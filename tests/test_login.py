import sqlite3
import unittest
from contextlib import closing

from helpers import HEADERS, PASSWORD, JournalTest


class LoginTest(JournalTest):
    def setUp(self):
        super().setUp()
        self.sign_up()

    def test_log_out_and_in(self):
        self.call("POST", "/logout", {})
        self.call("GET", "/all", status=401)
        self.call("POST", "/login", {"username": "TESTER", "password": PASSWORD})
        self.assertEqual(self.call("GET", "/me")["user"], "tester")

    def test_three_wrong_tries_mean_a_wait(self):
        wrong = {"username": "tester", "password": "not this one"}
        self.call("POST", "/login", wrong, 401)
        self.call("POST", "/login", wrong, 401)
        self.assertEqual(self.call("POST", "/login", wrong, 429)["wait"], 30)
        self.call("POST", "/login", {"username": "tester", "password": PASSWORD}, 429)

    def test_the_recovery_code_works_once(self):
        new = {"username": "tester", "code": self.code, "password": "another password"}
        self.call("POST", "/forgot/reset", new)
        self.call("GET", "/all", status=401)
        self.call("POST", "/forgot/reset", new, 401)
        self.assertTrue(self.call("POST", "/login", {"username": "tester", "password": "another password"})["needCode"])

    def test_the_password_and_code_are_not_stored(self):
        with closing(sqlite3.connect(self.data / "journal.db")) as con:
            row = " ".join(map(str, con.execute("SELECT * FROM users").fetchone()))
        self.assertNotIn(PASSWORD, row)
        self.assertNotIn(self.code, row)
        self.assertNotIn(self.code.replace("-", ""), row)

    def test_a_short_password_is_refused(self):
        self.call("POST", "/signup", {"username": "second", "password": "short"}, 400)


class OtherSitesTest(JournalTest):
    def test_requests_from_other_sites_are_refused(self):
        body = {"username": "tester", "password": PASSWORD}
        self.assertEqual(self.web.post("/api/signup", json=body).status_code, 403)
        self.assertEqual(self.web.post("/api/signup", json=body, headers=HEADERS | {"Origin": "http://example.com"}).status_code, 403)
        self.assertEqual(self.web.get("/", headers={"Host": "example.com"}).status_code, 403)

    def test_only_the_web_folder_can_be_read(self):
        for path in ("/../serve.py", "/..%2fserve.py", "/../data/journal.db", "/data/journal.db"):
            with self.subTest(path):
                self.assertEqual(self.web.get(path).status_code, 404)


if __name__ == "__main__":
    unittest.main()
