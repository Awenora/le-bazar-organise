"""Rebuild the single stylesheet in the original cascade order."""
from hashlib import sha256
from pathlib import Path
import re


ROOT = Path(__file__).resolve().parents[1]
SOURCES = (ROOT / "tools/site-styles.txt").read_text(encoding="utf-8").splitlines()
chunks = []
for name in SOURCES:
    css = (ROOT / name).read_text(encoding="utf-8")
    if re.search(r"^\s*@(import|charset|namespace)\b", css, re.MULTILINE):
        raise ValueError(f"{name} contains a rule that requires a separate stylesheet")
    chunks.append(f"/* {name} */\n{css}")
bundle = "\n".join(chunks).encode("utf-8")
(ROOT / "bazar-styles.css").write_bytes(bundle)

index = ROOT / "index.html"
html = index.read_text(encoding="utf-8")
revision = sha256(bundle).hexdigest()[:12]
html, count = re.subn(r'id="bazarStyles" href="bazar-styles\.css\?v=[^"]+"',
                    f'id="bazarStyles" href="bazar-styles.css?v={revision}"', html)
if count != 1:
    raise ValueError("Stylesheet link missing or duplicated")
index.write_text(html, encoding="utf-8", newline="\n")
