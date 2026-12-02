"""Build the single-file Crago's CLA app: inlines CSS, fonts (base64 woff2), the brand marks and icons
(drawn by brand.py), the shared material library (layuplab/data/materials.json), engine.js, fem.js, cad.js, xlsx.js,
f06.js and app.js.

    python ui/build.py              -> ui/crago-cla.html (single file, works offline from disk) and the GitHub Pages
                                       site in docs/: index.html plus the web app manifest and service worker that
                                       make it installable and usable offline
    python ui/build.py --dist dist  -> also dist/, the desktop app's web content (src-tauri bundles it), with
                                       OpenCascade copied in from node_modules when it is there (npm install)
"""
import base64
import hashlib
import json
import re
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE / "src"
sys.path.insert(0, str(HERE))
import brand  # noqa: E402


# "CLA Sans": IBM Plex Sans and Plex Sans Condensed (SIL OFL 1.1, ui/fonts/OFL-IBM-Plex.txt), subset to Latin, Greek,
# sub/superscripts and the math symbols the app uses. A subset is a modified version under the OFL and "Plex" is a
# Reserved Font Name, so the subset files carry the family name CLA Sans.
FONTS = {"SANS_REGULAR": "CLASans-Regular", "SANS_MEDIUM": "CLASans-Medium", "SANS_SEMIBOLD": "CLASans-SemiBold",
         "SANS_ITALIC": "CLASans-Italic", "COND_REGULAR": "CLASansCondensed-Regular", "COND_MEDIUM": "CLASansCondensed-Medium",
         # brand type (SIL OFL 1.1, ui/fonts/OFL-Red-Hat.txt and OFL-Bodoni-Moda.txt), subset to Basic Latin:
         # Red Hat Display and Text for the wordmark, Bodoni Moda for the startup screen
         "DISPLAY_SEMIBOLD": "RedHatDisplay-SemiBold", "TEXT_REGULAR": "RedHatText-Regular",
         "BODONI_MEDIUM": "BodoniModa-Medium", "BODONI_ITALIC": "BodoniModa-Italic"}


def brand_markup() -> dict[str, str]:
    """Placeholder -> markup for the marks and icons in index.html."""
    out = {"<!--__FACE_TOPBAR__-->": brand.face_mark(24, uid="fmt", label=None),
           "<!--__FACE_TITLEBLOCK__-->": brand.face_mark(18, uid="fmb", label=None),
           "<!--__FACE_ABOUT__-->": brand.face_mark(44, uid="fma", label=None),
           "<!--__SPLASH_CLA__-->": brand.cla_monogram(132, animated=True),
           "__FAVICON__": brand.favicon_data_uri()}
    for k in brand.ICONS:
        out[f"<!--__ICON_{k}__-->"] = brand.icon(k, 15, uid="i" + k)
    return out


def font(name: str) -> str:
    data = (HERE / "fonts" / f"{name}.woff2").read_bytes()
    return "data:font/woff2;base64," + base64.b64encode(data).decode()


def main(dist: str | None = None) -> Path:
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
    # the GitHub Pages copy (Settings > Pages > Deploy from branch: main, /docs) also links the web app manifest,
    # which lets browsers install it, and app.js registers the service worker that keeps it working offline
    docs = HERE.parent / "docs"
    docs.mkdir(exist_ok=True)
    web = html.replace("</title>", "</title>\n" + WEB_HEAD, 1)
    (docs / "index.html").write_text(web, encoding="utf-8")
    (docs / "manifest.webmanifest").write_text(json.dumps(manifest(), indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    stamp = hashlib.sha256(web.encode("utf-8")).hexdigest()[:12]
    (docs / "sw.js").write_text(SERVICE_WORKER.replace("__STAMP__", stamp), encoding="utf-8")
    if dist:
        write_dist(Path(dist), html)
    return out


def version() -> str:
    m = re.search(r'^version\s*=\s*"([^"]+)"', (HERE.parent / "pyproject.toml").read_text(encoding="utf-8"), re.M)
    return m.group(1)


WEB_HEAD = """<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
<meta name="theme-color" content="#e4e6e8" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#23272b" media="(prefers-color-scheme: dark)">
<meta name="description" content="Composite laminate analysis in the browser: classical laminate theory, ply failure, progressive failure, and laminated shell finite elements from NASTRAN decks.">"""


def manifest() -> dict:
    return {
        "name": "Crago's CLA: Composite Layer Analysis",
        "short_name": "Crago's CLA",
        "description": "Composite laminate analysis: classical laminate theory, ply failure and progressive failure, "
                       "tube and CAD section checks, and laminated shell finite elements from NASTRAN decks.",
        "id": "./",
        "start_url": "./",
        "scope": "./",
        "display": "standalone",
        "background_color": "#dfe1e3",
        "theme_color": "#e4e6e8",
        "categories": ["education", "productivity", "utilities"],
        "icons": [
            {"src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any"},
            {"src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any"},
            {"src": "icons/maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"},
        ],
    }


# Network first for the page, so a new version shows up as soon as there is a connection; cache first for the
# icons. OpenCascade (STEP/IGES import, from the jsDelivr CDN) is kept after its first download. The stamp is a
# hash of the page: a new build makes a new cache and the old one is deleted.
SERVICE_WORKER = """/* Crago's CLA service worker (written by ui/build.py; do not edit) */
const CACHE = "crago-cla-__STAMP__", OCCT = "crago-cla-occt";
const CORE = ["./", "./manifest.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/maskable-512.png", "./icons/apple-touch-icon.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("crago-cla-") && k !== CACHE && k !== OCCT).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request; if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    if (req.mode === "navigate") {
      e.respondWith(fetch(req).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put("./", copy)); } return r; })
        .catch(() => caches.match("./")));
      return;
    }
    e.respondWith(caches.match(req).then(hit => hit || fetch(req)));
    return;
  }
  if (url.hostname === "cdn.jsdelivr.net" && url.pathname.includes("/occt-import-js@")) {
    e.respondWith(caches.open(OCCT).then(c => c.match(req).then(hit => hit || fetch(req).then(r => { if (r.ok || r.type === "opaque") c.put(req, r.clone()); return r; }))));
  }
});
"""


def write_dist(dist: Path, html: str) -> None:
    """The desktop app's content: the page, plus OpenCascade and its license when node_modules has them."""
    if dist.exists():
        shutil.rmtree(dist)
    dist.mkdir(parents=True)
    occt = HERE.parent / "node_modules" / "occt-import-js"
    if (occt / "dist" / "occt-import-js.wasm").exists():
        v = dist / "vendor" / "occt"
        v.mkdir(parents=True)
        for f in ("occt-import-js.js", "occt-import-js.wasm"):
            shutil.copy2(occt / "dist" / f, v / f)
        for lic in occt.glob("LICENSE*"):
            shutil.copy2(lic, v / lic.name)
        # cad.js loads OpenCascade from here instead of the CDN, so STEP and IGES import work offline
        html = html.replace("<script>window.LL_LIBRARY_DATA", '<script>window.CLA_OCCT_BASE = "vendor/occt/";</script>\n<script>window.LL_LIBRARY_DATA', 1)
        assert "CLA_OCCT_BASE" in html
    else:
        print("note: node_modules/occt-import-js not found (npm install); the desktop app will load OpenCascade from the CDN")
    (dist / "index.html").write_text(html, encoding="utf-8")
    print(f"wrote {dist / 'index.html'}")


if __name__ == "__main__":
    args = sys.argv[1:]
    dist = args[args.index("--dist") + 1] if "--dist" in args else None
    p = main(dist)
    print(f"wrote {p} ({p.stat().st_size / 1024:.0f} KB)")
