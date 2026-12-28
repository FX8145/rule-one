import io
import struct
import zlib
from pathlib import Path

from PIL import Image, ImageOps

from .wintext import HINTS, JOINERS, WindowsText, face_for

WIDTH, HEIGHT = 595.28, 841.89
FONTS = Path("C:/Windows/Fonts")


class Font:

    def __init__(self, path):
        self.raw = raw = path.read_bytes()
        count = struct.unpack(">H", raw[4:6])[0]
        self.tables = {}
        for i in range(count):
            tag, _, start, size = struct.unpack(">4sIII", raw[12 + i * 16:28 + i * 16])
            self.tables[tag.decode()] = raw[start:start + size]
        head, hhea = self.tables["head"], self.tables["hhea"]
        self.em = struct.unpack(">H", head[18:20])[0]
        self.box = struct.unpack(">4h", head[36:44])
        self.up, self.down = struct.unpack(">2h", hhea[4:8])
        self.glyphs = struct.unpack(">H", self.tables["maxp"][4:6])[0]
        n = struct.unpack(">H", hhea[34:36])[0]
        long = struct.unpack(f">{n * 2}H", self.tables["hmtx"][:n * 4])[::2]
        self.widths = long + (long[-1],) * (self.glyphs - n)
        wide = struct.unpack(">h", head[50:52])[0]
        size = self.glyphs + 1
        loca = self.tables["loca"]
        self.loca = struct.unpack(f">{size}I", loca[:size * 4]) if wide else \
            [x * 2 for x in struct.unpack(f">{size}H", loca[:size * 2])]
        self.map = self.read_map()
        self.used = {0: 0}

    def read_map(self):
        t = self.tables["cmap"]
        for i in range(struct.unpack(">H", t[2:4])[0]):
            platform, _, at = struct.unpack(">HHI", t[4 + i * 8:12 + i * 8])
            if platform in (0, 3) and struct.unpack(">H", t[at:at + 2])[0] == 4:
                break
        else:
            raise ValueError("This font has no usable letter table.")
        n = struct.unpack(">H", t[at + 6:at + 8])[0] // 2
        def part(k, sign="H", extra=0):
            start = at + 14 + k * n * 2 + extra
            return struct.unpack(f">{n}{sign}", t[start:start + n * 2])
        ends, starts, deltas, offsets = part(0), part(1, extra=2), part(2, "h", 2), part(3, extra=2)
        base, out = at + 16 + 3 * n * 2, {}
        for k in range(n):
            for c in range(starts[k], ends[k] + 1):
                if c == 0xFFFF:
                    continue
                if offsets[k]:
                    p = base + k * 2 + offsets[k] + (c - starts[k]) * 2
                    g = struct.unpack(">H", t[p:p + 2])[0]
                    g = (g + deltas[k]) & 0xFFFF if g else 0
                else:
                    g = (c + deltas[k]) & 0xFFFF
                if g:
                    out[c] = g
        return out

    def width(self, text, size):
        return sum(self.widths[self.map.get(ord(c), 0)] for c in text) * size / self.em

    def encode(self, text):
        out = []
        for c in text:
            g = self.map.get(ord(c), 0)
            self.used.setdefault(g, ord(c))
            out.append(f"{g:04x}")
        return "".join(out)

    def subset(self):
        glyf, keep, todo = self.tables["glyf"], set(), list(self.used)
        while todo:
            g = todo.pop()
            if g in keep:
                continue
            keep.add(g)
            shape = glyf[self.loca[g]:self.loca[g + 1]]
            if len(shape) > 10 and struct.unpack(">h", shape[:2])[0] < 0:
                at = 10
                while True:
                    flags, part = struct.unpack(">HH", shape[at:at + 4])
                    todo.append(part)
                    at += 4 + (4 if flags & 1 else 2) + (2 if flags & 8 else 4 if flags & 64 else 8 if flags & 128 else 0)
                    if not flags & 32:
                        break
        body, places = bytearray(), []
        for g in range(self.glyphs):
            places.append(len(body))
            if g in keep:
                body += glyf[self.loca[g]:self.loca[g + 1]]
                body += b"\0" * (-len(body) % 4)
        places.append(len(body))
        head = bytearray(self.tables["head"])
        head[50:52] = b"\0\1"
        new = {k: self.tables[k] for k in ("cvt ", "fpgm", "hhea", "hmtx", "maxp", "prep") if k in self.tables}
        new |= {"glyf": bytes(body), "head": bytes(head), "loca": struct.pack(f">{len(places)}I", *places)}
        n, power = len(new), 1
        while power * 2 <= n:
            power *= 2
        out = bytearray(struct.pack(">IHHHH", 0x10000, n, power * 16, power.bit_length() - 1, (n - power) * 16))
        at, data = 12 + n * 16, bytearray()
        for tag in sorted(new):
            block = new[tag] + b"\0" * (-len(new[tag]) % 4)
            check = sum(struct.unpack(f">{len(block) // 4}I", block)) & 0xFFFFFFFF
            out += struct.pack(">4sIII", tag.encode(), check, at + len(data), len(new[tag]))
            data += block
        return bytes(out + data)


class Pdf:
    def __init__(self):
        self.fonts = {"F1": Font(FONTS / "segoeui.ttf"), "F2": Font(FONTS / "segoeuib.ttf")}
        self.pages, self.images = [], []
        self.masks = {}
        self.windows = WindowsText()
        self.page()

    def page(self):
        self.pages.append([])

    def draw(self, code, page=None):
        self.pages[-1 if page is None else page].append(code)

    def text(self, x, y, text, size=10, bold=False, color="181817", right=False, page=None):
        name = "F2" if bold else "F1"
        if right:
            x -= self.width(text, size, bold)
        for face, part in self.runs(text):
            if face:
                self.draw_letters(x, y, part, face, size, bold, color, page)
            else:
                code = self.fonts[name].encode(part)
                self.draw(f"BT {rgb(color)} rg /{name} {size} Tf {x:.2f} {HEIGHT - y:.2f} Td <{code}> Tj ET", page)
            x += self.run_width(face, part, size, bold)

    def runs(self, text):
        text = "".join(c for c in text if ord(c) not in HINTS)
        faces = [face_for(c, ord(c) in self.fonts["F1"].map) for c in text]
        if not any(faces):
            return [(None, text)] if text else []
        for i, c in enumerate(text):
            if ord(c) in JOINERS:
                faces[i] = faces[i - 1] if i else None
            elif faces[i] is None and not c.isalnum():
                after = next((f for f, d in zip(faces[i:], text[i:]) if f or d.isalnum()), None)
                before = faces[i - 1] if i else None
                faces[i] = before if before and before == after else None
        out = []
        for face, c in zip(faces, text):
            if out and out[-1][0] == face:
                out[-1][1] += c
            else:
                out.append([face, c])
        return [tuple(r) for r in out]

    def run_width(self, face, part, size, bold):
        if face:
            return self.windows.size(part, face, bold)[0] * size / self.windows.EM
        return self.fonts["F2" if bold else "F1"].width(part, size)

    def width(self, text, size=10, bold=False):
        return sum(self.run_width(face, part, size, bold) for face, part in self.runs(text))

    def draw_letters(self, x, y, part, face, size, bold, color, page):
        im, left, base = self.windows.draw(part, face, bold)
        if im is None:
            return
        k = size / self.windows.EM
        self.masks[len(self.images)] = (im.width, im.height, zlib.compress(ImageOps.invert(im).tobytes()))
        self.images.append((1, 1, zlib.compress(bytes.fromhex(color)), "FlateDecode"))
        self.draw(f"q {im.width * k:.2f} 0 0 {im.height * k:.2f} {x - left * k:.2f} "
                  f"{HEIGHT - y - (im.height - base) * k:.2f} cm /I{len(self.images)} Do Q", page)

    def box(self, x, y, w, h, color):
        self.draw(f"{rgb(color)} rg {x:.2f} {HEIGHT - y - h:.2f} {w:.2f} {h:.2f} re f")

    def line(self, x1, y, x2, color="c9c9c5", thick=0.75):
        self.box(x1, y - thick / 2, x2 - x1, thick, color)

    def picture(self, path, x, y, w, h):
        with Image.open(path) as im:
            im = ImageOps.exif_transpose(im)
            if im.mode in ("RGBA", "LA", "P"):
                im = im.convert("RGBA")
                paper = Image.new("RGBA", im.size, "white")
                im = Image.alpha_composite(paper, im)
            im = im.convert("RGB")
            im.thumbnail((1100, 1100))
            out = io.BytesIO()
            im.save(out, "JPEG", quality=85)
        scale = min(w / im.width, h / im.height)
        pw, ph = im.width * scale, im.height * scale
        self.images.append((im.width, im.height, out.getvalue(), "DCTDecode"))
        self.draw(f"q {pw:.2f} 0 0 {ph:.2f} {x + (w - pw) / 2:.2f} {HEIGHT - y - (h + ph) / 2:.2f} cm "
                  f"/I{len(self.images)} Do Q")

    def wrap(self, text, width, size=10, bold=False):
        lines = []
        for para in text.replace("\r", "").split("\n"):
            line = ""
            for word in para.replace("\t", " ").split(" "):
                while self.width(word, size, bold) > width:
                    n = len(word)
                    while n > 1 and self.width(word[:n], size, bold) > width:
                        n -= 1
                    if line:
                        lines.append(line)
                        line = ""
                    lines.append(word[:n])
                    word = word[n:]
                if line and self.width(line + " " + word, size, bold) > width:
                    lines.append(line)
                    line = word
                else:
                    line = f"{line} {word}" if line else word
            lines.append(line)
        return lines

    def save(self, path, title):
        objects = []

        def add(body, stream=None):
            if stream is not None:
                body = body.replace("<<", f"<< /Length {len(stream)}", 1).encode() + b"\nstream\n" + stream + b"\nendstream"
            objects.append(body if isinstance(body, bytes) else body.encode())
            return len(objects)

        add("<< /Type /Catalog /Pages 2 0 R >>")
        add("")
        fonts = {name: self.add_font(add, f, name) for name, f in self.fonts.items()}
        images = []
        for i, (w, h, data, kind) in enumerate(self.images):
            mask = ""
            if i in self.masks:
                mw, mh, dots = self.masks[i]
                mask = f"/SMask {len(objects) + 1} 0 R "
                add(f"<< /Type /XObject /Subtype /Image /Width {mw} /Height {mh} /ColorSpace /DeviceGray "
                    "/BitsPerComponent 8 /Filter /FlateDecode >>", dots)
            images.append(add(f"<< /Type /XObject /Subtype /Image /Width {w} /Height {h} /ColorSpace /DeviceRGB {mask}"
                              f"/BitsPerComponent 8 /Filter /{kind} >>", data))
        shared = add("<< /Font << " + " ".join(f"/{k} {v} 0 R" for k, v in fonts.items()) + " >> /XObject << "
                     + " ".join(f"/I{i} {n} 0 R" for i, n in enumerate(images, 1)) + " >> >>")
        kids = []
        for p in self.pages:
            content = add("<< /Filter /FlateDecode >>", zlib.compress("\n".join(p).encode()))
            kids.append(add(f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {WIDTH} {HEIGHT}] /Resources {shared} 0 R "
                            f"/Contents {content} 0 R >>"))
        objects[1] = f"<< /Type /Pages /Count {len(kids)} /Kids [{' '.join(f'{k} 0 R' for k in kids)}] >>".encode()
        info = add(f"<< /Title <feff{title.encode('utf-16-be').hex()}> >>")

        out, places = bytearray(b"%PDF-1.7\n%\xe2\xe3\xcf\xd3\n"), []
        for i, body in enumerate(objects, 1):
            places.append(len(out))
            out += f"{i} 0 obj\n".encode() + body + b"\nendobj\n"
        start = len(out)
        out += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode()
        out += "".join(f"{p:010d} 00000 n \n" for p in places).encode()
        out += (f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R /Info {info} 0 R >>\n"
                f"startxref\n{start}\n%%EOF\n").encode()
        with open(path, "xb") as f:
            f.write(out)

    def add_font(self, add, font, name):
        k = 1000 / font.em
        data = font.subset()
        file = add(f"<< /Length1 {len(data)} /Filter /FlateDecode >>", zlib.compress(data))
        base = "TJRNAL+SegoeUI" + ("-Bold" if name == "F2" else "")
        info = add(f"<< /Type /FontDescriptor /FontName /{base} /Flags 4 /FontBBox [{' '.join(str(round(b * k)) for b in font.box)}] "
                   f"/ItalicAngle 0 /Ascent {round(font.up * k)} /Descent {round(font.down * k)} /CapHeight 700 /StemV 80 "
                   f"/FontFile2 {file} 0 R >>")
        widths = " ".join(f"{g} [{round(font.widths[g] * k)}]" for g in sorted(font.used))
        letters = add(f"<< /Type /Font /Subtype /CIDFontType2 /BaseFont /{base} /CIDSystemInfo << /Registry (Adobe) "
                      f"/Ordering (Identity) /Supplement 0 >> /FontDescriptor {info} 0 R /CIDToGIDMap /Identity /W [{widths}] >>")
        pairs = [(g, c) for g, c in sorted(font.used.items()) if g]
        blocks = "".join(f"{len(b)} beginbfchar\n" + "".join(f"<{g:04x}> <{chr(c).encode('utf-16-be').hex()}>\n" for g, c in b)
                         + "endbfchar\n" for b in (pairs[i:i + 100] for i in range(0, len(pairs), 100)))
        cmap = add("<< >>", ("/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /J def /CMapType 2 def\n"
                             "1 begincodespacerange <0000> <ffff> endcodespacerange\n" + blocks
                             + "endcmap CMapName currentdict /CMap defineresource pop end end").encode())
        return add(f"<< /Type /Font /Subtype /Type0 /BaseFont /{base} /Encoding /Identity-H "
                   f"/DescendantFonts [{letters} 0 R] /ToUnicode {cmap} 0 R >>")


def rgb(color):
    return " ".join(f"{int(color[i:i + 2], 16) / 255:.3f}" for i in (0, 2, 4))
