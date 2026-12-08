"""Reference results for the browser FE solver (ui/src/fem.js), from the Python solver (layuplab/fem.py).

    python ui/tests/make_fem_reference.py && node ui/tests/validate_fem.js

Each case is a NASTRAN deck plus the Python answers: displacements, the load and reaction resultants, element
forces and the first-ply strength ratios. The decks cover every card and option the solver reads.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from layuplab import bdf, fem                                              # noqa: E402
from layuplab.fem_models import card, mat8_card, pcomp_card, plate_bdf, scordelis_lo_bdf, tube_bdf  # noqa: E402

AS4 = "AS4/3501-6 tape (AE project)"


def iso(E, nu, t, st=None):
    return card("MAT1", 1, E, None, nu, None, None, None, None, st) + "\n" + card("PSHELL", 1, 1, t, 1, None, 1)


def add(txt, *cards):
    return txt.replace("ENDDATA", "\n".join(cards) + "\nENDDATA")


def cases():
    yield "tube, RBE2 tip, angled second subcase", "hashin", tube_bdf(n_circ=16, n_len=6, angled=(1000.0, 0.0, 0.6, -0.8))
    yield "tube, RBE3 tip, cure cool-down", "tsai_wu", tube_bdf(n_circ=12, n_len=4, tip="RBE3", dT=-280.0)
    yield "tube, free-laminate cure residual", "max_strain", tube_bdf(n_circ=12, n_len=4), {"residual_dT": -280.0}
    yield "tube, uniform temperature load plus residual", "hashin", tube_bdf(n_circ=8, n_len=3, angled=(500.0, 0.0, 0.0, 1.0)), {"dT_uniform": 50.0, "residual_dT": -100.0}
    yield ("tube, tape and cloth plies (two MAT8, cloth read as fabric), cure residual", "hashin",
           tube_bdf(layup="[45@C/0/0@C/0_2/0@C/0/0@C/45_3@C/0@C/45_2@C]s", materials={"C": "AS4/3501-6 cloth (AE project)"},
                    n_circ=12, n_len=4, T=-275000.0), {"residual_dT": -280.0})
    yield "Scordelis-Lo roof, quads", "max_stress", scordelis_lo_bdf(6)
    yield "Scordelis-Lo roof, triangles", "max_stress", scordelis_lo_bdf(6, tria=True)
    props = mat8_card(1, AS4, "SI") + "\n" + pcomp_card(1, 1, [0, 90, 90, 0], 0.125)
    yield "cross-ply plate, triangles, pressure", "max_strain", plate_bdf(300.0, 200.0, 6, 4, props=props, bc="ss", pressure=1e-4, tria=True)
    yield "cross-ply plate, quads, Tsai-Hill", "tsai_hill", plate_bdf(300.0, 200.0, 6, 4, props=props, bc="clamped", pressure=1e-3)

    base = plate_bdf(10.0, 1.0, 10, 2, props=iso(1e7, 0.3, 0.1), bc="cantilever", tip_force=(0, 0, 1.0))
    cs = card("CORD2R", 7, 0, 0, 0, 0, 0, -0.5, math.sqrt(3) / 2, 1, 0, 0) + "\n" + card("CORD2C", 8, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0)
    out = []
    for ln in base.splitlines():
        if ln.startswith("GRID,"):
            p = ln.split(",")
            g = int(p[1])
            cd = 7 if g in (11, 22, 33) else (8 if g in (1, 12, 23) else 0)
            ln = ",".join(p[:6] + [str(cd)])
        out.append(ln)
    yield "displacement systems (CORD2R, CORD2C)", "hashin", add("\n".join(out), cs)

    props = mat8_card(1, AS4, "SI") + "\n" + pcomp_card(1, 1, [0, 0], 0.125)
    a = plate_bdf(50.0, 50.0, 4, 4, props=props, bc="cantilever", tip_force=(10.0, 3.0, 0.5), theta=30.0)
    yield "material angle THETA", "hashin", a
    yield "material system MCID", "hashin", add(a.replace(",30.", ",9"),
                                                 card("CORD2R", 9, 0, 0, 0, 0, 0, 0, 1, math.cos(math.radians(30)), math.sin(math.radians(30)), 0))

    props = mat8_card(1, AS4, "SI") + "\n" + pcomp_card(1, 1, [0, 45, -45, 90, 90, -45, 45, 0], 0.125)
    txt = plate_bdf(100.0, 50.0, 4, 2, props=props, bc="cantilever", tip_force=(200.0, 0, 5.0)).replace("  LOAD = 10", "  LOAD = 10\n  TEMP(LOAD) = 5")
    yield "thermal plus mechanical (TEMPD, TEMP)", "hashin", add(txt, card("TEMPD", 5, -150.0), card("TEMP", 5, 3, -120.0, 6, -100.0))

    txt = plate_bdf(10.0, 1.0, 20, 2, props=iso(1e7, 0.0, 0.1), bc="cantilever")
    yield "enforced displacement (SPC value)", "hashin", add(txt, *[card("SPC", 20, g, "3", 0.01) for g in (21, 42, 63)])
    txt = plate_bdf(10.0, 1.0, 10, 2, props=iso(1e7, 0.0, 0.1), bc="cantilever")
    yield "enforced displacement (SPCD)", "hashin", add(txt, card("SPC1", 20, "3", 11, 22, 33), *[card("SPCD", 10, g, "3", -0.02) for g in (11, 22, 33)])

    txt = plate_bdf(10.0, 1.0, 5, 1, props=card("MAT1", 1, 1e7, None, 0.3, 0.1) + "\n" + card("PSHELL", 1, 1, 0.1, 1, None, 1),
                    bc="cantilever").replace("  LOAD = 10", "  LOAD = 50")
    yield "gravity and LOAD combination", "hashin", add(txt, card("GRAV", 11, 0, 386.0, 0, 0, -1), card("CONM2", 99, 12, 0, 0.002), card("LOAD", 50, 2.0, 0.5, 11))

    yield "PSHELL von Mises", "hashin", plate_bdf(10.0, 2.0, 4, 2, props=iso(1e7, 0.3, 0.1, st=40000.0), bc="cantilever", tip_force=(500.0, 40.0, 2.0))

    # every other load card, LAM=SYM with Z0, element offsets and a mixed quad/triangle mesh
    pc = card("PCOMP", 1, -0.03, 0.0, None, None, None, None, "SYM", 1, 0.005, 30.0, "YES", 1, 0.005, -60.0, "YES", 1, 0.005, 90.0, "YES")
    txt = plate_bdf(6.0, 3.0, 6, 3, props=mat8_card(1, AS4, "US") + "\n" + pc, bc="cantilever")
    lines = []
    for ln in txt.splitlines():
        if ln.startswith("CQUAD4,"):
            p = ln.split(",")
            eid = int(p[1])
            if eid in (5, 11):          # split two quads into triangles
                g = p[3:7]
                lines.append(",".join(["CTRIA3", str(eid), p[2], g[0], g[1], g[2], "15."]))
                lines.append(",".join(["CTRIA3", str(eid + 100), p[2], g[0], g[2], g[3], "15.", "0.002"]))
                continue
            ln = ",".join(p[:8] + ["0.004" if eid % 2 else ""])
        lines.append(ln)
    txt = add("\n".join(lines),
              card("FORCE1", 10, 28, 40.0, 7, 28), card("FORCE2", 10, 21, 25.0, 1, 7, 1, 8),
              card("MOMENT", 10, 14, 0, 3.0, 0.0, 1.0, 0.2), card("MOMENT1", 10, 7, 5.0, 1, 2),
              card("PLOAD", 10, 2.5, 9, 10, 17, 16), card("PLOAD4", 10, 13, 1.5, 1.2, 1.0, 1.4, None, None, 0, 0.3, 0.0, 1.0),
              card("PLOAD2", 10, -0.8, 1, 2, 3))
    yield "every load card, LAM=SYM, offsets, mixed mesh", "max_strain", txt

    # a rigid spider written with THRU (the tube's tip ring is numbered 1 + i + n_len * n_circ)
    lines, skip = [], False
    for ln in tube_bdf(n_circ=8, n_len=3, tip="RBE3").splitlines():
        if ln.startswith("RBE3,"):
            skip = True
            continue
        if skip and ln.startswith(","):
            continue
        skip = False
        lines.append(ln)
    yield "RBE2 with THRU", "hashin", add("\n".join(lines), card("RBE2", 90001, 100000, "123456", 25, "THRU", 32))

    # small and large field cards, tabs, continuation markers
    deck = """SOL 101
CEND
SUBCASE 7
  LABEL = fixed-field deck
  LOAD = 3
  SPC = 4
BEGIN BULK
$ a comment line
GRID           1       0      0.      0.      0.
GRID*                  2               0             2.0              0.
*                     0.
GRID,3,,2.,1.5,0.
GRID           4       0      0.     1.5      0.
GRID\t5\t0\t1.\t.75\t0.
CQUAD4         1       1       5       2       3       4    30.0
CTRIA3         2       1       1       5       4
CTRIA3         3       1       1       2       5
MAT8           1   1.5+7   1.5+6      .3   7.5+5                 .056-3
+M1           0.      0.      0.  2.0+5   1.4+5   6.0+3   2.4+4   9.0+3
PCOMP          1
+P1            1    .005     45.     YES       1    .005    -45.     YES
+P2            1    .005      0.     YES
SPC1           4  123456       1       4
FORCE          3       3       0     10.      0.      0.     -1.
FORCE          3       2       0     10.     .5       0.     -1.
ENDDATA
"""
    yield "fixed and large field cards", "tsai_wu", deck


def clean(x):
    if isinstance(x, (list, tuple, np.ndarray)):
        return [clean(v) for v in x]
    if isinstance(x, (float, np.floating)):
        return None if not math.isfinite(float(x)) else float(x)
    if isinstance(x, (np.integer,)):
        return int(x)
    return x


def main():
    out = []
    for name, crit, txt, *kw in cases():
        kw = kw[0] if kw else {}
        m = bdf.read_bdf(txt)
        r = fem.solve(m, criterion=crit, **kw)
        subs = []
        for sc in r.subcases:
            subs.append({
                "sid": sc.sid,
                "disp": clean(sc.disp_basic),
                "applied": clean(sc.applied),
                "reaction_sum": clean(sc.reaction_sum),
                "elements": [{"eid": e.eid, "forces": clean(e.forces), "R": clean(e.R), "mode": e.mode, "ply": e.ply,
                              "location": e.location} for e in sc.elements],
            })
        out.append({"name": name, "criterion": crit, "bdf": txt, "grids": sorted(m.grids), "subcases": subs,
                    "opts": {"dT": kw.get("dT_uniform", 0.0), "residualDT": kw.get("residual_dT", 0.0)}})
        print(f"{name}: {len(m.grids)} grids, {len(m.shells)} elements")
    path = Path(__file__).with_name("fem_reference.json")
    path.write_text(json.dumps({"cases": out}, separators=(",", ":")))
    print("wrote", path, f"{path.stat().st_size / 1e6:.2f} MB")


if __name__ == "__main__":
    main()
