"""Build the single-file LayupLab app: inlines CSS, fonts (base64 woff2), engine.js and app.js.

    python ui/build.py            -> ui/layuplab.html and docs/index.html (GitHub Pages)
"""
import base64
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE / "src"


def font(name: str) -> str:
    data = (HERE / "fonts" / f"FiraSans-{name}.woff2").read_bytes()
    return "data:font/woff2;base64," + base64.b64encode(data).decode()


def main() -> Path:
    css = (SRC / "styles.css").read_text(encoding="utf-8")
    for key, name in (("REGULAR", "Regular"), ("MEDIUM", "Medium"), ("SEMIBOLD", "SemiBold"), ("ITALIC", "Italic")):
        css = css.replace(f"__FONT_{key}__", font(name))
    html = (SRC / "index.html").read_text(encoding="utf-8")
    engine = (SRC / "engine.js").read_text(encoding="utf-8")
    app = (SRC / "app.js").read_text(encoding="utf-8")
    for js in (engine, app):
        assert "</script" not in js.lower(), "script must not contain a closing script tag"
    html = html.replace("/*__STYLES__*/", css).replace("/*__ENGINE__*/", engine).replace("/*__APP__*/", app)
    out = HERE / "layuplab.html"
    out.write_text(html, encoding="utf-8")
    # identical copy served by GitHub Pages (Settings > Pages > Deploy from branch: main, /docs)
    docs = HERE.parent / "docs"
    docs.mkdir(exist_ok=True)
    (docs / "index.html").write_text(html, encoding="utf-8")
    return out


if __name__ == "__main__":
    p = main()
    print(f"wrote {p} ({p.stat().st_size / 1024:.0f} KB)")
