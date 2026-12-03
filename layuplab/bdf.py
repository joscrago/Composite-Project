"""Reader for NASTRAN bulk data (.bdf / .dat / .nas), as written by PATRAN, Femap or by hand.

Reads small-field (8 characters), large-field (16 characters, card names ending in '*') and free-field
(comma separated) cards, with continuations, NASTRAN number shorthand ("1.-3" = 1e-3, "7.+5" = 7e5),
"$" comments and "THRU" lists. The case control section (SUBCASE, LOAD, SPC, TEMPERATURE, LABEL) is read
when present; a file holding only bulk data gets one subcase per load set.

Supported cards (a shell model with composite properties, its loads and its supports):

    geometry      GRID, CORD2R, CORD2C, CORD2S
    elements      CQUAD4, CTRIA3 (CQUADR / CTRIAR are read as CQUAD4 / CTRIA3), CONM2 (mass, for GRAV)
    properties    PCOMP, PSHELL
    materials     MAT8 (orthotropic ply, with strengths), MAT1 (isotropic)
    loads         FORCE, FORCE1, FORCE2, MOMENT, MOMENT1, MOMENT2, PLOAD4 (with a direction vector for an
                  angled traction), PLOAD2, PLOAD, GRAV, LOAD (combinations), TEMP, TEMPD, SPCD
    constraints   SPC, SPC1, SPCADD, GRID permanent SPC (PS), RBE2, RBE3

Anything else is listed in Model.ignored so the caller can say what was skipped (beams, solids, ...).
Units are whatever the model uses; nothing is converted.
"""
from __future__ import annotations

import math
import re
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np


# ------------------------------------------------------------------ fields
def nastran_float(s: str) -> float:
    """Parse a NASTRAN real: 1.5, -2.E3, 1.-3 (= 1e-3), .5+2, 3.D0."""
    t = s.strip().upper().replace("D", "E")
    if not t:
        raise ValueError("blank")
    if "E" not in t:
        m = re.match(r"^([+-]?[0-9]*\.?[0-9]*)([+-][0-9]+)$", t)
        if m and m.group(1) not in ("", "+", "-"):
            t = m.group(1) + "E" + m.group(2)
    return float(t)


def _is_int(s: str) -> bool:
    return bool(re.fullmatch(r"[+-]?\d+", s.strip()))


def _is_real(s: str) -> bool:
    s = s.strip()
    if not s or _is_int(s):
        return False
    try:
        nastran_float(s)
        return True
    except ValueError:
        return False


class Card:
    """One logical card: name plus data fields 1..n (field 1 is the first after the name)."""

    def __init__(self, name: str, fields: list[str], line: int):
        self.name = name
        self.fields = fields
        self.line = line

    def raw(self, i: int) -> str:
        return self.fields[i - 1].strip() if 0 < i <= len(self.fields) else ""

    def int(self, i: int, default=None):
        s = self.raw(i)
        if not s:
            return default
        if _is_int(s):
            return int(s)
        raise ValueError(f"{self.name} (line {self.line}) field {i + 1}: expected an integer, got '{s}'")

    def real(self, i: int, default=None):
        s = self.raw(i)
        if not s:
            return default
        try:
            return nastran_float(s)
        except ValueError:
            raise ValueError(f"{self.name} (line {self.line}) field {i + 1}: expected a number, got '{s}'") from None

    def str(self, i: int, default: str = "") -> str:
        s = self.raw(i)
        return s.upper() if s else default

    def ints_from(self, i: int) -> list[int]:
        """Integers from field i on, expanding 'G1 THRU G2'; blanks are skipped."""
        out, k, n = [], i, len(self.fields)
        while k <= n:
            s = self.raw(k).upper()
            if s == "THRU":
                if not out:
                    raise ValueError(f"{self.name} (line {self.line}): 'THRU' has no starting ID")
                a, b = out[-1], self.int(k + 1)
                if b is None or b < a:
                    raise ValueError(f"{self.name} (line {self.line}): invalid range {a} THRU {b}")
                out.extend(range(a + 1, b + 1))
                k += 2
                continue
            if s and _is_int(s):
                out.append(int(s))
            elif s:
                break
            k += 1
        return out


# ------------------------------------------------------------------ model objects
@dataclass
class Coord:
    cid: int
    kind: str                     # R (rectangular), C (cylindrical), S (spherical)
    origin: np.ndarray            # in basic
    T: np.ndarray                 # rows e1, e2, e3 in basic

    def to_basic(self, x) -> np.ndarray:
        """A point given in this system's own coordinates -> basic."""
        a, b, c = (float(v) for v in x)
        if self.kind == "C":                     # r, theta(deg), z
            t = math.radians(b)
            loc = np.array([a * math.cos(t), a * math.sin(t), c])
        elif self.kind == "S":                   # r, theta(deg from z), phi(deg)
            t, p = math.radians(b), math.radians(c)
            loc = np.array([a * math.sin(t) * math.cos(p), a * math.sin(t) * math.sin(p), a * math.cos(t)])
        else:
            loc = np.array([a, b, c])
        return self.origin + self.T.T @ loc

    def triad_at(self, xb) -> np.ndarray:
        """Rows: the system's local unit vectors at basic point xb (radial/tangential for C and S)."""
        if self.kind == "R":
            return self.T.copy()
        loc = self.T @ (np.asarray(xb, float) - self.origin)
        if self.kind == "C":
            t = math.atan2(loc[1], loc[0]) if abs(loc[0]) + abs(loc[1]) > 0 else 0.0
            e = np.array([[math.cos(t), math.sin(t), 0.0], [-math.sin(t), math.cos(t), 0.0], [0.0, 0.0, 1.0]])
        else:
            r = np.linalg.norm(loc)
            th = math.acos(loc[2] / r) if r > 0 else 0.0
            ph = math.atan2(loc[1], loc[0]) if abs(loc[0]) + abs(loc[1]) > 0 else 0.0
            e = np.array([[math.sin(th) * math.cos(ph), math.sin(th) * math.sin(ph), math.cos(th)],
                          [math.cos(th) * math.cos(ph), math.cos(th) * math.sin(ph), -math.sin(th)],
                          [-math.sin(ph), math.cos(ph), 0.0]])
        return e @ self.T


BASIC = Coord(0, "R", np.zeros(3), np.eye(3))


@dataclass
class Grid:
    gid: int
    cp: int
    x: np.ndarray                 # as written, in CP
    cd: int = 0
    ps: str = ""                  # permanent single-point constraints
    xb: np.ndarray | None = None  # basic coordinates (resolved)


@dataclass
class Shell:
    eid: int
    kind: str                     # QUAD4 | TRIA3
    pid: int
    nodes: list
    theta: float = 0.0            # material angle (deg) from the G1-G2 edge
    mcid: int | None = None       # or: material x from this coordinate system's x axis
    zoffs: float = 0.0


@dataclass
class PComp:
    pid: int
    z0: float | None
    nsm: float
    sb: float | None
    ft: str
    tref: float
    lam: str
    plies: list                   # (mid, t, theta, sout)


@dataclass
class PShell:
    pid: int
    mid1: int | None
    t: float
    mid2: int | None
    bend: float                   # 12 I / T^3
    mid3: int | None
    ts: float                     # TS / T
    nsm: float
    mid4: int | None = None


@dataclass
class Mat8:
    mid: int
    E1: float
    E2: float
    nu12: float
    G12: float
    G1z: float | None
    G2z: float | None
    rho: float
    a1: float
    a2: float
    tref: float
    Xt: float | None
    Xc: float | None
    Yt: float | None
    Yc: float | None
    S: float | None
    f12: float | None
    strn: float


@dataclass
class Mat1:
    mid: int
    E: float
    G: float
    nu: float
    rho: float
    a: float
    tref: float
    St: float | None
    Sc: float | None
    Ss: float | None


@dataclass
class PointLoad:                  # FORCE / MOMENT (and the 1, 2 forms, resolved to a direction)
    sid: int
    kind: str                     # F or M
    gid: int
    cid: int
    scale: float
    vec: tuple                    # direction components in CID (for FORCE/MOMENT)
    g12: tuple | None = None      # FORCE1: (G1, G2); FORCE2: (G1, G2, G3, G4)


@dataclass
class Pressure:                   # PLOAD4 / PLOAD2
    sid: int
    eids: list
    p: tuple                      # corner pressures (P1..P4); PLOAD2 repeats one value
    cid: int = 0
    n: tuple | None = None        # direction vector (in CID); None = the element normal


@dataclass
class GridPressure:               # PLOAD on 3 or 4 grids
    sid: int
    p: float
    gids: list


@dataclass
class Gravity:
    sid: int
    cid: int
    a: float
    n: tuple


@dataclass
class LoadCombo:
    sid: int
    scale: float
    parts: list                   # (scale_i, set_i)


@dataclass
class Rbe2:
    eid: int
    gn: int
    cm: str
    gms: list


@dataclass
class Rbe3:
    eid: int
    ref: int
    refc: str
    groups: list                  # (weight, components, [grids])


@dataclass
class Subcase:
    sid: int
    label: str = ""
    load: int | None = None
    spc: int | None = None
    temp_load: int | None = None
    temp_init: int | None = None


@dataclass
class Model:
    title: str = ""
    grids: dict = field(default_factory=dict)
    coords: dict = field(default_factory=lambda: {0: BASIC})
    shells: dict = field(default_factory=dict)
    pcomps: dict = field(default_factory=dict)
    pshells: dict = field(default_factory=dict)
    mat8: dict = field(default_factory=dict)
    mat1: dict = field(default_factory=dict)
    point_loads: list = field(default_factory=list)
    pressures: list = field(default_factory=list)
    grid_pressures: list = field(default_factory=list)
    gravity: list = field(default_factory=list)
    combos: dict = field(default_factory=dict)
    spcs: list = field(default_factory=list)      # (sid, gid, comps, value)
    spcadds: dict = field(default_factory=dict)
    spcds: list = field(default_factory=list)     # (sid, gid, comps, value)
    rbe2: list = field(default_factory=list)
    rbe3: list = field(default_factory=list)
    temps: dict = field(default_factory=dict)     # sid -> {gid: T}
    tempd: dict = field(default_factory=dict)     # sid -> T
    masses: list = field(default_factory=list)    # (gid, m)
    subcases: list = field(default_factory=list)
    ignored: dict = field(default_factory=dict)   # card name -> count
    warnings: list = field(default_factory=list)

    # ------------------------------------------------------------------ summaries
    def load_set_ids(self) -> list[int]:
        s = {p.sid for p in self.point_loads} | {p.sid for p in self.pressures} | {p.sid for p in self.gravity}
        s |= {p.sid for p in self.grid_pressures} | {d[0] for d in self.spcds}
        inner = {sid for c in self.combos.values() for _, sid in c.parts}
        return sorted((s - inner) | set(self.combos))

    def spc_set_ids(self) -> list[int]:
        s = {c[0] for c in self.spcs}
        inner = {i for v in self.spcadds.values() for i in v}
        return sorted((s - inner) | set(self.spcadds))

    def summary(self) -> str:
        nq = sum(1 for e in self.shells.values() if e.kind == "QUAD4")
        nt = len(self.shells) - nq
        parts = [f"{len(self.grids)} grids", f"{nq} CQUAD4", f"{nt} CTRIA3", f"{len(self.pcomps)} PCOMP",
                 f"{len(self.pshells)} PSHELL", f"{len(self.mat8)} MAT8", f"{len(self.mat1)} MAT1"]
        if self.rbe2 or self.rbe3:
            parts.append(f"{len(self.rbe2)} RBE2, {len(self.rbe3)} RBE3")
        return ", ".join(p for p in parts if not p.startswith("0 "))


# ------------------------------------------------------------------ card splitting
_SECTION = re.compile(r"^\s*(BEGIN\s+BULK|CEND|ENDDATA)\b", re.I)


def _split_line(line: str):
    """-> (first field, [8 data fields]) for one physical line."""
    if "," in line:
        parts = [p.strip() for p in line.split(",")]
        first, rest = parts[0], parts[1:]
        if len(rest) > 8:
            rest = rest[:8]                      # field 10 is the continuation marker
        return first, rest + [""] * (8 - len(rest)), "free"
    first = line[:8].strip()
    if first.endswith("*") or (first.startswith("*") and len(line) > 8):
        data = [line[8 + 16 * k: 24 + 16 * k] for k in range(4)]
        return first, data, "large"
    data = [line[8 + 8 * k: 16 + 8 * k] for k in range(8)]
    return first, data, "small"


def _is_continuation(first: str) -> bool:
    return first == "" or first.startswith("+") or first.startswith("*")


def iter_cards(lines: list[str], start_line: int = 1):
    """Group physical lines into logical cards."""
    cur = None
    large_buf: list[str] = []
    for n, raw in enumerate(lines, start_line):
        line = raw.rstrip("\r\n").expandtabs(8)
        if "$" in line:
            line = line[: line.index("$")]
        if not line.strip():
            continue
        first, data, kind = _split_line(line)
        if _is_continuation(first):
            if cur is None:
                continue
            if kind == "large" or (first.startswith("*") and kind != "free"):
                large_buf.extend(data)
                if len(large_buf) == 8:
                    cur.fields.extend(large_buf)
                    large_buf = []
            else:
                cur.fields.extend(data)
            continue
        if cur is not None:
            if large_buf:
                cur.fields.extend(large_buf + [""] * (8 - len(large_buf)))
                large_buf = []
            yield cur
        name = first.rstrip("*").upper()
        if kind == "large":
            cur = Card(name, [], n)
            large_buf = list(data)
        else:
            cur = Card(name, list(data), n)
    if cur is not None:
        if large_buf:
            cur.fields.extend(large_buf + [""] * (8 - len(large_buf)))
        yield cur


# ------------------------------------------------------------------ reading
def _comps(c) -> str:
    s = "" if c is None else str(c).strip()
    if s in ("", "0"):
        return ""
    return "".join(sorted(set(ch for ch in s if ch in "123456")))


def _read_case_control(lines: list[str], model: Model) -> None:
    glob = Subcase(0)
    cur = None
    for raw in lines:
        line = raw.split("$")[0].strip()
        if not line:
            continue
        up = line.upper()
        m = re.match(r"SUBCASE\s+(\d+)", up)
        if m:
            cur = Subcase(int(m.group(1)), glob.label, glob.load, glob.spc, glob.temp_load, glob.temp_init)
            model.subcases.append(cur)
            continue
        target = cur or glob
        m = re.match(r"(TITLE|SUBTITLE|LABEL)\s*=\s*(.*)", line, re.I)
        if m:
            key = m.group(1).upper()
            if key == "TITLE":
                model.title = m.group(2).strip()
            elif key == "LABEL" or not target.label:
                target.label = m.group(2).strip()
            continue
        m = re.match(r"(LOAD|SPC)\s*=\s*(\d+)", up)
        if m:
            setattr(target, m.group(1).lower(), int(m.group(2)))
            continue
        m = re.match(r"TEMP(?:ERATURE)?\s*(?:\(\s*(LOAD|INIT(?:IAL)?|BOTH|MAT(?:ERIAL)?)\s*\))?\s*=\s*(\d+)", up)
        if m:
            kind, sid = (m.group(1) or "BOTH"), int(m.group(2))
            if kind.startswith("LOAD"):
                target.temp_load = sid
            elif kind.startswith("INIT"):
                target.temp_init = sid
            elif kind == "BOTH":
                target.temp_load = sid
            continue
    if not model.subcases and (glob.load is not None or glob.spc is not None or glob.temp_load is not None):
        glob.sid = 1
        model.subcases.append(glob)


def read_bdf(source) -> Model:
    """Read a NASTRAN input file (path, or the file's text) into a Model."""
    if isinstance(source, (str, Path)) and "\n" not in str(source) and Path(source).exists():
        text = Path(source).read_text(encoding="utf-8", errors="replace")
    else:
        text = str(source)
    lines = text.splitlines()
    model = Model()
    # sections
    bulk_at = next((i for i, l in enumerate(lines) if re.match(r"^\s*BEGIN\s+BULK", l, re.I)), None)
    cend_at = next((i for i, l in enumerate(lines) if re.match(r"^\s*CEND\b", l, re.I)), None)
    if bulk_at is not None:
        cc = lines[(cend_at + 1 if cend_at is not None and cend_at < bulk_at else 0):bulk_at]
        _read_case_control(cc, model)
        bulk, first_line = lines[bulk_at + 1:], bulk_at + 2
    else:
        bulk, first_line = lines, 1
    end = next((i for i, l in enumerate(bulk) if re.match(r"^\s*ENDDATA", l, re.I)), None)
    if end is not None:
        bulk = bulk[:end]
    for card in iter_cards(bulk, first_line):
        try:
            _read_card(card, model)
        except ValueError as e:
            model.warnings.append(str(e))
    _resolve(model)
    return model


_IGNORE_QUIET = {"PARAM", "EIGRL", "EIGR", "NLPARM", "DOPTPRM", "MDLPRM", "INCLUDE"}


def _read_card(c: Card, m: Model) -> None:
    n = c.name
    if n == "GRID":
        gid = c.int(1)
        m.grids[gid] = Grid(gid, c.int(2, 0), np.array([c.real(3, 0.0), c.real(4, 0.0), c.real(5, 0.0)]),
                            c.int(6, 0), _comps(c.raw(7)))
    elif n in ("CORD2R", "CORD2C", "CORD2S"):
        cid, rid = c.int(1), c.int(2, 0)
        pts = [np.array([c.real(3 + 3 * k + j, 0.0) for j in range(3)]) for k in range(3)]
        m.coords[cid] = ("pending", n[-1], rid, pts)
    elif n in ("CQUAD4", "CQUADR", "CTRIA3", "CTRIAR"):
        quad = n.startswith("CQUAD")
        nn = 4 if quad else 3
        eid, pid = c.int(1), c.int(2)
        nodes = [c.int(3 + k) for k in range(nn)]
        tf = 3 + nn
        s = c.raw(tf)
        theta, mcid = 0.0, None
        if s:
            if _is_int(s):
                mcid = int(s)
            else:
                theta = c.real(tf)
        m.shells[eid] = Shell(eid, "QUAD4" if quad else "TRIA3", pid, nodes, theta, mcid, c.real(tf + 1, 0.0))
    elif n == "PCOMP":
        pid = c.int(1)
        plies, mid, t = [], None, None
        k = 9
        while k <= len(c.fields):
            if not any(c.raw(k + j) for j in range(4)):
                k += 4
                continue
            mid = c.int(k, mid)
            t = c.real(k + 1, t)
            if mid is None or t is None:
                raise ValueError(f"PCOMP {pid} (line {c.line}): ply {len(plies) + 1} has no material or thickness")
            plies.append((mid, t, c.real(k + 2, 0.0), c.str(k + 3, "NO")))
            k += 4
        m.pcomps[pid] = PComp(pid, c.real(2), c.real(3, 0.0), c.real(4), c.str(5), c.real(6, 0.0), c.str(8), plies)
    elif n == "PSHELL":
        pid = c.int(1)
        m.pshells[pid] = PShell(pid, c.int(2), c.real(3, 0.0), c.int(4), c.real(5, 1.0), c.int(6), c.real(7, 5.0 / 6.0),
                                c.real(8, 0.0), c.int(11))
    elif n == "MAT8":
        mid = c.int(1)
        m.mat8[mid] = Mat8(mid, c.real(2), c.real(3), c.real(4, 0.0), c.real(5, 0.0), c.real(6), c.real(7), c.real(8, 0.0),
                           c.real(9, 0.0), c.real(10, 0.0), c.real(11, 0.0), c.real(12), c.real(13), c.real(14), c.real(15),
                           c.real(16), c.real(18), c.real(19, 0.0))
    elif n == "MAT1":
        mid = c.int(1)
        E, G, nu = c.real(2), c.real(3), c.real(4)
        if E is None and G is not None and nu is not None:
            E = 2 * (1 + nu) * G
        if G is None and E is not None and nu is not None:
            G = E / (2 * (1 + nu))
        if nu is None and E and G:
            nu = E / (2 * G) - 1
        m.mat1[mid] = Mat1(mid, E, G, nu if nu is not None else 0.0, c.real(5, 0.0), c.real(6, 0.0), c.real(7, 0.0),
                           c.real(9), c.real(10), c.real(11))
    elif n in ("FORCE", "MOMENT"):
        m.point_loads.append(PointLoad(c.int(1), n[0], c.int(2), c.int(3, 0), c.real(4, 0.0),
                                       (c.real(5, 0.0), c.real(6, 0.0), c.real(7, 0.0))))
    elif n in ("FORCE1", "MOMENT1"):
        m.point_loads.append(PointLoad(c.int(1), n[0], c.int(2), 0, c.real(3, 0.0), (0, 0, 0), (c.int(4), c.int(5))))
    elif n in ("FORCE2", "MOMENT2"):
        m.point_loads.append(PointLoad(c.int(1), n[0], c.int(2), 0, c.real(3, 0.0), (0, 0, 0),
                                       (c.int(4), c.int(5), c.int(6), c.int(7))))
    elif n == "PLOAD4":
        sid, eid = c.int(1), c.int(2)
        p1 = c.real(3, 0.0)
        ps = tuple(c.real(3 + k, p1) for k in range(4))
        if c.str(7) == "THRU":
            e2 = c.int(8)
            if e2 is None or e2 < eid:
                raise ValueError(f"PLOAD4 (line {c.line}): invalid range {eid} THRU {e2}")
            eids = list(range(eid, e2 + 1))
        else:
            eids = [eid]
        cid = c.int(9, 0)
        nv = (c.real(10, 0.0), c.real(11, 0.0), c.real(12, 0.0))
        m.pressures.append(Pressure(sid, eids, ps, cid, nv if any(nv) else None))
    elif n == "PLOAD2":
        sid, p = c.int(1), c.real(2, 0.0)
        m.pressures.append(Pressure(sid, c.ints_from(3), (p, p, p, p)))
    elif n == "PLOAD":
        m.grid_pressures.append(GridPressure(c.int(1), c.real(2, 0.0), [g for g in (c.int(3 + k) for k in range(4)) if g]))
    elif n == "GRAV":
        m.gravity.append(Gravity(c.int(1), c.int(2, 0), c.real(3, 0.0), (c.real(4, 0.0), c.real(5, 0.0), c.real(6, 0.0))))
    elif n == "LOAD":
        sid, s = c.int(1), c.real(2, 1.0)
        parts, k = [], 3
        while k < len(c.fields):
            if c.raw(k) and c.raw(k + 1):
                parts.append((c.real(k), c.int(k + 1)))
            k += 2
        m.combos[sid] = LoadCombo(sid, s, parts)
    elif n in ("SPC", "SPCD"):
        sid = c.int(1)
        dest = m.spcs if n == "SPC" else m.spcds
        for k in (2, 5):
            g = c.int(k)
            if g:
                dest.append((sid, g, _comps(c.raw(k + 1)), c.real(k + 2, 0.0)))
    elif n == "SPC1":
        sid, comps = c.int(1), _comps(c.raw(2))
        for g in c.ints_from(3):
            m.spcs.append((sid, g, comps, 0.0))
    elif n == "SPCADD":
        m.spcadds[c.int(1)] = c.ints_from(2)
    elif n == "RBE2":
        gms = []
        for k in range(4, len(c.fields) + 1):
            s = c.raw(k)
            if not s:
                continue
            if s.upper() == "THRU":
                if not gms:
                    raise ValueError(f"RBE2 (line {c.line}): 'THRU' has no starting grid")
                b = c.int(k + 1)
                if b is None or b < gms[-1]:
                    raise ValueError(f"RBE2 (line {c.line}): invalid range {gms[-1]} THRU {b}")
                gms.extend(range(gms[-1] + 1, b))
            elif _is_int(s):
                gms.append(int(s))
            else:
                break                                   # ALPHA (thermal expansion) and after
        m.rbe2.append(Rbe2(c.int(1), c.int(2), _comps(c.raw(3)), gms))
    elif n == "RBE3":
        eid, ref, refc = c.int(1), c.int(3), _comps(c.raw(4))
        groups, k, nf = [], 5, len(c.fields)
        while k <= nf:
            s = c.raw(k).upper()
            if not s:
                k += 1
                continue
            if s in ("UM", "ALPHA"):
                if s == "UM":
                    m.warnings.append(f"RBE3 {eid}: UM (user-chosen dependent DOFs) is not supported; REFC is used")
                break
            if _is_real(s):
                w, comps = nastran_float(s), _comps(c.raw(k + 1))
                k += 2
                gs = []
                while k <= nf:
                    t = c.raw(k)
                    if t and _is_int(t):
                        gs.append(int(t))
                        k += 1
                    elif not t:
                        k += 1
                    else:
                        break
                groups.append((w, comps, gs))
            else:
                k += 1
        m.rbe3.append(Rbe3(eid, ref, refc, groups))
    elif n == "TEMP":
        sid = c.int(1)
        d = m.temps.setdefault(sid, {})
        for k in (2, 4, 6):
            g = c.int(k)
            if g:
                d[g] = c.real(k + 1, 0.0)
    elif n == "TEMPD":
        for k in (1, 3, 5, 7):
            sid = c.int(k)
            if sid:
                m.tempd[sid] = c.real(k + 1, 0.0)
    elif n == "CONM2":
        m.masses.append((c.int(2), c.real(4, 0.0)))
    elif n in _IGNORE_QUIET:
        pass
    else:
        m.ignored[n] = m.ignored.get(n, 0) + 1


def _resolve(m: Model) -> None:
    # coordinate systems (may reference each other)
    pending = {k: v for k, v in m.coords.items() if isinstance(v, tuple)}
    for _ in range(len(pending) + 1):
        for cid, (_, kind, rid, pts) in list(pending.items()):
            ref = m.coords.get(rid)
            if ref is None or isinstance(ref, tuple):
                continue
            A, B, C = (ref.to_basic(p) for p in pts)
            ez = B - A
            if np.linalg.norm(ez) == 0:
                raise ValueError(f"CORD2{kind} {cid}: points A and B coincide")
            ez /= np.linalg.norm(ez)
            ey = np.cross(ez, C - A)
            if np.linalg.norm(ey) == 0:
                raise ValueError(f"CORD2{kind} {cid}: point C lies on the z axis")
            ey /= np.linalg.norm(ey)
            ex = np.cross(ey, ez)
            m.coords[cid] = Coord(cid, kind, A, np.vstack([ex, ey, ez]))
            del pending[cid]
        if not pending:
            break
    if pending:
        raise ValueError(f"Coordinate systems {sorted(pending)} reference undefined systems")
    for g in m.grids.values():
        cs = m.coords.get(g.cp)
        if cs is None:
            raise ValueError(f"GRID {g.gid}: coordinate system {g.cp} is not defined")
        g.xb = cs.to_basic(g.x)
        if g.cd and g.cd not in m.coords:
            raise ValueError(f"GRID {g.gid}: displacement coordinate system {g.cd} is not defined")
    for e in m.shells.values():
        missing = [g for g in e.nodes if g not in m.grids]
        if missing:
            raise ValueError(f"{'CQUAD4' if e.kind == 'QUAD4' else 'CTRIA3'} {e.eid}: grid(s) {missing} not defined")
        if e.pid not in m.pcomps and e.pid not in m.pshells:
            raise ValueError(f"Element {e.eid}: property {e.pid} is not a PCOMP or PSHELL in the file")
    # bulk-data-only files: one subcase per load set, with the single SPC set if there is one
    if not m.subcases:
        loads, spcs = m.load_set_ids(), m.spc_set_ids()
        spc = spcs[0] if spcs else None
        if len(spcs) > 1:
            m.warnings.append(f"No case control and {len(spcs)} SPC sets ({spcs}); using set {spc}")
        temps = sorted(set(m.temps) | set(m.tempd))
        for i, sid in enumerate(loads or [None], 1):
            m.subcases.append(Subcase(i, f"Load set {sid}" if sid is not None else "Thermal", sid, spc,
                                      temps[0] if temps else None))
