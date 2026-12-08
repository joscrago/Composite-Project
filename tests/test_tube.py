"""Tube module: running loads satisfy equilibrium with the section loads; section stiffness formulas."""
import numpy as np
import pytest

from layuplab.analysis import LoadCase, Settings, first_ply_failure
from layuplab.clt import Laminate
from layuplab.design import lightest_layup
from layuplab.tube import TubeGeometry, TubeLoads, check_tube, mid_radius, running_loads, station_loads

IN, LBF = 25.4, 4.4482216152605
GEOM = TubeGeometry(OD=8 * IN, L=36 * IN)                       # the AE design project
LOADS = TubeLoads(T=275000 * LBF * IN, P=65000 * LBF, V=8000 * LBF)


def test_running_loads_closed_form():
    h = 3.0
    R = mid_radius(GEOM.OD, h)
    th, Nx, Nxy = running_loads(GEOM, LOADS, h, x=0.0, n=8)
    M = LOADS.V * GEOM.L
    assert Nx[0] == pytest.approx(LOADS.P / (2 * np.pi * R) + M / (np.pi * R ** 2))       # top
    assert Nx[4] == pytest.approx(LOADS.P / (2 * np.pi * R) - M / (np.pi * R ** 2))       # bottom
    assert Nxy[2] == pytest.approx(LOADS.T / (2 * np.pi * R ** 2) + LOADS.V / (np.pi * R))  # side, θ = 90°


def test_running_loads_reproduce_section_loads():
    h, n = 3.0, 720
    R = mid_radius(GEOM.OD, h)
    x = 200.0
    th, Nx, Nxy = running_loads(GEOM, LOADS, h, x=x, n=n)
    t = np.radians(th)
    ds = 2 * np.pi * R / n
    assert np.sum(Nx) * ds == pytest.approx(LOADS.P)                                  # axial force
    assert np.sum(Nx * R * np.cos(t)) * ds == pytest.approx(LOADS.V * (GEOM.L - x))   # bending moment
    assert np.sum(Nxy * R) * ds == pytest.approx(LOADS.T)                            # torque
    assert np.sum(Nxy * np.sin(t)) * ds == pytest.approx(LOADS.V)                    # transverse shear


def test_section_stiffness_and_tip_response():
    lam = Laminate.from_notation("[±45/0_4/90/0_2/±45/0_2]s", "as4 tape")
    r = check_tube(lam, GEOM, LOADS, Settings("max_strain"), n=24)
    c = lam.engineering_constants()
    R = mid_radius(GEOM.OD, lam.h)
    assert r.EI == pytest.approx(c["Ex"] * lam.h * np.pi * R ** 3)
    assert r.GJ == pytest.approx(c["Gxy"] * lam.h * 2 * np.pi * R ** 3)
    assert r.tip_deflection_bending == pytest.approx(LOADS.V * GEOM.L ** 3 / (3 * r.EI))
    assert r.tip_twist_deg == pytest.approx(np.degrees(LOADS.T * GEOM.L / r.GJ))
    # the critical station is the smallest R around the circumference (not necessarily the top: the
    # shear flows from torsion and the tip load add on one side), and its R matches a direct check
    assert r.critical.R == min(s.R for s in r.stations)
    direct = first_ply_failure(lam, LoadCase(N=(r.critical.Nx, 0, r.critical.Nxy)), "max_strain")[0]
    assert r.critical.R == pytest.approx(direct)


def test_multi_case_lightest_matches_per_case_check():
    load_fn = lambda h: station_loads(GEOM, LOADS, h, n=12)                       # noqa: E731
    r = lightest_layup("as4 tape", load_fn, Settings("max_strain"), angles=(0, 45, 90), max_plies=40)
    top = r.passing[0]
    lam = Laminate.from_notation(top.notation, "as4 tape")
    per_case = min(first_ply_failure(lam, c, "max_strain")[0] for c in load_fn(lam.h))
    assert top.R == pytest.approx(per_case) and top.R >= 1
    smaller = r.best_by_count.get(r.n_plies - 2) or r.best_by_count.get(r.n_plies - 1)
    assert smaller is None or smaller.R < 1


# ------------------------------------------------------------------ buckling and the root edge (hand method)
from layuplab.materials import Lamina  # noqa: E402
from layuplab.tube import clamp_edge, tube_buckling  # noqa: E402

CAND = "[(0/±45/90)_2/(0/±45)_2/0_4]s"
HYB = "[45@C/0/0@C/0_2/0@C/0/0@C/45_3@C/0@C/45_2@C]s"
CLOTH = {"C": "AS4/3501-6 cloth (AE project)"}
PSI = 0.006894757293168361


def test_buckling_reproduces_the_design_doc_hand_numbers():
    """Step 13 of the design-project solution: Donnell axial search, SP-8007 knockdowns and torsion formula."""
    lam = Laminate.from_notation(CAND, "AS4/3501-6 tape (AE project)")
    b = tube_buckling(lam, GEOM, LOADS)
    assert b.Ncr / (LBF / IN) == pytest.approx(37149, rel=1e-4)
    assert (b.m, b.n) == (21, 0)
    assert b.T_cr / (LBF * IN) == pytest.approx(785435, rel=1e-5)
    assert b.gamma_bending == pytest.approx(1 - 0.731 * (1 - np.exp(-b.phi)))
    assert b.load_factor == pytest.approx(1.431, abs=5e-4)
    assert b.load_factor_bottom == pytest.approx(1.722, abs=5e-4)
    # λ solves the interaction exactly
    for lf, Rs in ((b.load_factor, b.Rs_side), (b.load_factor_bottom, b.Rs_bottom)):
        assert lf * b.Rc + (lf * Rs) ** 2 == pytest.approx(1.0)
    re = tube_buckling(Laminate.from_notation("[±45/90/0/±45/90/0/±45/0_2/±45/0_4]s", "AS4/3501-6 tape (AE project)"),
                       GEOM, LOADS)
    assert (re.load_factor, re.load_factor_bottom) == pytest.approx((1.510, 1.812), abs=5e-4)


def test_donnell_search_matches_the_isotropic_classical_load():
    """An isotropic wall: the minimum over m, n is the classical E t²/(R √(3(1 − ν²)))."""
    E, nu = 70000.0, 0.3
    iso = Lamina("iso", E1=E, E2=E, G12=E / (2 * (1 + nu)), nu12=nu, Xt=500, Xc=500, Yt=500, Yc=500, S=300, t_ply=0.5)
    lam = Laminate.from_notation("[0_4]", iso)
    g = TubeGeometry(OD=500.0, L=1000.0)
    b = tube_buckling(lam, g, TubeLoads(P=-1000.0))
    R, t = mid_radius(g.OD, lam.h), lam.h
    assert b.Ncr == pytest.approx(E * t ** 2 / (R * np.sqrt(3 * (1 - nu ** 2))), rel=2e-3)
    assert b.Rs_side == 0 and b.load_factor == pytest.approx(1 / b.Rc)
    # axial compression uses the axial knockdown
    assert b.Rc == pytest.approx(1000.0 / (2 * np.pi * R) / (b.gamma_axial * b.Ncr))


def test_clamp_edge_reproduces_step_16():
    lam = Laminate.from_notation(CAND, "AS4/3501-6 tape (AE project)")
    c = clamp_edge(lam, GEOM, LOADS)
    assert c.theta == 0.0 and c.eps_y * 1e6 == pytest.approx(-1829.2, abs=0.1)
    assert c.decay_length / IN == pytest.approx(2.381, abs=1e-3)
    assert c.Qx0 / (LBF / IN) == pytest.approx(350.0, abs=0.1)
    assert c.tau_factor == pytest.approx(1.527, abs=1e-3)
    assert c.tau_max / PSI == pytest.approx(2856, abs=1)
    assert c.R == pytest.approx(6.85, abs=0.01)
    # isotropic wall: the peak is 1.5 Qx/h at the mid-plane
    E = 70000.0
    iso = Lamina("iso", E1=E, E2=E, G12=E / 2.6, nu12=0.3, Xt=500, Xc=500, Yt=500, Yc=500, S=300, t_ply=0.5)
    ci = clamp_edge(Laminate.from_notation("[0_6]", iso), TubeGeometry(500.0, 1000.0), TubeLoads(P=1e5))
    assert ci.tau_factor == pytest.approx(1.5, rel=1e-3) and abs(ci.z_max) < 1e-9


def test_mixed_tape_and_cloth_tube():
    """Tagged cloth plies carry their own stiffness, thickness and strengths through the tube check."""
    lam = Laminate.from_notation(HYB, "AS4/3501-6 tape (AE project)", materials=CLOTH)
    assert len(lam.plies) == 28 and lam.h / IN == pytest.approx(8 * 0.0052 + 20 * 0.0077)
    r = check_tube(lam, GEOM, LOADS, Settings("hashin"), dT=-155.5556)
    c = r.critical
    # each station's R is a plain laminate check with each ply's own material
    direct = first_ply_failure(lam, LoadCase(N=(c.Nx, 0, c.Nxy), dT=-155.5556), "hashin")[0]
    assert c.R == pytest.approx(direct)
    assert r.buckling.load_factor == pytest.approx(tube_buckling(lam, GEOM, LOADS).load_factor)
    # the cloth only plies at ±45 and 0/90: no matrix-dominated tape ply, so cure residual stress barely moves R
    r0 = check_tube(lam, GEOM, LOADS, Settings("hashin"))
    assert c.R > 0.9 * r0.critical.R
    # fully reversed torque: same R (cloth ±45 is balanced in one ply)
    rr = check_tube(lam, GEOM, TubeLoads(T=-LOADS.T, P=LOADS.P, V=LOADS.V), Settings("hashin"), dT=-155.5556)
    assert rr.critical.R == pytest.approx(c.R, rel=1e-9)


def test_cli_tube_accepts_cloth_plies(capsys):
    from layuplab.cli import main
    rc = main(["tube", HYB, "-m", "as4 tape", "--mat", "C=as4 cloth", "--OD", "8", "--L", "36", "--T", "275000",
               "--P", "65000", "--V", "8000", "--units", "US"])
    out = capsys.readouterr().out
    assert rc == 0 and "28 plies" in out and "load factor to buckling" in out and "Rigid-clamp edge" in out


def test_cli_parse_counts_cloth_in_both_directions(capsys):
    from layuplab.cli import main
    assert main(["parse", "[0_4@C/45@C/0_2/45@C/0_4/45@C/0_2]s", "-m", "as4 tape", "--mat", "C=as4 cloth"]) == 0
    assert "66.7 / 20.0 / 13.3" in capsys.readouterr().out
