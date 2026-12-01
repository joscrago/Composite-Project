"""Build the single-file Crago's CLA app: inlines CSS, fonts (base64 woff2), the shared material
library (layuplab/data/materials.json), engine.js, cad.js, xlsx.js, f06.js and app.js.

    python ui/build.py            -> ui/crago-cla.html and docs/index.html (GitHub Pages)
"""
import base64
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE / "src"


# IBM Plex Sans and Plex Sans Condensed (SIL OFL 1.1, ui/fonts/OFL-IBM-Plex.txt), subset to Latin, Greek,
# sub/superscripts and the math symbols the app uses
FONTS = {"SANS_REGULAR": "IBMPlexSans-Regular", "SANS_MEDIUM": "IBMPlexSans-Medium", "SANS_SEMIBOLD": "IBMPlexSans-SemiBold",
         "SANS_ITALIC": "IBMPlexSans-Italic", "COND_REGULAR": "IBMPlexSansCondensed-Regular", "COND_MEDIUM": "IBMPlexSansCondensed-Medium"}


def font(name: str) -> str:
    data = (HERE / "fonts" / f"{name}.woff2").read_bytes()
    return "data:font/woff2;base64," + base64.b64encode(data).decode()


def main() -> Path:
    css = (SRC / "styles.css").read_text(encoding="utf-8")
    for key, name in FONTS.items():
        css = css.replace(f"__FONT_{key}__", font(name))
    assert "__FONT_" not in css, "unknown font placeholder in styles.css"
    html = (SRC / "index.html").read_text(encoding="utf-8")
    library = (HERE.parent / "layuplab" / "data" / "materials.json").read_text(encoding="utf-8")
    library_js = "window.LL_LIBRARY_DATA = " + json.dumps(json.loads(library), ensure_ascii=False, separators=(",", ":")) + ";"
    engine = (SRC / "engine.js").read_text(encoding="utf-8")
    app = (SRC / "app.js").read_text(encoding="utf-8")
    xlsx = (SRC / "xlsx.js").read_text(encoding="utf-8")
    f06 = (SRC / "f06.js").read_text(encoding="utf-8")
    cad = (SRC / "cad.js").read_text(encoding="utf-8")
    for js in (library_js, engine, cad, xlsx, f06, app):
        assert "</script" not in js.lower(), "script must not contain a closing script tag"
    html = (html.replace("/*__STYLES__*/", css).replace("/*__LIBRARY__*/", library_js)
            .replace("/*__ENGINE__*/", engine).replace("/*__CAD__*/", cad).replace("/*__XLSX__*/", xlsx).replace("/*__F06__*/", f06).replace("/*__APP__*/", app))
    out = HERE / "crago-cla.html"
    out.write_text(html, encoding="utf-8")
    # identical copy served by GitHub Pages (Settings > Pages > Deploy from branch: main, /docs)
    docs = HERE.parent / "docs"
    docs.mkdir(exist_ok=True)
    (docs / "index.html").write_text(html, encoding="utf-8")
    return out


if __name__ == "__main__":
    p = main()
    print(f"wrote {p} ({p.stat().st_size / 1024:.0f} KB)")
