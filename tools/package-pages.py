"""Copy the built site, leaving development files in the source archive."""
from pathlib import Path
from shutil import copytree
import sys


ROOT = Path(__file__).resolve().parents[1]
STYLE_SOURCES = set((ROOT / "tools/site-styles.txt").read_text(encoding="utf-8").splitlines())
DEVELOPMENT = {".github", "supabase", "tests", "tools", "MUSIQUE.md"}


def ignored(directory, names):
    if Path(directory) == ROOT:
        return (DEVELOPMENT | STYLE_SOURCES | {".git"}) & set(names)
    return ()


if __name__ == "__main__":
    destination = Path(sys.argv[1]).resolve()
    if destination == ROOT or ROOT in destination.parents:
        raise ValueError("The published site must be outside the source archive")
    copytree(ROOT, destination, ignore=ignored)
