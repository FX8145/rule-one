from decimal import ROUND_HALF_UP, Decimal

CENT = Decimal("0.01")
MARKETS = ("Shares", "Futures", "Forex", "Options", "Crypto")
CURRENCIES = {"US dollar": "USD", "Euro": "EUR", "Indian rupee": "INR", "British pound": "GBP"}
SIGNS = {"US dollar": "$", "Euro": "€", "Indian rupee": "₹", "British pound": "£"}
LOTS = {"XAU": Decimal(100), "XAG": Decimal(5000)}


def money(n):
    return n.quantize(CENT, ROUND_HALF_UP)


def multiplier(market, symbol, unit_value):
    if market in ("Futures", "Options"):
        return unit_value
    if market == "Forex":
        return LOTS.get(symbol[:3], Decimal(100000)) * unit_value
    return Decimal(1)


def needs_rate(market, symbol, currency):
    pair = "".join(c for c in symbol if c.isalpha())
    return market == "Forex" and len(pair) >= 6 and pair[3:6] != CURRENCIES[currency]


def exact_profit(side, qty, entry, exit_price, mult, fees):
    direction = 1 if side == "Buy" else -1
    return (exit_price - entry) * direction * qty * mult - fees


def net_profit(*trade):
    return money(exact_profit(*trade))


def risk(qty, entry, stop, mult):
    return abs(entry - stop) * qty * mult


def r_multiple(profit, risk_money):
    return float(profit / risk_money) if risk_money else 0.0
