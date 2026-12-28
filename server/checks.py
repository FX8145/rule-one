import re
from datetime import date
from decimal import Decimal, InvalidOperation

from .errors import Problem


def text(data, key, limit=5000):
    value = data.get(key, "")
    if value is None:
        return ""
    if not isinstance(value, str):
        raise Problem(f"'{key}' must be text.")
    value = value.replace("\x00", "").strip()
    if len(value) > limit:
        raise Problem(f"That text is too long. Keep it under {limit} letters.")
    return value


GROUPS = re.compile(r"[+-]?\d{1,3}(,\d{2,3})*,\d{3}(\.\d*)?", re.ASCII)


def number(value, name, *, positive=False, blank=None, money=False):
    raw = "".join(str(value if value is not None else "").split())
    if "," in raw:
        whole, dotted = raw.replace(",", ""), raw.replace(",", ".")
        sure = "." in raw or raw.count(",") > 1 or money
        if not GROUPS.fullmatch(raw):
            tip = f"like {dotted}" if raw.count(",") == 1 and "." not in raw else "with only one dot and no commas"
            raise Problem(f"Check the {name}. Write it {tip}.")
        if not sure:
            raise Problem(f"Check the {name}. {raw} can mean two numbers. Write {whole} or {dotted}.")
        raw = whole
    if raw == "" and blank is not None:
        return Decimal(blank)
    try:
        n = Decimal(raw)
    except InvalidOperation:
        raise Problem(f"Check the {name}. It must be a number.") from None
    if not n.is_finite() or abs(n) > Decimal("1e15") or n.as_tuple().exponent < -12:
        raise Problem(f"Check the {name}. It must be a normal number.")
    if positive and n <= 0:
        raise Problem(f"The {name} must be more than zero.")
    return n


def plain(n):
    return format(n, "f")


def day(value, name="date"):
    try:
        if not re.fullmatch(r"\d{4}-\d\d-\d\d", value or ""):
            raise ValueError
        return date.fromisoformat(value).isoformat()
    except (ValueError, TypeError):
        raise Problem(f"Check the {name}.") from None


def clock(value, name="time"):
    m = re.fullmatch(r"([01]?\d|2[0-3])[:.]?([0-5]\d)", str(value or "").strip())
    if not m:
        raise Problem(f"Check the {name}. Write it like 09:45.")
    return f"{int(m[1]):02d}:{m[2]}"


def one_to_five(value, name):
    if isinstance(value, bool) or value not in (1, 2, 3, 4, 5):
        raise Problem(f"Choose {name} from 1 to 5.")
    return value


def words(value, name, limit=60, length=200):
    if not isinstance(value, list) or len(value) > limit or not all(isinstance(x, str) for x in value):
        raise Problem(f"Check the {name}.")
    out = []
    for x in value:
        x = x.strip()
        if len(x) > length:
            raise Problem(f"Keep each of the {name} under {length} letters.")
        if x and x not in out:
            out.append(x)
    return out
