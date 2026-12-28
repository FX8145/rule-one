import io
import json
import unittest

from helpers import HEADERS, TOMORROW, JournalTest


class TradeTest(JournalTest):
    def setUp(self):
        super().setUp()
        self.sign_up()

    def trades(self):
        return self.call("GET", "/all")["trades"]

    def charts(self):
        return [p for p in (self.data / "charts").rglob("*") if p.is_file()]

    def test_profit_and_r_after_fees(self):
        t = self.add()
        self.assertEqual((t["sym"], t["net"], t["risk"]), ("ABC", 197.5, 100.0))
        self.assertAlmostEqual(t["r"], 1.975)

    def test_a_stop_loss_on_a_sell(self):
        t = self.add(side="Sell", stop="51", target="48", result="stop")
        self.assertEqual(t["net"], -102.5)

    def test_a_reason_and_a_chart_are_needed(self):
        self.add(400, why="")
        self.add(400, pictures=())
        self.assertEqual(self.trades(), [])
        self.assertEqual(self.charts(), [])

    def test_the_stop_and_target_must_be_on_the_right_side(self):
        self.add(400, stop="51")
        self.add(400, target="49.5")
        self.add(400, side="Sell")

    def test_times_must_make_sense(self):
        self.add(400, date=TOMORROW, exitDate=TOMORROW)
        self.add(400, exitTime="09:00")

    def test_a_typed_amount_must_match_the_closing_price(self):
        self.add(400, result="amount", amount="150", exit="49.5")
        self.assertEqual(self.add(result="amount", amount="-50", exit="49.5")["net"], -50.0)

    def test_break_even_must_be_small(self):
        self.add(400, result="breakeven", amount="60")
        self.assertEqual(self.add(result="breakeven", amount="-5")["net"], -5.0)

    def test_the_reason_of_a_closed_trade_is_locked(self):
        t = self.add()
        changed = self.send("PUT", f"/trades/{t['id']}", self.trade(why="A better story", confidence=1, tags=["News"], qty="50"))
        self.assertEqual((changed["why"], changed["conf"], changed["tags"]), (t["why"], 4, ["Breakout"]))
        self.assertEqual(changed["net"], 97.5)

    def test_an_open_trade_can_be_closed_and_reopened(self):
        t = self.add(closed=False)
        self.assertEqual(t["status"], "open")
        closed = self.send("POST", f"/trades/{t['id']}/close", self.trade(result="target"), ("after",))
        self.assertEqual((closed["status"], sorted(closed["charts"])), ("closed", ["after", "before"]))
        again = self.call("POST", f"/trades/{t['id']}/reopen", {})
        self.assertEqual((again["status"], list(again["charts"])), ("open", ["before"]))

    def test_a_deleted_trade_can_come_back(self):
        t = self.add()
        self.call("DELETE", f"/trades/{t['id']}")
        self.assertEqual(self.trades(), [])
        self.assertEqual(self.call("POST", f"/trades/{t['id']}/restore", {})["why"], t["why"])

    def test_charts_are_saved_by_date(self):
        t = self.add()
        [path] = self.charts()
        year, month, day = t["inDate"].split("-")
        parts = path.relative_to(self.data / "charts").parts
        self.assertEqual((parts[0], parts[1][:2], parts[2][:2]), (year, month, day))
        self.assertEqual(parts[3], "09.45 ABC Buy, before entry.png")

    def test_a_file_that_is_not_a_picture_is_refused(self):
        res = self.web.post("/api/trades", headers=HEADERS,
                            data={"data": json.dumps(self.trade()), "before": (io.BytesIO(b"not a picture"), "chart.png")})
        self.assertEqual(res.status_code, 400)
        self.assertEqual(self.trades(), [])

    def test_another_user_cannot_see_the_trade(self):
        t = self.add()
        self.call("POST", "/logout", {})
        self.sign_up("second")
        self.assertEqual(self.trades(), [])
        self.call("DELETE", f"/trades/{t['id']}", status=404)
        self.call("GET", f"/charts/{t['charts']['before']}", status=404)


if __name__ == "__main__":
    unittest.main()
