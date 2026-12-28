import io

from PIL import Image, ImageOps

from .errors import Problem

try:
    import pillow_heif
    pillow_heif.register_heif_opener()
except ImportError:
    pass

SIDE = 512
MAX_UPLOAD = 1024 ** 3
SKIP = {"EPS", "WMF", "MPEG", "HDF5", "GRIB", "BUFR"}


def square(stream):
    try:
        Image.init()
        with Image.open(stream, formats=[f for f in Image.OPEN if f not in SKIP]) as im:
            im.draft("RGB", (SIDE * 2, SIDE * 2))
            im = ImageOps.exif_transpose(im)
            if im.mode.startswith("I;16"):
                im = im.convert("I").point(lambda v: v * (1 / 256)).convert("L")
            im = im.convert("RGBA" if im.has_transparency_data else "RGB")
            w, h = im.size
            side = min(w, h)
            left, top = (w - side) // 2, int((h - side) * (0.25 if h > w else 0.5))
            im = im.resize((SIDE, SIDE), Image.Resampling.LANCZOS, box=(left, top, left + side, top + side))
        out = io.BytesIO()
        im.save(out, "WEBP", quality=90)
        return out.getvalue()
    except Exception:
        raise Problem("The journal cannot open that picture. Save it as JPG or PNG, then try again.") from None
