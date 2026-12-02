"""Set the version everywhere it is written, for a release.

    python scripts/bump_version.py 0.11.0

Updates pyproject.toml, layuplab/__init__.py, package.json, package-lock.json, src-tauri/Cargo.toml and the
version shown in the app (ui/src/app.js), then rebuilds the app pages. The desktop app reads its version from
package.json. tests/test_versions.py checks that they agree.
"""
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def sub(path: str, pattern: str, repl: str, count: int = 1) -> None:
    p = ROOT / path
    text = p.read_text(encoding="utf-8")
    new, n = re.subn(pattern, repl, text, count=count, flags=re.M)
    if n == 0:
        sys.exit(f"{path}: version pattern not found")
    p.write_text(new, encoding="utf-8")
    print(f"  {path}")


def main(v: str) -> None:
    if not re.fullmatch(r"\d+\.\d+\.\d+", v):
        sys.exit("use MAJOR.MINOR.PATCH, e.g. 0.11.0")
    major, minor, patch = v.split(".")
    short = f"{major}.{minor}" if patch == "0" else v
    print(f"Setting version {v}:")
    sub("pyproject.toml", r'^version = "[^"]+"', f'version = "{v}"')
    sub("layuplab/__init__.py", r'^__version__ = "[^"]+"', f'__version__ = "{v}"')
    sub("src-tauri/Cargo.toml", r'^version = "[^"]+"', f'version = "{v}"')
    sub("ui/src/app.js", r'const VERSION = "Crago\'s CLA v[^"]+"', f'const VERSION = "Crago\'s CLA v{short}"')
    for name in ("package.json", "package-lock.json"):
        p = ROOT / name
        data = json.loads(p.read_text(encoding="utf-8"))
        data["version"] = v
        if name == "package-lock.json" and "" in data.get("packages", {}):
            data["packages"][""]["version"] = v
        p.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
        print(f"  {name}")
    subprocess.run([sys.executable, str(ROOT / "ui" / "build.py")], check=True)
    print(f"Done. Commit, merge, then tag:  git tag v{v} && git push origin v{v}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
