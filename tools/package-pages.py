"""Copy the built site, leaving development files in the source archive."""
from pathlib import Path
from shutil import copytree
import re
import sys


ROOT = Path(__file__).resolve().parents[1]
STYLE_SOURCES = set((ROOT / "tools/site-styles.txt").read_text(encoding="utf-8").splitlines())
DEVELOPMENT = {".github", "supabase", "tests", "tools", "MUSIQUE.md"}
ASSETS = ROOT / "assets"
GENERATED_FRAME = re.compile(r"(?:.+-illustration|Fond texturé Beige)(?:-\d+x\d+)?\.webp")
SEASONAL_MANIFEST = (ASSETS / "seasonal-variants.js").read_text(encoding="utf-8")
CURRENT_VARIANTS = set(re.findall(r'"assets/([^"]+\.webp)\?v=[0-9a-f]+"', SEASONAL_MANIFEST))


def ignored(directory, names):
    directory = Path(directory)
    if directory == ROOT:
        return (DEVELOPMENT | STYLE_SOURCES | {".git"}) & set(names)
    if directory == ASSETS:
        return {name for name in names if GENERATED_FRAME.fullmatch(name) and name not in CURRENT_VARIANTS}
    return ()


if __name__ == "__main__":
    destination = Path(sys.argv[1]).resolve()
    if destination == ROOT or ROOT in destination.parents:
        raise ValueError("The published site must be outside the source archive")
    copytree(ROOT, destination, ignore=ignored)
