"""Prepare pixel-identical background images for the static Pages build."""
from io import BytesIO
from hashlib import sha256
from pathlib import Path
import re

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
SOURCES = set(re.findall(r"assets/[^\"']+\.(?:png|jpe?g)", (ROOT / "theme.js").read_text(encoding="utf-8"), re.IGNORECASE))
SOURCES.add("assets/Fond texturé Beige.png")


def optimize(source):
    with Image.open(source) as image:
        if image.mode not in ("RGB", "RGBA", "P", "L", "LA") or image.is_animated:
            return None
        if not image.info.get("icc_profile") and any(key in image.info for key in ("gamma", "chromaticity")):
            return None
        pixels = image.convert("RGBA")
        output = BytesIO()
        pixels.save(output, "WEBP", lossless=True, exact=True, method=5,
                    icc_profile=image.info.get("icc_profile", b""), exif=image.info.get("exif", b""))
        with Image.open(output) as copy:
            if pixels.size != copy.size or pixels.tobytes() != copy.convert("RGBA").tobytes():
                return None
        return output.getvalue()


if __name__ == "__main__":
    import json

    variants = {}
    for name in sorted(SOURCES):
        source = ROOT / name
        if not source.is_file():
            continue
        data = optimize(source)
        if data is None or len(data) >= source.stat().st_size:
            continue
        variant = source.with_suffix(".webp")
        variant.write_bytes(data)
        variants[name] = variant.relative_to(ROOT).as_posix() + "?v=" + sha256(data).hexdigest()[:12]
        print(f"{source.name}: {source.stat().st_size} -> {len(data)}")
    manifest = ("window.BAZAR_SEASONAL_VARIANTS=" + json.dumps(variants, ensure_ascii=False) + ";\n").encode("utf-8")
    (ROOT / "assets/seasonal-variants.js").write_bytes(manifest)
    index = ROOT / "index.html"
    revision = sha256(manifest).hexdigest()[:12]
    html = re.sub(r'assets/seasonal-variants\.js\?v=[^"]+', f'assets/seasonal-variants.js?v={revision}',
                  index.read_text(encoding="utf-8"))
    index.write_text(html, encoding="utf-8", newline="\n")
