"""Prepare lossless seasonal illustrations and a high-fidelity texture for Pages."""
from io import BytesIO
from hashlib import sha256
from pathlib import Path
import re

from PIL import Image, ImageChops, ImageStat


ROOT = Path(__file__).resolve().parents[1]
SOURCES = set(re.findall(r"assets/[^\"']+\.(?:png|jpe?g)", (ROOT / "theme.js").read_text(encoding="utf-8"), re.IGNORECASE))
TEXTURE = "assets/Fond texturé Beige.png"
SOURCES.add(TEXTURE)


def optimize(source, size=None, *, texture=False):
    with Image.open(source) as image:
        if image.mode not in ("RGB", "RGBA", "P", "L", "LA") or image.is_animated:
            return None
        if not image.info.get("icc_profile") and any(key in image.info for key in ("gamma", "chromaticity")):
            return None
        pixels = image.convert("RGBA")
        if size:
            pixels = pixels.resize(size, Image.Resampling.LANCZOS)
        metadata = {"icc_profile": image.info.get("icc_profile", b""), "exif": image.info.get("exif", b"")}
        if texture and pixels.getchannel("A").getextrema() == (255, 255):
            rgb = pixels.convert("RGB")
            output = BytesIO()
            rgb.save(output, "WEBP", quality=98, method=5, **metadata)
            with Image.open(output) as candidate:
                difference = ImageChops.difference(rgb, candidate.convert("RGB"))
                mean_squared_error = sum(ImageStat.Stat(difference).sum2) / (3 * rgb.width * rgb.height)
            # At least 42 dB PSNR on the decoded texture. Keep the lossless
            # rendition if a future replacement does not meet the threshold.
            if mean_squared_error <= 255 ** 2 / 10 ** 4.2:
                return output.getvalue()
        output = BytesIO()
        pixels.save(output, "WEBP", lossless=True, exact=True, method=5, **metadata)
        with Image.open(output) as copy:
            if pixels.size != copy.size or pixels.tobytes() != copy.convert("RGBA").tobytes():
                return None
        return output.getvalue()


if __name__ == "__main__":
    import json

    variants, mobile = {}, {}
    for name in sorted(SOURCES):
        source = ROOT / name
        if not source.is_file():
            continue
        is_texture = name == TEXTURE
        data = optimize(source, texture=is_texture)
        if data is None or len(data) >= source.stat().st_size:
            continue
        variant = source.with_suffix(".webp")
        variant.write_bytes(data)
        variants[name] = variant.relative_to(ROOT).as_posix() + "?v=" + sha256(data).hexdigest()[:12]
        print(f"{source.name}: {source.stat().st_size} -> {len(data)}")
        with Image.open(source) as image:
            width, height = image.size
        sizes = [(w, height) for w in (800, 1100) if w < width] if is_texture else [
            (round(width * scale), round(height * scale)) for scale in (.72, .96)
        ]
        smaller = []
        for w, h in sizes:
            reduced = optimize(source, (w, h), texture=is_texture)
            if reduced is None or len(reduced) >= len(data):
                continue
            image = source.with_name(f"{source.stem}-{w}x{h}.webp")
            image.write_bytes(reduced)
            smaller.append([w, h, image.relative_to(ROOT).as_posix() + "?v=" + sha256(reduced).hexdigest()[:12]])
        if smaller:
            mobile[name] = [width, height, smaller]
    manifest = ("window.BAZAR_SEASONAL_VARIANTS=" + json.dumps(variants, ensure_ascii=False) + ";\n" +
                "window.BAZAR_SEASONAL_MOBILE=" + json.dumps(mobile, ensure_ascii=False) + ";\n").encode("utf-8")
    (ROOT / "assets/seasonal-variants.js").write_bytes(manifest)
    index = ROOT / "index.html"
    revision = sha256(manifest).hexdigest()[:12]
    html = re.sub(r'assets/seasonal-variants\.js\?v=[^"]+', f'assets/seasonal-variants.js?v={revision}',
                  index.read_text(encoding="utf-8"))
    index.write_text(html, encoding="utf-8", newline="\n")
