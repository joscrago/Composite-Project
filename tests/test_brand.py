"""The brand marks are generated from code (ui/brand.py); check they stay well-formed and self-consistent."""
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "ui"))
import brand  # noqa: E402

SVG = "{http://www.w3.org/2000/svg}"


def parse(svg: str) -> ET.Element:
    if "xmlns=" not in svg:
        svg = svg.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ', 1)
    return ET.fromstring(svg)


def test_face_mark_detail_tiers():
    full, simple, tiny = brand.face_mark(300, "#000"), brand.face_mark(32, "#000"), brand.face_mark(16, "#000")
    for s in (full, simple, tiny):
        parse(s)
    # full: hatch in four clipped plies, the eye ring and pupil, the subscript s
    assert full.count("<clipPath") == 5 and "<mask" in full and brand.S_PATH in full
    # simple: outline, interfaces and an eye dot only; 16 px drops the eye
    assert "<mask" not in simple and simple.count("<circle") == 1
    assert tiny.count("<circle") == 0


def test_face_mark_ids_are_prefixed():
    a, b = brand.face_mark(64, uid="aa"), brand.face_mark(64, uid="bb")
    ids_a, ids_b = set(re.findall(r'id="([^"]+)"', a)), set(re.findall(r'id="([^"]+)"', b))
    assert ids_a and not ids_a & ids_b
    for ref in re.findall(r'url\(#([^)]+)\)', a):
        assert ref in ids_a


def test_eye_is_the_last_fibre_of_the_90_ply():
    s = brand.face_mark(300, "#000")
    ey = brand.EYE[1]
    row = sorted(float(x) for x, y in re.findall(r'<circle cx="([\d.]+)" cy="([\d.]+)" r="2.1"', s) if abs(float(y) - ey) < 1e-6)
    assert row[-1] == brand.EYE[0]           # the pupil
    assert all(b - a == 8 for a, b in zip(row, row[1:]))
    assert brand.BANDS[1] < ey < brand.BANDS[2] and brand.ORDER[1] == "90"


def test_monogram_tiers_and_animation():
    for h, n in ((150, 7), (56, 5), (22, 3)):
        s = brand.cla_monogram(h)
        parse(s)
        assert s.count("<path") == 3 * n and s.count("<circle") == 2
    anim = brand.cla_monogram(132, animated=True)
    assert 'class="cla-anim"' in anim and anim.count('pathLength="1"') == 21 and anim.count('class="pip"') == 2


def test_icons_and_favicon():
    for k in brand.ICONS:
        parse(brand.icon(k, 24, uid="t" + k))
    fav = brand.favicon_svg()
    root = parse(fav)
    assert root.tag == SVG + "svg" and "prefers-color-scheme" in fav
    uri = brand.favicon_data_uri()
    assert uri.startswith("data:image/svg+xml,") and "<" not in uri and "#" not in uri


def test_docs_brand_assets_are_current(tmp_path):
    written = brand.write_assets(tmp_path)
    for p in written:
        committed = ROOT / "docs" / "brand" / p.relative_to(tmp_path)
        assert committed.exists(), f"missing {committed}: run python ui/brand.py"
        assert committed.read_text(encoding="utf-8") == p.read_text(encoding="utf-8"), f"{committed} is stale: run python ui/brand.py"
