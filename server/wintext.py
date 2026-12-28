import ctypes
from ctypes import wintypes as w

from PIL import Image

FACES = [
    (0x0590, 0x08FF, "Segoe UI"),
    (0x0900, 0x0DFF, "Nirmala UI"),
    (0x0E00, 0x0EFF, "Leelawadee UI"),
    (0x1100, 0x11FF, "Malgun Gothic"), (0x3130, 0x318F, "Malgun Gothic"), (0xAC00, 0xD7FF, "Malgun Gothic"),
    (0x1780, 0x17FF, "Leelawadee UI"),
    (0x2600, 0x27BF, "Segoe UI Emoji"), (0x2B00, 0x2BFF, "Segoe UI Emoji"),
    (0x2E80, 0x9FFF, "Microsoft YaHei UI"), (0xF900, 0xFAFF, "Microsoft YaHei UI"), (0xFF00, 0xFFEF, "Microsoft YaHei UI"),
    (0x1F000, 0x1FAFF, "Segoe UI Emoji"), (0x20000, 0x3FFFF, "Microsoft YaHei UI"),
]
JOINERS = {0x200C, 0x200D}
HINTS = {0xFE0E, 0xFE0F}


def face_for(char, in_pdf_font):
    c = ord(char)
    if c in JOINERS:
        return None
    if c < 0x0590 or (in_pdf_font and not 0x0590 <= c <= 0x08FF):
        return None
    return next((face for first, last, face in FACES if first <= c <= last), "Segoe UI Symbol")


class Bitmap(ctypes.Structure):
    _fields_ = [("size", w.DWORD), ("width", w.LONG), ("height", w.LONG), ("planes", w.WORD), ("bits", w.WORD),
                ("compression", w.DWORD), ("image", w.DWORD), ("x", w.LONG), ("y", w.LONG), ("used", w.DWORD),
                ("important", w.DWORD), ("colors", w.DWORD * 3)]


class Metrics(ctypes.Structure):
    _fields_ = [(n, w.LONG) for n in ("height", "ascent", "descent", "a", "b", "c", "d", "e", "f", "g", "h")] + \
               [(n, w.WCHAR) for n in "ijkl"] + [(n, w.BYTE) for n in "mnopq"]


gdi = ctypes.WinDLL("gdi32")
for name, result, args in (
        ("CreateCompatibleDC", w.HDC, [w.HDC]), ("DeleteDC", w.BOOL, [w.HDC]), ("DeleteObject", w.BOOL, [w.HGDIOBJ]),
        ("SelectObject", w.HGDIOBJ, [w.HDC, w.HGDIOBJ]), ("GdiFlush", w.BOOL, []),
        ("CreateFontW", w.HFONT, [ctypes.c_int] * 5 + [w.DWORD] * 8 + [w.LPCWSTR]),
        ("GetTextExtentPoint32W", w.BOOL, [w.HDC, w.LPCWSTR, ctypes.c_int, ctypes.POINTER(w.SIZE)]),
        ("GetTextMetricsW", w.BOOL, [w.HDC, ctypes.POINTER(Metrics)]),
        ("ExtTextOutW", w.BOOL, [w.HDC, ctypes.c_int, ctypes.c_int, w.UINT, w.LPVOID, w.LPCWSTR, w.UINT, w.LPVOID]),
        ("CreateDIBSection", w.HBITMAP, [w.HDC, ctypes.POINTER(Bitmap), w.UINT, ctypes.POINTER(w.LPVOID), w.HANDLE, w.DWORD])):
    f = getattr(gdi, name)
    f.restype, f.argtypes = result, args


def units(text):
    return len(text.encode("utf-16-le", "surrogatepass")) // 2


class WindowsText:
    EM = 72

    def __init__(self):
        self.dc, self.fonts, self.sizes = gdi.CreateCompatibleDC(None), {}, {}
        self.plain = None

    def use(self, face, bold):
        key = (face, bold)
        if key not in self.fonts:
            self.fonts[key] = gdi.CreateFontW(-self.EM, 0, 0, 0, 700 if bold else 400, 0, 0, 0, 1, 0, 0, 4, 0, face)
        old = gdi.SelectObject(self.dc, self.fonts[key])
        self.plain = self.plain or old

    def size(self, text, face, bold):
        key = (text, face, bold)
        if key not in self.sizes:
            self.use(face, bold)
            box, m = w.SIZE(), Metrics()
            gdi.GetTextExtentPoint32W(self.dc, text, units(text), ctypes.byref(box))
            gdi.GetTextMetricsW(self.dc, ctypes.byref(m))
            self.sizes[key] = (box.cx, m.height, m.ascent)
        return self.sizes[key]

    def draw(self, text, face, bold):
        width, height, ascent = self.size(text, face, bold)
        pad = self.EM // 4
        wide, high = width + 2 * pad, height + 2 * pad
        if width <= 0 or wide * high > 60_000_000:
            return None, 0, 0
        info = Bitmap(size=40, width=wide, height=-high, planes=1, bits=32)
        dots = w.LPVOID()
        sheet = gdi.CreateDIBSection(self.dc, ctypes.byref(info), 0, ctypes.byref(dots), None, 0)
        if not sheet:
            return None, 0, 0
        old = gdi.SelectObject(self.dc, sheet)
        try:
            ctypes.memset(dots, 0xFF, wide * high * 4)
            self.use(face, bold)
            gdi.ExtTextOutW(self.dc, pad, pad, 0, None, text, units(text), None)
            gdi.GdiFlush()
            im = Image.frombytes("RGB", (wide, high), ctypes.string_at(dots, wide * high * 4), "raw", "BGRX").convert("L")
        finally:
            gdi.SelectObject(self.dc, old)
            gdi.DeleteObject(sheet)
        return im, pad, pad + ascent

    def __del__(self):
        if self.plain:
            gdi.SelectObject(self.dc, self.plain)
        for font in self.fonts.values():
            gdi.DeleteObject(font)
        gdi.DeleteDC(self.dc)
