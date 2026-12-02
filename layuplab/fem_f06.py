"""MSC Nastran-style .f06 for a shell FE solution: applied-load resultant (OLOAD), displacements, SPC forces,
element forces, layered-composite ply stresses with failure indices, and strength ratios per element.
Units are the model's."""
from __future__ import annotations

import datetime as _dt

import numpy as np

from . import __version__
from .failure import CRITERION_NAMES, MODE_NAMES


def _E(v, w=13, d=6) -> str:
    if v is None or (isinstance(v, float) and np.isnan(v)):
        return " " * w
    if not np.isfinite(v):
        return ("INF" if v > 0 else "-INF").rjust(w)
    if v == 0:
        return "0.0".rjust(w)
    s = f"{v:.{d}E}"
    return (" " + s if v > 0 else s).rjust(w)


def write_f06(res, title: str = "", units: str = "") -> str:
    fm = res.fm
    model = fm.model
    L: list[str] = []
    page = [0]
    date = _dt.date.today().strftime("%B %d, %Y").upper()

    def head(sub=None, label=""):
        page[0] += 1
        L.append("1    " + (title or model.title or "CRAGO'S CLA SHELL ANALYSIS").upper()[:70].ljust(70)
                 + date.rjust(20) + "  " + f" CRAGO'S CLA {__version__}".ljust(18) + "PAGE" + str(page[0]).rjust(6))
        L.append("     " + (label or "").upper()[:110])
        L.append("     ")
        if sub is not None:
            L.append("0" + f"SUBCASE {sub}".rjust(118))
        L.append(" ")

    def centre(t):
        return " " * max(1, (120 - len(t)) // 2) + t

    head()
    L.append(centre("C R A G O ' S   C L A   -   L A M I N A T E D   S H E L L   F E   S O L U T I O N"))
    L.append(" ")
    L.append(f"     MODEL: {model.summary().upper()}")
    L.append(f"     ELEMENTS: MITC4 QUAD4 (QM6 MEMBRANE), MITC3 TRIA3 (SHEAR STABILIZED); LINEAR STATIC")
    L.append(f"     PLY CHECK: {CRITERION_NAMES[res.criterion].upper()}, STRENGTH RATIO R = FACTOR ON THE SUBCASE'S MECHANICAL LOADS")
    L.append(f"     AT FIRST-PLY FAILURE WITH THE THERMAL STATE HELD FIXED.   UNITS: {units.upper() or 'AS IN THE MODEL'}")
    if model.ignored:
        L.append("     CARDS NOT USED: " + ", ".join(f"{k} ({v})" for k, v in sorted(model.ignored.items())))
    for w in model.warnings:
        L.append("     *** " + w.upper()[:110])
    for sc in res.subcases:
        g = fm.gids
        # ---- OLOAD
        head(sc.sid, sc.label)
        L.append(centre("O L O A D    R E S U L T A N T"))
        L.append("  SUBCASE/    LOAD")
        L.append("  DAREA ID    TYPE       T1            T2            T3            R1            R2            R3")
        a = sc.applied
        L.append(f"0{sc.sid:9d}     FX    {_E(a[0])}")
        L.append(f"{'':16}FY    {'':13} {_E(a[1])}")
        L.append(f"{'':16}FZ    {'':27} {_E(a[2])}")
        L.append(f"{'':16}MX    {'':41} {_E(a[3])}")
        L.append(f"{'':16}MY    {'':55} {_E(a[4])}")
        L.append(f"{'':16}MZ    {'':69} {_E(a[5])}")
        L.append(f"{'':12}TOTALS  " + "".join(_E(v) + " " for v in a))
        rs = sc.reaction_sum
        L.append(" ")
        L.append(f"     EQUILIBRIUM: APPLIED + SPC FORCES = " + " ".join(_E(v, 11, 3) for v in a + rs))
        for n in sc.notes:
            L.append("     *** " + n.upper()[:110])
        # ---- displacements
        head(sc.sid, sc.label)
        L.append(centre("D I S P L A C E M E N T   V E C T O R"))
        L.append(" ")
        L.append("      POINT ID.   TYPE          T1             T2             T3             R1             R2             R3")
        for i, gid in enumerate(g):
            d = sc.disp[i]
            L.append(f"{gid:14d}      G     " + "".join(_E(v, 15) for v in d))
        # ---- SPC forces
        head(sc.sid, sc.label)
        L.append(centre("F O R C E S   O F   S I N G L E - P O I N T   C O N S T R A I N T"))
        L.append(" ")
        L.append("      POINT ID.   TYPE          T1             T2             T3             R1             R2             R3")
        for gid in sorted(sc.reactions):
            L.append(f"{gid:14d}      G     " + "".join(_E(v, 15) for v in sc.reactions[gid]))
        # ---- element forces
        for kind, word in (("QUAD4", "Q U A D 4"), ("TRIA3", "T R I A 3")):
            els = [e for e in sc.elements if e.kind == kind]
            if not els:
                continue
            head(sc.sid, sc.label)
            L.append(centre(f"F O R C E S   I N   {word}   E L E M E N T S   ( C E N T R O I D )"))
            L.append("    ELEMENT                - MEMBRANE  FORCES -                      - BENDING   MOMENTS -            - TRANSVERSE SHEAR FORCES -")
            L.append("      ID              FX            FY            FXY           MX            MY            MXY           QX            QY")
            for e in els:
                L.append(f"0{e.eid:9d}    " + "".join(_E(v, 14) for v in e.forces))
        # ---- ply stresses
        comp = [e for e in sc.elements if e.plies and fm.sections[e.pid].kind == "PCOMP"]
        if comp:
            head(sc.sid, sc.label)
            L.append(centre("S T R E S S E S   I N   L A Y E R E D   C O M P O S I T E   E L E M E N T S"))
            L.append("   ELEMENT  PLY   ANGLE   STRESSES IN FIBER AND MATRIX DIRECTIONS          STRENGTH    FAILURE   LOCATION")
            L.append("     ID      ID           NORMAL-1      NORMAL-2      SHEAR-12            RATIO R     MODE")
            for e in comp:
                for p in e.plies:
                    L.append(f"0{e.eid:9d}{p['ply']:5d}{p['angle']:8.1f} " + "".join(_E(v, 14) for v in p["s"])
                             + f"   {_E(p['R'], 12, 4)}    {p['mode']:<6} {p['loc']}")
        # ---- summary
        head(sc.sid, sc.label)
        L.append(centre("F I R S T - P L Y   F A I L U R E   S U M M A R Y"))
        L.append(" ")
        ranked = sorted((e for e in sc.elements if np.isfinite(e.R)), key=lambda e: e.R)
        if not ranked:
            L.append("     NO PLY FAILS UNDER ANY MULTIPLE OF THE MECHANICAL LOADS (OR NO STRENGTHS WERE GIVEN).")
        else:
            c = ranked[0]
            L.append(f"     CRITICAL ELEMENT {c.eid}: R = {c.R:.4g} (MARGIN {c.R - 1:+.4g}), PLY {c.ply} ({c.location}), "
                     f"{MODE_NAMES.get(c.mode, c.mode).upper()}")
            L.append(" ")
            L.append("     RANK   ELEMENT   TYPE        R        MARGIN   PLY  LOCATION  MODE")
            for k, e in enumerate(ranked[:20], 1):
                L.append(f"     {k:4d} {e.eid:9d}   {e.kind:6s} {e.R:10.4g} {e.R - 1:+10.4g} {e.ply:5d}  {e.location:8s}  "
                         f"{MODE_NAMES.get(e.mode, e.mode)}")
    L.append("1" + "* * * END OF JOB * * *".rjust(70))
    return "\n".join(L) + "\n"
