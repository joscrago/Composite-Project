"""Linear static finite-element analysis of laminated shell models read from NASTRAN bulk data.

Elements (flat, six degrees of freedom per grid, NASTRAN conventions):

* CQUAD4: membrane from bilinear shape functions with Wilson-Taylor incompatible modes (QM6, condensed out,
  passes the patch test), bending and transverse shear from the MITC4 element of Bathe and Dvorkin (1985),
  which does not lock for thin shells. 2 x 2 Gauss integration.
* CTRIA3: constant-strain membrane, linear rotations for bending, and MITC3 transverse shear tying
  (Lee and Bathe 2004). Three-point integration.

Each element's section is the full laminate stiffness [[A, B], [B, D]] about its reference plane, built from
the PCOMP plies at their angle plus the element's material angle (THETA or MCID), and the transverse shear
stiffness k * sum(Q_s t) with k = 5/6. PCOMP offsets (Z0) and element offsets (ZOFFS) shift the reference
plane. A small drilling spring (in-plane rotation) keeps flat regions non-singular.

Loads: FORCE/MOMENT in any coordinate system (an angled point load), FORCE1/2, PLOAD4 pressures with corner
values and an optional direction vector (an angled traction), PLOAD2, PLOAD, GRAV (element mass from ply
density and NSM, plus CONM2), LOAD combinations, temperatures (TEMP/TEMPD against TREF or TEMP(INIT)), and
enforced displacements (SPC D values, SPCD). Supports: SPC, SPC1, SPCADD, grid PS, and RBE2/RBE3 eliminated
as multipoint constraints. Grids may use local (CD) displacement systems.

Results per subcase: displacements, element forces at the centroid (Nx, Ny, Nxy, Mx, My, Mxy, Qx, Qy in the
element system, about the reference plane), ply stresses in material axes, and the strength ratio R of every
ply under the chosen criterion: the factor on the subcase's mechanical loads at first-ply failure with the
thermal state held fixed (the same R as the rest of the program). Reactions and an equilibrium check
(applied loads + reactions = 0) come with every solution.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np

from .bdf import BASIC, Model, read_bdf
from .clt import Laminate, Ply
from .failure import CRITERIA, governing_mode, strength_ratio_bisect
from .materials import Lamina

SHEAR_K = 5.0 / 6.0
DRILL = 1e-5          # drilling spring, as a fraction of the mean membrane stiffness times the element area
G2 = 1.0 / math.sqrt(3.0)
GAUSS_Q = [(-G2, -G2), (G2, -G2), (G2, G2), (-G2, G2)]
GAUSS_T = [(1 / 6, 1 / 6), (2 / 3, 1 / 6), (1 / 6, 2 / 3)]   # weight 1/6 each (reference area 1/2)


class FEMError(ValueError):
    """A model the solver cannot run, with a message meant for the user."""


# ------------------------------------------------------------------ sections
@dataclass
class Section:
    pid: int
    kind: str                       # PCOMP | PSHELL
    plies: list                     # (Lamina, t, theta, mid) bottom (Z0 side) to top
    h: float
    z0: float                       # bottom surface relative to the mid-plane offset (PCOMP Z0)
    nsm: float
    mass_per_area: float
    shear: list                     # (G13, G23) per ply
    has_strengths: list             # per ply
    iso: dict | None = None         # PSHELL: {"A", "D", "H", "E", "nu", "alpha", "St", "Sc", "Ss", "Q"}
    notes: list = field(default_factory=list)


def _lamina_from_mat8(m, t) -> tuple[Lamina, bool]:
    have = all(v not in (None, 0.0) for v in (m.Xt, m.Xc, m.Yt, m.Yc, m.S))
    inf = float("inf")
    lam = Lamina(name=f"MAT8 {m.mid}", E1=m.E1, E2=m.E2, G12=m.G12 or m.E2 / 2.0, nu12=m.nu12,
                 Xt=m.Xt or inf, Xc=m.Xc or inf, Yt=m.Yt or inf, Yc=m.Yc or inf, S=m.S or inf,
                 alpha1=m.a1, alpha2=m.a2, t_ply=t, density=m.rho or None, form="fabric" if _balanced(m) else "UD")
    return lam, have


def _balanced(m) -> bool:
    """A MAT8 with the same stiffness and strengths in directions 1 and 2 is read as a balanced woven fabric (MAT8 has
    no fabric flag): Hashin then checks warp and fill alike."""
    same = lambda a, b: a is not None and b is not None and abs(a - b) <= 1e-6 * max(abs(a), abs(b))  # noqa: E731
    return bool(m.Xt) and same(m.E1, m.E2) and same(m.Xt, m.Yt) and same(m.Xc, m.Yc)


def _lamina_from_mat1(m, t) -> tuple[Lamina, bool]:
    have = m.St is not None
    inf = float("inf")
    st, sc, ss = m.St or inf, m.Sc or m.St or inf, m.Ss or (m.St / math.sqrt(3) if m.St else inf)
    return Lamina(name=f"MAT1 {m.mid}", E1=m.E, E2=m.E, G12=m.G, nu12=m.nu, Xt=st, Xc=sc, Yt=st, Yc=sc, S=ss,
                  alpha1=m.a, alpha2=m.a, t_ply=t, density=m.rho or None), have


def build_sections(model: Model) -> dict:
    secs = {}
    for pid, p in model.pcomps.items():
        plies = list(p.plies)
        notes = []
        if p.lam == "SYM":
            plies = plies + plies[::-1]
        elif p.lam in ("MEM", "BEND", "SMEAR", "SMCORE"):
            notes.append(f"PCOMP {pid}: LAM={p.lam} is treated as a full laminate")
        rows, shear, have, mass = [], [], [], 0.0
        for mid, t, th, _ in plies:
            if mid in model.mat8:
                m = model.mat8[mid]
                lam, ok = _lamina_from_mat8(m, t)
                g13 = m.G1z if m.G1z else lam.G12
                g23 = m.G2z if m.G2z else lam.G12
                rho = m.rho
            elif mid in model.mat1:
                m = model.mat1[mid]
                lam, ok = _lamina_from_mat1(m, t)
                g13 = g23 = m.G
                rho = m.rho
            else:
                raise FEMError(f"PCOMP {pid}: material {mid} is not a MAT8 or MAT1 in the file")
            rows.append((lam, t, th, mid))
            shear.append((g13, g23))
            have.append(ok)
            mass += rho * t
        h = sum(r[1] for r in rows)
        z0 = p.z0 if p.z0 is not None else -h / 2.0
        secs[pid] = Section(pid, "PCOMP", rows, h, z0, p.nsm, mass + p.nsm, shear, have, None, notes)
    for pid, p in model.pshells.items():
        mid = p.mid1 or p.mid2
        if mid is None:
            raise FEMError(f"PSHELL {pid}: no membrane or bending material")
        def iso_Q(m_id):
            if m_id in model.mat1:
                m = model.mat1[m_id]
                d = 1 - m.nu ** 2
                return np.array([[m.E / d, m.nu * m.E / d, 0], [m.nu * m.E / d, m.E / d, 0], [0, 0, m.G]]), m
            if m_id in model.mat8:
                m = model.mat8[m_id]
                lam, _ = _lamina_from_mat8(m, p.t)
                return lam.Q(), m
            raise FEMError(f"PSHELL {pid}: material {m_id} is not a MAT1 or MAT8 in the file")
        Q1, m1 = iso_Q(mid)
        A = Q1 * p.t if p.mid1 else np.zeros((3, 3))
        Q2, _ = iso_Q(p.mid2) if p.mid2 else (Q1, m1)
        D = Q2 * p.bend * p.t ** 3 / 12.0 if p.mid2 else np.zeros((3, 3))
        notes = []
        if p.mid3 and p.mid3 in model.mat1:
            G = model.mat1[p.mid3].G
        elif hasattr(m1, "G"):
            G = m1.G
            if p.mid2 and not p.mid3:
                notes.append(f"PSHELL {pid}: no MID3, so transverse shear uses MID1's G (a Mindlin plate)")
        else:
            G = m1.G12
        Hs = np.eye(2) * G * (p.ts if p.mid3 else SHEAR_K) * p.t
        alpha = getattr(m1, "a", 0.0)
        E, nu = (m1.E, m1.nu) if hasattr(m1, "E") else (m1.E1, m1.nu12)
        rho = getattr(m1, "rho", 0.0) or 0.0
        iso = {"A": A, "D": D, "H": Hs, "Q": Q1, "alpha": alpha, "E": E, "nu": nu, "t": p.t,
               "St": getattr(m1, "St", None), "Sc": getattr(m1, "Sc", None), "Ss": getattr(m1, "Ss", None),
               "mid": mid}
        secs[pid] = Section(pid, "PSHELL", [], p.t, -p.t / 2.0, p.nsm, rho * p.t + p.nsm, [], [], iso, notes)
    return secs


def _laminate(sec: Section, phi: float) -> Laminate:
    return Laminate([Ply(th + phi, lam, t) for lam, t, th, _ in sec.plies])


def section_matrices(sec: Section, phi: float, offset: float):
    """ABD (6x6) about the reference plane, transverse shear H (2x2) and the laminate (None for PSHELL).

    offset = position of the laminate mid-plane above the reference plane."""
    if sec.kind == "PSHELL":
        A, D, H = sec.iso["A"], sec.iso["D"], sec.iso["H"]
        B = np.zeros((3, 3))
        lam = None
    else:
        lam = _laminate(sec, phi)
        A, B, D = lam.A, lam.B, lam.D
        H = np.zeros((2, 2))
        for (lam_i, t, th, _), (g13, g23) in zip(sec.plies, sec.shear):
            a = math.radians(th + phi)
            c, s = math.cos(a), math.sin(a)
            Rm = np.array([[c, s], [-s, c]])
            H += t * Rm.T @ np.diag([g13, g23]) @ Rm
        H *= SHEAR_K
    e = offset
    Bref = B + e * A
    Dref = D + 2 * e * B + e * e * A
    return np.block([[A, Bref], [Bref, Dref]]), H, lam


def thermal_resultants(sec: Section, lam: Laminate | None, dT: float, offset: float):
    if dT == 0:
        return np.zeros(3), np.zeros(3)
    if sec.kind == "PSHELL":
        NT = sec.iso["A"] @ np.array([1.0, 1.0, 0.0]) * sec.iso["alpha"] * dT
        return NT, offset * NT
    NT, MT = lam.free_strain_resultants(dT)
    return NT, MT + offset * NT


# ------------------------------------------------------------------ element geometry
def element_frame(X: np.ndarray):
    """Local frame (rows x, y, z), origin and local (x, y, warp) coordinates of the corner grids."""
    n = len(X)
    if n == 4:
        d13, d24 = X[2] - X[0], X[3] - X[1]
        z = np.cross(d13, d24)
        ex = d13 / np.linalg.norm(d13) - d24 / np.linalg.norm(d24)
    else:
        z = np.cross(X[1] - X[0], X[2] - X[0])
        ex = X[1] - X[0]
    nz = np.linalg.norm(z)
    if nz == 0:
        raise FEMError("degenerate element (zero area)")
    z = z / nz
    ex = ex - ex.dot(z) * z
    ex /= np.linalg.norm(ex)
    ey = np.cross(z, ex)
    L = np.vstack([ex, ey, z])
    c = X.mean(axis=0)
    return L, c, (X - c) @ L.T


def material_angle(e, model: Model, L: np.ndarray, xy: np.ndarray, centre: np.ndarray) -> float:
    """Material x direction, degrees from the element x axis."""
    if e.mcid is not None:
        cs = model.coords.get(e.mcid)
        if cs is None:
            raise FEMError(f"Element {e.eid}: MCID {e.mcid} is not defined")
        v = cs.triad_at(centre)[0]
        v = v - v.dot(L[2]) * L[2]
        if np.linalg.norm(v) < 1e-9:
            raise FEMError(f"Element {e.eid}: MCID {e.mcid} x axis is normal to the element")
        return math.degrees(math.atan2(v.dot(L[1]), v.dot(L[0])))
    if e.kind == "QUAD4":
        a12 = math.degrees(math.atan2(xy[1, 1] - xy[0, 1], xy[1, 0] - xy[0, 0]))
        return a12 + e.theta
    return e.theta


# ------------------------------------------------------------------ element matrices
def _q4(xi, eta):
    N = 0.25 * np.array([(1 - xi) * (1 - eta), (1 + xi) * (1 - eta), (1 + xi) * (1 + eta), (1 - xi) * (1 + eta)])
    dN = 0.25 * np.array([[-(1 - eta), -(1 - xi)], [(1 - eta), -(1 + xi)], [(1 + eta), (1 + xi)], [-(1 + eta), (1 - xi)]])
    return N, dN


def _shear_cov_row(N, dN, J, k):
    """Displacement-based covariant transverse shear along natural direction k (0: xi/r, 1: eta/s), (24,) row."""
    row = np.zeros(6 * len(N))
    xk, yk = J[k, 0], J[k, 1]
    for i in range(len(N)):
        row[6 * i + 2] = dN[i, k]
        row[6 * i + 4] = N[i] * xk        # beta_x = theta_y
        row[6 * i + 3] = -N[i] * yk       # beta_y = -theta_x
    return row


def _B_mb(N, dNx, n):
    """Membrane (3 x 6n) and bending (3 x 6n) strain operators for nodal [u v w tx ty tz]."""
    Bm = np.zeros((3, 6 * n))
    Bb = np.zeros((3, 6 * n))
    for i in range(n):
        nx, ny = dNx[i]
        Bm[0, 6 * i] = nx
        Bm[1, 6 * i + 1] = ny
        Bm[2, 6 * i] = ny
        Bm[2, 6 * i + 1] = nx
        Bb[0, 6 * i + 4] = nx             # kappa_x  = d(theta_y)/dx
        Bb[1, 6 * i + 3] = -ny            # kappa_y  = -d(theta_x)/dy
        Bb[2, 6 * i + 4] = ny             # kappa_xy = d(theta_y)/dy - d(theta_x)/dx
        Bb[2, 6 * i + 3] = -nx
    return Bm, Bb


def quad_operators(xy: np.ndarray, xi: float, eta: float, J0inv=None, detJ0=None):
    """Generalized strain operators at (xi, eta) for the MITC4/QM6 quad: E (6 x 28) incl. 4 incompatible
    modes, shear Bs (2 x 24), detJ."""
    N, dN = _q4(xi, eta)
    P = xy[:, :2]
    J = dN.T @ P
    detJ = float(np.linalg.det(J))
    Jinv = np.linalg.inv(J)
    dNx = (Jinv @ dN.T).T
    Bm, Bb = _B_mb(N, dNx, 4)
    if J0inv is None:
        _, dN0 = _q4(0.0, 0.0)
        J0 = dN0.T @ P
        J0inv, detJ0 = np.linalg.inv(J0), float(np.linalg.det(J0))
    dP = np.array([[-2 * xi, 0.0], [0.0, -2 * eta]])          # rows: modes P1 = 1-xi^2, P2 = 1-eta^2
    dPx = (J0inv @ dP.T).T * (detJ0 / detJ)
    Bi = np.zeros((3, 4))
    for k in range(2):
        px, py = dPx[k]
        Bi[0, k] = px; Bi[2, k] = py                       # u modes
        Bi[1, 2 + k] = py; Bi[2, 2 + k] = px               # v modes
    E = np.zeros((6, 28))
    E[:3, :24] = Bm
    E[:3, 24:] = Bi
    E[3:, :24] = Bb
    # MITC4 transverse shear: covariant strains tied at the edge midpoints
    def cov(k, a, b):
        Na, dNa = _q4(a, b)
        return _shear_cov_row(Na, dNa, dNa.T @ P, k)
    g_xi = 0.5 * (1 + eta) * cov(0, 0.0, 1.0) + 0.5 * (1 - eta) * cov(0, 0.0, -1.0)
    g_eta = 0.5 * (1 + xi) * cov(1, 1.0, 0.0) + 0.5 * (1 - xi) * cov(1, -1.0, 0.0)
    Bs = Jinv @ np.vstack([g_xi, g_eta])
    return E, Bs, detJ, N


def tria_operators(xy: np.ndarray, r: float, s: float):
    N = np.array([1 - r - s, r, s])
    dN = np.array([[-1.0, -1.0], [1.0, 0.0], [0.0, 1.0]])
    P = xy[:, :2]
    J = dN.T @ P
    detJ = float(np.linalg.det(J))
    Jinv = np.linalg.inv(J)
    dNx = (Jinv @ dN.T).T
    Bm, Bb = _B_mb(N, dNx, 3)
    E = np.vstack([Bm, Bb])

    def cov(k, a, b):
        return _shear_cov_row(np.array([1 - a - b, a, b]), dN, J, k)
    r1 = cov(0, 0.5, 0.0)
    s2 = cov(1, 0.0, 0.5)
    q3 = cov(1, 0.5, 0.5) - cov(0, 0.5, 0.5)
    c = s2 - r1 - q3
    Bs = Jinv @ np.vstack([r1 + c * s, s2 - c * r])
    return E, Bs, detJ, N


TRIA_ALPHA = 0.1


def tria_shear_factor(ed) -> float:
    """Shear stabilization of the triangle (Lyly, Stenberg and Vihinen 1993): the transverse shear stiffness
    is scaled by t^2 / (t^2 + alpha h^2), h the longest edge. Linear-rotation triangles otherwise lock in thin
    plates; the factor tends to 1 as the mesh is refined, so the solution still converges to the shell's."""
    P = ed.xy[:, :2]
    hmax = max(np.linalg.norm(P[i] - P[(i + 1) % 3]) for i in range(3))
    t = ed.thickness
    return t * t / (t * t + TRIA_ALPHA * hmax * hmax)


@dataclass
class ElementData:
    eid: int
    kind: str
    nodes: list
    pid: int
    L: np.ndarray                    # local frame rows in basic
    centre: np.ndarray
    xy: np.ndarray
    phi: float                       # material angle, deg from element x
    offset: float                    # laminate mid-plane above the reference (grid) plane
    ABD: np.ndarray
    H: np.ndarray
    lam: Laminate | None
    area: float
    thickness: float = 0.0
    K: np.ndarray | None = None       # 6n x 6n, local
    cond: tuple | None = None         # QM6 condensation (Kii^-1, Kic)
    warp: float = 0.0


def element_stiffness(ed: ElementData):
    n = len(ed.nodes)
    ABD, H, xy = ed.ABD, ed.H, ed.xy
    if n == 4:
        _, dN0 = _q4(0.0, 0.0)
        J0 = dN0.T @ xy[:, :2]
        J0inv, detJ0 = np.linalg.inv(J0), float(np.linalg.det(J0))
        K28 = np.zeros((28, 28))
        Ks = np.zeros((24, 24))
        area = 0.0
        for xi, eta in GAUSS_Q:
            E, Bs, detJ, _ = quad_operators(xy, xi, eta, J0inv, detJ0)
            if detJ <= 0:
                raise FEMError(f"Element {ed.eid}: the quad is folded or its corners are out of order (det J <= 0)")
            K28 += E.T @ ABD @ E * detJ
            Ks += Bs.T @ H @ Bs * detJ
            area += detJ
        Kcc, Kci, Kii = K28[:24, :24], K28[:24, 24:], K28[24:, 24:]
        Kii_inv = np.linalg.inv(Kii)
        K = Kcc - Kci @ Kii_inv @ Kci.T + Ks
        ed.cond = (Kii_inv, Kci.T.copy())
    else:
        E, _, detJ, _ = tria_operators(xy, 1 / 3, 1 / 3)
        if detJ <= 0:
            raise FEMError(f"Element {ed.eid}: zero or negative area")
        area = 0.5 * detJ
        K = E.T @ ABD @ E * area
        Hs = H * tria_shear_factor(ed)
        for r, s in GAUSS_T:
            _, Bs, detJ, _ = tria_operators(xy, r, s)
            K += Bs.T @ Hs @ Bs * detJ / 6.0
    K += drilling_stiffness(ed, DRILL * (ABD[0, 0] + ABD[1, 1] + ABD[2, 2]) / 3.0)
    ed.area = area
    ed.K = K
    return K


def drilling_stiffness(ed: ElementData, gamma: float) -> np.ndarray:
    """Penalty on the drilling rotation minus the membrane's in-plane rotation, gamma * int (tz - w)^2 dA with
    w = (dv/dx - du/dy) / 2 (Hughes and Brezzi 1989). Zero for every rigid-body motion, so equilibrium holds
    exactly; gamma is small, so it only removes the singularity of flat regions."""
    n = len(ed.nodes)
    K = np.zeros((6 * n, 6 * n))
    P = ed.xy[:, :2]
    if n == 4:
        pts = [(xi, eta, 1.0) for xi, eta in GAUSS_Q]
    else:
        pts = [(r, s_, 1 / 6) for r, s_ in GAUSS_T]
    for a, b, w in pts:
        if n == 4:
            N, dN = _q4(a, b)
        else:
            N, dN = np.array([1 - a - b, a, b]), np.array([[-1.0, -1.0], [1.0, 0.0], [0.0, 1.0]])
        J = dN.T @ P
        detJ = float(np.linalg.det(J))
        dNx = (np.linalg.inv(J) @ dN.T).T
        row = np.zeros(6 * n)
        for i in range(n):
            row[6 * i] = 0.5 * dNx[i, 1]
            row[6 * i + 1] = -0.5 * dNx[i, 0]
            row[6 * i + 5] = N[i]
        K += gamma * np.outer(row, row) * detJ * w
    return K


def element_thermal_load(ed: ElementData, NT: np.ndarray, MT: np.ndarray) -> np.ndarray:
    """Equivalent nodal loads (local, 6n) of free thermal resultants."""
    n = len(ed.nodes)
    sig = np.concatenate([NT, MT])
    if n == 4:
        f28 = np.zeros(28)
        _, dN0 = _q4(0.0, 0.0)
        J0 = dN0.T @ ed.xy[:, :2]
        J0inv, detJ0 = np.linalg.inv(J0), float(np.linalg.det(J0))
        for xi, eta in GAUSS_Q:
            E, _, detJ, _ = quad_operators(ed.xy, xi, eta, J0inv, detJ0)
            f28 += E.T @ sig * detJ
        Kii_inv, Kic = ed.cond
        return f28[:24] - Kic.T @ Kii_inv @ f28[24:]
    E, _, detJ, _ = tria_operators(ed.xy, 1 / 3, 1 / 3)
    return E.T @ sig * 0.5 * detJ


def element_strains(ed: ElementData, ul: np.ndarray, fT28_i: np.ndarray | None = None):
    """Mid-surface strains, curvatures and transverse shear at the centroid from local nodal displacements."""
    if len(ed.nodes) == 4:
        E, Bs, _, _ = quad_operators(ed.xy, 0.0, 0.0)
        Kii_inv, Kic = ed.cond
        rhs = -Kic @ ul if fT28_i is None else fT28_i - Kic @ ul
        alpha = Kii_inv @ rhs
        g = E @ np.concatenate([ul, alpha])
    else:
        E, Bs, _, _ = tria_operators(ed.xy, 1 / 3, 1 / 3)
        g = E @ ul
    return g[:3], g[3:], Bs @ ul


def pressure_nodal(ed: ElementData, p_corner, direction_local: np.ndarray | None):
    """Consistent nodal forces (local, n x 3) of a corner-interpolated pressure.

    direction_local: unit vector of the traction in the local frame (None = +normal)."""
    n = len(ed.nodes)
    d = np.array([0.0, 0.0, 1.0]) if direction_local is None else direction_local
    f = np.zeros((n, 3))
    p = np.asarray(p_corner[:n], float)
    if n == 4:
        for xi, eta in GAUSS_Q:
            N, dN = _q4(xi, eta)
            detJ = float(np.linalg.det(dN.T @ ed.xy[:, :2]))
            f += np.outer(N * (N @ p) * detJ, d)
    else:
        for r, s in GAUSS_T:
            N = np.array([1 - r - s, r, s])
            detJ = float(np.linalg.det(np.array([[-1.0, -1.0], [1.0, 0.0], [0.0, 1.0]]).T @ ed.xy[:, :2]))
            f += np.outer(N * (N @ p) * detJ / 6.0, d)
    return f


# ------------------------------------------------------------------ assembly
@dataclass
class FEModel:
    model: Model
    gids: list
    gindex: dict
    sections: dict
    elements: list
    node_T: dict                     # gid -> 3x3 rows = CD triad in basic (only for CD != 0)
    notes: list


def prepare(model: Model) -> FEModel:
    secs = build_sections(model)
    cache = {}
    gids = sorted(model.grids)
    gindex = {g: i for i, g in enumerate(gids)}
    notes = [n for s in secs.values() for n in s.notes]
    els = []
    for eid in sorted(model.shells):
        e = model.shells[eid]
        X = np.array([model.grids[g].xb for g in e.nodes])
        try:
            L, c, xyz = element_frame(X)
        except FEMError as err:
            raise FEMError(f"Element {eid}: {err}") from None
        sec = secs[e.pid]
        phi = material_angle(e, model, L, xyz, c)
        offset = e.zoffs + sec.z0 + sec.h / 2.0
        key = (e.pid, round(phi, 9), round(offset, 12))
        if key not in cache:
            cache[key] = section_matrices(sec, phi, offset)
        ABD, H, lam = cache[key]
        ed = ElementData(eid, e.kind, list(e.nodes), e.pid, L, c, xyz, phi, offset, ABD, H, lam, 0.0, thickness=sec.h)
        if len(X) == 4:
            diag = 0.5 * (np.linalg.norm(X[2] - X[0]) + np.linalg.norm(X[3] - X[1]))
            ed.warp = float(np.max(np.abs(xyz[:, 2])) / diag)
        element_stiffness(ed)
        els.append(ed)
    warped = [ed.eid for ed in els if ed.warp > 0.05]
    if warped:
        notes.append(f"{len(warped)} CQUAD4 elements are warped more than 5% of their diagonal (e.g. {warped[:5]}); "
                     "flat elements are projected onto their mean plane")
    node_T = {}
    for g in gids:
        gr = model.grids[g]
        if gr.cd:
            node_T[g] = model.coords[gr.cd].triad_at(gr.xb)
    return FEModel(model, gids, gindex, secs, els, node_T, notes)


def _elem_T(fm: FEModel, ed: ElementData) -> np.ndarray:
    """6n x 6n: local element DOFs from nodal DOFs in each grid's displacement system."""
    n = len(ed.nodes)
    T = np.zeros((6 * n, 6 * n))
    for i, g in enumerate(ed.nodes):
        R = ed.L if g not in fm.node_T else ed.L @ fm.node_T[g].T
        T[6 * i:6 * i + 3, 6 * i:6 * i + 3] = R
        T[6 * i + 3:6 * i + 6, 6 * i + 3:6 * i + 6] = R
    return T


def _to_cd(fm: FEModel, g: int, v_basic: np.ndarray) -> np.ndarray:
    return fm.node_T[g] @ v_basic if g in fm.node_T else v_basic


def assemble_K(fm: FEModel):
    from scipy.sparse import coo_matrix
    ndof = 6 * len(fm.gids)
    rows, cols, vals = [], [], []
    for ed in fm.elements:
        T = _elem_T(fm, ed)
        Kg = T.T @ ed.K @ T
        dofs = np.concatenate([np.arange(6) + 6 * fm.gindex[g] for g in ed.nodes])
        r, c = np.meshgrid(dofs, dofs, indexing="ij")
        rows.append(r.ravel()); cols.append(c.ravel()); vals.append(Kg.ravel())
    K = coo_matrix((np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))), shape=(ndof, ndof)).tocsr()
    return K


# ------------------------------------------------------------------ loads
def _set_members(model: Model, sid: int | None) -> list[tuple[float, int]]:
    """(scale, simple set id) for a LOAD combination or a simple set."""
    if sid is None:
        return []
    if sid in model.combos:
        c = model.combos[sid]
        return [(c.scale * s, l) for s, l in c.parts]
    return [(1.0, sid)]


def load_vector(fm: FEModel, sid: int | None) -> tuple[np.ndarray, dict]:
    """Mechanical load vector (grid displacement systems) and the applied resultant (basic) for a load set."""
    model = fm.model
    f = np.zeros(6 * len(fm.gids))
    fb = np.zeros((len(fm.gids), 6))                   # in basic, for the resultant
    used = {"point": 0, "pressure": 0, "gravity": 0}
    byid = {ed.eid: ed for ed in fm.elements}
    for scale, s in _set_members(model, sid):
        for pl in (p for p in model.point_loads if p.sid == s):
            g = model.grids.get(pl.gid)
            if g is None:
                raise FEMError(f"{'FORCE' if pl.kind == 'F' else 'MOMENT'} on undefined grid {pl.gid}")
            if pl.g12 is None:
                cs = model.coords.get(pl.cid)
                if cs is None:
                    raise FEMError(f"Load on grid {pl.gid}: coordinate system {pl.cid} is not defined")
                v = cs.triad_at(g.xb).T @ np.array(pl.vec, float) * pl.scale
            else:
                name = ("FORCE" if pl.kind == "F" else "MOMENT") + ("1" if len(pl.g12) == 2 else "2")
                missing = [i for i in pl.g12 if i not in model.grids]
                if missing:
                    raise FEMError(f"{name} on grid {pl.gid}: direction grid(s) {missing} not defined")
                if len(pl.g12) == 2:
                    a, b = (model.grids[i].xb for i in pl.g12)
                    d = b - a
                else:
                    a, b, c_, d_ = (model.grids[i].xb for i in pl.g12)
                    d = np.cross(b - a, d_ - c_)
                if np.linalg.norm(d) == 0:
                    raise FEMError(f"{name} on grid {pl.gid}: the direction grids give a zero-length direction")
                v = d / np.linalg.norm(d) * pl.scale
            k = 0 if pl.kind == "F" else 3
            fb[fm.gindex[pl.gid], k:k + 3] += scale * v
            used["point"] += 1
        for pr in (p for p in model.pressures if p.sid == s):
            for eid in pr.eids:
                ed = byid.get(eid)
                if ed is None:                     # THRU ranges may span ids that are not shells
                    continue
                if pr.n is None:
                    dloc = None
                else:
                    cs = model.coords.get(pr.cid)
                    nb = cs.triad_at(ed.centre).T @ np.array(pr.n, float)
                    nb = nb / np.linalg.norm(nb)
                    dloc = ed.L @ nb
                fl = pressure_nodal(ed, pr.p, dloc) * scale
                for i, g in enumerate(ed.nodes):
                    fb[fm.gindex[g], :3] += ed.L.T @ fl[i]
                used["pressure"] += 1
        for gp in (p for p in model.grid_pressures if p.sid == s):
            X = np.array([model.grids[g].xb for g in gp.gids])
            nvec = np.cross(X[1] - X[0], X[2] - X[0]) / 2 if len(X) == 3 else np.cross(X[2] - X[0], X[3] - X[1]) / 2
            for g in gp.gids:
                fb[fm.gindex[g], :3] += scale * gp.p * nvec / len(X)
            used["pressure"] += 1
        for gr in (p for p in model.gravity if p.sid == s):
            cs = model.coords.get(gr.cid)
            acc = cs.T.T @ np.array(gr.n, float) * gr.a
            masses = np.zeros(len(fm.gids))
            for ed in fm.elements:
                m = fm.sections[ed.pid].mass_per_area * ed.area
                for g in ed.nodes:
                    masses[fm.gindex[g]] += m / len(ed.nodes)
            for g, mm in model.masses:
                if g in fm.gindex:
                    masses[fm.gindex[g]] += mm
            if not masses.any():
                raise FEMError("GRAV needs mass: give the materials a density (RHO) or add CONM2 masses")
            fb[:, :3] += scale * np.outer(masses, acc)
            used["gravity"] += 1
    for i, g in enumerate(fm.gids):
        f[6 * i:6 * i + 3] = _to_cd(fm, g, fb[i, :3])
        f[6 * i + 3:6 * i + 6] = _to_cd(fm, g, fb[i, 3:])
    return f, {"basic": fb, "used": used}


def element_temperatures(fm: FEModel, sc) -> dict:
    """Element temperature change (load minus reference) per element id."""
    model = fm.model
    if sc.temp_load is None:
        return {}
    tl = model.temps.get(sc.temp_load, {})
    tdl = model.tempd.get(sc.temp_load)
    ti = model.temps.get(sc.temp_init, {}) if sc.temp_init is not None else None
    tdi = model.tempd.get(sc.temp_init) if sc.temp_init is not None else None
    out = {}
    for ed in fm.elements:
        def tval(table, default, g):
            if g in table:
                return table[g]
            return default
        Ts = [tval(tl, tdl, g) for g in ed.nodes]
        if any(t is None for t in Ts):
            continue
        T = float(np.mean(Ts))
        if ti is not None:
            T0s = [tval(ti, tdi, g) for g in ed.nodes]
            T0 = float(np.mean(T0s)) if all(t is not None for t in T0s) else 0.0
        else:
            sec = fm.sections[ed.pid]
            T0 = _section_tref(fm, sec)
        out[ed.eid] = T - T0
    return out


def _section_tref(fm: FEModel, sec: Section) -> float:
    model = fm.model
    if sec.kind == "PCOMP":
        p = model.pcomps[sec.pid]
        if p.tref:
            return p.tref
        mids = {r[3] for r in sec.plies}
        trefs = [model.mat8[m].tref if m in model.mat8 else model.mat1[m].tref for m in mids]
        return trefs[0] if trefs else 0.0
    m = sec.iso["mid"]
    return model.mat1[m].tref if m in model.mat1 else model.mat8[m].tref


def thermal_vector(fm: FEModel, dT_el: dict) -> tuple[np.ndarray, dict]:
    f = np.zeros(6 * len(fm.gids))
    res = {}
    for ed in fm.elements:
        dT = dT_el.get(ed.eid, 0.0)
        if dT == 0:
            continue
        sec = fm.sections[ed.pid]
        NT, MT = thermal_resultants(sec, ed.lam, dT, ed.offset)
        res[ed.eid] = (NT, MT)
        fl = element_thermal_load(ed, NT, MT)
        T = _elem_T(fm, ed)
        fg = T.T @ fl
        for i, g in enumerate(ed.nodes):
            j = 6 * fm.gindex[g]
            f[j:j + 6] += fg[6 * i:6 * i + 6]
    return f, res


# ------------------------------------------------------------------ constraints
def spc_dofs(fm: FEModel, sid: int | None) -> dict:
    """DOF index -> prescribed value, from the SPC set (with SPCADD) and grid PS fields."""
    model = fm.model
    out = {}
    for g in fm.gids:
        for ch in model.grids[g].ps:
            out[6 * fm.gindex[g] + int(ch) - 1] = 0.0
    if sid is None:
        return out
    sets = model.spcadds.get(sid, [sid])
    known = {s[0] for s in model.spcs}
    for s in sets:
        if s not in known and s not in model.spcadds:
            fm.notes.append(f"SPC set {s} has no SPC or SPC1 cards")
    for s in sets:
        for sid_, g, comps, val in model.spcs:
            if sid_ != s:
                continue
            if g not in fm.gindex:
                raise FEMError(f"SPC on undefined grid {g}")
            for ch in comps:
                out[6 * fm.gindex[g] + int(ch) - 1] = val
    return out


def enforced_from_spcd(fm: FEModel, sid: int | None, spc: dict) -> None:
    model = fm.model
    for scale, s in _set_members(model, sid):
        for sid_, g, comps, val in model.spcds:
            if sid_ == s:
                for ch in comps:
                    d = 6 * fm.gindex[g] + int(ch) - 1
                    if d not in spc:
                        raise FEMError(f"SPCD on grid {g} component {ch} needs that DOF in the SPC set")
                    spc[d] = scale * val


def _skew(r):
    return np.array([[0, -r[2], r[1]], [r[2], 0, -r[0]], [-r[1], r[0], 0]])


def mpc_equations(fm: FEModel) -> dict:
    """Dependent DOF -> {independent DOF: coefficient}, all in grid displacement systems."""
    model = fm.model
    eqs = {}

    def Tn(g):  # CD triad (rows) in basic
        return fm.node_T.get(g, np.eye(3))

    def dof(g, k):
        return 6 * fm.gindex[g] + k

    for r in model.rbe2:
        if r.gn not in fm.gindex:
            raise FEMError(f"RBE2 {r.eid}: independent grid {r.gn} is not defined")
        xn, Tind = model.grids[r.gn].xb, Tn(r.gn)
        for gm in r.gms:
            if gm not in fm.gindex:
                raise FEMError(f"RBE2 {r.eid}: dependent grid {gm} is not defined")
            Td = Tn(gm)
            d = model.grids[gm].xb - xn
            # basic: u_m = u_n + theta_n x d = u_n - skew(d) theta_n ; theta_m = theta_n
            Mt = np.hstack([np.eye(3), -_skew(d)])               # 3 x 6 (basic, of [u_n, th_n] basic)
            Mr = np.hstack([np.zeros((3, 3)), np.eye(3)])
            Tin6 = np.zeros((6, 6)); Tin6[:3, :3] = Tind.T; Tin6[3:, 3:] = Tind.T     # basic from CD of n
            for ch in r.cm:
                k = int(ch) - 1
                row = (Td @ (Mt if k < 3 else Mr))[k % 3] @ Tin6
                eqs[dof(gm, k)] = {dof(r.gn, j): float(row[j]) for j in range(6) if abs(row[j]) > 1e-14}
    for r in model.rbe3:
        if r.ref not in fm.gindex:
            raise FEMError(f"RBE3 {r.eid}: reference grid {r.ref} is not defined")
        xr = model.grids[r.ref].xb
        pts = [(w, comps, g) for w, comps, gs in r.groups for g in gs]
        if not pts:
            raise FEMError(f"RBE3 {r.eid}: no independent grids")
        # characteristic length for rotational weights
        Lc = np.mean([np.linalg.norm(model.grids[g].xb - xr) for _, _, g in pts]) or 1.0
        A = np.zeros((6, 6))
        rows = []                                            # (weight, 1x6 S row, independent dof, coefficient map)
        for w, comps, g in pts:
            if g not in fm.gindex:
                raise FEMError(f"RBE3 {r.eid}: independent grid {g} is not defined")
            d = model.grids[g].xb - xr
            S = np.vstack([np.hstack([np.eye(3), -_skew(d)]), np.hstack([np.zeros((3, 3)), np.eye(3)])])  # basic
            Tg = Tn(g)
            for ch in comps:
                k = int(ch) - 1
                # component k of grid g in its CD system: (Tg @ S[block])[k%3]
                srow = (Tg @ (S[:3] if k < 3 else S[3:]))[k % 3]
                wk = w * (1.0 if k < 3 else Lc * Lc)
                A += wk * np.outer(srow, srow)
                rows.append((wk, srow, dof(g, k)))
        try:
            Ainv = np.linalg.inv(A)
        except np.linalg.LinAlgError:
            raise FEMError(f"RBE3 {r.eid}: the independent grids cannot define the reference motion "
                           "(use at least three grids that are not in a line)") from None
        # [u, th]_ref (basic) = Ainv * sum(w * srow * u_g)
        G = np.zeros((6, len(rows)))
        for j, (wk, srow, _) in enumerate(rows):
            G[:, j] = Ainv @ (wk * srow)
        Tr = Tn(r.ref)
        for ch in r.refc:
            k = int(ch) - 1
            coef = (Tr @ (G[:3] if k < 3 else G[3:]))[k % 3]
            eq = {}
            for j, (_, _, d_ind) in enumerate(rows):
                if abs(coef[j]) > 1e-14:
                    eq[d_ind] = eq.get(d_ind, 0.0) + float(coef[j])
            eqs[dof(r.ref, k)] = eq
    # resolve chains: independents that are themselves dependent
    for _ in range(50):
        changed = False
        for dep, eq in eqs.items():
            if any(i in eqs for i in eq):
                new = {}
                for i, c in eq.items():
                    if i in eqs:
                        if i == dep:
                            raise FEMError("Rigid elements form a loop")
                        for j, cj in eqs[i].items():
                            new[j] = new.get(j, 0.0) + c * cj
                    else:
                        new[i] = new.get(i, 0.0) + c
                eqs[dep] = new
                changed = True
        if not changed:
            break
    else:
        raise FEMError("Rigid elements form a loop or a chain deeper than 50")
    return eqs


# ------------------------------------------------------------------ solve
@dataclass
class ElementResult:
    eid: int
    kind: str
    pid: int
    forces: np.ndarray              # Nx Ny Nxy Mx My Mxy Qx Qy (element system, about the reference plane)
    forces_mech: np.ndarray
    forces_th: np.ndarray
    dT: float
    R: float = float("inf")
    mode: str = ""
    ply: int = 0
    location: str = ""
    plies: list = field(default_factory=list)   # dicts: ply, angle, s1/s2/t12 (mid), R, mode, loc
    note: str = ""


@dataclass
class SubcaseResult:
    sid: int
    label: str
    disp: np.ndarray                # (ngrid, 6) in each grid's displacement system
    disp_basic: np.ndarray          # (ngrid, 6) in basic
    reactions: dict                 # gid -> 6 (CD system)
    applied: np.ndarray             # resultant of applied loads about the basic origin (6)
    reaction_sum: np.ndarray        # resultant of reactions about the basic origin (6)
    elements: list
    critical: ElementResult | None
    thermal: bool
    notes: list


@dataclass
class FEResult:
    fm: FEModel
    criterion: str
    subcases: list


def _solve_system(K, f, spc: dict, eqs: dict, ndof: int, auto_spc: bool = True, gids=None):
    from scipy.sparse import coo_matrix, identity
    from scipy.sparse.linalg import spsolve
    dep = set(eqs)
    clash = dep & set(spc)
    if clash:
        d = min(clash)
        g = gids[d // 6] if gids is not None else d // 6
        raise FEMError(f"Grid {g} component {d % 6 + 1} is both constrained (SPC) and dependent in a rigid element")
    indep = [i for i in range(ndof) if i not in dep]
    col = {d: j for j, d in enumerate(indep)}
    r, c, v = [], [], []
    for d in indep:
        r.append(d); c.append(col[d]); v.append(1.0)
    for d, eq in eqs.items():
        for i, coef in eq.items():
            r.append(d); c.append(col[i]); v.append(coef)
    T = coo_matrix((v, (r, c)), shape=(ndof, len(indep))).tocsr()
    Kr = (T.T @ K @ T).tocsr()
    fr = T.T @ f
    fixed = {col[d]: val for d, val in spc.items()}
    diag = Kr.diagonal()
    scale = np.max(np.abs(diag)) if diag.size else 1.0
    auto = []
    if auto_spc:
        for j in np.nonzero(np.abs(diag) <= 1e-12 * scale)[0]:
            if j not in fixed:
                fixed[int(j)] = 0.0
                auto.append(indep[j])
    free = np.array([j for j in range(len(indep)) if j not in fixed], dtype=int)
    us = np.zeros(len(indep))
    for j, val in fixed.items():
        us[j] = val
    if free.size == 0:
        raise FEMError("Every degree of freedom is constrained")
    Kff = Kr[free][:, free].tocsc()
    rhs = fr[free] - Kr[free] @ us
    import warnings
    with warnings.catch_warnings():
        warnings.simplefilter("error")
        try:
            uf = spsolve(Kff, rhs)
        except Exception:
            raise FEMError("The stiffness matrix is singular: the model is not fully supported (a mechanism). "
                           "Check that the SPC set stops all six rigid-body motions.") from None
    if not np.all(np.isfinite(uf)):
        raise FEMError("The solution is not finite: the model is not fully supported (a mechanism)")
    res = Kff @ uf - rhs
    if np.linalg.norm(res) > 1e-6 * max(np.linalg.norm(rhs), 1e-30) + 1e-12:
        raise FEMError("The solution did not converge: the model is probably not fully supported (a mechanism)")
    ur = us.copy()
    ur[free] = uf
    u = T @ ur
    return u, auto, T, indep, sorted(fixed)


def solve(model_or_path, criterion: str = "hashin", subcases=None, dT_uniform: float | None = None,
          f12: float = -0.5, hashin_alpha: float = 0.0, fm: FEModel | None = None,
          residual_dT: float | None = None) -> FEResult:
    """Run every subcase (or the ids in `subcases`) and check every ply.

    dT_uniform: a temperature change applied to every element as a load, added to any TEMP loads; the supports
    restrain the expansion, as in NASTRAN.
    residual_dT: service minus stress-free (cure) temperature as a cure residual: every composite ply carries the
    residual stress of its free laminate, which the supports do not restrain (the part was cured, then mounted).
    Both thermal states are held fixed when R is computed."""
    model = read_bdf(model_or_path) if not isinstance(model_or_path, Model) else model_or_path
    if criterion not in CRITERIA:
        raise FEMError(f"Unknown criterion {criterion}; use one of {', '.join(CRITERIA)}")
    if not model.shells:
        raise FEMError("The model has no CQUAD4 or CTRIA3 elements")
    fm = fm or prepare(model)
    K = assemble_K(fm)
    ndof = 6 * len(fm.gids)
    eqs = mpc_equations(fm)
    out = []
    for sc in model.subcases:
        if subcases and sc.sid not in subcases:
            continue
        notes = []
        f_m, info = load_vector(fm, sc.load)
        spc = spc_dofs(fm, sc.spc)
        enforced_from_spcd(fm, sc.load, spc)
        enforced = {d: v for d, v in spc.items() if v != 0}
        dT_el = element_temperatures(fm, sc)
        if dT_uniform:
            for ed in fm.elements:
                dT_el[ed.eid] = dT_el.get(ed.eid, 0.0) + dT_uniform
        f_t, th_res = thermal_vector(fm, dT_el)
        thermal = bool(th_res)
        has_mech = bool(np.any(f_m) or enforced)
        if not has_mech and not thermal:
            notes.append("This subcase has no loads")
        spc0 = {d: 0.0 for d in spc}
        u_m, auto, T, indep, fixed = _solve_system(K, f_m, spc, eqs, ndof, gids=fm.gids)   # mechanical (incl. enforced motion)
        u_t = _solve_system(K, f_t, spc0, eqs, ndof)[0] if thermal else np.zeros(ndof)
        if auto:
            notes.append(f"{len(auto)} degrees of freedom had no stiffness and were fixed (AUTOSPC), "
                         f"e.g. grid {fm.gids[auto[0] // 6]} component {auto[0] % 6 + 1}")
        u = u_m + u_t
        f_all = f_m + f_t
        r_red = T.T @ (K @ u - f_all)        # reactions in the reduced set: rigid elements pass forces through
        reactions = {}
        rsum = np.zeros(6)
        for j in fixed:
            d = indep[j]
            gi, k = divmod(d, 6)
            g = fm.gids[gi]
            reactions.setdefault(g, np.zeros(6))[k] = r_red[j]
        for g, rv in reactions.items():
            rb = np.concatenate([fm.node_T[g].T @ rv[:3], fm.node_T[g].T @ rv[3:]]) if g in fm.node_T else rv
            x = model.grids[g].xb
            rsum += np.concatenate([rb[:3], rb[3:] + np.cross(x, rb[:3])])
        applied = np.zeros(6)
        for i, g in enumerate(fm.gids):
            fb = info["basic"][i]
            x = model.grids[g].xb
            applied += np.concatenate([fb[:3], fb[3:] + np.cross(x, fb[:3])])
        # thermal loads are self-equilibrated; enforced motion is balanced by reactions only
        disp = u.reshape(-1, 6)
        disp_b = disp.copy()
        for g, Tg in fm.node_T.items():
            i = fm.gindex[g]
            disp_b[i, :3] = Tg.T @ disp[i, :3]
            disp_b[i, 3:] = Tg.T @ disp[i, 3:]
        els = recover(fm, u_m, u_t, dT_el, th_res, criterion, f12, hashin_alpha, residual_dT or 0.0)
        if residual_dT:
            notes.append(f"Cure residual stresses for a temperature change of {residual_dT:g} are included in every "
                         "composite ply (free laminate, not restrained by the supports)")
        crit = min((e for e in els if np.isfinite(e.R)), key=lambda e: e.R, default=None)
        out.append(SubcaseResult(sc.sid, sc.label, disp, disp_b, reactions, applied, rsum, els, crit, thermal,
                                 notes + fm.notes))
    return FEResult(fm, criterion, out)


# ------------------------------------------------------------------ recovery and ply checks
def recover(fm: FEModel, u_m, u_t, dT_el, th_res, criterion, f12, hashin_alpha, residual_dT: float = 0.0) -> list:
    out = []
    groups = {}                    # material id -> list of (element result, ply index, s0, s1, e0, e1, Lamina)
    for ed in fm.elements:
        T = _elem_T(fm, ed)
        dofs = np.concatenate([np.arange(6) + 6 * fm.gindex[g] for g in ed.nodes])
        sec = fm.sections[ed.pid]
        res = []
        dT = dT_el.get(ed.eid, 0.0)
        for u, thermal in ((u_m, False), (u_t, True)):
            ul = T @ u[dofs]
            fT_i = None
            NT = MT = np.zeros(3)
            if thermal and ed.eid in th_res:
                NT, MT = th_res[ed.eid]
                if len(ed.nodes) == 4:
                    f28 = np.zeros(28)
                    _, dN0 = _q4(0.0, 0.0)
                    J0 = dN0.T @ ed.xy[:, :2]
                    J0inv, detJ0 = np.linalg.inv(J0), float(np.linalg.det(J0))
                    for xi, eta in GAUSS_Q:
                        E, _, detJ, _ = quad_operators(ed.xy, xi, eta, J0inv, detJ0)
                        f28 += E.T @ np.concatenate([NT, MT]) * detJ
                    fT_i = f28[24:]
            e0, k, g = element_strains(ed, ul, fT_i)
            NM = ed.ABD @ np.concatenate([e0, k]) - np.concatenate([NT, MT])
            Q = ed.H @ g
            res.append(np.concatenate([NM, Q]))
        fmech, fth = res
        er = ElementResult(ed.eid, ed.kind, ed.pid, fmech + fth, fmech, fth, dT)
        out.append(er)
        e_ = ed.offset
        # resultants about the laminate mid-plane for the ply analysis
        def mid(fr):
            N, M = fr[:3], fr[3:6]
            return N, M - e_ * N
        Nm, Mm = mid(fmech)
        Nt, Mt = mid(fth)
        if sec.kind == "PSHELL":
            _pshell_check(er, sec, Nm, Mm, Nt, Mt, dT)
            continue
        lam = ed.lam
        r0 = lam.solve(N=Nt, M=Mt, dT=dT + residual_dT)      # linear: the free-laminate residual adds on
        r1 = lam.solve(N=Nm, M=Mm)
        for i, (p0, p1) in enumerate(zip(r0.plies, r1.plies)):
            s_mid = p0.stress_12[1] + p1.stress_12[1]
            er.plies.append({"ply": i + 1, "angle": sec.plies[i][2], "mid": sec.plies[i][3], "s": s_mid,
                             "R": float("inf"), "mode": "", "loc": ""})
            if not sec.has_strengths[i]:
                continue
            groups.setdefault(sec.plies[i][3], []).append((er, i, p0.stress_12, p1.stress_12, p0.strain_12,
                                                            p1.strain_12, sec.plies[i][0]))
    chunk = 2000                                 # plies per strength-ratio call (bounds memory)
    for items_all in groups.values():
        mat = items_all[0][6]
        for c0 in range(0, len(items_all), chunk):
            _rate_plies(items_all[c0:c0 + chunk], mat, criterion, f12, hashin_alpha)
    for er in out:
        if er.plies:
            best = min(er.plies, key=lambda p: p["R"])
            if np.isfinite(best["R"]):
                er.R, er.mode, er.ply, er.location = best["R"], best["mode"], best["ply"], best["loc"]
            elif not any(fm.sections[er.pid].has_strengths):
                er.note = "no strengths in the material cards"
    return out


_FE_LOC = ("bottom", "mid", "top")          # laminate z runs along the element normal: ply 1 is at the bottom


def _rate_plies(items, mat, criterion, f12, hashin_alpha) -> None:
    s0 = np.concatenate([it[2] for it in items]); s1 = np.concatenate([it[3] for it in items])
    e0 = np.concatenate([it[4] for it in items]); e1 = np.concatenate([it[5] for it in items])
    R = strength_ratio_bisect(criterion, s0, s1, e0, e1, mat, frozenset(), f12, hashin_alpha)
    for j, (er, i, ps0, ps1, pe0, pe1, _) in enumerate(items):
        Rj = R[3 * j:3 * j + 3]
        k = int(np.argmin(Rj))
        Rp = float(Rj[k])
        mode = ""
        if np.isfinite(Rp):
            mode = governing_mode(criterion, ps0[k] + Rp * ps1[k], pe0[k] + Rp * pe1[k], mat, frozenset(), f12,
                                  hashin_alpha)
        er.plies[i].update(R=Rp, mode=mode, loc=_FE_LOC[k])


def _von_mises(s):
    return math.sqrt(s[0] ** 2 - s[0] * s[1] + s[1] ** 2 + 3 * s[2] ** 2)


def _pshell_check(er: ElementResult, sec: Section, Nm, Mm, Nt, Mt, dT) -> None:
    """Isotropic shell: fiber stresses at the top and bottom, R against von Mises = ST."""
    t = sec.iso["t"]
    Q = sec.iso["Q"]
    A, D = sec.iso["A"], sec.iso["D"]
    a_th = np.array([1.0, 1.0, 0.0]) * sec.iso["alpha"] * dT
    NT = A @ a_th

    def stresses(N, M, thermal):
        e0 = np.linalg.solve(A, N + (NT if thermal else 0)) if np.any(A) else np.zeros(3)
        k = np.linalg.solve(D, M) if np.any(D) else np.zeros(3)
        out = []
        for z in (t / 2, -t / 2):
            eps = e0 + z * k - (a_th if thermal else 0)
            out.append(Q @ eps)
        return out
    s0 = stresses(Nt, Mt, True)
    s1 = stresses(Nm, Mm, False)
    St = sec.iso["St"]
    best = (float("inf"), "")
    for loc, a, b in zip(("top", "bottom"), s0, s1):
        er.plies.append({"ply": 1 if loc == "top" else 2, "angle": 0.0, "mid": sec.iso["mid"], "s": a + b,
                         "R": float("inf"), "mode": "", "loc": loc})
        if not St:
            continue
        # von Mises(a + R b) = St  ->  quadratic in R
        def vm2(v):
            return v[0] ** 2 - v[0] * v[1] + v[1] ** 2 + 3 * v[2] ** 2
        qa = vm2(b)
        qb = 2 * a[0] * b[0] - (a[0] * b[1] + a[1] * b[0]) + 2 * a[1] * b[1] + 6 * a[2] * b[2]
        qc = vm2(a) - St * St
        if qc >= 0:
            R = 0.0
        elif qa <= 0:
            R = float("inf")
        else:
            R = (-qb + math.sqrt(qb * qb - 4 * qa * qc)) / (2 * qa)
        er.plies[-1].update(R=R, mode="Yield" if np.isfinite(R) else "", vm=_von_mises(a + b))
        if R < best[0]:
            best = (R, loc)
    if np.isfinite(best[0]):
        er.R, er.mode, er.ply, er.location = best[0], "Yield", 1 if best[1] == "top" else 2, best[1]
    elif not St:
        er.note = "no ST on the MAT1 card"
