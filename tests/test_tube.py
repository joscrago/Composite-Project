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
