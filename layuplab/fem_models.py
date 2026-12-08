"""Generate small NASTRAN shell models: flat plates, the design-project tube and the Scordelis-Lo roof.

Used for the validation tests, the app's sample models and as starting points for users without PATRAN.
Cards are written in free field (comma separated) so any NASTRAN reader takes them.
"""
from __future__ import annotations

import math

import numpy as np

from .layup import parse_layup
from .materials import INCH, KSI, get_material


def _fmt(v) -> str:
    if v is None:
        return ""
    if isinstance(v, str):
        return v
    if isinstance(v, (int, np.integer)):
        return str(int(v))
    s = f"{float(v):.9g}"
    if "e" not in s and "." not in s:
        s += "."
    return s.replace("e", "E")


def card(name: str, *fields) -> str:
    """Free-field card, eight data fields per line, continuations as lines starting with a comma."""
    f = [_fmt(x) for x in fields]
    lines = [name + "," + ",".join(f[:8])]
    for k in range(8, len(f), 8):
        lines.append("," + ",".join(f[k:k + 8]))
    return "\n".join(lines)


def mat8_card(mid: int, material, units: str = "US", G1z=None, G2z=None) -> str:
    """MAT8 from a library material, in US (psi, 1/degF, lbf-s2/in4) or SI (MPa, mm, 1/degC, t/mm3) units."""
    m = get_material(material)
    if units.upper() == "US":
        sc, cte = 1.0 / KSI * 1000.0, 5.0 / 9.0           # MPa -> psi ; 1/degC -> 1/degF
        rho = (m.density or 0.0) * 0.036127292 / 386.0886      # g/cm3 -> lb/in3 -> lbf s2/in4
    else:
        sc, cte = 1.0, 1.0
        rho = (m.density or 0.0) * 1e-9                         # g/cm3 -> t/mm3
    g13 = (G1z if G1z is not None else m.G12) * sc
    g23 = (G2z if G2z is not None else m.G12) * sc
    return card("MAT8", mid, m.E1 * sc, m.E2 * sc, m.nu12, m.G12 * sc, g13, g23, rho,
                m.alpha1 * cte, m.alpha2 * cte, 0.0, m.Xt * sc, m.Xc * sc, m.Yt * sc, m.Yc * sc, m.S * sc)


def pcomp_card(pid: int, mid: int, angles, t: float, z0=None) -> str:
    fields = [pid, z0, None, None, None, None, None, None]
    for a in angles:
        fields += [mid, t, float(a), "YES"]
    return card("PCOMP", *fields)


def laminate_cards(layup: str, material, materials: dict | None = None, units: str = "US"):
    """MAT8 cards (one per distinct ply material, MID 1, 2, ...) and PCOMP 1 for a stacking sequence that may
    mix materials with tags ('45@B'). Ply 1 of the notation is the first PCOMP ply. Returns (cards, h)."""
    from .clt import Laminate
    lam = Laminate.from_notation(layup, material, materials=materials)
    mats, fields, h = [], [1, None, None, None, None, None, None, None], 0.0
    for p in lam.plies:
        if p.material not in mats:
            mats.append(p.material)
        t = p.thickness / INCH if units.upper() == "US" else p.thickness
        h += t
        fields += [mats.index(p.material) + 1, t, float(p.angle), "YES"]
    cards = [mat8_card(i + 1, m, units) for i, m in enumerate(mats)] + [card("PCOMP", *fields)]
    return "\n".join(cards), h


def ply_thickness(material, units: str = "US") -> float:
    m = get_material(material)
    return m.t_ply / INCH if units.upper() == "US" else m.t_ply


# ------------------------------------------------------------------ flat plate
def plate_bdf(a: float, b: float, nx: int, ny: int, *, props: str, pid: int = 1, tria: bool = False,
              bc: str = "ss", pressure: float | None = None, tip_force: tuple | None = None,
              theta: float = 0.0, title: str = "Plate") -> str:
    """Rectangular plate in the x-y plane, corner at the origin. bc: 'ss' (hard simply supported, all edges),
    'clamped' (all edges) or 'cantilever' (x = 0 clamped). tip_force = (Fx, Fy, Fz) spread over the x = a edge."""
    out = ["SOL 101", "CEND", f"TITLE = {title}", "SUBCASE 1", "  LOAD = 10", "  SPC = 20", "BEGIN BULK", props]
    gid = lambda i, j: 1 + i + j * (nx + 1)
    for j in range(ny + 1):
        for i in range(nx + 1):
            out.append(card("GRID", gid(i, j), 0, a * i / nx, b * j / ny, 0.0))
    eid = 1
    for j in range(ny):
        for i in range(nx):
            g = [gid(i, j), gid(i + 1, j), gid(i + 1, j + 1), gid(i, j + 1)]
            if tria:
                out.append(card("CTRIA3", eid, pid, g[0], g[1], g[2], float(theta))); eid += 1
                out.append(card("CTRIA3", eid, pid, g[0], g[2], g[3], float(theta))); eid += 1
            else:
                out.append(card("CQUAD4", eid, pid, *g, float(theta))); eid += 1
    if pressure is not None:
        out.append(card("PLOAD4", 10, 1, pressure, None, None, None, "THRU", eid - 1))
    if tip_force is not None:
        nodes = [gid(nx, j) for j in range(ny + 1)]
        w = [0.5 if j in (0, ny) else 1.0 for j in range(ny + 1)]
        for g, wi in zip(nodes, w):
            out.append(card("FORCE", 10, g, 0, wi / ny, *tip_force))
    edges = set()
    if bc == "cantilever":
        out.append(card("SPC1", 20, "123456", *[gid(0, j) for j in range(ny + 1)]))
    else:
        for j in range(ny + 1):
            for i in range(nx + 1):
                on_x = i in (0, nx)
                on_y = j in (0, ny)
                if not (on_x or on_y):
                    continue
                if bc == "clamped":
                    comps = "123456"
                else:                       # hard SS: w = 0 and the rotation about the edge normal = 0
                    comps = "3" + ("4" if on_x else "") + ("5" if on_y else "")
                edges.add((gid(i, j), comps))
        for g, c in sorted(edges):
            out.append(card("SPC1", 20, "".join(sorted(set(c))), g))
        if bc == "ss":
            out.append(card("SPC1", 20, "12", gid(0, 0)))
            out.append(card("SPC1", 20, "2", gid(nx, 0)))
            out.append(card("SPC1", 20, "6", *[gid(i, j) for j in range(ny + 1) for i in range(nx + 1)]))
    out.append("ENDDATA")
    return "\n".join(out) + "\n"


# ------------------------------------------------------------------ tube (design project)
def tube_bdf(OD: float = 8.0, L: float = 36.0, layup: str = "[(0/±45/90)_2/(0/±45)_2/0_4]s",
             material: str = "AS4/3501-6 tape (AE project)", n_circ: int = 36, n_len: int = 24,
             T: float = 275000.0, P: float = 65000.0, V: float = 8000.0, dT: float | None = None,
             angled: tuple | None = None, units: str = "US", tip: str = "RBE2", materials: dict | None = None) -> str:
    """The design-project cantilever tube as a shell model: axis along +x, root (x = 0) clamped, tip loads on
    an RBE2 (or RBE3) spider to a centre grid. V acts downward (-z); T is right-handed about +x at the tip.
    angled = (F, nx, ny, nz) adds a point force of magnitude F along (nx, ny, nz) at the tip centre in a second
    subcase. materials = {"B": "AS4/3501-6 cloth (AE project)"} assigns tagged plies ('45@B') their own material
    and thickness (one MAT8 per material)."""
    props, h = laminate_cards(layup, material, materials, units)
    R = OD / 2.0 - h / 2.0
    out = ["SOL 101", "CEND", "TITLE = Design-project tube, laminated shell model", "SPC = 1"]
    if dT:
        out += ["TEMPERATURE(LOAD) = 300"]          # above the subcases: every subcase carries the temperature
    out += ["SUBCASE 1", "  LABEL = Torque, axial load and tip load", "  LOAD = 100"]
    if angled:
        out += ["SUBCASE 2", "  LABEL = Angled tip force", "  LOAD = 200"]
    out += ["BEGIN BULK", props]
    gid = lambda i, j: 1 + (i % n_circ) + j * n_circ
    for j in range(n_len + 1):
        x = L * j / n_len
        for i in range(n_circ):
            # theta from the top (+z), counter-clockwise looking at the tip end (toward -y), as in the tube module
            th = 2 * math.pi * i / n_circ
            out.append(card("GRID", gid(i, j), 0, x, -R * math.sin(th), R * math.cos(th)))
    centre = 100000
    out.append(card("GRID", centre, 0, L, 0.0, 0.0))
    eid = 1
    for j in range(n_len):
        for i in range(n_circ):
            # G1->G2 along the axis and G1->G4 toward +theta: the element normal points inward, so laminate z is
            # inward, ply 1 is the outer surface and element y is the hoop direction (the tube module's axes)
            out.append(card("CQUAD4", eid, 1, gid(i, j), gid(i, j + 1), gid(i + 1, j + 1), gid(i + 1, j), 0.0))
            eid += 1
    tipg = [gid(i, n_len) for i in range(n_circ)]
    if tip.upper() == "RBE3":
        out.append(card("RBE3", 90001, None, centre, "123456", 1.0, "123", *tipg))
    else:
        out.append(card("RBE2", 90001, centre, "123456", *tipg))
    out.append(card("SPC1", 1, "123456", *[gid(i, 0) for i in range(n_circ)]))
    out.append(card("FORCE", 100, centre, 0, 1.0, P, 0.0, -V))
    out.append(card("MOMENT", 100, centre, 0, 1.0, T, 0.0, 0.0))
    if angled:
        out.append(card("FORCE", 200, centre, 0, *angled))
    if dT:
        out.append(card("TEMPD", 300, dT))
    out.append("ENDDATA")
    return "\n".join(out) + "\n"


# ------------------------------------------------------------------ Scordelis-Lo roof
def scordelis_lo_bdf(n: int = 8, tria: bool = False) -> str:
    """Quarter of the Scordelis-Lo roof (MacNeal-Harder benchmark): R = 25, L = 50, t = 0.25, E = 4.32e8,
    nu = 0, 90 per unit area of self weight acting in -z (a PLOAD4 with a direction vector), rigid
    diaphragms at the curved ends, free straight edges. Reference: vertical deflection of the free edge at
    mid-span = 0.3024. Axis along x, crown at y = 0."""
    out = ["SOL 101", "CEND", "TITLE = Scordelis-Lo roof (quarter model)", "SUBCASE 1", "  LOAD = 1", "  SPC = 2",
           "BEGIN BULK", card("MAT1", 1, 4.32e8, None, 0.0), card("PSHELL", 1, 1, 0.25, 1, None, 1)]
    R, half, phi0 = 25.0, 25.0, math.radians(40.0)
    gid = lambda i, j: 1 + i + j * (n + 1)          # i around (crown -> free edge), j along (mid -> diaphragm)
    for j in range(n + 1):
        x = half * j / n
        for i in range(n + 1):
            ph = phi0 * i / n
            out.append(card("GRID", gid(i, j), 0, x, R * math.sin(ph), R * math.cos(ph)))
    eid = 1
    for j in range(n):
        for i in range(n):
            g = [gid(i, j), gid(i, j + 1), gid(i + 1, j + 1), gid(i + 1, j)]
            if tria:
                out.append(card("CTRIA3", eid, 1, g[0], g[1], g[2])); eid += 1
                out.append(card("CTRIA3", eid, 1, g[0], g[2], g[3])); eid += 1
            else:
                out.append(card("CQUAD4", eid, 1, *g)); eid += 1
    # self weight 90 per unit area, straight down, whatever the element's orientation
    out.append(card("PLOAD4", 1, 1, 90.0, None, None, None, "THRU", eid - 1, 0, 0.0, 0.0, -1.0))
    # symmetry at mid-span (x = 0): u = 0, rot y = rot z = 0 ; symmetry at the crown (y = 0): v = 0, rot x = rot z = 0
    out.append(card("SPC1", 2, "156", *[gid(i, 0) for i in range(n + 1)]))
    out.append(card("SPC1", 2, "246", *[gid(0, j) for j in range(n + 1)]))
    # diaphragm at x = 25: v = w = 0
    out.append(card("SPC1", 2, "23", *[gid(i, n) for i in range(n + 1)]))
    out.append("ENDDATA")
    return "\n".join(out) + "\n"
