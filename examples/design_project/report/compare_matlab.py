"""Compare the MATLAB results (matlab/design_project/results_matlab*.csv, written by design_project_main) with the
software's results.json; writes matlab_check.json for the report's verification table."""
import csv
import json
import math
from pathlib import Path

HERE = Path(__file__).resolve().parent
MD = HERE.parents[2] / "matlab" / "design_project"
r = json.load(open(HERE / "results.json"))
rows = list(csv.DictReader(open(MD / "results_matlab.csv")))
oth = list(csv.DictReader(open(MD / "results_matlab_other.csv")))
mx, loc = 0.0, 0
for w in rows:
    s = r[w["design"]]["cases"][w["case"]]["crit"][w["criterion"]]
    mx = max(mx, abs(float(w["R"]) - s["R"]) / s["R"])
    if abs(float(w["x_in"]) - s["x"]) > 1e-3 or abs(float(w["theta_deg"]) - s["theta"]) > 1e-6:
        loc += 1
other = {}
for w in oth:
    s = r[w["design"]]["cases"][w["case"]]
    for k, b in [("weight_lb", r[w["design"]]["weight"]), ("buckling_weakest", s["buckling"]["weakest"]),
                 ("buckling_smeared", s["buckling"]["smeared"]), ("tip_in", s["stiffness"]["tip"]),
                 ("twist_deg", s["stiffness"]["twist"]), ("stretch_in", s["stiffness"]["stretch"]), ("clamp_R", s["clamp"]["R"])]:
        a = float(w[k])
        if b is None or math.isinf(a) or abs(a) > 1e6 or abs(b) > 1e6 or abs(b) < 1e-9:
            continue
        other[k] = max(other.get(k, 0.0), abs(a - b) / abs(b))
out = {"n_R": len(rows), "max_R": mx, "loc_mismatch": loc, "other": other, "n_other": len(oth)}
json.dump(out, open(HERE / "matlab_check.json", "w"), indent=1)
print(json.dumps(out, indent=1))
