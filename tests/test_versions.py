"""The version is written in several places (Python package, npm/desktop app, Rust crate, the app's About box);
scripts/bump_version.py sets them all. This catches a release with mismatched numbers."""
import json
import re
from pathlib import Path

import layuplab

ROOT = Path(__file__).resolve().parents[1]


def test_versions_agree():
    py = re.search(r'^version = "([^"]+)"', (ROOT / "pyproject.toml").read_text(encoding="utf-8"), re.M).group(1)
    npm = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
    lock = json.loads((ROOT / "package-lock.json").read_text(encoding="utf-8"))["version"]
    cargo = re.search(r'^version = "([^"]+)"', (ROOT / "src-tauri" / "Cargo.toml").read_text(encoding="utf-8"), re.M).group(1)
    app = re.search(r'const VERSION = "Crago\'s CLA v([^"]+)"', (ROOT / "ui" / "src" / "app.js").read_text(encoding="utf-8")).group(1)
    assert py == layuplab.__version__ == npm == lock == cargo
    assert py == app or py == app + ".0"
    conf = json.loads((ROOT / "src-tauri" / "tauri.conf.json").read_text(encoding="utf-8"))
    assert conf["version"] == "../package.json"
