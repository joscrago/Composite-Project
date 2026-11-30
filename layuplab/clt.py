"""Classical Laminate Theory (CLT) engine.

Conventions
-----------
* Engineering shear strain (gamma_xy = 2*eps_xy) everywhere.
* Ply angle theta is measured from the laminate x-axis to the fiber (1) axis,
  positive counter-clockwise looking down on the laminate.
* Ply k occupies z_{k-1} <= z <= z_k with z_0 = -h/2 (ply 1 = top, z positive down).
* Hygrothermal loads use free strains  eps_free = alpha*dT + beta*dC.
* Stress at a point:  sigma = Qbar (eps0 + z*kappa - eps_free).

Units: MPa, mm, N/mm, N*mm/mm, degC (see materials.py).
"""
from __future__ import annotations

from dataclasses import dataclass, field
from functools import cached_property

import numpy as np

from .layup import format_layup, parse_layup, parse_layup_tagged
from .materials import Lamina, get_material


# --------------------------------------------------------------------------- transforms
def T_sigma(theta_deg: float) -> np.ndarray:
    """Stress transformation: {s1,s2,t12} = T_sigma @ {sx,sy,txy}."""
    t = np.radians(theta_deg)
    c, s = np.cos(t), np.sin(t)
    return np.array(
        [[c * c, s * s, 2 * c * s], [s * s, c * c, -2 * c * s], [-c * s, c * s, c * c - s * s]]
    )


def T_eps(theta_deg: float) -> np.ndarray:
    """Strain transformation (engineering shear): {e1,e2,g12} = T_eps @ {ex,ey,gxy}."""
    t = np.radians(theta_deg)
    c, s = np.cos(t), np.sin(t)
    return np.array(
        [[c * c, s * s, c * s], [s * s, c * c, -c * s], [-2 * c * s, 2 * c * s, c * c - s * s]]
    )


def Qbar(Q: np.ndarray, theta_deg: float) -> np.ndarray:
    """Transformed reduced stiffness in laminate (x-y) axes."""
    return np.linalg.solve(T_sigma(theta_deg), Q @ T_eps(theta_deg))


def to_global_strain_vector(v12: np.ndarray, theta_deg: float) -> np.ndarray:
    """Transform a 1-2 strain-like vector (alpha, beta) to x-y (engineering shear)."""
    return np.linalg.solve(T_eps(theta_deg), v12)


# --------------------------------------------------------------------------- data
@dataclass
class Ply:
    angle: float
    material: Lamina
    thickness: float
    tag: str = "A"      # material tag from the notation ("45@B" -> "B"); untagged plies are "A"

    # cached: a Ply is treated as immutable once created (degradation builds new Ply objects)
    @cached_property
    def Q(self) -> np.ndarray:
        return self.material.Q()

    @cached_property
    def Ts(self) -> np.ndarray:
        return T_sigma(self.angle)

    @cached_property
    def Te(self) -> np.ndarray:
        return T_eps(self.angle)

    @cached_property
    def Qbar(self) -> np.ndarray:
        return np.linalg.solve(self.Ts, self.Q @ self.Te)

    @cached_property
    def alpha_xy(self) -> np.ndarray:
        return np.linalg.solve(self.Te, self.material.alpha)

    @cached_property
    def beta_xy(self) -> np.ndarray:
        return np.linalg.solve(self.Te, self.material.beta)


@dataclass
class PlyResult:
    """Stress / strain at sampling points through one ply (top, middle, bottom)."""
    index: int                 # 1-based ply number
    angle: float
    z: np.ndarray              # (3,) z of top / mid / bottom
    strain_xy: np.ndarray      # (3,3) total strain (what a strain gauge reads)
    mech_strain_xy: np.ndarray # (3,3) stress-producing strain = total - free hygrothermal
    stress_xy: np.ndarray      # (3,3)
    strain_12: np.ndarray      # (3,3) mechanical strain in material axes
    stress_12: np.ndarray      # (3,3)


@dataclass
class Response:
    N: np.ndarray
    M: np.ndarray
    dT: float
    dC: float
    eps0: np.ndarray
    kappa: np.ndarray
    NT: np.ndarray
    MT: np.ndarray
    plies: list[PlyResult] = field(default_factory=list)


# --------------------------------------------------------------------------- laminate
class Laminate:
    def __init__(self, plies: list[Ply], notation: str | None = None):
        if not plies:
            raise ValueError("Laminate needs at least one ply")
        self.plies = plies
        self.notation = notation or f"[{format_layup([p.angle for p in plies])}]"
        t = np.array([p.thickness for p in plies])
        self.h = float(t.sum())
        self.z = np.concatenate([[-self.h / 2], -self.h / 2 + np.cumsum(t)])
        self._compute_abd()

    # ------------------------------------------------------------------ build
    @classmethod
    def from_notation(cls, notation, material, t_ply: float | None = None,
                      materials: dict | None = None) -> "Laminate":
        """Build from stacking-sequence notation.

        material   default ply material (library key, Lamina, record or .json path)
        t_ply      optional thickness override for the default material [mm]
        materials  tag -> material for tagged plies, e.g. {"B": "AS4/3501-6 cloth (AE project)"}
                   ("45@B" in the notation). Each tagged material uses its own t_ply.
        """
        mat = get_material(material)
        tagged = {str(k).upper(): get_material(v) for k, v in (materials or {}).items()}
        plies = []
        for a, tag in parse_layup_tagged(notation):
            if tag is None or tag == "A" and "A" not in tagged:
                m, t, tag = mat, (t_ply if t_ply is not None else mat.t_ply), "A"
            elif tag in tagged:
                m = tagged[tag]
                t = m.t_ply
            else:
                raise ValueError(f"Ply tag @{tag} has no material assigned (materials={{'{tag}': ...}})")
            plies.append(Ply(a, m, t, tag))
        return cls(plies, notation=notation if isinstance(notation, str) else None)

    def with_plies(self, plies: list[Ply]) -> "Laminate":
        return Laminate(plies, notation=self.notation)

    @property
    def angles(self) -> list[float]:
        return [p.angle for p in self.plies]

    def _compute_abd(self) -> None:
        A = np.zeros((3, 3)); B = np.zeros((3, 3)); D = np.zeros((3, 3))
        z = self.z
        for k, p in enumerate(self.plies):
            Qb = p.Qbar
            z0, z1 = z[k], z[k + 1]
            A += Qb * (z1 - z0)
            B += Qb * (z1**2 - z0**2) / 2.0
            D += Qb * (z1**3 - z0**3) / 3.0
        # clean round-off so symmetric laminates give B == 0 exactly-ish
        scale = np.abs(A).max() * self.h
        B[np.abs(B) < 1e-12 * scale] = 0.0
        self.A, self.B, self.D = A, B, D
        self.ABD = np.block([[A, B], [B, D]])
        self.abd = np.linalg.inv(self.ABD)

    # ---------------------------------------------------------- hygrothermal
    def free_strain_resultants(self, dT: float = 0.0, dC: float = 0.0):
        """Equivalent hygrothermal force/moment resultants N^T+N^H and M^T+M^H."""
        NT = np.zeros(3); MT = np.zeros(3)
        z = self.z
        for k, p in enumerate(self.plies):
            ef = p.alpha_xy * dT + p.beta_xy * dC
            Qe = p.Qbar @ ef
            NT += Qe * (z[k + 1] - z[k])
            MT += Qe * (z[k + 1] ** 2 - z[k] ** 2) / 2.0
        return NT, MT

    # ----------------------------------------------------------------- solve
    def solve(self, N=(0, 0, 0), M=(0, 0, 0), dT: float = 0.0, dC: float = 0.0) -> Response:
        N = np.asarray(N, float); M = np.asarray(M, float)
        NT, MT = self.free_strain_resultants(dT, dC)
        sol = self.abd @ np.concatenate([N + NT, M + MT])
        eps0, kappa = sol[:3], sol[3:]
        res = Response(N=N, M=M, dT=dT, dC=dC, eps0=eps0, kappa=kappa, NT=NT, MT=MT)
        z = self.z
        for k, p in enumerate(self.plies):
            zs = np.array([z[k], 0.5 * (z[k] + z[k + 1]), z[k + 1]])
            ef = p.alpha_xy * dT + p.beta_xy * dC
            Qb = p.Qbar
            Ts, Te = p.Ts, p.Te
            tot = np.array([eps0 + zi * kappa for zi in zs])
            mech = tot - ef
            sxy = mech @ Qb.T
            res.plies.append(
                PlyResult(
                    index=k + 1, angle=p.angle, z=zs,
                    strain_xy=tot, mech_strain_xy=mech, stress_xy=sxy,
                    strain_12=mech @ Te.T, stress_12=sxy @ Ts.T,
                )
            )
        return res

    # --------------------------------------------------------- properties
    def engineering_constants(self) -> dict:
        """Effective in-plane constants from [A]^-1 and flexural constants from [D]^-1.

        Course convention (Laminate Macromechanics notes): laminate Ex, Ey, Gxy, nuxy use the
        extensional matrix only, i.e. B is treated as zero. Identical to the full-ABD result for
        symmetric laminates.
        """
        a = np.linalg.inv(self.A)
        d = np.linalg.inv(self.D)
        h = self.h
        return {
            "Ex": 1 / (h * a[0, 0]),
            "Ey": 1 / (h * a[1, 1]),
            "Gxy": 1 / (h * a[2, 2]),
            "nuxy": -a[0, 1] / a[0, 0],
            "nuyx": -a[0, 1] / a[1, 1],
            "eta_xs": a[0, 2] / a[0, 0],   # shear-extension coupling: gamma_xy / eps_x under sigma_x
            "eta_ys": a[1, 2] / a[1, 1],
            "Exf": 12 / (h**3 * d[0, 0]),
            "Eyf": 12 / (h**3 * d[1, 1]),
            "Gxyf": 12 / (h**3 * d[2, 2]),
            "nuxyf": -d[0, 1] / d[0, 0],
        }

    def interlaminar_shear(self, Qx: float = 0.0, Qy: float = 0.0, per_ply: int = 8):
        """Transverse (interlaminar) shear stresses from transverse shear resultants Qx, Qy [N/mm].

        From equilibrium (course notes, Interlaminar Stresses):
            tau_xz(z_k) = -Qx * sum_{i<=k} [ XB_i (z_i - z_{i-1}) + 1/2 XD_i (z_i^2 - z_{i-1}^2) ]
            XB_i = sum_j Qbar_1j b_j1 ,  XD_i = sum_j Qbar_1j d_j1   (b, d blocks of the inverted ABD)
        and the analogous tau_yz with row 2 and column 2. Returns arrays z, tau_xz, tau_yz.
        """
        b = self.abd[:3, 3:]
        d = self.abd[3:, 3:]
        zs = [self.z[0]]; tx = [0.0]; ty = [0.0]
        ax = ay = 0.0
        for k, p in enumerate(self.plies):
            Qb = p.Qbar
            XB, XD = Qb[0] @ b[:, 0], Qb[0] @ d[:, 0]
            YB, YD = Qb[1] @ b[:, 1], Qb[1] @ d[:, 1]
            z0 = self.z[k]
            for s in range(1, per_ply + 1):
                zz = z0 + (self.z[k + 1] - z0) * s / per_ply
                vx = ax + XB * (zz - z0) + 0.5 * XD * (zz**2 - z0**2)
                vy = ay + YB * (zz - z0) + 0.5 * YD * (zz**2 - z0**2)
                zs.append(zz); tx.append(-Qx * vx); ty.append(-Qy * vy)
            ax, ay = vx, vy
        return np.array(zs), np.array(tx), np.array(ty)

    def free_edge_indicator(self, response, component: int = 1):
        """Free-edge interlaminar normal stress tendency (Pagano–Pipes moment argument).

        For a free edge parallel to x (component=1, uses sigma_y) the CLT stress carried by the plies
        above interface i has a moment about the interface, M_i = sum ∫ sigma (z - z_i) dz, reacted by a
        sigma_z couple in the edge boundary layer. With z positive downward, M_i > 0 means tensile
        sigma_z at the edge (delamination-prone). component=0 uses sigma_x for edges parallel to y.
        Returns a list of dicts (upper ply, lower ply, z, M, F).
        """
        out = []
        for i in range(1, len(self.plies)):
            zi = self.z[i]; M = F = 0.0
            for k in range(i):
                P = response.plies[k]
                t = self.z[k + 1] - self.z[k]
                sv = P.stress_xy[:, component]
                F += t * (sv[0] + 4 * sv[1] + sv[2]) / 6
                M += t * ((P.z[0] - zi) * sv[0] + 4 * (P.z[1] - zi) * sv[1] + (P.z[2] - zi) * sv[2]) / 6
            out.append({"upper": i, "lower": i + 1, "z": zi, "M": M, "F": F})
        return out

    def thermal_expansion(self) -> dict:
        """Laminate CTE (midplane strain per degC) and thermal curvature per degC (free warping)."""
        NT, MT = self.free_strain_resultants(dT=1.0)
        sol = self.abd @ np.concatenate([NT, MT])
        return {"alpha_x": sol[0], "alpha_y": sol[1], "alpha_xy": sol[2],
                "kappa_x": sol[3], "kappa_y": sol[4], "kappa_xy": sol[5]}

    def moisture_expansion(self) -> dict:
        NH, MH = self.free_strain_resultants(dC=1.0)
        sol = self.abd @ np.concatenate([NH, MH])
        return {"beta_x": sol[0], "beta_y": sol[1], "beta_xy": sol[2]}

    def areal_weight(self) -> float | None:
        """Areal mass in g/m^2 (needs ply densities)."""
        tot = 0.0
        for p in self.plies:
            if p.material.density is None:
                return None
            tot += p.material.density * p.thickness * 1000.0  # g/cm3 * mm -> g/m^2
        return tot

    def rotated(self, phi_deg: float) -> "Laminate":
        """Same laminate with the reference axes rotated by phi (every ply angle - phi)."""
        return Laminate([Ply(p.angle - phi_deg, p.material, p.thickness, p.tag) for p in self.plies],
                        notation=self.notation)

    # --------------------------------------------------------- classification
    def classify(self, rtol: float = 1e-6) -> dict:
        A, B, D = self.A, self.B, self.D
        sA = np.abs(A).max(); sB = sA * self.h; sD = np.abs(D).max()
        sym = np.abs(B).max() <= rtol * sB
        balanced = abs(A[0, 2]) <= rtol * sA and abs(A[1, 2]) <= rtol * sA
        bend_twist = max(abs(D[0, 2]), abs(D[1, 2])) > rtol * sD
        qi = (
            balanced
            and abs(A[0, 0] - A[1, 1]) <= 1e-4 * sA
            and abs(A[2, 2] - (A[0, 0] - A[0, 1]) / 2) <= 1e-4 * sA
        )
        angs = {abs(a) for a in self.angles}
        cross_ply = angs <= {0.0, 90.0}
        angle_ply = len(angs) == 1 and not cross_ply
        warnings = []
        if not sym:
            warnings.append("Unsymmetric: B ≠ 0 → extension–bending coupling; the laminate will warp on cool-down from cure.")
        if not balanced:
            warnings.append("Unbalanced: A16/A26 ≠ 0 → in-plane extension–shear coupling.")
        if bend_twist:
            warnings.append("D16/D26 ≠ 0 → bending–twisting coupling (normal for ±θ plies not at the mid-plane).")
        mats = {p.material.name for p in self.plies}
        n = len(self.plies)
        # adjacent-ply angle jumps (delamination-sensitive interfaces)
        jumps = [abs(((self.plies[i + 1].angle - self.plies[i].angle) + 90) % 180 - 90) for i in range(n - 1)]
        return {
            "symmetric": bool(sym),
            "balanced": bool(balanced),
            "quasi_isotropic": bool(qi),
            "cross_ply": bool(cross_ply),
            "angle_ply": bool(angle_ply),
            "bend_twist_coupling": bool(bend_twist),
            "n_plies": n,
            "materials": sorted(mats),
            "max_adjacent_angle_jump": max(jumps) if jumps else 0.0,
            "warnings": warnings,
        }

    def __repr__(self) -> str:
        return f"Laminate({self.notation}, {len(self.plies)} plies, h={self.h:.3f} mm)"
