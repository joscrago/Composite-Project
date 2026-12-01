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
        ("[45@B/0_3/45@B/90]2s", "AS4/3501-6 tape (AE project)", (6 * IN, 30 * IN), (50000 * LB * IN, 10000 * LB, 1500 * LB), 0.0, 0.0, "tsai_wu")]:
    mats = {"B": "AS4/3501-6 cloth (AE project)"} if "@B" in lay else None
    lam_t = Laminate.from_notation(lay, mat, materials=mats)
    g, l = TubeGeometry(*geo), TubeLoads(*ld)
    r = check_tube(lam_t, g, l, Settings(crit), x=x, n=36, dT=dT)
    tube.append({"layup": lay, "material": mat, "materials": mats, "geom": geo, "loads": ld, "x": x, "dT": dT, "criterion": crit,
                 "radius": r.radius, "EA": r.EA, "EI": r.EI, "GJ": r.GJ, "tip": r.tip_deflection, "twist": r.tip_twist_deg,
                 "Nx": [s.Nx for s in r.stations], "Nxy": [s.Nxy for s in r.stations], "R": [s.R for s in r.stations],
                 "crit_theta": r.critical.theta, "crit_R": r.critical.R, "crit_mode": r.critical.mode})
from layuplab.design import lightest_layup as _ll  # noqa: E402
g0, l0 = TubeGeometry(8 * IN, 36 * IN), TubeLoads(275000 * LB * IN, 65000 * LB, 8000 * LB)
tl = _ll("AS4/3501-6 tape (AE project)", lambda h: station_loads(g0, l0, h, n=12), Settings("max_strain"), angles=(0, 45, 90), max_plies=40)
tube_lightest = {"n_plies": tl.n_plies, "notation": [c.notation for c in tl.passing], "R": [c.R for c in tl.passing]}

Path(__file__).with_name("reference.json").write_text(json.dumps({"cases": out, "library": lib, "notation": notation,
                                                                  "micro": micro, "order": order, "lightest": lightest,
                                                                  "tube": tube, "tube_lightest": tube_lightest}))
print(f"wrote {len(out)} reference cases, {len(lib)} library materials, {len(notation)} notation, "
      f"{len(micro)} micromechanics, {len(order)} order and {len(lightest)} lightest-layup checks")
