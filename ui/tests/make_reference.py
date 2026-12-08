"""Generate reference results from the Python engine for cross-validating the browser engine."""
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from layuplab.analysis import LoadCase, Settings, first_ply_failure, progressive_failure  # noqa: E402
from layuplab.clt import Laminate  # noqa: E402
from layuplab.failure import CRITERIA  # noqa: E402

CASES = [
    ("[0/±45/90]s", "T300/5208", (150, 50, 0), (0, 0, 0), -156),
    ("[0/±30/±60/90]s", "IM7/8552", (200, 0, 60), (0, 0, 0), -160),
    ("[±22.5/0_2]s", "E-glass/epoxy", (0, 0, 0), (25 * 4.4482216152605, 0, 0), -111),
    ("[0/90]2s", "T300/5208", (100, 0, 0), (0, 0, 0), 0),
    ("[±45]2s", "AS/3501", (0, 0, 80), (0, 0, 0), -150),
    ("[±60/0]s", "Kevlar49/epoxy", (-50, 20, 0), (0, 0, 0), -100),
    ("[0/90]", "T300/5208", (60, 0, 0), (2, 0, 0), -150),
    ("[45/0/-30/90/22.5]", "IM7/8552", (80, -30, 25), (1, -2, 0.5), -120),
    ("[90/0]s", "T300/5208", (100, 0, 0), (0, 0, 0), 0),
    ("[±30]2s", "T300/5208", (0, 100, 0), (0, 0, 0), -156),
    # mixed tape + cloth (material tags)
    ("[45@B/0_3/90]s", "AS4/3501-6 tape (AE project)", (300, 0, 120), (0, 0, 0), 0, {"B": "AS4/3501-6 cloth (AE project)"}),
    ("[(0/45)@B/±45/0_2/90]s", "AS4/3501-6 tape (AE project)", (150, -60, 80), (3, 0, 1), -150, {"B": "AS4/3501-6 cloth (AE project)"}),
    ("[45@K/0_2@G/90/0]s", "Std carbon/epoxy UD", (200, 50, 40), (0, 0, 0), -100, {"K": "Kevlar49/epoxy fabric", "G": "E-glass/epoxy fabric"}),
]


def arr(x):
    return np.asarray(x).tolist()


def fin(v):
    return v if np.isfinite(v) else None


out = []
for case_def in CASES:
    lay, mat, N, M, dT = case_def[:5]
    mats = case_def[5] if len(case_def) > 5 else {}
    lam = Laminate.from_notation(lay, mat, materials=mats)
    load = LoadCase(N=N, M=M, dT=dT)
    r = lam.solve(N=N, M=M, dT=dT)
    case = {"layup": lay, "material": mat, "materials": mats, "N": N, "M": M, "dT": dT,
            "A": arr(lam.A), "B": arr(lam.B), "D": arr(lam.D),
            "constants": lam.engineering_constants(), "thermal": lam.thermal_expansion(),
            "stress_12": [arr(p.stress_12) for p in r.plies], "eps0": arr(r.eps0), "kappa": arr(r.kappa),
            "fpf": {}, "progressive": {}}
    for c in CRITERIA:
        R, crit, ps = first_ply_failure(lam, load, c)
        case["fpf"][c] = {"R": fin(R), "plies": [p.ply for p in crit], "mode": crit[0].mode if crit else "",
                          "plyR": [fin(p.R) for p in ps]}
    for c in ("hashin", "tsai_wu", "max_stress"):
        pr = progressive_failure(lam, load, Settings(c))
        case["progressive"][c] = {"ultimate": fin(pr.ultimate), "fpf": fin(pr.fpf),
                                  "events": [{"R": e.load_factor, "plies": e.plies, "mode": e.mode, "trigger": e.trigger}
                                             for e in pr.events]}
    z, tx, ty = lam.interlaminar_shear(Qx=10.0, Qy=-4.0)
    case["ils"] = {"z": arr(z), "txz": arr(tx), "tyz": arr(ty)}
    case["free_edge"] = [fe["M"] for fe in lam.free_edge_indicator(r)]
    out.append(case)

from layuplab.materials import LIBRARY  # noqa: E402

lib = {k: {f: getattr(m, f) for f in ("E1", "E2", "G12", "nu12", "Xt", "Xc", "Yt", "Yc", "S", "e1t", "e1c", "e2t",
                                      "e2c", "g12u", "alpha1", "alpha2", "beta1", "beta2", "t_ply", "density", "form",
                                      "category")}
       for k, m in LIBRARY.items()}
# ---- notation, shorthand and family
from layuplab.layup import compact_notation, laminate_family, parse_layup  # noqa: E402
from layuplab.micromechanics import property_estimates  # noqa: E402
from layuplab.design import lightest_layup, stacking_order_search  # noqa: E402

codes = ["[-/+45, 90, +/-45, 0]os", "[2(45,0,-45),90_2,-45,0_2,45]s", "[45,-45,0,90]os", "([0,45,-45,22.5,-22.5,90]s)",
         "[45,-45,0,0,-45,45,90,45,-45,0,0,-45,45]", "[45,0,-45,90,45,0,-45,90,90,-45,0,45,90,-45,0,45]", "0_4",
         "[(0/90)_2/±45]s", "[0/±30/±60/90]s", "[±22.5/0_2]s", "[0/90]3", "[±45/±45/0/90/0]os", "[30/-60/15]",
         "[45/0/-45/90]3", "[0_2/90_2]"]
notation = [{"code": c, "angles": parse_layup(c), "short": compact_notation(parse_layup(c)),
             "family": laminate_family(parse_layup(c))} for c in codes]
micro = [dict(inp, **property_estimates(**inp)) for inp in (
    dict(E1f=40, G12f=8, nu12f=0.35, Em=0.5, num=0.3, Gm=0.2, Vf=v) for v in (0.5, 0.55, 0.6))]
micro.append(dict(dict(E1f=230e3, G12f=15e3, nu12f=0.2, Em=3.5e3, num=0.35, Vf=0.6, E2f=15e3),
                  **property_estimates(E1f=230e3, G12f=15e3, nu12f=0.2, Em=3.5e3, num=0.35, Vf=0.6, E2f=15e3)))
order = []
for lay, mat, term, mx in [("[0/45/-45/90/22.5/-22.5]s", "AS4/3501-6 tape (AE project)", "D66", True),
                           ("[0/45/-45/90/22.5/-22.5]s", "AS4/3501-6 tape (AE project)", "D11", False),
                           ("[0_2/±45/90]s", "T300/5208", "bend_twist", False),
                           ("[0/±45/90]os", "IM7/8552", "D22", True)]:
    r = stacking_order_search(Laminate.from_notation(lay, mat), term, mx)
    order.append({"layup": lay, "material": mat, "term": term, "maximize": mx, "n_orders": r.n_orders, "n_ties": r.n_ties,
                  "best": r.best[0].value, "best_notation": r.best[0].notation, "worst": r.worst.value, "current": r.current})
LBF, INLB = 4.4482216152605 / 25.4, 4.4482216152605
lightest = []
for mat, N, M, dT, crit, kw in [
        ("AS4/3501-6 tape (AE project)", (100 * LBF, -50 * LBF, 0), (25 * INLB, 0, 0), 0.0, "max_strain", dict(min_family=10)),
        ("AS4/3501-6 tape (AE project)", (100 * LBF, -50 * LBF, 0), (25 * INLB, 0, 0), 0.0, "max_strain", {}),
        ("AS4/3501-6 tape (AE project)", (3000 * LBF, 1000 * LBF, 1500 * LBF), (0, 0, 0), 0.0, "max_strain",
         dict(min_family=10, max_plies=40, angles=(0, 30, 45, 60, 90))),
        ("T300/5208", (300.0, 0, 80.0), (0, 0, 0), -150.0, "hashin", dict(min_family=10, max_plies=30)),
        ("IM7/8552", (100.0, 0, 0), (60.0, 0, 0), 0.0, "tsai_wu", dict(min_family=10, max_plies=14))]:
    r = lightest_layup(mat, LoadCase(N=N, M=M, dT=dT), Settings(crit), **kw)
    lightest.append({"material": mat, "N": N, "M": M, "dT": dT, "criterion": crit,
                     "opts": {k: (list(v) if isinstance(v, tuple) else v) for k, v in kw.items()},
                     "n_plies": r.n_plies, "R": [c.R for c in r.passing], "notation": [c.notation for c in r.passing],
                     "best_by_count": {str(n): c.R for n, c in r.best_by_count.items()}})

# ---- tube (design project geometry and loads, plus a variant)
from layuplab.tube import TubeGeometry, TubeLoads, check_tube, station_loads  # noqa: E402
IN, LB = 25.4, 4.4482216152605
tube = []
for lay, mat, geo, ld, x, dT, crit in [
        ("[±45/0_4/90/0_2/±45/0_2]s", "AS4/3501-6 tape (AE project)", (8 * IN, 36 * IN), (275000 * LB * IN, 65000 * LB, 8000 * LB), 0.0, 0.0, "max_strain"),
        ("[±45/0_4/90/0_2/±45/0_2]s", "AS4/3501-6 tape (AE project)", (8 * IN, 36 * IN), (275000 * LB * IN, -65000 * LB, 8000 * LB), 10 * IN, -155.0, "hashin"),
        ("[45@B/0_3/45@B/90]2s", "AS4/3501-6 tape (AE project)", (6 * IN, 30 * IN), (50000 * LB * IN, 10000 * LB, 1500 * LB), 0.0, 0.0, "tsai_wu"),
        ("[(0/±45/90)_2/(0/±45)_2/0_4]s", "AS4/3501-6 tape (AE project)", (8 * IN, 36 * IN), (275000 * LB * IN, 65000 * LB, 8000 * LB), 0.0, -155.5556, "hashin"),
        ("[45@B/0/0@B/0_2/0@B/0/0@B/45_3@B/0@B/45_2@B]s", "AS4/3501-6 tape (AE project)", (8 * IN, 36 * IN), (-275000 * LB * IN, 65000 * LB, 8000 * LB), 0.0, -155.5556, "max_strain"),
        ("[45@B/0/0@B/0_2/0@B/0/0@B/45_3@B/0@B/45_2@B]s", "AS4/3501-6 tape (AE project)", (8 * IN, 36 * IN), (0.0, -65000 * LB, 0.0), 12 * IN, 0.0, "hashin")]:
    mats = {"B": "AS4/3501-6 cloth (AE project)"} if "@B" in lay else None
    lam_t = Laminate.from_notation(lay, mat, materials=mats)
    g, l = TubeGeometry(*geo), TubeLoads(*ld)
    r = check_tube(lam_t, g, l, Settings(crit), x=x, n=36, dT=dT)
    tube.append({"layup": lay, "material": mat, "materials": mats, "geom": geo, "loads": ld, "x": x, "dT": dT, "criterion": crit,
                 "radius": r.radius, "EA": r.EA, "EI": r.EI, "GJ": r.GJ, "tip": r.tip_deflection, "twist": r.tip_twist_deg,
                 "Nx": [s.Nx for s in r.stations], "Nxy": [s.Nxy for s in r.stations], "R": [s.R for s in r.stations],
                 "crit_theta": r.critical.theta, "crit_R": r.critical.R, "crit_mode": r.critical.mode,
                 "buckling": {k: fin(getattr(r.buckling, k)) for k in ['Ncr', 'm', 'n', 'half_wave', 'phi', 'gamma_axial', 'gamma_bending', 'T_cr', 'Nxy_cr', 'Z', 'Nc_axial', 'Nc_bending', 'Nc_net', 'Rc', 'Ns_side', 'Ns_bottom', 'Rs_side', 'Rs_bottom', 'load_factor', 'load_factor_bottom']},
                 "clamp": {k: fin(getattr(r.clamp, k)) for k in ['beta', 'decay_length', 'theta', 'eps_y', 'w_inf', 'Mx0', 'Qx0', 'tau_factor', 'tau_max', 'z_max', 'ply', 'R']}})
from layuplab.design import lightest_layup as _ll  # noqa: E402
g0, l0 = TubeGeometry(8 * IN, 36 * IN), TubeLoads(275000 * LB * IN, 65000 * LB, 8000 * LB)
tl = _ll("AS4/3501-6 tape (AE project)", lambda h: station_loads(g0, l0, h, n=12), Settings("max_strain"), angles=(0, 45, 90), max_plies=40)
tube_lightest = {"n_plies": tl.n_plies, "notation": [c.notation for c in tl.passing], "R": [c.R for c in tl.passing]}


# ---- CAD import: STL fixtures (written to ui/tests/_cad, git-ignored) -> sections -> wall checks
from layuplab.cad import (ThinWallSection, cantilever_loads, check_section, principal_axis, read_stl,  # noqa: E402
                          sections_along, write_stl)


def _prism(outer, inner, L):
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


def _circle(R, n):
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    return np.column_stack([R * np.cos(a), R * np.sin(a)])


def _rect(b, d, per_side):
    s = np.linspace(0, 1, per_side, endpoint=False)
    c = [(b / 2, -d / 2), (b / 2, d / 2), (-b / 2, d / 2), (-b / 2, -d / 2)]
    return np.array([np.array(c[i]) + t * (np.array(c[(i + 1) % 4]) - np.array(c[i])) for i in range(4) for t in s])


def _rot(axis, deg):
    a = np.radians(deg)
    k = np.asarray(axis, float) / np.linalg.norm(axis)
    K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]])
    return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K


cad_dir = Path(__file__).with_name("_cad")
cad_dir.mkdir(exist_ok=True)
Vt, Tt = _prism(_circle(4 * IN, 180), _circle(4 * IN - 0.1872 * IN, 180), 36 * IN)
Vt = Vt @ _rot((0, 0, 1), 30).T
write_stl(cad_dir / "tube_bin.stl", Vt, Tt, binary=True)
write_stl(cad_dir / "tube_ascii.stl", Vt, Tt, binary=False)
Vb, Tb = _prism(_rect(120.0, 60.0, 24), _rect(120.0 - 2 * 4.0, 60.0 - 2 * 4.0, 24), 900.0)
Vb = Vb @ _rot((1, 2, 0.5), 50).T + np.array([10.0, -20.0, 5.0])
write_stl(cad_dir / "box_spar.stl", Vb, Tb, binary=True)
n_s = 120
Vs = np.vstack([np.column_stack([np.full(n_s, x), _circle(80.0, n_s)]) for x in (0.0, 600.0)])
Ts = np.array([t for k in range(n_s) for t in ([k, (k + 1) % n_s, n_s + (k + 1) % n_s], [k, n_s + (k + 1) % n_s, n_s + k])])
write_stl(cad_dir / "surface_tube.stl", Vs @ _rot((0, 1, 0), 90).T, Ts, binary=True)     # axis along -z/+z: basis uses +y as up

cad = []
for fname, lay, mat, mode, tip, dT, crit, root_at_end in [
        ("tube_bin.stl", "[(0/±45/90)_2/(0/±45)_2/0_4]s", "AS4/3501-6 tape (AE project)", "auto",
         dict(P=65000 * LB, T=275000 * LB * IN, Fu=0.0, Fw=-8000 * LB), 0.0, "max_strain", False),
        ("tube_ascii.stl", "[(0/±45/90)_2/(0/±45)_2/0_4]s", "AS4/3501-6 tape (AE project)", "auto",
         dict(P=-20000 * LB, T=100000 * LB * IN, Fu=3000 * LB, Fw=-5000 * LB), -155.0, "hashin", True),
        ("box_spar.stl", "[±45/0_2/90/0]s", "T300/5208", "solid", dict(P=0.0, T=2.0e6, Fu=1500.0, Fw=-4000.0), 0.0, "tsai_wu", False),
        ("surface_tube.stl", "[±45/0/90]s", "IM7/8552", "surface", dict(P=10000.0, T=5.0e5, Fu=-800.0, Fw=1200.0), -100.0, "max_stress", False)]:
    mesh = read_stl(cad_dir / fname)
    org, ax, length = principal_axis(mesh)
    if root_at_end:
        org, ax = org + length * ax, -ax
    lam_c = Laminate.from_notation(lay, mat)
    res = sections_along(mesh, stations=(0.0, 0.3, 0.7, 1.0), mode=mode, axis=ax, origin=org, length=length)
    entry = {"file": fname, "layup": lay, "material": mat, "mode": mode, "tip": tip, "dT": dT, "criterion": crit, "root_at_end": root_at_end,
             "n_vertices": len(mesh.vertices), "n_triangles": len(mesh.triangles), "axis": arr(ax), "origin": arr(org), "length": length,
             "u": arr(res["u"]), "w": arr(res["w"]), "stations": []}
    for stn in res["stations"]:
        wall = stn["wall"]
        sec = ThinWallSection(wall["midline"], lam_c.h)
        loads = cantilever_loads(length, stn["x"], **tip)
        chk = check_section(lam_c, sec, loads, Settings(crit), dT=dT, every=2)
        entry["stations"].append({
            "x": stn["x"], "n_loops": len(stn["loops"]), "loop_sizes": [len(L_) for L_ in stn["loops"]], "wall_mode": wall["mode"],
            "midline": arr(wall["midline"]), "thickness": None if wall["thickness"] is None else arr(wall["thickness"]),
            "perimeter": sec.perimeter, "enclosed": sec.enclosed, "area": sec.area, "centroid": arr(sec.centroid),
            "Iuu": sec.Iuu, "Iww": sec.Iww, "Iuw": sec.Iuw, "J": sec.J,
            "Nx": arr(chk.Nx), "Nxy": arr(chk.Nxy), "R": [fin(r) for r in chk.R], "critical": chk.critical, "mode": chk.mode, "plies": chk.plies})
    cad.append(entry)

# ---- ply maps (tube with ply drops): plymap.py
from layuplab.plymap import (PlyExtent, buckling as pm_buckling, drop_table, ply_areas, ply_map, regions, section,
                             stiffness as pm_stiffness, strength_map, weight as pm_weight)
plymaps = []
for name, lay, mat, mats, geo, lds, ext, dT, crit, nx in [
        ("30-ply mixed wall, four drops", "[0_4@B/45@B/0_2/45@B/0_4/45@B/0_2]s", "AS4/3501-6 tape (AE project)",
         {"B": "AS4/3501-6 cloth (AE project)"}, (8 * IN, 36 * IN), (275000 * LB * IN, 65000 * LB, 8000 * LB),
         {15: {"x1": 18 * IN}, 12: {"x1": 6 * IN}, 11: {"th0": 300, "th1": 60}, 10: {"th0": 120, "th1": 240}}, -155.5556, "hashin", 7),
        ("30-ply mixed wall, four drops, max strain, torque reversed", "[0_4@B/45@B/0_2/45@B/0_4/45@B/0_2]s",
         "AS4/3501-6 tape (AE project)", {"B": "AS4/3501-6 cloth (AE project)"}, (8 * IN, 36 * IN),
         (-275000 * LB * IN, 65000 * LB, 8000 * LB),
         {15: {"x1": 18 * IN}, 12: {"x0": 3 * IN, "x1": 30 * IN, "th0": 45, "th1": 135}, 11: {"th0": 300, "th1": 60}}, -155.5556,
         "max_strain", 5),
        ("tape tube, bending side pads, SI, Tsai-Wu", "[±45/0_2/90/0]s", "AS4/3501-6 tape (AE project)", None, (150.0, 900.0),
         (2.0e6, -4.0e4, 3000.0), {4: {"x1": 450.0, "th0": 330, "th1": 30}, 3: {"x1": 300.0, "th0": 150, "th1": 210}}, 0.0, "tsai_wu", 5)]:
    E = {k: PlyExtent(**v) for k, v in ext.items()}
    g_ = TubeGeometry(*geo)
    ld_ = TubeLoads(*lds)
    pm = ply_map(lay, mat, g_, E, materials=mats)
    m = strength_map(pm, ld_, Settings(crit), dT=dT, nx=nx)
    sk = pm_stiffness(pm, ld_)
    bk = pm_buckling(pm, ld_)
    secs = []
    for x in (0.0, 0.37 * g_.L, 0.81 * g_.L):
        sc = section(pm, x)
        secs.append({"x": x, "h": arr(sc.h), "R": arr(sc.R), "k": arr(sc.k), "a66": arr(sc.a66), "K": arr(sc.K), "Am": sc.Am,
                     "q_unit": arr(sc.q_unit)})
    plymaps.append({"name": name, "layup": lay, "material": mat, "materials": mats, "geom": list(geo), "loads": list(lds),
                    "extents": {str(k): v for k, v in ext.items()}, "dT": dT, "criterion": crit, "nx": nx,
                    "xs": list(m.xs), "R": [[fin(v) for v in row] for row in m.R.tolist()],
                    "critical": {"R": m.critical.R, "x": m.critical.x, "theta": m.critical.theta, "mode": m.critical.mode,
                                 "plies": m.critical.plies},
                    "stiffness": {"tip_deflection": sk.tip_deflection, "tip_deflection_bending": sk.tip_deflection_bending,
                                  "tip_twist_deg": sk.tip_twist_deg, "stretch": sk.stretch, "EI_root": sk.EI_root,
                                  "GJ_root": sk.GJ_root},
                    "buckling": {"load_factor": fin(bk.load_factor), "load_factor_bottom": fin(bk.load_factor_bottom), "x": bk.x,
                                 "plies": bk.plies, "by_station": [[a, fin(b), fin(c), d] for a, b, c, d in bk.by_station],
                                 "smeared": fin(bk.smeared), "smeared_bottom": fin(bk.smeared_bottom), "smeared_x": bk.smeared_x,
                                 "smeared_by_station": [[a, fin(b), fin(c), d] for a, b, c, d in bk.smeared_by_station]},
                    "weight": pm_weight(pm), "areas": ply_areas(pm),
                    "regions": [{"plies": r["plies"], "n": r["n"], "h": r["h"], "x_range": list(r["x_range"]),
                                 "theta": r["theta"], "fraction": r["fraction"]} for r in regions(pm)],
                    "drop_table": drop_table(pm), "sections": secs})

Path(__file__).with_name("reference.json").write_text(json.dumps({"cases": out, "library": lib, "notation": notation,
                                                                  "micro": micro, "order": order, "lightest": lightest,
                                                                  "tube": tube, "tube_lightest": tube_lightest, "cad": cad,
                                                                  "plymaps": plymaps}))
print(f"wrote {len(out)} reference cases, {len(lib)} library materials, {len(notation)} notation, "
      f"{len(micro)} micromechanics, {len(order)} order and {len(lightest)} lightest-layup checks")
