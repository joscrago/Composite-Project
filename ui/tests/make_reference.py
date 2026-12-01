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
    ("[±22.5/0_2]s", "E-glass/epoxy", (0, 0, 0), (25 * 4.448222, 0, 0), -111),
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
Path(__file__).with_name("reference.json").write_text(json.dumps({"cases": out, "library": lib}))
print(f"wrote {len(out)} reference cases and {len(lib)} library materials")
