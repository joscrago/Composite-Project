"""Shell FE solver: patch and closed-form checks, benchmark shells, load and constraint types, ply checks."""
import math

import numpy as np
import pytest

from layuplab import bdf, fem
from layuplab.clt import Laminate
from layuplab.fem_models import card, mat8_card, pcomp_card, plate_bdf, scordelis_lo_bdf, tube_bdf
from layuplab.materials import INCH, LBF
from layuplab.tube import TubeGeometry, TubeLoads, check_tube

AS4 = "AS4/3501-6 tape (AE project)"


def iso(E, nu, t, st=None):
    return card("MAT1", 1, E, None, nu, None, None, None, None, st) + "\n" + card("PSHELL", 1, 1, t, 1, None, 1)


def centre(n):
    return 1 + n // 2 + (n // 2) * (n + 1)


def run(txt, **kw):
    r = fem.solve(bdf.read_bdf(txt), **kw)
    return r, r.subcases[0]


# ------------------------------------------------------------------ element behaviour
def test_membrane_patch_test_distorted_quads():
    """A linear displacement field on the boundary of a distorted mesh gives exactly constant strain."""
    xs = {1: (0, 0), 2: (2, 0), 3: (4, 0), 4: (0, 2), 5: (1.6, 1.3), 6: (4, 2), 7: (0, 4), 8: (2.4, 4), 9: (4, 4)}
    txt = [card("MAT1", 1, 1e5, None, 0.3), card("PSHELL", 1, 1, 0.1, 1, None, 1)]
    txt += [card("GRID", g, 0, x, y, 0.0) for g, (x, y) in xs.items()]
    txt += [card("CQUAD4", 1, 1, 1, 2, 5, 4), card("CQUAD4", 2, 1, 2, 3, 6, 5),
            card("CQUAD4", 3, 1, 4, 5, 8, 7), card("CQUAD4", 4, 1, 5, 6, 9, 8)]
    ex, ey, gxy = 1e-3, -4e-4, 6e-4
    for g, (x, y) in xs.items():
        if g == 5:
            continue
        txt.append(card("SPC", 1, g, "1", ex * x + 0.5 * gxy * y))
        txt.append(card("SPC", 1, g, "2", ey * y + 0.5 * gxy * x))
    txt.append(card("SPC1", 1, "3456", *xs))
    lines = ["SUBCASE 1", "SPC = 1", "BEGIN BULK"] + txt + ["ENDDATA"]
    r, sc = run("\n".join(lines))
    Q = 1e5 / (1 - 0.09) * np.array([[1, 0.3, 0], [0.3, 1, 0], [0, 0, 0.35]]) * 0.1
    want = Q @ np.array([ex, ey, gxy])
    from layuplab.clt import T_sigma
    for er, ed in zip(sc.elements, r.fm.elements):            # forces are in each element's own system
        a = math.degrees(math.atan2(ed.L[0, 1], ed.L[0, 0]))
        assert np.allclose(er.forces[:3], T_sigma(a) @ want, rtol=1e-9, atol=1e-9 * abs(want).max())
    assert np.allclose(sc.disp[r.fm.gindex[5], :2], [ex * 1.6 + 0.5 * gxy * 1.3, ey * 1.3 + 0.5 * gxy * 1.6], rtol=1e-9)


def test_cantilever_tip_load():
    r, sc = run(plate_bdf(10.0, 1.0, 20, 2, props=iso(1e7, 0.0, 0.1), bc="cantilever", tip_force=(0, 0, 1.0)))
    w = sc.disp[r.fm.gindex[21], 2]
    assert w == pytest.approx(1 * 10 ** 3 / (3 * 1e7 * 0.1 ** 3 / 12), rel=2e-3)
    assert np.allclose(sc.applied + sc.reaction_sum, 0, atol=1e-8)


@pytest.mark.parametrize("tria", [False, True])
def test_simply_supported_plate_navier(tria):
    D = 1e7 * 0.01 ** 3 / (12 * (1 - 0.09))
    r, sc = run(plate_bdf(1.0, 1.0, 16, 16, props=iso(1e7, 0.3, 0.01), bc="ss", pressure=1.0, tria=tria))
    w = sc.disp[r.fm.gindex[centre(16)], 2]
    assert w == pytest.approx(0.00406235 / D, rel=0.01)


@pytest.mark.parametrize("t", [0.01, 0.0001])
def test_no_shear_locking_thin_plates(t):
    """Deflection normalized by the thin-plate solution does not collapse as the plate gets thinner."""
    D = 1e7 * t ** 3 / (12 * (1 - 0.09))
    for tria in (False, True):
        r, sc = run(plate_bdf(1.0, 1.0, 8, 8, props=iso(1e7, 0.3, t), bc="ss", pressure=1.0, tria=tria))
        ratio = sc.disp[r.fm.gindex[centre(8)], 2] / (0.00406235 / D)
        assert 0.94 < ratio < 1.02


def navier_orthotropic(D, a, b, q, terms=60):
    w = 0.0
    for m in range(1, terms, 2):
        for n in range(1, terms, 2):
            den = D[0, 0] * (m / a) ** 4 + 2 * (D[0, 1] + 2 * D[2, 2]) * (m / a) ** 2 * (n / b) ** 2 + D[1, 1] * (n / b) ** 4
            w += 16 * q / (math.pi ** 6 * m * n) / den * math.sin(m * math.pi / 2) * math.sin(n * math.pi / 2)
    return w


def test_cross_ply_plate_navier():
    """[0/90]s AS4 plate (mm, MPa), simply supported, uniform pressure: centre deflection vs the Navier series."""
    t = 0.125
    props = mat8_card(1, AS4, "SI") + "\n" + pcomp_card(1, 1, [0, 90, 90, 0], t)
    r, sc = run(plate_bdf(300.0, 200.0, 24, 16, props=props, bc="ss", pressure=1e-4))
    lam = Laminate.from_notation("[0/90]s", AS4, t_ply=t)
    wn = navier_orthotropic(lam.D, 300.0, 200.0, 1e-4)
    g = 1 + 12 + 8 * 25
    assert sc.disp[r.fm.gindex[g], 2] == pytest.approx(wn, rel=0.01)


@pytest.mark.parametrize("tria,tol", [(False, 0.02), (True, 0.03)])
def test_scordelis_lo_roof(tria, tol):
    """MacNeal-Harder benchmark, pressure given a direction vector (self weight straight down)."""
    r, sc = run(scordelis_lo_bdf(16, tria))
    w = sc.disp_basic[r.fm.gindex[17], 2]
    assert w == pytest.approx(-0.3024, rel=tol)
    assert np.allclose(sc.applied + sc.reaction_sum, 0, atol=1e-6 * abs(sc.applied).max())
    total = 90.0 * 25.0 * 25.0 * math.radians(40.0)           # weight of the quarter
    assert -sc.applied[2] == pytest.approx(total, rel=2e-3)


# ------------------------------------------------------------------ the design-project tube
@pytest.fixture(scope="module")
def tube():
    return fem.solve(bdf.read_bdf(tube_bdf(n_circ=36, n_len=24)), criterion="max_strain")


def test_tube_matches_thin_wall_beam_theory(tube):
    sc, fm = tube.subcases[0], tube.fm
    assert np.allclose(sc.applied + sc.reaction_sum, 0, atol=1e-6 * abs(sc.applied).max())
    lam = Laminate.from_notation("[(0/±45/90)_2/(0/±45)_2/0_4]s", AS4)
    h = lam.h / INCH
    Rm = 4.0 - h / 2
    j = 12                                                    # mid-length ring
    xc = (j + 0.5) * 36.0 / 24
    for k in range(0, 36, 3):
        er = sc.elements[j * 36 + k]
        th = math.radians((k + 0.5) * 10.0)
        Nx = 65000 / (2 * math.pi * Rm) + 8000 * (36 - xc) * math.cos(th) / (math.pi * Rm ** 2)
        Nxy = 275000 / (2 * math.pi * Rm ** 2) + 8000 * math.sin(th) / (math.pi * Rm)
        assert er.forces[0] == pytest.approx(Nx, abs=0.01 * 5600)
        assert er.forces[2] == pytest.approx(Nxy, abs=0.01 * 3500)
    tr = check_tube(lam, TubeGeometry(8 * INCH, 36 * INCH), TubeLoads(T=275000 * LBF * INCH, P=65000 * LBF, V=8000 * LBF))
    tip = sc.disp_basic[fm.gindex[100000]]
    assert -tip[2] == pytest.approx(tr.tip_deflection / INCH, rel=0.01)
    assert math.degrees(tip[3]) == pytest.approx(tr.tip_twist_deg, rel=0.01)
    assert tip[0] == pytest.approx(tr.stretch / INCH, rel=0.01)


def test_tube_ply_check_agrees_with_clt(tube):
    """An element's R is the CLT R of its own resultants (same laminate, criterion and strengths)."""
    from layuplab.analysis import LoadCase, first_ply_failure
    from layuplab.clt import Ply
    sc = tube.subcases[0]
    sec = tube.fm.sections[1]
    lam = Laminate([Ply(th, m, t) for m, t, th, _ in sec.plies])        # the MAT8 laminate, in psi and inches
    for k in (0, 9, 18):
        er = sc.elements[12 * 36 + k]
        R, _, _ = first_ply_failure(lam, LoadCase(N=tuple(er.forces[:3]), M=tuple(er.forces[3:6])), "max_strain")
        assert er.R == pytest.approx(R, rel=1e-6)
    assert sc.critical.R < min(e.R for e in sc.elements[12 * 36:13 * 36])    # the clamped root governs


def test_rbe3_tip_is_more_flexible_than_rbe2():
    r2 = fem.solve(bdf.read_bdf(tube_bdf(n_circ=24, n_len=8, tip="RBE2")))
    r3 = fem.solve(bdf.read_bdf(tube_bdf(n_circ=24, n_len=8, tip="RBE3")))
    w2 = r2.subcases[0].disp_basic[r2.fm.gindex[100000], 2]
    w3 = r3.subcases[0].disp_basic[r3.fm.gindex[100000], 2]
    assert abs(w3) > abs(w2)
    for r in (r2, r3):
        sc = r.subcases[0]
        assert np.allclose(sc.applied + sc.reaction_sum, 0, atol=1e-6 * abs(sc.applied).max())


def test_angled_point_load_subcase():
    r = fem.solve(bdf.read_bdf(tube_bdf(n_circ=24, n_len=8, angled=(1000.0, 0.0, 0.6, -0.8))))
    sc2 = r.subcases[1]
    assert sc2.applied[:3] == pytest.approx([0.0, 600.0, -800.0])
    assert np.allclose(sc2.applied + sc2.reaction_sum, 0, atol=1e-6 * 36000)


# ------------------------------------------------------------------ thermal
def test_free_laminate_under_temperature_matches_clt_residual():
    props = mat8_card(1, AS4, "SI") + "\n" + pcomp_card(1, 1, [0, 45, -45, 90, 90, -45, 45, 0], 0.125)
    txt = plate_bdf(100.0, 50.0, 4, 2, props=props, bc="cantilever").replace("  LOAD = 10", "  TEMP(LOAD) = 5")
    txt = txt.replace("ENDDATA", card("TEMPD", 5, -150.0) + "\nENDDATA")
    # only clamp one corner grid fully, the rest free: statically determinate
    txt = "\n".join(l for l in txt.splitlines() if not l.startswith("SPC1")).replace("ENDDATA", card("SPC1", 20, "123456", 1) + "\nENDDATA")
    r, sc = run(txt)
    lam = Laminate.from_notation("[0/45/-45/90]s", AS4, t_ply=0.125)
    want = lam.solve(dT=-150.0)
    for er in sc.elements:
        assert np.allclose(er.forces[:6], 0, atol=1e-6)
        for p, w in zip(er.plies, want.plies):
            assert np.allclose(p["s"], w.stress_12[1], rtol=1e-6, atol=1e-6)


def test_cure_residual_matches_an_unrestrained_temperature_load():
    """residual_dT on a clamped plate gives each ply the free-laminate residual, as a TEMPD on a free plate does."""
    props = mat8_card(1, AS4, "SI") + "\n" + pcomp_card(1, 1, [0, 45, -45, 90, 90, -45, 45, 0], 0.125)
    txt = plate_bdf(100.0, 50.0, 4, 2, props=props, bc="cantilever", tip_force=(0, 0, 1e-9))
    r, sc = run(txt, residual_dT=-150.0)
    want = Laminate.from_notation("[0/45/-45/90]s", AS4, t_ply=0.125).solve(dT=-150.0)
    for er in sc.elements:
        for p, w in zip(er.plies, want.plies):
            assert np.allclose(p["s"], w.stress_12[1], rtol=1e-6, atol=1e-6)
    assert any("Cure residual" in n for n in sc.notes)


def test_restrained_plate_carries_minus_NT():
    props = mat8_card(1, AS4, "SI") + "\n" + pcomp_card(1, 1, [0, 90, 90, 0], 0.125)
    txt = plate_bdf(40.0, 40.0, 4, 4, props=props, bc="clamped").replace("  LOAD = 10", "  TEMP(LOAD) = 5")
    txt = txt.replace("ENDDATA", card("TEMPD", 5, 100.0) + "\nENDDATA")
    txt = "\n".join(l if not l.startswith("SPC1") else l.replace(",123456,", ",12,") for l in txt.splitlines())
    txt = txt.replace("ENDDATA", card("SPC1", 20, "3456", *range(1, 26)) + "\nENDDATA")
    r, sc = run(txt)
    NT, _ = Laminate.from_notation("[0/90]s", AS4, t_ply=0.125).free_strain_resultants(100.0)
    for er in sc.elements:
        assert np.allclose(er.forces[:3], -NT, rtol=1e-6)


# ------------------------------------------------------------------ supports, systems, loads
def test_enforced_displacement_reaction():
    txt = plate_bdf(10.0, 1.0, 20, 2, props=iso(1e7, 0.0, 0.1), bc="cantilever")
    tip = [21, 42, 63]
    txt = txt.replace("ENDDATA", "\n".join(card("SPC", 20, g, "3", 0.01) for g in tip) + "\nENDDATA")
    r, sc = run(txt)
    F = sum(sc.reactions[g][2] for g in tip)
    assert F == pytest.approx(3 * 1e7 * (0.1 ** 3 / 12) * 0.01 / 1000, rel=3e-3)


def test_local_displacement_systems_give_the_same_answer():
    base = plate_bdf(10.0, 1.0, 10, 2, props=iso(1e7, 0.3, 0.1), bc="cantilever", tip_force=(0, 0, 1.0))
    r0, s0 = run(base)
    # tip grids in a system rotated 30 deg about x, the root in a cylindrical system about z
    cs = card("CORD2R", 7, 0, 0, 0, 0, 0, -0.5, math.sqrt(3) / 2, 1, 0, 0) + "\n" + card("CORD2C", 8, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0)
    out = []
    for ln in base.splitlines():
        if ln.startswith("GRID,"):
            p = ln.split(",")
            g = int(p[1])
            cd = 7 if g in (11, 22, 33) else (8 if g in (1, 12, 23) else 0)
            p += [""] * (7 - len(p)) if len(p) < 7 else []
            ln = ",".join(p[:6] + [str(cd)])
        out.append(ln)
    txt = "\n".join(out).replace("ENDDATA", cs + "\nENDDATA")
    r1, s1 = run(txt)
    assert np.allclose(s1.disp_basic, s0.disp_basic, atol=1e-12 + 1e-9 * abs(s0.disp_basic).max())


def test_mcid_and_theta_give_the_same_laminate():
    props = mat8_card(1, AS4, "SI") + "\n" + pcomp_card(1, 1, [0, 0], 0.125)
    a = plate_bdf(50.0, 50.0, 4, 4, props=props, bc="cantilever", tip_force=(10.0, 3.0, 0.5), theta=30.0)
    b = a.replace(",30.", ",9")
    b = b.replace("ENDDATA", card("CORD2R", 9, 0, 0, 0, 0, 0, 0, 1, math.cos(math.radians(30)), math.sin(math.radians(30)), 0) + "\nENDDATA")
    ra, sa = run(a)
    rb, sb = run(b)
    assert np.allclose(sa.disp, sb.disp, rtol=1e-7, atol=1e-14)   # the CORD2R points carry 9 digits


def test_gravity_and_load_combination():
    txt = plate_bdf(10.0, 1.0, 5, 1, props=card("MAT1", 1, 1e7, None, 0.3, 0.1) + "\n" + card("PSHELL", 1, 1, 0.1, 1, None, 1),
                    bc="cantilever").replace("  LOAD = 10", "  LOAD = 50")
    txt = txt.replace("ENDDATA", card("GRAV", 11, 0, 386.0, 0, 0, -1) + "\n" + card("LOAD", 50, 2.0, 0.5, 11) + "\nENDDATA")
    r, sc = run(txt)
    weight = 0.1 * 0.1 * 10.0 * 386.0
    assert -sc.applied[2] == pytest.approx(weight * 2.0 * 0.5)
    assert np.allclose(sc.applied + sc.reaction_sum, 0, atol=1e-8 * weight)


def test_pshell_von_mises_strength_ratio():
    txt = plate_bdf(10.0, 2.0, 4, 2, props=iso(1e7, 0.3, 0.1, st=40000.0), bc="cantilever", tip_force=(500.0, 0, 0))
    r, sc = run(txt)
    sigma = 500.0 / (2.0 * 0.1)
    mid = [e for e in sc.elements if e.eid in (2, 6)]
    for er in mid:
        assert er.R == pytest.approx(40000.0 / sigma, rel=0.02)
        assert er.mode == "Yield"


# ------------------------------------------------------------------ reader
def test_small_large_and_free_field_cards():
    deck = """$ a comment
BEGIN BULK
GRID           1       0      0.      0.      0.
GRID*                  2               0             1.0              0.
*                     0.
GRID,3,,1.,1.,0.
GRID           4       0      0.     1.0      0.
CQUAD4         1       1       1       2       3       4    30.0
MAT8           1   1.5+7    1.-3      .3   7.5+5
PSHELL         1       1    .125
ENDDATA
"""
    m = bdf.read_bdf(deck)
    assert np.allclose(m.grids[2].xb, [1, 0, 0]) and np.allclose(m.grids[3].xb, [1, 1, 0])
    assert m.shells[1].theta == 30.0 and m.shells[1].nodes == [1, 2, 3, 4]
    assert m.mat8[1].E1 == 1.5e7 and m.mat8[1].E2 == 1e-3 and m.mat8[1].G12 == 7.5e5
    assert bdf.nastran_float("-2.5-3") == -2.5e-3 and bdf.nastran_float("4.+2") == 400.0


def test_unsupported_cards_are_reported():
    m = bdf.read_bdf("BEGIN BULK\nGRID,1,,0.,0.,0.\nCBAR,5,1,1,2\nCBAR,6,1,1,2\nCHEXA,9,1,1,2,3,4,5,6\nENDDATA\n")
    assert m.ignored == {"CBAR": 2, "CHEXA": 1}


def test_mechanism_is_reported():
    txt = plate_bdf(10.0, 1.0, 4, 1, props=iso(1e7, 0.3, 0.1), bc="cantilever", tip_force=(0, 0, 1.0))
    txt = "\n".join(l for l in txt.splitlines() if not l.startswith("SPC1"))
    with pytest.raises(fem.FEMError, match="not fully supported"):
        run(txt)


def test_mixed_tape_and_cloth_tube_model():
    """A tagged layup writes one MAT8 per material and each ply's own thickness; the shell model still matches beam
    theory away from the root."""
    lay, mats = "[45@C/0/0@C/0_2/0@C/0/0@C/45_3@C/0@C/45_2@C]s", {"C": "AS4/3501-6 cloth (AE project)"}
    text = tube_bdf(layup=lay, materials=mats, n_circ=36, n_len=24)
    model = bdf.read_bdf(text)
    assert len(model.mat8) == 2
    p = model.pcomps[1]
    lam = Laminate.from_notation(lay, AS4, materials=mats)
    assert sum(pl[1] for pl in p.plies) == pytest.approx(lam.h / INCH)
    r = fem.solve(model, criterion="hashin")
    sc, fm = r.subcases[0], r.fm
    tr = check_tube(lam, TubeGeometry(8 * INCH, 36 * INCH), TubeLoads(T=275000 * LBF * INCH, P=65000 * LBF, V=8000 * LBF))
    tip = sc.disp_basic[fm.gindex[100000]]
    assert -tip[2] == pytest.approx(tr.tip_deflection / INCH, rel=0.015)
    assert math.degrees(tip[3]) == pytest.approx(tr.tip_twist_deg, rel=0.015)


def test_descending_thru_is_rejected():
    deck = "BEGIN BULK\nGRID,1,,0.,0.,0.\nSPC1,1,123456,10,THRU,5\nENDDATA\n"
    m = bdf.read_bdf(deck)
    assert any("invalid range" in w for w in m.warnings)
