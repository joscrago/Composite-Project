"""Ply map: a cantilever tube whose plies cover only part of the wall (ply drops).

Each ply of the stacking sequence covers a rectangle of the unrolled (flattened) tube: from x0 to x1 along the
length (x = 0 at the clamped root) and from th0 to th1 around the circumference (degrees from the top, measured
the same way as the tube check; th0 > th1 wraps through 0). At any point the local laminate is the plies that cover
it, in stacking order.

Running loads with a wall that varies around the circumference (thin-walled beam theory, Ny = 0):

    axial:   Nx(θ) = k(θ) [ε0 + κ z(θ)],  k = 1/a11 of the local laminate, z = R cos θ
             [K0 K1; K1 K2] [ε0; κ] = [P; M],  K0 = ∮k ds, K1 = ∮k z ds, K2 = ∮k z² ds
    torsion: Nxy = T / (2 A_m) (Bredt), A_m = ½ ∮ R² dθ
    shear:   Nxy_V(θ) = q0 − ∫ k (dε0 + dκ z) ds, with [dε0; dκ] = K⁻¹ [0; dM/dx] and dM/dx = −V,
             and q0 such that the shear flow carries no torque about the tube axis (V acts through the axis)

With every ply covering the whole tube these reduce exactly to the uniform-wall formulas of tube.py:
Nx = P/(2πR) + M cos θ/(πR²) and Nxy = T/(2πR²) + V sin θ/(πR).

Stiffness along the length uses the same section at each x: tip deflection ∫ κ(x)(L − x) dx plus the shear term
V ∫ dx / GA_s(x) with 1/GA_s = ∮ (q_V/V)² a66 ds, tip twist ∫ T/GJ(x) dx with GJ = 4A_m² / ∮ a66 ds, and stretch
∫ ε0 dx. Buckling at each station is read two ways, each treating the station's wall as a uniform tube over the full
length: the local laminate with the least hoop bending stiffness D22 (a lower bound for a partial drop), and the
wall's [A], [D] and thickness averaged around the circumference (equivalent orthotropic tube, the usual estimate
for a tailored wall). Local effects at the drop
itself (the resin pocket, interlaminar stresses at the ply end) are not modelled; keep drops gradual (about 20:1)
and staggered.
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from math import pi

import numpy as np

from .analysis import LoadCase, Settings, first_ply_failure
from .clt import Laminate
from .materials import get_material
from .tube import TubeGeometry, TubeLoads, buckling_from_stiffness, clamp_edge, tube_buckling


# ------------------------------------------------------------------ definition
@dataclass
class PlyExtent:
    x0: float = 0.0
    x1: float | None = None          # None = the tip
    th0: float = 0.0                 # degrees from the top
    th1: float = 360.0

    def full_around(self) -> bool:
        return self.th1 - self.th0 >= 360.0 - 1e-9

    def covers_x(self, x: float, L: float) -> bool:
        x1 = L if self.x1 is None else self.x1
        return self.x0 <= x < x1 or (x == L and x1 >= L and self.x0 < L)

    def covers_th(self, th: float) -> bool:
        if self.full_around():
            return True
        a, b, t = self.th0 % 360.0, self.th1 % 360.0, th % 360.0
        return a <= t < b if a < b else (t >= a or t < b)

    def arc(self) -> float:
        """Angle covered, degrees."""
        if self.full_around():
            return 360.0
        return (self.th1 - self.th0) % 360.0


@dataclass
class PlyMap:
    lam: Laminate                    # the full stack (every ply), ply 1 = outer surface
    geom: TubeGeometry
    extents: list                    # one PlyExtent per ply of lam
    name: str = ""

    def __post_init__(self):
        if len(self.extents) != len(self.lam.plies):
            raise ValueError("one extent per ply is needed")
        self._cache: dict = {}

    # -------------------------------------------------- local laminates
    def mask(self, x: float, th: float) -> tuple:
        return tuple(e.covers_x(x, self.geom.L) and e.covers_th(th) for e in self.extents)

    def local(self, mask: tuple) -> Laminate | None:
        if mask not in self._cache:
            plies = [p for p, m in zip(self.lam.plies, mask) if m]
            self._cache[mask] = Laminate(plies) if plies else None
        return self._cache[mask]

    def breakpoints(self) -> list:
        """x positions where some ply starts or ends, with 0 and L."""
        L = self.geom.L
        xs = {0.0, L}
        for e in self.extents:
            xs.add(min(max(e.x0, 0.0), L))
            xs.add(L if e.x1 is None else min(max(e.x1, 0.0), L))
        return sorted(xs)

    def is_uniform(self) -> bool:
        L = self.geom.L
        return all(e.x0 <= 0 and (e.x1 is None or e.x1 >= L) and e.full_around() for e in self.extents)


def ply_map(layup: str, material, geom: TubeGeometry, extents: dict | list | None = None,
            materials: dict | None = None, mirror: bool = True, name: str = "") -> PlyMap:
    """Build a ply map from a stacking sequence. extents: {ply number (1-based): PlyExtent or dict} or a full list.
    With mirror=True an extent given for ply k also applies to its mirror ply N + 1 − k (symmetric drops)."""
    lam = Laminate.from_notation(layup, material if not isinstance(material, str) else get_material(material),
                                 materials=materials)
    n = len(lam.plies)
    ext = [PlyExtent() for _ in range(n)]
    if isinstance(extents, list):
        ext = [e if isinstance(e, PlyExtent) else PlyExtent(**e) for e in extents]
    elif extents:
        for k, e in extents.items():
            e = e if isinstance(e, PlyExtent) else PlyExtent(**e)
            ext[int(k) - 1] = e
            if mirror:
                ext[n - int(k)] = e
    return PlyMap(lam=lam, geom=geom, extents=ext, name=name)


# ------------------------------------------------------------------ section
@dataclass
class Section:
    x: float
    theta: np.ndarray                # degrees, n points from 0
    masks: list
    h: np.ndarray                    # local wall thickness (mm)
    R: np.ndarray                    # local mid-surface radius
    k: np.ndarray                    # 1/a11, axial membrane stiffness per unit length (N/mm)
    a66: np.ndarray                  # shear compliance (mm/N)
    K: np.ndarray                    # 2x2 [[K0, K1], [K1, K2]]
    Am: float                        # enclosed mid-line area
    q_unit: np.ndarray               # transverse shear flow per unit V (1/mm)


def section(pm: PlyMap, x: float, n: int = 72) -> Section:
    th = np.arange(n) * 360.0 / n
    d = 2 * pi / n
    masks = [pm.mask(x, t) for t in th]
    lams = [pm.local(m) for m in masks]
    if any(l_ is None for l_ in lams):
        raise ValueError(f"the wall has no plies at x = {x:g}")
    h = np.array([l_.h for l_ in lams])
    R = pm.geom.OD / 2.0 - h / 2.0
    a = [np.linalg.inv(l_.ABD[:3, :3]) for l_ in lams]
    k = np.array([1.0 / ai[0, 0] for ai in a])
    a66 = np.array([ai[2, 2] for ai in a])
    t = np.radians(th)
    lo, hi = t - d / 2, t + d / 2
    # cell integrals (cell j spans θ_j ± Δ/2, laminate of point j), exact for cos and cos²
    I0 = np.full(n, d)
    I1 = np.sin(hi) - np.sin(lo)
    I2 = d / 2 + (np.sin(2 * hi) - np.sin(2 * lo)) / 4
    K0 = float(np.sum(k * R * I0))
    K1 = float(np.sum(k * R ** 2 * I1))
    K2 = float(np.sum(k * R ** 3 * I2))
    K = np.array([[K0, K1], [K1, K2]])
    Am = 0.5 * float(np.sum(R ** 2 * d))
    # transverse shear flow for V = 1 (dM/dx = −1)
    de0, dk = np.linalg.solve(K, [0.0, -1.0])
    # integrand f(θ) = k R (de0 + dk R cos θ); integral of cell j from its lower edge to θ_j and over the full cell
    half = k * R * (de0 * (d / 2) + dk * R * (np.sin(t) - np.sin(lo)))       # lower half of cell j
    full = k * R * (de0 * d + dk * R * I1)
    upper0 = k[0] * R[0] * (de0 * (d / 2) + dk * R[0] * (np.sin(hi[0]) - np.sin(t[0])))   # upper half of cell 0
    cum = np.zeros(n)
    acc = upper0
    for j in range(1, n):
        cum[j] = acc + half[j]
        acc += full[j]
    q_open = -cum
    q0 = -float(np.sum(q_open * R ** 2)) / float(np.sum(R ** 2))
    q_unit = q_open + q0
    return Section(x=x, theta=th, masks=masks, h=h, R=R, k=k, a66=a66, K=K, Am=Am, q_unit=q_unit)


def section_loads(pm: PlyMap, loads: TubeLoads, x: float, n: int = 72, sec: Section | None = None):
    """(theta, Nx, Nxy, section) at station x."""
    s = sec or section(pm, x, n)
    M = loads.V * (pm.geom.L - x)
    e0, kap = np.linalg.solve(s.K, [loads.P, M])
    Nx = s.k * (e0 + kap * s.R * np.cos(np.radians(s.theta)))
    Nxy = loads.T / (2 * s.Am) + loads.V * s.q_unit
    return s.theta, Nx, Nxy, s


# ------------------------------------------------------------------ strength map
@dataclass
class MapPoint:
    x: float
    theta: float
    Nx: float
    Nxy: float
    R: float
    mode: str
    plies: list                      # 1-based numbers in the FULL stack
    n_plies: int
    h: float


@dataclass
class MapResult:
    case: str
    criterion: str
    xs: list
    theta: np.ndarray
    R: np.ndarray                    # (len(xs), n)
    points: list                     # MapPoint for every grid point, row-major
    critical: MapPoint | None = None


def stations(pm: PlyMap, nx: int = 37) -> list:
    """Evenly spaced stations plus each side of every ply boundary."""
    L = pm.geom.L
    xs = {L if i == nx - 1 else L * i / (nx - 1) for i in range(nx)} if nx > 1 else {0.0}
    for b in pm.breakpoints():
        if 0 < b < L:
            xs.add(b)
            xs.add(b - 1e-6 * L)
    return sorted(xs)


def strength_map(pm: PlyMap, loads: TubeLoads, settings: Settings | None = None, dT: float = 0.0, dC: float = 0.0,
                 nx: int = 37, n: int = 72, case: str = "", xs: list | None = None) -> MapResult:
    st = settings or Settings()
    xs = stations(pm, nx) if xs is None else list(xs)
    Rgrid = np.full((len(xs), n), np.inf)
    pts = []
    memo: dict = {}
    for i, x in enumerate(xs):
        th, Nx, Nxy, s = section_loads(pm, loads, x, n)
        for j in range(n):
            mask = s.masks[j]
            idx = [q + 1 for q, m in enumerate(mask) if m]
            a, b = float(Nx[j]), float(Nxy[j])
            if a == 0 and b == 0:
                Rf, mode, crit = float("inf"), "", []
            else:
                key = (mask, round(a, 9), round(b, 9))
                if key not in memo:
                    lam = pm.local(mask)
                    Rf, c, _ = first_ply_failure(lam, LoadCase(N=(a, 0.0, b), dT=dT, dC=dC), st.criterion,
                                                 f12=st.f12, hashin_alpha=st.hashin_alpha)
                    memo[key] = (float(Rf), c[0].mode if c else "", sorted({idx[p.ply - 1] for p in c}))
                Rf, mode, crit = memo[key]
            Rgrid[i, j] = Rf
            pts.append(MapPoint(float(x), float(th[j]), a, b, Rf, mode, crit, len(idx), float(s.h[j])))
    res = MapResult(case=case, criterion=st.criterion, xs=xs, theta=np.arange(n) * 360.0 / n, R=Rgrid, points=pts)
    res.critical = min(pts, key=lambda p: p.R)
    return res


# ------------------------------------------------------------------ stiffness, buckling, weight, regions
@dataclass
class MapStiffness:
    tip_deflection: float
    tip_deflection_bending: float
    tip_twist_deg: float
    stretch: float
    EI_root: float
    GJ_root: float


def stiffness(pm: PlyMap, loads: TubeLoads, n: int = 72) -> MapStiffness:
    """Integrate curvature, shear and twist over the piecewise-constant sections between ply boundaries."""
    L = pm.geom.L
    bp = pm.breakpoints()
    w_b = w_s = phi = ext = 0.0
    EI0 = GJ0 = None
    for x0, x1 in zip(bp[:-1], bp[1:]):
        if x1 <= x0:
            continue
        s = section(pm, 0.5 * (x0 + x1), n)
        S = np.linalg.inv(s.K)
        d = 2 * pi / n
        GJ = 4 * s.Am ** 2 / float(np.sum(s.a66 * s.R * d))
        inv_GAs = float(np.sum(s.q_unit ** 2 * s.a66 * s.R * d))
        # κ(x) = S10 P + S11 V (L − x); ε0(x) = S00 P + S01 V (L − x)
        u0, u1 = L - x1, L - x0                      # (L − x) runs from u1 down to u0
        w_b += S[1, 0] * loads.P * (u1 ** 2 - u0 ** 2) / 2 + S[1, 1] * loads.V * (u1 ** 3 - u0 ** 3) / 3
        w_s += loads.V * inv_GAs * (x1 - x0)
        phi += loads.T / GJ * (x1 - x0)
        ext += S[0, 0] * loads.P * (x1 - x0) + S[0, 1] * loads.V * (u1 ** 2 - u0 ** 2) / 2
        if x0 == 0.0:
            EI0 = 1.0 / S[1, 1]
            GJ0 = GJ
    return MapStiffness(tip_deflection=w_b + w_s, tip_deflection_bending=w_b, tip_twist_deg=float(np.degrees(phi)),
                        stretch=ext, EI_root=float(EI0), GJ_root=float(GJ0))


@dataclass
class MapBuckling:
    load_factor: float               # weakest local wall at each station, as a uniform tube (conservative)
    load_factor_bottom: float
    x: float
    plies: int                       # plies of the governing local laminate
    by_station: list                 # (x, λ side, λ torsion only, plies)
    smeared: float = float("inf")    # [A], [D] and h averaged around the circumference at each station
    smeared_bottom: float = float("inf")
    smeared_x: float = 0.0
    smeared_by_station: list = field(default_factory=list)   # (x, λ side, λ torsion only, mean h)


def buckling(pm: PlyMap, loads: TubeLoads, n: int = 72, nx: int = 13) -> MapBuckling:
    """Two readings at each station: the weakest local wall (least D22) as a uniform tube, which bounds a partial drop
    from below, and the wall's stiffness averaged around the circumference (equivalent orthotropic tube), the usual
    estimate for a tailored wall. Both treat the station's wall as running the full length."""
    rows, srows = [], []
    for x in stations(pm, nx):
        lams = [pm.local(pm.mask(x, t)) for t in np.arange(n) * 360.0 / n]
        lam = min(set(lams), key=lambda l_: (l_.ABD[4, 4], l_.h))
        b = tube_buckling(lam, pm.geom, loads, x)
        rows.append((float(x), float(b.load_factor), float(b.load_factor_bottom), len(lam.plies)))
        A = sum(l_.ABD[:3, :3] for l_ in lams) / n
        D = sum(l_.ABD[3:, 3:] for l_ in lams) / n
        h = sum(l_.h for l_ in lams) / n
        bs = buckling_from_stiffness(A, D, h, pm.geom, loads, x)
        srows.append((float(x), float(bs.load_factor), float(bs.load_factor_bottom), float(h)))
    worst = min(rows, key=lambda r: r[1])
    sw = min(srows, key=lambda r: r[1])
    return MapBuckling(load_factor=worst[1], load_factor_bottom=min(r[2] for r in rows), x=worst[0], plies=worst[3],
                       by_station=rows, smeared=sw[1], smeared_bottom=min(r[2] for r in srows), smeared_x=sw[0],
                       smeared_by_station=srows)


def ply_areas(pm: PlyMap) -> list:
    """Area of each ply (mm²) at its own radius: the outer mold line (OD) less the plies above it that cover the
    middle of its extent (so two pieces of one layer, or a ply under a dropped ply, sit at their true radius)."""
    L, OD = pm.geom.L, pm.geom.OD
    plies, ext = pm.lam.plies, pm.extents
    out = []
    for k, (p, e) in enumerate(zip(plies, ext)):
        x1 = L if e.x1 is None else min(e.x1, L)
        xm, tm = 0.5 * (max(e.x0, 0.0) + x1), (e.th0 + 0.5 * e.arc()) % 360.0
        depth = sum(plies[j].thickness for j in range(k) if ext[j].covers_x(xm, L) and ext[j].covers_th(tm))
        Rk = OD / 2.0 - depth - p.thickness / 2.0
        out.append(max(x1 - max(e.x0, 0.0), 0.0) * np.radians(e.arc()) * Rk)
    return out


def weight(pm: PlyMap, default_density: float = 1.6) -> float:
    """Mass in grams (lengths in mm, density in g/cm³)."""
    m = 0.0
    for p, A in zip(pm.lam.plies, ply_areas(pm)):
        rho = p.material.density or default_density
        m += rho * 1e-3 * A * p.thickness
    return m


def regions(pm: PlyMap, n: int = 72, nx: int = 145) -> list:
    """Distinct local laminates with where they occur: [{plies, n, h, x_range, theta_list, area_fraction}]."""
    out: dict = {}
    xs = [pm.geom.L if i == nx - 1 else pm.geom.L * i / (nx - 1) for i in range(nx)]
    th = np.arange(n) * 360.0 / n
    for x in xs:
        for t in th:
            m = pm.mask(float(x), float(t))
            r = out.setdefault(m, {"mask": m, "count": 0, "x": [float(x), float(x)], "theta": set()})
            r["count"] += 1
            r["x"][0], r["x"][1] = min(r["x"][0], float(x)), max(r["x"][1], float(x))
            r["theta"].add(float(t))
    tot = len(xs) * len(th)
    res = []
    for m, r in out.items():
        lam = pm.local(m)
        res.append({"plies": [i + 1 for i, v in enumerate(m) if v], "n": sum(m), "h": lam.h if lam else 0.0,
                    "x_range": tuple(r["x"]), "theta": sorted(r["theta"]), "fraction": r["count"] / tot})
    return sorted(res, key=lambda r: -r["n"])


def drop_table(pm: PlyMap) -> list:
    """Rows for every ply: number, angle, tag, x0, x1, th0, th1, full?"""
    L = pm.geom.L
    rows = []
    for i, (p, e) in enumerate(zip(pm.lam.plies, pm.extents)):
        x1 = L if e.x1 is None else e.x1
        rows.append({"ply": i + 1, "angle": p.angle, "tag": p.tag, "x0": e.x0, "x1": x1, "th0": e.th0 % 360.0,
                     "th1": e.th1 if e.full_around() else e.th1 % 360.0,
                     "full": e.x0 <= 0 and x1 >= L and e.full_around()})
    return rows


# ------------------------------------------------------------------ JSON spec (CLI and app share it)
def from_spec(spec: dict, units: str = "SI") -> PlyMap:
    """spec = {"layup", "material", "materials"?, "OD", "L", "plies": [{"ply", "x0", "x1", "th0", "th1"}], "mirror"?}
    Lengths are mm (units "SI") or in (units "US")."""
    f = 25.4 if units.upper() == "US" else 1.0
    geom = TubeGeometry(OD=spec["OD"] * f, L=spec["L"] * f)
    ext = {}
    for row in spec.get("plies", []):
        ext[int(row["ply"])] = PlyExtent(x0=row.get("x0", 0.0) * f,
                                         x1=None if row.get("x1") is None else row["x1"] * f,
                                         th0=row.get("th0", 0.0), th1=row.get("th1", 360.0))
    return ply_map(spec["layup"], get_material(spec["material"]), geom, ext, materials=spec.get("materials"),
                   mirror=spec.get("mirror", True), name=spec.get("name", ""))


def load_spec(path: str, units: str | None = None) -> tuple[PlyMap, dict]:
    with open(path) as fh:
        spec = json.load(fh)
    return from_spec(spec, units or spec.get("units", "SI")), spec
