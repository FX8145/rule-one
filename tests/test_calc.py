import unittest
from decimal import Decimal as D

from server import calc, checks
from server.errors import Problem


class ProfitTest(unittest.TestCase):
    def test_buy_and_sell(self):
        self.assertEqual(calc.net_profit("Buy", D(100), D(50), D(52), D(1), D("2.50")), D("197.50"))
        self.assertEqual(calc.net_profit("Sell", D(100), D(50), D(52), D(1), D("2.50")), D("-202.50"))

    def test_futures_use_the_value_of_one_point(self):
        self.assertEqual(calc.multiplier("Futures", "MNQ", D(2)), D(2))
        self.assertEqual(calc.net_profit("Buy", D(3), D(20000), D(20010), D(2), D(0)), D("60.00"))

    def test_forex_lots(self):
        self.assertEqual(calc.multiplier("Forex", "EURUSD", D(1)), D(100000))
        self.assertEqual(calc.multiplier("Forex", "XAUUSD", D(1)), D(100))

    def test_no_digits_are_lost(self):
        self.assertEqual(calc.exact_profit("Buy", D(3), D("0.1"), D("0.3"), D(1), D(0)), D("0.6"))

    def test_r_compares_the_result_with_the_risk(self):
        risk = calc.risk(D(100), D(50), D(49), D(1))
        self.assertEqual(risk, D(100))
        self.assertEqual(calc.r_multiple(D(200), risk), 2.0)
        self.assertEqual(calc.r_multiple(D(-100), risk), -1.0)
        self.assertEqual(calc.r_multiple(D(5), D(0)), 0.0)


class NumberTest(unittest.TestCase):
    def test_accepts_clear_numbers(self):
        for raw, wanted in (("6050.25", "6050.25"), ("6,050.00", "6050.00"), (" 1 000 ", "1000"), ("-3.5", "-3.5")):
            self.assertEqual(checks.number(raw, "price"), D(wanted))

    def test_refuses_numbers_with_two_meanings(self):
        for raw in ("6,050", "1,0850", "12abc", "", "NaN", "Infinity"):
            with self.subTest(raw), self.assertRaises(Problem):
                checks.number(raw, "price")

    def test_a_price_must_be_above_zero(self):
        with self.assertRaises(Problem):
            checks.number("0", "price", positive=True)


if __name__ == "__main__":
    unittest.main()
