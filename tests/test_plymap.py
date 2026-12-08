"""Ply map (tube with ply drops): reduces to the uniform tube, satisfies equilibrium, and integrates stiffness."""
import json

import numpy as np
import pytest

from layuplab.analysis import Settings
from layuplab.materials import LBF
from layuplab.plymap import (PlyExtent, buckling, drop_table, from_spec, ply_areas, ply_map, regions, section,
                             section_loads, stiffness, strength_map, weight)
from layuplab.tube import TubeGeometry, TubeLoads, check_tube, running_loads

IN = 25.4
G = TubeGeometry(8 * IN, 36 * IN)
LD = TubeLoads(275000 * LBF * IN, 65000 * LBF, 8000 * LBF)
LAY = "[0_4@B/45@B/0_2/45@B/0_4/45@B/0_2]s"
TAPE, CLOTH = "AS4/3501-6 tape (AE project)", {"B": "AS4/3501-6 cloth (AE project)"}
DT = -155.5556


def dropped():
    """Two core tape plies dropped past 18 in, and two more only on the sides (60–120° and 240–300°) past 6 in."""
    return ply_map(LAY, TAPE, G, {15: PlyExtent(x1=18 * IN), 12: PlyExtent(x0=0, x1=6 * IN),
                                  11: PlyExtent(th0=300, th1=60), 10: PlyExtent(th0=120, th1=240)},
                   materials=CLOTH)


def test_uniform_map_is_the_tube_check():
    pm = ply_map(LAY, TAPE, G, materials=CLOTH)
    for x in (0.0, 12 * IN, 36 * IN):
        _, Nx, Nxy, _ = section_loads(pm, LD, x)
        _, Nx2, Nxy2 = running_loads(G, LD, pm.lam.h, x)
        assert np.allclose(Nx, Nx2, atol=1e-9) and np.allclose(Nxy, Nxy2, atol=1e-9)
    m = strength_map(pm, LD, Settings("hashin"), dT=DT, nx=4)
    r = check_tube(pm.lam, G, LD, Settings("hashin"), dT=DT)
    assert m.critical.R == pytest.approx(r.critical.R, rel=1e-12)
    s = stiffness(pm, LD)
    assert (s.tip_deflection, s.tip_twist_deg, s.stretch) == pytest.approx((r.tip_deflection, r.tip_twist_deg, r.stretch),
                                                                           rel=1e-12)
    assert buckling(pm, LD).load_factor == pytest.approx(r.buckling.load_factor, rel=1e-12)
    assert weight(pm) / 453.59237 == pytest.approx(0.0578 * 2 * np.pi * (4 - 0.0955) * 0.191 * 36, rel=1e-3)


def test_partial_wall_satisfies_equilibrium():
    pm = dropped()
    for x in (2 * IN, 10 * IN, 30 * IN):
        th, Nx, Nxy, s = section_loads(pm, LD, x, n=360)
        t = np.radians(th)
        d = 2 * np.pi / 360
        P = np.sum(Nx * s.R * d)
        M = np.sum(Nx * s.R * np.cos(t) * s.R * d)
        Fz = np.sum(-(Nxy - LD.T / (2 * s.Am)) * np.sin(t) * s.R * d)
        T = np.sum(Nxy * s.R * s.R * d)
        assert P == pytest.approx(LD.P, rel=2e-3)
        assert M == pytest.approx(LD.V * (G.L - x), rel=2e-3)
        assert Fz == pytest.approx(-LD.V, rel=5e-3)
        assert T == pytest.approx(LD.T, rel=2e-3)
        # where the wall is thinner it carries less axial load than its neighbours at the same z
        if x > 6 * IN:
            j_side, j_top = 90, 0
            assert s.k[j_side] < s.k[j_top]


def test_stiffness_integrates_the_sections():
    pm = dropped()
    s = stiffness(pm, LD)
    xs = np.linspace(0, G.L, 4001)
    kap, a66i, inv_gas = [], [], []
    for x in xs:
        sec = section(pm, float(x))
        e0, k = np.linalg.solve(sec.K, [LD.P, LD.V * (G.L - x)])
        kap.append(k)
        a66i.append(LD.T / (4 * sec.Am ** 2 / np.sum(sec.a66 * sec.R * 2 * np.pi / 72)))
    w = np.trapezoid(np.array(kap) * (G.L - xs), xs)
    phi = np.trapezoid(a66i, xs)
    assert s.tip_deflection_bending == pytest.approx(w, rel=2e-3)
    assert s.tip_twist_deg == pytest.approx(np.degrees(phi), rel=2e-3)
    full = stiffness(ply_map(LAY, TAPE, G, materials=CLOTH), LD)
    assert s.tip_deflection > full.tip_deflection and s.tip_twist_deg > full.tip_twist_deg


def test_drops_change_the_map_where_they_are():
    pm = dropped()
    m = strength_map(pm, LD, Settings("hashin"), dT=DT, nx=7)
    full = strength_map(ply_map(LAY, TAPE, G, materials=CLOTH), LD, Settings("hashin"), dT=DT, xs=m.xs)
    side = int(np.argmin(np.abs(m.theta - 90)))
    i = m.xs.index(30 * IN) if 30 * IN in m.xs else int(np.argmin(np.abs(np.array(m.xs) - 30 * IN)))
    assert m.R[i, side] < full.R[i, side]
    p = [q for q in m.points if q.x == m.xs[i] and q.theta == 90.0][0]
    assert p.n_plies == 30 - 8               # pairs 15/16 (past 18 in), 12/19 (past 6 in), 11/20 and 10/21 (off the sides)
    assert set(p.plies) <= set(range(1, 31))
    rows = drop_table(pm)
    assert rows[14]["x1"] == pytest.approx(18 * IN) and rows[15]["x1"] == pytest.approx(18 * IN)
    assert rows[0]["full"] and not rows[10]["full"]
    assert weight(pm) < weight(ply_map(LAY, TAPE, G, materials=CLOTH))
    r = regions(pm)
    assert abs(sum(q["fraction"] for q in r) - 1) < 1e-12
    assert buckling(pm, LD).load_factor < buckling(ply_map(LAY, TAPE, G, materials=CLOTH), LD).load_factor


def test_wrapping_extent_and_areas():
    e = PlyExtent(th0=300, th1=60)
    assert e.covers_th(0) and e.covers_th(330) and e.covers_th(59) and not e.covers_th(60) and not e.covers_th(180)
    assert e.arc() == 120
    pm = ply_map(LAY, TAPE, G, {1: PlyExtent(x1=18 * IN, th0=300, th1=60)}, materials=CLOTH)
    A = ply_areas(pm)
    # ply 1 does not cover the middle of ply 2 (x = 18 in, θ = 180°), so ply 2 lies on the outer mold line too
    assert A[0] / A[1] == pytest.approx((18 / 36) * (120 / 360))
    # ...while ply 3 lies under ply 2 only
    assert A[2] / A[1] == pytest.approx((4 - 1.5 * 0.0077) / (4 - 0.5 * 0.0077))
    # two pieces of one layer (top and bottom bands) sit at the same radius
    pm2 = ply_map("[0_4@B/45@B/0_2/45@B/0_4/45@B/0/0/0]s", TAPE, G,
                  {14: PlyExtent(th0=270, th1=90), 15: PlyExtent(th0=90, th1=270)}, materials=CLOTH)
    A2 = ply_areas(pm2)
    assert A2[13] == pytest.approx(A2[14]) and sum(A2[13:15]) == pytest.approx(ply_areas(ply_map(LAY, TAPE, G, materials=CLOTH))[13])
    # the mirror ply (innermost) covers the same patch at a smaller radius
    assert A[-1] / A[0] == pytest.approx((4 - 0.191 + 0.5 * 0.0077) / (4 - 0.5 * 0.0077))


def test_spec_round_trip(tmp_path):
    spec = {"layup": LAY, "material": TAPE, "materials": CLOTH, "OD": 8, "L": 36, "units": "US",
            "plies": [{"ply": 15, "x1": 18}, {"ply": 11, "th0": 300, "th1": 60}]}
    pm = from_spec(spec, "US")
    assert pm.extents[14].x1 == pytest.approx(18 * IN) and pm.extents[15].x1 == pytest.approx(18 * IN)
    assert pm.extents[10].th0 == 300 and pm.extents[19].th1 == 60
    path = tmp_path / "map.json"
    path.write_text(json.dumps(spec))
    from layuplab.cli import main
    assert main(["plymap", str(path), "--nx", "5", "--dT", "-280"]) == 0
