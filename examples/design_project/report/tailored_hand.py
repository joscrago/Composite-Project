"""Hand-calculation numbers for the tailored section of the 30-ply design at x = 6 in (Appendix A)."""
from pathlib import Path as _P
HERE = _P(__file__).resolve().parent
ROOT = HERE.parents[2]
import json, sys
import numpy as np
sys.path.insert(0, str(ROOT))
from designs import make_pm, loads, IN, LBF
from layuplab.plymap import section, section_loads
pm, ent = make_pm("c30")
x = 6 * IN
s = section(pm, x, 72)
th, Nx, Nxy, _ = section_loads(pm, loads("combined"), x, 72, s)
k = s.k / (LBF / IN)  # lb/in
out = {"x": 6, "h": sorted(set(np.round(s.h / IN, 5))), "k": sorted(set(np.round(k, 0))),
       "R": sorted(set(np.round(s.R / IN, 5))),
       "K0": s.K[0, 0] / LBF, "K1": s.K[0, 1] / LBF / IN, "K2": s.K[1, 1] / LBF / IN**2, "Am": s.Am / IN**2,
       "M": 8000 * 30}
e0, kap = np.linalg.solve(s.K, [65000 * LBF, 8000 * 30 * LBF * IN])
out["e0"] = e0; out["kappa"] = kap * IN
for t in (0, 45, 90, 180):
    j = int(t / 5)
    out[f"Nx_{t}"] = Nx[j] / (LBF / IN); out[f"Nxy_{t}"] = Nxy[j] / (LBF / IN); out[f"n_{t}"] = int(sum(s.masks[j]))
out["Nxy_T"] = 275000 * LBF * IN / (2 * s.Am) / (LBF / IN)
# uniform comparison
pu, _ = make_pm("c30_u"); su = section(pu, x, 72)
thu, Nxu, Nxyu, _ = section_loads(pu, loads("combined"), x, 72, su)
out["Nx_0_uniform"] = Nxu[0] / (LBF / IN); out["Nx_90_uniform"] = Nxu[18] / (LBF / IN)
json.dump(out, open(HERE / "tailored_hand.json", "w"), indent=1); print(json.dumps(out, indent=1))
