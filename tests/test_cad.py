"""CAD import groundwork: STL read/slice, wall extraction, thin-walled section properties and running loads."""
import numpy as np
import pytest

from layuplab.cad import (SectionLoads, ThinWallSection, cantilever_loads, check_section, principal_axis, read_stl,
                          section_running_loads, sections_along, slice_mesh, write_stl)
from layuplab.clt import Laminate

IN, LBF = 25.4, 4.4482216152605


def prism_mesh(outer, inner, L):
    """Closed prismatic wall along +x from 2-D outer and inner loops (counter-clockwise, same point count)."""
    n = len(outer)
    ring = lambda P, x: np.column_stack([np.full(n, x), P[:, 0], P[:, 1]])          # noqa: E731
    V = np.vstack([ring(outer, 0), ring(outer, L), ring(inner, 0), ring(inner, L)])
    o0, o1, i0, i1 = 0, n, 2 * n, 3 * n
    T = []
    for k in range(n):
        k2 = (k + 1) % n
        T += [[o0 + k, o0 + k2, o1 + k2], [o0 + k, o1 + k2, o1 + k], [i0 + k, i1 + k2, i0 + k2], [i0 + k, i1 + k, i1 + k2],
              [o0 + k, i0 + k2, o0 + k2], [o0 + k, i0 + k, i0 + k2], [o1 + k, o1 + k2, i1 + k2], [o1 + k, i1 + k2, i1 + k]]
    return V, np.array(T)


def circle(R, n):
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    return np.column_stack([R * np.cos(a), R * np.sin(a)])


def rect(b, d, per_side=40):
    """Counter-clockwise rectangle with points along every side (so outer and inner loops pair up)."""
    s = np.linspace(0, 1, per_side, endpoint=False)
    c = [(b / 2, -d / 2), (b / 2, d / 2), (-b / 2, d / 2), (-b / 2, -d / 2)]
    pts = []
    for i in range(4):
        p, q = np.array(c[i]), np.array(c[(i + 1) % 4])
        pts += [p + t * (q - p) for t in s]
    return np.array(pts)


@pytest.fixture(scope="module")
def tube_files(tmp_path_factory):
    d = tmp_path_factory.mktemp("cad")
    Ro, t, L = 4 * IN, 0.1352 * IN, 36 * IN
    V, T = prism_mesh(circle(Ro, 720), circle(Ro - t, 720), L)
    a = np.radians(30)
    Rz = np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1]])
    write_stl(d / "tube_bin.stl", V @ Rz.T, T, binary=True)
    write_stl(d / "tube_ascii.stl", V @ Rz.T, T, binary=False)
    return d, Ro, t, L


def test_stl_ascii_and_binary_read_the_same(tube_files):
    d, *_ = tube_files
    a, b = read_stl(d / "tube_bin.stl"), read_stl(d / "tube_ascii.stl")
    assert len(a.vertices) == len(b.vertices) == 4 * 720 and len(a.triangles) == len(b.triangles) == 8 * 720
    assert np.allclose(np.sort(a.vertices, 0), np.sort(b.vertices, 0), atol=1e-4)


def test_axis_wall_and_section_properties_of_rotated_tube(tube_files):
    d, Ro, t, L = tube_files
    m = read_stl(d / "tube_bin.stl")
    _, ax, length = principal_axis(m)
    assert np.allclose(ax, [np.cos(np.radians(30)), np.sin(np.radians(30)), 0], atol=1e-9)
    assert length == pytest.approx(L, rel=1e-6)
    st = sections_along(m, stations=(0.5,))["stations"][0]
    wall = st["wall"]
    assert wall["mode"] == "solid" and len(st["loops"]) == 2
    assert np.median(wall["thickness"]) == pytest.approx(t, rel=1e-4)
    sec = ThinWallSection(wall["midline"], t)
    Rm = Ro - t / 2
    assert sec.Iww == pytest.approx(np.pi * Rm ** 3 * t, rel=1e-3)          # faceting error only
    assert sec.Iuu == pytest.approx(sec.Iww, rel=1e-6)
    assert sec.J == pytest.approx(2 * np.pi * Rm ** 3 * t, rel=1e-3)
    assert np.linalg.norm(sec.centroid) < 1e-6 * Ro


def test_general_solver_reproduces_the_tube(tube_files):
    """Running loads from the general closed-section solver equal the tube module's formulas."""
    _, Ro, t, L = tube_files
    Rm = Ro - t / 2
    sec = ThinWallSection(circle(Rm, 1440), t)
    T, P, V = 275000 * LBF * IN, 65000 * LBF, 8000 * LBF
    s, Nx, Nxy = section_running_loads(sec, cantilever_loads(L, 0.0, P=P, T=T, Fw=-V))
    p = sec.points()
    phi = np.arctan2(-p[:, 0], p[:, 1])               # from the top, counter-clockwise looking at the tip end
    R = np.linalg.norm(p, axis=1).mean()
    assert np.allclose(Nx, P / (2 * np.pi * R) + V * L * np.cos(phi) / (np.pi * R ** 2), rtol=0, atol=2e-5 * np.abs(Nx).max())
    assert np.allclose(Nxy, T / (2 * np.pi * R ** 2) + V * np.sin(phi) / (np.pi * R), rtol=0, atol=2e-5 * np.abs(Nxy).max())


def test_box_section_closed_forms():
    b, d, t = 120.0, 60.0, 2.0
    sec = ThinWallSection(rect(b, d), t)
    Iww = t * b * d ** 2 / 2 + t * d ** 3 / 6
    assert sec.Iww == pytest.approx(Iww, rel=1e-12)
    assert sec.Iuu == pytest.approx(t * d * b ** 2 / 2 + t * b ** 3 / 6, rel=1e-12)
    assert sec.J == pytest.approx(4 * (b * d) ** 2 * t / (2 * (b + d)), rel=1e-12)
    # pure torsion: uniform shear flow T / 2A (Bredt)
    _, Nx, Nxy = section_running_loads(sec, SectionLoads(T=5.0e6))
    assert np.allclose(Nxy, 5.0e6 / (2 * b * d)) and np.allclose(Nx, 0)
    # vertical shear: q at the neutral axis of the webs = V t (bd/4 + d²/8) / Iww, zero at the flange centres
    Vw = -1.0e4
    _, _, q = section_running_loads(sec, SectionLoads(Vw=Vw))
    p = sec.points()
    web_na = np.isclose(p[:, 1], 0) & np.isclose(np.abs(p[:, 0]), b / 2)
    flange_mid = np.isclose(p[:, 0], 0) & np.isclose(np.abs(p[:, 1]), d / 2)
    assert np.allclose(np.abs(q[web_na]), abs(Vw) * t * (b * d / 4 + d ** 2 / 8) / Iww, rtol=1e-9)
    assert np.allclose(q[flange_mid], 0, atol=1e-9 * abs(Vw))
    # bending: Nx = Bw w t / Iww
    _, Nx, _ = section_running_loads(sec, SectionLoads(Bw=3.0e6))
    assert np.allclose(Nx, 3.0e6 * p[:, 1] * t / Iww)


def test_box_stl_end_to_end_and_laminate_check(tmp_path):
    b, d, t, L = 120.0, 60.0, 2.0, 800.0
    V, T = prism_mesh(rect(b + t, d + t), rect(b - t, d - t), L)
    write_stl(tmp_path / "box.stl", V, T)
    st = sections_along(read_stl(tmp_path / "box.stl"), stations=(0.0, 1.0))["stations"]
    for s_ in st:
        sec = ThinWallSection(s_["wall"]["midline"], t)
        assert sec.enclosed == pytest.approx(b * d, rel=2e-3)
    lam = Laminate.from_notation("[±45/0_2]s", "as4 tape")
    sec = ThinWallSection(rect(b, d), lam.h)
    chk = check_section(lam, sec, cantilever_loads(L, 0.0, T=2.0e5, Fw=-500.0), every=4)
    assert np.isfinite(chk.R[chk.critical]) and chk.R[chk.critical] == chk.R.min()


def test_surface_mode_and_open_mesh(tmp_path):
    # a single-surface (shell) tube: one loop per cut, which is the mid-line
    n, R, L = 360, 50.0, 300.0
    c = circle(R, n)
    V = np.vstack([np.column_stack([np.zeros(n), c]), np.column_stack([np.full(n, L), c])])
    T = np.array([[k, (k + 1) % n, n + (k + 1) % n] for k in range(n)] + [[k, n + (k + 1) % n, n + k] for k in range(n)])
    write_stl(tmp_path / "shell.stl", V, T)
    st = sections_along(read_stl(tmp_path / "shell.stl"), stations=(0.5,), mode="surface")["stations"][0]
    sec = ThinWallSection(st["wall"]["midline"], 1.0)
    assert sec.perimeter == pytest.approx(2 * np.pi * R, rel=1e-4)
    # remove a strip of triangles: the cut no longer closes
    m = read_stl(tmp_path / "shell.stl")
    m.triangles = m.triangles[4:]
    loops = slice_mesh(m, [L / 2, 0, 0], [1, 0, 0])
    assert loops and not any(lp["closed"] for lp in loops)


def test_wall_warnings_and_degenerate_section():
    from layuplab.cad import wall_from_loops
    w_auto = wall_from_loops([rect(40.0, 20.0)], mode="auto")
    assert w_auto["mode"] == "surface" and w_auto["warning"]
    w_multi = wall_from_loops([rect(40.0, 20.0), rect(30.0, 10.0), rect(10.0, 5.0)], mode="auto")
    assert w_multi["mode"] == "solid" and w_multi["warning"]
    collinear = ThinWallSection(np.array([[0.0, 0.0], [10.0, 0.0], [20.0, 0.0]]), 1.0)
    with pytest.raises(ValueError, match="zero enclosed area"):
        section_running_loads(collinear, SectionLoads(T=100.0))


# ---- STEP / IGES through OpenCascade (occt-import-js under Node.js); skipped when it is not installed
FIXTURES = __import__("pathlib").Path(__file__).resolve().parents[1] / "ui" / "tests" / "fixtures"


def _occt_available():
    import shutil
    import subprocess
    if not shutil.which("node"):
        return False
    root = FIXTURES.parents[2]
    r = subprocess.run(["node", "-e", "require.resolve('occt-import-js')"], cwd=root, capture_output=True)
    return r.returncode == 0


needs_occt = pytest.mark.skipif(not _occt_available(), reason="Node.js with occt-import-js not installed (npm install occt-import-js)")


def test_read_cad_rejects_unknown_types(tmp_path):
    from layuplab.cad import read_cad
    f = tmp_path / "part.sldprt"
    f.write_bytes(b"x")
    with pytest.raises(ValueError, match="Unsupported CAD file type"):
        read_cad(f)


def test_read_cad_reads_stl_directly(tube_files):
    from layuplab.cad import read_cad
    d, *_ = tube_files
    assert len(read_cad(d / "tube_bin.stl").triangles) == 8 * 720


@needs_occt
def test_step_tube_in_inches_matches_the_tube_formulas(monkeypatch):
    """True-cylinder STEP tube written in inches: OpenCascade converts to mm; sections and R match the tube check."""
    from layuplab.analysis import Settings
    from layuplab.cad import read_cad
    from layuplab.tube import TubeGeometry, TubeLoads, check_tube
    monkeypatch.chdir(FIXTURES.parents[2])
    m = read_cad(FIXTURES / "tube_in.step")
    assert m.units_note.endswith("millimetres")
    size = np.ptp(m.vertices, axis=0)
    assert size == pytest.approx([36 * IN, 8 * IN, 8 * IN], abs=0.05)
    origin, ax, L = principal_axis(m)
    st = sections_along(m, stations=(0.0, 0.5))["stations"]
    wall = st[1]["wall"]
    assert wall["mode"] == "solid" and np.median(wall["thickness"]) == pytest.approx(0.1872 * IN, rel=2e-4)
    lam = Laminate.from_notation("[(0/±45/90)_2/(0/±45)_2/0_4]s", "AS4/3501-6 tape (AE project)")
    sec = ThinWallSection(st[0]["wall"]["midline"], lam.h)
    Rm = 4 * IN - lam.h / 2
    assert sec.Iww == pytest.approx(np.pi * Rm ** 3 * lam.h, rel=2e-3)
    loads = cantilever_loads(L, st[0]["x"], P=65000 * LBF, T=275000 * LBF * IN, Fw=-8000 * LBF)
    chk = check_section(lam, sec, loads, Settings("max_strain"), every=2)
    ref = check_tube(lam, TubeGeometry(8 * IN, 36 * IN), TubeLoads(275000 * LBF * IN, 65000 * LBF, 8000 * LBF), Settings("max_strain"),
                     x=st[0]["x"], n=90)
    assert chk.R[chk.critical] == pytest.approx(ref.critical.R, rel=5e-3)


@needs_occt
def test_step_box_spar_in_mm(monkeypatch):
    from layuplab.cad import read_cad
    monkeypatch.chdir(FIXTURES.parents[2])
    m = read_cad(FIXTURES / "box_spar_mm.step")
    assert np.ptp(m.vertices, axis=0) == pytest.approx([1219.2, 152.4, 76.2], abs=1e-6)
    wall = sections_along(m, stations=(0.5,))["stations"][0]["wall"]
    assert np.median(wall["thickness"]) == pytest.approx(4.75, rel=1e-6)
    assert ThinWallSection(wall["midline"], 4.75).enclosed == pytest.approx((152.4 - 4.75) * (76.2 - 4.75), rel=5e-3)
