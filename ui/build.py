"""Build the single-file Crago's CLA app: inlines CSS, fonts (base64 woff2), the brand marks and icons
(drawn by brand.py), the shared material library (layuplab/data/materials.json), engine.js, fem.js, cad.js, xlsx.js,
f06.js and app.js.

    python ui/build.py            -> ui/crago-cla.html and docs/index.html (GitHub Pages)
"""
import base64
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE / "src"
sys.path.insert(0, str(HERE))
import brand  # noqa: E402


# IBM Plex Sans and Plex Sans Condensed (SIL OFL 1.1, ui/fonts/OFL-IBM-Plex.txt), subset to Latin, Greek,
# sub/superscripts and the math symbols the app uses
FONTS = {"SANS_REGULAR": "IBMPlexSans-Regular", "SANS_MEDIUM": "IBMPlexSans-Medium", "SANS_SEMIBOLD": "IBMPlexSans-SemiBold",
         "SANS_ITALIC": "IBMPlexSans-Italic", "COND_REGULAR": "IBMPlexSansCondensed-Regular", "COND_MEDIUM": "IBMPlexSansCondensed-Medium",
         # brand type (SIL OFL 1.1, ui/fonts/OFL-Red-Hat.txt and OFL-Bodoni-Moda.txt), subset to Basic Latin:
         # Red Hat Display and Text for the wordmark, Bodoni Moda for the startup screen
         "DISPLAY_SEMIBOLD": "RedHatDisplay-SemiBold", "TEXT_REGULAR": "RedHatText-Regular",
         "BODONI_MEDIUM": "BodoniModa-Medium", "BODONI_ITALIC": "BodoniModa-Italic"}


def brand_markup() -> dict[str, str]:
    """Placeholder -> markup for the marks and icons in index.html."""
    out = {"<!--__FACE_TOPBAR__-->": brand.face_mark(24, uid="fmt", label=None),
           "<!--__FACE_TITLEBLOCK__-->": brand.face_mark(18, uid="fmb", label=None),
           "<!--__SPLASH_CLA__-->": brand.cla_monogram(132, animated=True),
           "__FAVICON__": brand.favicon_data_uri()}
    for k in brand.ICONS:
        out[f"<!--__ICON_{k}__-->"] = brand.icon(k, 15, uid="i" + k)
    return out


def font(name: str) -> str:
    data = (HERE / "fonts" / f"{name}.woff2").read_bytes()
    return "data:font/woff2;base64," + base64.b64encode(data).decode()


def main() -> Path:
    css = (SRC / "styles.css").read_text(encoding="utf-8")
    for key, name in FONTS.items():
        css = css.replace(f"__FONT_{key}__", font(name))
    assert "__FONT_" not in css, "unknown font placeholder in styles.css"
    html = (SRC / "index.html").read_text(encoding="utf-8")
    for key, markup in brand_markup().items():
        html = html.replace(key, markup)
    left = re.findall(r"<!--__\w+__-->|__FAVICON__", html)
    assert not left, f"unfilled brand placeholder(s) in index.html: {left}"
    library = (HERE.parent / "layuplab" / "data" / "materials.json").read_text(encoding="utf-8")
    library_js = "window.LL_LIBRARY_DATA = " + json.dumps(json.loads(library), ensure_ascii=False, separators=(",", ":")) + ";"
    engine = (SRC / "engine.js").read_text(encoding="utf-8")
    app = (SRC / "app.js").read_text(encoding="utf-8")
    xlsx = (SRC / "xlsx.js").read_text(encoding="utf-8")
    f06 = (SRC / "f06.js").read_text(encoding="utf-8")
    cad = (SRC / "cad.js").read_text(encoding="utf-8")
    fem = (SRC / "fem.js").read_text(encoding="utf-8")
    for js in (library_js, engine, fem, cad, xlsx, f06, app):
        assert "</script" not in js.lower(), "script must not contain a closing script tag"
    html = (html.replace("/*__STYLES__*/", css).replace("/*__LIBRARY__*/", library_js)
            .replace("/*__ENGINE__*/", engine).replace("/*__FEM__*/", fem).replace("/*__CAD__*/", cad).replace("/*__XLSX__*/", xlsx).replace("/*__F06__*/", f06).replace("/*__APP__*/", app))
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
