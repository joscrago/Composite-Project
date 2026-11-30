"""Lamina (single-ply) material definitions and a small reference library.

Internal unit system (used everywhere in LayupLab):
    stress / modulus ............ MPa  (N/mm^2)
    length / thickness .......... mm
    force resultant N ........... N/mm
    moment resultant M .......... N*mm/mm  (= N)
    temperature change dT ....... degC
    CTE alpha ................... 1/degC
    moisture swelling beta ...... strain per unit moisture mass fraction
    density ..................... g/cm^3

Strengths are stored as positive magnitudes (Xc, Yc are compressive magnitudes).
"""
from __future__ import annotations

import json
from dataclasses import asdict, dataclass, field, replace
from pathlib import Path

import numpy as np


@dataclass(frozen=True)
class Lamina:
    """Orthotropic, transversely-isotropic unidirectional ply in its material (1-2) axes."""

    name: str
    E1: float          # longitudinal modulus [MPa]
    E2: float          # transverse modulus [MPa]
    G12: float         # in-plane shear modulus [MPa]
    nu12: float        # major Poisson's ratio [-]
    Xt: float          # longitudinal tensile strength [MPa]
    Xc: float          # longitudinal compressive strength (magnitude) [MPa]
    Yt: float          # transverse tensile strength [MPa]
    Yc: float          # transverse compressive strength (magnitude) [MPa]
    S: float           # in-plane shear strength [MPa]
    alpha1: float = 0.0    # CTE along fibers [1/degC]
    alpha2: float = 0.0    # CTE transverse [1/degC]
    beta1: float = 0.0     # moisture swelling along fibers [-/(mass fraction)]
    beta2: float = 0.0     # moisture swelling transverse
    t_ply: float = 0.125   # cured ply thickness [mm]
    density: float | None = None  # [g/cm^3]
    Vf: float | None = None       # fiber volume fraction
    S23: float | None = None      # transverse (out-of-plane) shear strength used by Hashin MC; default Yc/2
    # Optional explicit strain allowables (if None they are derived as strength / modulus)
    e1t: float | None = None
    e1c: float | None = None
    e2t: float | None = None
    e2c: float | None = None
    g12u: float | None = None
    source: str = ""
    note: str = ""

    # ------------------------------------------------------------------ derived
    @property
    def nu21(self) -> float:
        return self.nu12 * self.E2 / self.E1

    @property
    def strain_allowables(self) -> dict:
        return {
            "e1t": self.e1t if self.e1t is not None else self.Xt / self.E1,
            "e1c": self.e1c if self.e1c is not None else self.Xc / self.E1,
            "e2t": self.e2t if self.e2t is not None else self.Yt / self.E2,
            "e2c": self.e2c if self.e2c is not None else self.Yc / self.E2,
            "g12u": self.g12u if self.g12u is not None else self.S / self.G12,
        }

    @property
    def S_transverse(self) -> float:
        return self.S23 if self.S23 is not None else 0.5 * self.Yc

    def Q(self) -> np.ndarray:
        """Reduced (plane-stress) stiffness matrix in 1-2 axes [MPa]."""
        d = 1.0 - self.nu12 * self.nu21
        Q11 = self.E1 / d
        Q22 = self.E2 / d
        Q12 = self.nu12 * self.E2 / d
        Q66 = self.G12
        return np.array([[Q11, Q12, 0.0], [Q12, Q22, 0.0], [0.0, 0.0, Q66]])

    def S_compliance(self) -> np.ndarray:
        """Reduced compliance matrix in 1-2 axes [1/MPa]."""
        return np.array(
            [
                [1.0 / self.E1, -self.nu12 / self.E1, 0.0],
                [-self.nu12 / self.E1, 1.0 / self.E2, 0.0],
                [0.0, 0.0, 1.0 / self.G12],
            ]
        )

    @property
    def alpha(self) -> np.ndarray:
        """CTE vector in 1-2 axes (engineering shear component is zero)."""
        return np.array([self.alpha1, self.alpha2, 0.0])

    @property
    def beta(self) -> np.ndarray:
        return np.array([self.beta1, self.beta2, 0.0])

    # -------------------------------------------------------------- degradation
    def degraded(self, matrix: bool = False, fiber: bool = False, factor: float = 1e-6) -> "Lamina":
        """Return a ply-discounted copy.

        matrix failure -> E2, G12, nu12 knocked down (fibers still carry load)
        fiber failure  -> E1, E2, G12, nu12 knocked down (ply carries ~nothing)
        Thermal expansion coefficients are unchanged; the *stiffness* that converts
        them into residual stress is what is lost, so residual stresses redistribute.
        """
        kw = {}
        if matrix or fiber:
            kw.update(E2=self.E2 * factor, G12=self.G12 * factor, nu12=self.nu12 * factor)
        if fiber:
            kw.update(E1=self.E1 * factor)
        return replace(self, **kw) if kw else self

    # ------------------------------------------------------------------- io
    def to_dict(self) -> dict:
        return asdict(self)

    @classmethod
    def from_dict(cls, d: dict) -> "Lamina":
        return cls(**d)


# ---------------------------------------------------------------------------
# Reference library.
# Values are typical published lamina data for *teaching / preliminary design*.
# Replace with your own coupon data or design allowables (e.g., CMH-17 / NCAMP
# B-basis) before using results for anything that flies.
# ---------------------------------------------------------------------------
_GPa = 1000.0
_u = 1e-6

LIBRARY: dict[str, Lamina] = {
    "T300/5208": Lamina(
        name="T300/5208 carbon/epoxy",
        E1=181 * _GPa, E2=10.3 * _GPa, G12=7.17 * _GPa, nu12=0.28,
        Xt=1500, Xc=1500, Yt=40, Yc=246, S=68,
        alpha1=0.02 * _u, alpha2=22.5 * _u, beta1=0.0, beta2=0.6,
        t_ply=0.125, density=1.6, Vf=0.70,
        source="Tsai & Hahn (1980); Kaw, Mechanics of Composite Materials 2e, Table 2.1",
    ),
    "AS/3501": Lamina(
        name="AS/3501 carbon/epoxy",
        E1=138 * _GPa, E2=8.96 * _GPa, G12=7.1 * _GPa, nu12=0.30,
        Xt=1447, Xc=1447, Yt=51.7, Yc=206, S=93,
        alpha1=-0.3 * _u, alpha2=28.1 * _u,
        t_ply=0.125, density=1.6, Vf=0.66,
        source="Tsai & Hahn (1980)",
    ),
    "IM7/8552": Lamina(
        name="IM7/8552 carbon/epoxy (UD tape)",
        E1=171.42 * _GPa, E2=9.08 * _GPa, G12=5.29 * _GPa, nu12=0.32,
        Xt=2323.5, Xc=1200.1, Yt=62.3, Yc=199.8, S=92.3,
        alpha1=-5.5 * _u, alpha2=25.8 * _u,
        t_ply=0.131, density=1.57, Vf=0.57,
        source="Camanho et al. (2007) typical values; cross-check against NCAMP CAM-RP-2009-015",
        note="Literature-typical, not B-basis. Verify before design use.",
    ),
    "E-glass/epoxy": Lamina(
        name="E-glass/epoxy (Scotchply 1002)",
        E1=38.6 * _GPa, E2=8.27 * _GPa, G12=4.14 * _GPa, nu12=0.26,
        Xt=1062, Xc=610, Yt=31, Yc=118, S=72,
        alpha1=8.6 * _u, alpha2=22.1 * _u, beta1=0.0, beta2=0.6,
        t_ply=0.125, density=1.8, Vf=0.45,
        source="Tsai & Hahn (1980); Kaw, Mechanics of Composite Materials 2e, Table 2.1",
    ),
    "Kevlar49/epoxy": Lamina(
        name="Kevlar 49/epoxy",
        E1=76 * _GPa, E2=5.5 * _GPa, G12=2.3 * _GPa, nu12=0.34,
        Xt=1400, Xc=235, Yt=12, Yc=53, S=34,
        alpha1=-4.0 * _u, alpha2=79.0 * _u,
        t_ply=0.125, density=1.38, Vf=0.60,
        source="Tsai & Hahn (1980)",
        note="Very low compressive and transverse strengths are characteristic of aramid.",
    ),
}

ALIASES = {
    "t300": "T300/5208", "t300/5208": "T300/5208", "graphite/epoxy": "T300/5208",
    "as/3501": "AS/3501", "as3501": "AS/3501",
    "im7": "IM7/8552", "im7/8552": "IM7/8552",
    "eglass": "E-glass/epoxy", "e-glass": "E-glass/epoxy", "glass/epoxy": "E-glass/epoxy",
    "e-glass/epoxy": "E-glass/epoxy",
    "kevlar": "Kevlar49/epoxy", "kevlar49": "Kevlar49/epoxy", "kevlar49/epoxy": "Kevlar49/epoxy",
}


def get_material(key: str | Lamina | dict) -> Lamina:
    """Look up a library material by key/alias, accept a Lamina, a dict, or a JSON file path."""
    if isinstance(key, Lamina):
        return key
    if isinstance(key, dict):
        return Lamina.from_dict(key)
    if key in LIBRARY:
        return LIBRARY[key]
    k = key.strip().lower()
    if k in ALIASES:
        return LIBRARY[ALIASES[k]]
    p = Path(key)
    if p.suffix.lower() == ".json" and p.exists():
        return Lamina.from_dict(json.loads(p.read_text()))
    raise KeyError(f"Unknown material '{key}'. Available: {', '.join(LIBRARY)} (or a .json file)")


# ---------------------------------------------------------------- unit helpers
class Units:
    """Conversion from internal (MPa-mm-degC) to a display system."""

    def __init__(self, system: str = "SI"):
        self.system = system.upper()
        if self.system not in ("SI", "US"):
            raise ValueError("units must be 'SI' or 'US'")

    # (factor to multiply internal value by, label)
    @property
    def stress(self):
        return (1.0, "MPa") if self.system == "SI" else (1 / 6.894757, "ksi")

    @property
    def modulus(self):
        return (1e-3, "GPa") if self.system == "SI" else (1 / 6894.757, "Msi")

    @property
    def length(self):
        return (1.0, "mm") if self.system == "SI" else (1 / 25.4, "in")

    @property
    def force_res(self):  # N/mm -> lbf/in
        return (1.0, "N/mm") if self.system == "SI" else (1 / 0.1751268, "lbf/in")

    @property
    def moment_res(self):  # N*mm/mm = N -> in*lbf/in = lbf
        return (1.0, "N·mm/mm") if self.system == "SI" else (1 / 4.448222, "in·lbf/in")

    @property
    def B_unit(self):  # N*mm/mm per curvature... B maps curvature (1/mm) to N (N/mm): units N
        return (1.0, "N") if self.system == "SI" else (1 / 4.448222, "lbf")

    @property
    def D_unit(self):  # N*mm
        return (1.0, "N·mm") if self.system == "SI" else (1 / (4.448222 * 25.4), "lbf·in")

    @property
    def cte(self):  # 1/degC -> micro/degF
        return (1e6, "µε/°C") if self.system == "SI" else (1e6 * 5 / 9, "µε/°F")

    @property
    def dtemp(self):
        return (1.0, "°C") if self.system == "SI" else (9 / 5, "°F")

    @property
    def curvature(self):  # 1/mm -> 1/in
        return (1.0, "1/mm") if self.system == "SI" else (25.4, "1/in")

    # inverse conversions for user input
    def to_internal_force_res(self, v):
        return v / self.force_res[0]

    def to_internal_moment_res(self, v):
        return v / self.moment_res[0]

    def to_internal_dtemp(self, v):
        return v / self.dtemp[0]
