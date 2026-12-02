"""Crago's CLA brand marks, drawn from code so the app, the docs and any future edit share one geometry.

Two marks:

* Face mark (the app icon): a laminate cross-section whose right edge is a face in profile. Plies top to
  bottom are [+45/90/-45/0]s: +45 hatch, a row of 90-degree fibre ends whose last fibre, outlined, is the eye,
  -45 hatch, 0-degree lines, and a subscript s for the symmetric-laminate notation. At 40 px and below it
  drops to the outline, the ply interfaces and a dot for the eye; at 16 px the eye goes too.
* C.L.A monogram (the startup screen): nested hairline contours. The C is a set of failure envelopes (tilted
  ellipses, contours of constant strength ratio) opened at the load path; the L and A are built the same way
  with Didone contrast and a 16-degree italic slant, and the dots between letters are the C's load point.

Plus a small set of interface icons drawn on the same rules (24 px grid, square ends, mitred corners,
45-degree diagonals, ply lines and fibre-end dots).

    python ui/brand.py      -> writes the SVG files in docs/brand/
"""
from __future__ import annotations

import math
import re
from pathlib import Path


def _f(v: float) -> str:
    return f"{v:.2f}".rstrip("0").rstrip(".")


# ------------------------------------------------------------------ face mark (viewBox 0 0 100 100)
# Outline, traced from Josh's sketch: forehead down to y 39, a scooped bridge out to the nose tip, an upper lip
# that runs back almost level to a lifted mouth corner, a lower lip that curves down and out in a smile, and a
# chin that slopes back to the base.
POLY = [(12, 12), (70, 12), (70, 39), (84, 56.5), (52.5, 56), (75, 65), (68.5, 90), (12, 90)]
CURVES = {2: (73.5, 47.5),   # nose bridge, concave
          3: (67, 59),       # upper lip, sags ~1.4 so the mouth corner reads lifted
          4: (58, 64)}       # lower lip, the smile
BANDS = [12, 31.5, 51, 70.5, 90]                       # four equal plies
ORDER = ("+45", "90", "-45", "0")                      # top (forehead) to bottom (chin)
EYE, EYE_R = (59, 41.25), 4.0                           # on the fibre grid (x = 19 + 8k), centre of the 90 ply
HATCH, IFACE, OUTLINE, DOT = 1.3, 2, 4.2, 2.1           # outline > ply interfaces > hatch
# the subscript s, as a path so it needs no font; shown from 64 px up
S_PATH = ("M83.8 82.9 C83.2 81.6 82 81 80.6 81 C78.8 81 77.5 82 77.5 83.5 C77.5 85.2 79.2 85.7 80.8 86.2 "
          "C82.6 86.7 84.2 87.4 84.2 89.1 C84.2 90.7 82.8 91.6 80.8 91.6 C79.2 91.6 77.8 90.9 77.1 89.6")
FACE_LABEL = "Crago's CLA: a laminate cross-section whose edge is a face in profile"


def outline_d() -> str:
    d = f"M{POLY[0][0]} {POLY[0][1]}"
    for i in range(len(POLY) - 1):
        x, y = POLY[i + 1]
        d += f" Q{CURVES[i][0]} {CURVES[i][1]} {x} {y}" if i in CURVES else f" L{x} {y}"
    return d + " Z"


def _outline_pts(m: int = 12) -> list[tuple[float, float]]:
    out = []
    for i, p0 in enumerate(POLY):
        out.append(p0)
        if i in CURVES and i + 1 < len(POLY):
            (x0, y0), (cx, cy), (x1, y1) = p0, CURVES[i], POLY[i + 1]
            out += [((1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t * t * x1, (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t * t * y1)
                    for t in (k / m for k in range(1, m))]
    return out


def _clear_of_outline(x: float, y: float, gap: float) -> bool:
    """True when (x, y) is inside the outline and at least gap from every edge (whole fibre ends only)."""
    P = _outline_pts()
    inside, n = False, len(P)
    for i in range(n):
        (x1, y1), (x2, y2) = P[i], P[(i + 1) % n]
        if (y1 > y) != (y2 > y) and x < x1 + (y - y1) * (x2 - x1) / (y2 - y1):
            inside = not inside
        dx, dy = x2 - x1, y2 - y1
        t = max(0.0, min(1.0, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)))
        if (x - x1 - t * dx) ** 2 + (y - y1 - t * dy) ** 2 < gap * gap:
            return False
    return inside


def _ply(kind: str, i: int, c: str, uid: str, eye_ply: bool) -> str:
    top, bot = BANDS[i], BANDS[i + 1]
    h = bot - top
    clip = f'clip-path="url(#{uid}b{i})"'
    mask = f' mask="url(#{uid}e)"' if eye_ply else ""
    if kind == "0":
        return f'<g {clip}><path d="M0 {_f(top + h / 3)} H100 M0 {_f(top + 2 * h / 3)} H100" stroke="{c}" stroke-width="{HATCH}"{mask}/></g>'
    if kind in ("+45", "-45"):
        d = "".join((f"M{x} {bot} l{h} -{h}" if kind == "+45" else f"M{x} {top} l{h} {h}") for x in range(-20, 110, 8))
        return f'<g {clip}><path d="{d}" stroke="{c}" stroke-width="{HATCH}"{mask}/></g>'
    cy = top + h / 2
    xs = [x for x in range(19, 100, 8) if _clear_of_outline(x, cy, DOT + OUTLINE / 2 + 0.8)]
    if eye_ply:                       # the row stops at the eye: the eye's pupil is its last fibre
        xs = [x for x in xs if x < EYE[0]]
    return f'<g {clip}>' + "".join(f'<circle cx="{x}" cy="{_f(cy)}" r="{DOT}" fill="{c}"/>' for x in xs) + "</g>"


def face_mark(size: int = 24, color: str = "currentColor", uid: str = "fm", label: str | None = FACE_LABEL,
              order: tuple[str, ...] = ORDER) -> str:
    """The face mark as an inline SVG. uid prefixes the clip and mask ids, so several marks can share a page."""
    simple = size <= 40
    ex, ey = EYE
    eye_ply = next(i for i in range(4) if BANDS[i] <= ey < BANDS[i + 1])
    a11y = f'role="img" aria-label="{label}"' if label else 'aria-hidden="true"'
    s = f'<svg width="{size}" height="{size}" viewBox="0 0 100 100" {a11y}><defs><clipPath id="{uid}f"><path d="{outline_d()}"/></clipPath>'
    if not simple:
        s += "".join(f'<clipPath id="{uid}b{i}"><rect x="0" y="{BANDS[i]}" width="100" height="{_f(BANDS[i + 1] - BANDS[i])}"/></clipPath>' for i in range(4))
        s += (f'<mask id="{uid}e" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100"><rect width="100" height="100" fill="#fff"/>'
              f'<circle cx="{ex}" cy="{ey}" r="{EYE_R}" fill="#000"/></mask>')
    s += f'</defs><g clip-path="url(#{uid}f)">'
    if not simple:
        s += "".join(_ply(k, i, color, uid, i == eye_ply) for i, k in enumerate(order))
    s += f'<path d="M0 {BANDS[1]} H100 M0 {BANDS[2]} H100 M0 {BANDS[3]} H100" stroke="{color}" stroke-width="{4 if simple else IFACE}"/></g>'
    if not simple:
        s += f'<circle cx="{ex}" cy="{ey}" r="{EYE_R}" fill="none" stroke="{color}" stroke-width="{HATCH}"/><circle cx="{ex}" cy="{ey}" r="{DOT}" fill="{color}"/>'
    elif size > 16:
        s += f'<circle cx="{ex}" cy="{ey}" r="4.6" fill="{color}"/>'
    if size >= 64:
        s += f'<path d="{S_PATH}" fill="none" stroke="{color}" stroke-width="2.4" stroke-linecap="round"/>'
    s += f'<path d="{outline_d()}" fill="none" stroke="{color}" stroke-width="{6.5 if simple else OUTLINE}" stroke-linejoin="miter" stroke-miterlimit="8"/></svg>'
    return s


# ------------------------------------------------------------------ C.L.A monogram (viewBox 10 16 202 68)
YT, YB = 20, 80                                   # cap height, from the C's outer contour
SLANT = math.tan(math.radians(16))                # italic slant of L, A and the second dot, to lean with the C
GEOM = dict(lx=93, lw=36, dot2=134, ax=143, aw=50)
VB = (10, 16, 202, 68)
CLA_LABEL = "C·L·A"


def _sx(x: float, y: float) -> float:
    return x + SLANT * (YB - y)


def _c_paths(ks: list[float]) -> list[str]:
    a0, b0, phi, gap = 40, 25.5, math.radians(32), math.radians(31)
    out = []
    for k in ks:
        a, b = a0 * k, b0 * k

        def pt(th: float) -> tuple[float, float]:
            psi = th - phi
            r = 1 / math.sqrt((math.cos(psi) / a) ** 2 + (math.sin(psi) / b) ** 2)
            return 50 + r * math.cos(th), 50 - r * math.sin(th)
        (x1, y1), (x2, y2) = pt(gap), pt(-gap)
        out.append(f"M{_f(x1)} {_f(y1)} A{_f(a)} {_f(b)} -32 1 0 {_f(x2)} {_f(y2)}")
    return out


def _l_paths(n: int, sv: float, sh: float) -> list[str]:
    x0, w = GEOM["lx"], GEOM["lw"]
    return [f"M{_f(_sx(x0 + i * sv, YT))} {YT} L{_f(_sx(x0 + i * sv, YB - i * sh))} {_f(YB - i * sh)} L{_f(_sx(x0 + w, YB - i * sh))} {_f(YB - i * sh)}"
            for i in range(n)]


def _a_paths(n: int, sl: float, sr: float) -> list[str]:
    x0, w = GEOM["ax"], GEOM["aw"]
    xm, x1 = x0 + w / 2, x0 + w

    def unit(dx: float, dy: float) -> tuple[float, float]:
        L = math.hypot(dx, dy)
        return dx / L, dy / L
    dl, dr = unit(xm - x0, YT - YB), unit(x1 - xm, YB - YT)     # left leg up to the apex, right leg down from it
    nl, nr = (-dl[1], dl[0]), (dr[1], -dr[0])                    # normals, flipped below to point into the A
    if nl[0] < 0:
        nl = (-nl[0], -nl[1])
    if nr[0] > 0:
        nr = (-nr[0], -nr[1])
    out = []
    for i in range(n):
        pl = (x0 + nl[0] * i * sl, YB + nl[1] * i * sl)
        pr = (x1 + nr[0] * i * sr, YB + nr[1] * i * sr)
        det = dl[0] * (-dr[1]) - dl[1] * (-dr[0])
        t = ((pr[0] - pl[0]) * (-dr[1]) - (pr[1] - pl[1]) * (-dr[0])) / det
        ap = (pl[0] + t * dl[0], pl[1] + t * dl[1])
        if ap[1] >= YB - 2:
            break
        fl = pl[0] + (YB - pl[1]) / dl[1] * dl[0]
        fr = pr[0] + (YB - pr[1]) / dr[1] * dr[0]
        out.append(f"M{_f(_sx(fl, YB))} {YB} L{_f(_sx(*ap))} {_f(ap[1])} L{_f(_sx(fr, YB))} {YB}")
    return out


def cla_monogram(height: float = 56, color: str = "currentColor", animated: bool = False, label: str | None = CLA_LABEL) -> str:
    """The C.L.A monogram. Three tiers keep the hairlines from filling in: 7 contours from 100 px tall, 5 below
    that, 3 heavier ones at 40 px and under. animated=True numbers every contour (pathLength 1, a stagger delay)
    so CSS can draw them in; the stylesheet decides how."""
    if height <= 40:
        ks, sw, n, thick, thin, dr = [1.0, 0.72, 0.44], 4.2, 3, 7.4, 6.2, 3.8
    elif height < 100:
        ks, sw, n, thick, thin, dr = [1.0, 0.85, 0.7, 0.55, 0.4], 1.5, 5, 3.8, 2.8, 2.8
    else:
        ks, sw, n, thick, thin, dr = [1.0, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4], 1.15, 7, 3.0, 2.0, 2.4
    x, y, w, h = VB
    paths = _c_paths(ks) + _l_paths(n, thick, thin) + _a_paths(n, thin, thick)
    a11y = f'role="img" aria-label="{label}"' if label else 'aria-hidden="true"'
    cls = ' class="cla-anim"' if animated else ""
    body = "".join((f'<path pathLength="1" style="--i:{k}" d="{d}"/>' if animated else f'<path d="{d}"/>') for k, d in enumerate(paths))
    dots = [(83.68, 50), (_sx(GEOM["dot2"], 50), 50)]
    pips = "".join(f'<circle{" class=\"pip\" style=\"--i:" + str(k) + "\"" if animated else ""} cx="{_f(cx)}" cy="{cy}" r="{dr}" fill="{color}"/>' for k, (cx, cy) in enumerate(dots))
    return (f'<svg{cls} width="{_f(height * w / h)}" height="{_f(height)}" viewBox="{x} {y} {w} {h}" {a11y}>'
            f'<g fill="none" stroke="{color}" stroke-width="{sw}" stroke-linejoin="miter" stroke-miterlimit="10">{body}</g>{pips}</svg>')


# ------------------------------------------------------------------ interface icons (viewBox 0 0 24 24)
def _dot(x: float, y: float, r: float = 1.25) -> str:
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="currentColor" stroke="none"/>'


ICONS = {
    "laminate": ("Laminate", '<rect x="4" y="4" width="16" height="16"/><path d="M4 9.33H20M4 14.67H20"/>' + "".join(_dot(x, 17.33, 1.05) for x in (8, 12, 16))),
    "materials": ("Materials", '<rect x="4" y="4" width="16" height="16"/>' + "".join(_dot(x, y, 1.6) for x in (9, 15) for y in (9, 15))),
    "loads": ("Loads", '<rect x="9.5" y="6" width="5" height="12"/><path d="M14.5 12H21M18 9L21 12L18 15M9.5 12H3M6 9L3 12L6 15"/>'),
    "temperature": ("Temperature", '<path d="M10 14.2V3.5H14V14.2"/><circle cx="12" cy="17.5" r="3.6"/><path d="M14 6.5H16M14 9.5H16"/>' + _dot(12, 17.5, 1.3)),
    "envelope": ("Failure envelope", '<ellipse cx="12" cy="12" rx="9" ry="5.2" transform="rotate(-32 12 12)"/><path d="M12 12L17.6 12"/>' + _dot(19.4, 12, 1.6)),
    "progressive": ("Progressive failure", '<rect x="4" y="4" width="16" height="16"/><path d="M4 9.33H20M4 14.67H20"/><path d="M4 12H9L10.5 10.3L13.5 13.7L15 12H20" stroke-width="1.5"/>'),
    "tube": ("Tube section", '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="5"/><path d="M12 3.5V7M12 17V20.5"/>'),
    "cad": ("CAD import", '<path d="M12 3.5L19.5 7.75V16.25L12 20.5L4.5 16.25V7.75Z"/><path d="M4.5 7.75L12 12L19.5 7.75M12 12V20.5"/>'),
    "mesh": ("Mesh", '<rect x="4" y="4" width="16" height="16"/><path d="M9.33 4V20M14.67 4V20M4 9.33H20M4 14.67H20"/>' + _dot(14.67, 9.33, 1.5)),
    "report": ("Report", '<path d="M5 3.5H14.5L19 8V20.5H5Z"/><path d="M14.5 3.5V8H19M8 12H16M8 15H16M8 18H12.5"/>'),
    "settings": ("Settings", '<path d="M4 7H20M4 12H20M4 17H20"/><rect x="7" y="5" width="3" height="4" fill="var(--icon-bg, #fff)"/>'
                 '<rect x="14" y="10" width="3" height="4" fill="var(--icon-bg, #fff)"/><rect x="9" y="15" width="3" height="4" fill="var(--icon-bg, #fff)"/>'),
    "theme": ("Sheet theme", '<rect x="4" y="4" width="16" height="16"/><path d="M4 20L20 4"/><g clip-path="url(#UIDt)"><path d="M10 20L20 10M14.5 20L20 14.5M5.5 20L20 5.5"/></g>'),
}


def icon(name: str, size: int = 16, stroke: float = 1.75, uid: str = "ic", label: str | None = None) -> str:
    """An interface icon in currentColor. Decorative (aria-hidden) unless a label is given."""
    title, body = ICONS[name]
    defs = f'<defs><clipPath id="{uid}t"><path d="M20 4V20H4Z"/></clipPath></defs>' if name == "theme" else ""
    a11y = f'role="img" aria-label="{label}"' if label else 'aria-hidden="true" focusable="false"'
    return (f'<svg class="icon" width="{size}" height="{size}" viewBox="0 0 24 24" {a11y} fill="none" stroke="currentColor" '
            f'stroke-width="{stroke}" stroke-linejoin="miter" stroke-linecap="butt">{defs}{body.replace("UID", uid)}</svg>')


# ------------------------------------------------------------------ favicon and app icons
def favicon_svg() -> str:
    """Standalone favicon: the simple face mark, ink on light browser chrome and platinum on dark."""
    mark = face_mark(32, "currentColor", uid="fv", label=None)
    mark = mark.replace('<svg width="32" height="32"', '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"', 1)
    style = "<style>svg{color:#161616}@media (prefers-color-scheme:dark){svg{color:#e7e7e4}}</style>"
    return mark.replace("<defs>", style + "<defs>", 1)


def favicon_data_uri() -> str:
    svg = favicon_svg()
    return "data:image/svg+xml," + re.sub(r'[<>#"%]', lambda m: {"<": "%3C", ">": "%3E", "#": "%23", '"': "'", "%": "%25"}[m.group(0)], svg)


APP_TILES = {"light": ("#ffffff", "#161616"), "panel": ("#e4e6e8", "#161616"), "blueprint": ("#0f4c8a", "#ffffff")}


APP_ICON_THEME = "blueprint"       # the installed app's icon (desktop and home screen): accent tile, white mark


def app_icon_svg(theme: str = "light", size: int = 1024, variant: str = "tile") -> str:
    """App icon. variant: 'tile' (rounded square filling the canvas: Windows, Linux, browsers), 'mac' (the rounded
    square inset to Apple's 824-unit grid with a soft shadow), or 'full' (square, no rounding, the mark inside the
    80% safe circle: Android maskable icons and iOS, which round the corners themselves)."""
    bg, fg = APP_TILES[theme]
    inner = face_mark(740, fg, uid="ai", label=None).replace('<svg width="740" height="740" viewBox="0 0 100 100" aria-hidden="true">', "")[:-6]
    head = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 1024 1024" role="img" '
            f'aria-label="Crago\'s CLA app icon">')
    if variant == "full":
        return f'{head}<rect width="1024" height="1024" fill="{bg}"/><g transform="translate(192 182) scale(6.4)">{inner}</g></svg>'
    if variant == "mac":
        k = 824 / 1024
        return (f'{head}<defs><filter id="sh" x="-10%" y="-10%" width="120%" height="125%"><feDropShadow dx="0" dy="10" stdDeviation="12" '
                f'flood-color="#000" flood-opacity="0.28"/></filter></defs>'
                f'<g transform="translate(100 100) scale({k:.6f})"><rect width="1024" height="1024" rx="230" fill="{bg}" filter="url(#sh)"/>'
                f'<g transform="translate(142 132) scale(7.4)">{inner}</g></g></svg>')
    edge = '<rect x="0.5" y="0.5" width="1023" height="1023" rx="230" fill="none" stroke="#d8dbde"/>' if theme == "light" else ""
    return f'{head}<rect width="1024" height="1024" rx="230" fill="{bg}"/>{edge}<g transform="translate(142 132) scale(7.4)">{inner}</g></svg>'


def write_app_icons(root: Path) -> list[Path]:
    """PNG, ICO and ICNS app icons for the installable web app (docs/icons) and the desktop app (src-tauri/icons).
    Needs rsvg-convert (librsvg) and Pillow; run it after changing the mark: python ui/brand.py --app-icons"""
    import io
    import subprocess
    import tempfile

    from PIL import Image

    def png(svg: str, px: int) -> Image.Image:
        with tempfile.NamedTemporaryFile("w", suffix=".svg", delete=False) as f:
            f.write(svg)
        out = subprocess.run(["rsvg-convert", "-w", str(px), "-h", str(px), f.name], check=True, capture_output=True).stdout
        Path(f.name).unlink()
        return Image.open(io.BytesIO(out)).convert("RGBA")

    t = APP_ICON_THEME
    tile, mac, full = (app_icon_svg(t, 1024, v) for v in ("tile", "mac", "full"))
    web, desk = root / "docs" / "icons", root / "src-tauri" / "icons"
    web.mkdir(parents=True, exist_ok=True)
    desk.mkdir(parents=True, exist_ok=True)
    written = []

    def save(img: Image.Image, path: Path, **kw):
        img.save(path, **kw)
        written.append(path)

    save(png(tile, 192), web / "icon-192.png")
    save(png(tile, 512), web / "icon-512.png")
    save(png(full, 512), web / "maskable-512.png")
    save(png(full, 180).convert("RGB"), web / "apple-touch-icon.png")
    for name, px in (("32x32.png", 32), ("64x64.png", 64), ("128x128.png", 128), ("128x128@2x.png", 256), ("icon.png", 512)):
        save(png(tile, px), desk / name)
    big = png(tile, 256)
    save(big, desk / "icon.ico", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    save(png(mac, 1024), desk / "icon.icns")
    return written


def write_assets(out: Path) -> list[Path]:
    """Write the brand SVGs (standalone, with xmlns) into out/."""
    out.mkdir(parents=True, exist_ok=True)
    (out / "icons").mkdir(exist_ok=True)
    xmlns = lambda s: s.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ', 1)
    files = {
        "face-mark.svg": xmlns(face_mark(512, "#161616", uid="m")),
        "face-mark-simple.svg": xmlns(face_mark(32, "#161616", uid="m")),
        "favicon.svg": favicon_svg(),
        "cla-monogram.svg": xmlns(cla_monogram(272, "#161616")),
        "cla-monogram-graphite.svg": xmlns(cla_monogram(272, "#e7e7e4")).replace(">", '><rect x="10" y="16" width="202" height="68" fill="#111214"/>', 1),
        **{f"app-icon-{t}.svg": app_icon_svg(t) for t in APP_TILES},
        **{f"icons/{k}.svg": xmlns(icon(k, 24, uid=k)).replace('stroke="currentColor"', 'stroke="#161616"').replace('fill="currentColor"', 'fill="#161616"').replace("var(--icon-bg, #fff)", "#fff")
           for k in ICONS},
    }
    written = []
    for name, svg in files.items():
        p = out / name
        p.write_text(svg + "\n", encoding="utf-8")
        written.append(p)
    return written


if __name__ == "__main__":
    import sys
    root = Path(__file__).resolve().parent.parent
    files = write_assets(root / "docs" / "brand")
    if "--app-icons" in sys.argv:           # PNG/ICO/ICNS: needs rsvg-convert and Pillow, so not part of the CI check
        files += write_app_icons(root)
    for p in files:
        print("wrote", p.relative_to(Path.cwd()) if p.is_relative_to(Path.cwd()) else p)
