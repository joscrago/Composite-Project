"""Lamina (single-ply) material definitions, the reference library and material files.

The reference library lives in ``layuplab/data/materials.json`` and is shared with the
browser app. Users can add their own materials as JSON files (see ``material_from_record``)
in ``~/.layuplab/materials/``, in ``./materials/`` or in the folder named by the
``LAYUPLAB_MATERIALS`` environment variable.

Internal unit system (used everywhere in Crago's CLA):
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
import os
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
    key: str = ""          # short library key
    category: str = ""     # course | carbon | glass | aramid | other
    form: str = "UD"       # UD (unidirectional tape) | fabric (woven: 1 = warp, 2 = fill)

    @property
    def is_fabric(self) -> bool:
        return self.form.lower() == "fabric"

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
# Material records (JSON) <-> Lamina, with unit conversion
# ---------------------------------------------------------------------------
LBF, INCH = 4.4482216152605, 25.4               # exact: 1 lbf in N, 1 in in mm
KSI = 1000.0 * LBF / INCH ** 2                  # 6.894757293... MPa
MSI = 1000.0 * KSI
LB_IN3 = 453.59237 / 16.387064                  # lb/in^3 -> g/cm^3 (exact)
# per-field factor from the record's units to internal units (MPa, mm, 1/degC, strain, g/cm^3)
_TO_INTERNAL = {
    "SI": {"mod": 1000.0, "str": 1.0, "len": 1.0, "cte": 1e-6, "eps": 1e-6, "rho": 1.0},
    "US": {"mod": MSI, "str": KSI, "len": INCH, "cte": 1e-6 * 9 / 5, "eps": 1e-6, "rho": LB_IN3},
}
_FIELD_KIND = {
    "E1": "mod", "E2": "mod", "G12": "mod",
    "Xt": "str", "Xc": "str", "Yt": "str", "Yc": "str", "S": "str", "S23": "str",
    "e1t": "eps", "e1c": "eps", "e2t": "eps", "e2c": "eps", "g12u": "eps",
    "alpha1": "cte", "alpha2": "cte", "t_ply": "len", "density": "rho",
}
_MAGNITUDE = {"Xc", "Yc", "e1c", "e2c", "Xt", "Yt", "S", "S23", "e1t", "e2t", "g12u"}
RECORD_FORMAT = "layuplab-material/1"


def material_from_record(rec: dict) -> Lamina:
    """Build a Lamina from a material record (one entry of materials.json or a user file).

    The record declares ``"units": "SI"`` (GPa, MPa, mm, microstrain, 1e-6/degC, g/cm3) or
    ``"US"`` (Msi, ksi, in, microstrain, 1e-6/degF, lb/in3). Compressive values may be given
    with a minus sign; magnitudes are stored. Missing strain allowables are derived from
    strength / modulus when needed.
    """
    units = str(rec.get("units", "SI")).upper()
    if units not in _TO_INTERNAL:
        raise ValueError(f"units must be SI or US, got {units!r}")
    f = _TO_INTERNAL[units]
    kw = {}
    for k, v in rec.items():
        if k in ("units", "format"):
            continue
        if k in _FIELD_KIND and v is not None:
            v = float(v) * f[_FIELD_KIND[k]]
            if k in _MAGNITUDE:
                v = abs(v)
        kw[k] = v
    for req in ("E1", "E2", "G12", "nu12", "Xt", "Xc", "Yt", "Yc", "S"):
        if req not in kw:
            raise ValueError(f"material record is missing {req}")
    if any(kw[k] <= 0 for k in ("E1", "E2", "G12", "Xt", "Xc", "Yt", "Yc", "S")) or kw.get("t_ply", 0.125) <= 0:
        raise ValueError("Stiffness, strengths, and ply thickness must be positive")
    if kw["nu12"] < 0 or 1.0 - (kw["nu12"] ** 2) * (kw["E2"] / kw["E1"]) <= 0:
        raise ValueError("Invalid elastic constants: 1 - nu12*nu21 must be positive")
    kw.setdefault("name", kw.get("key", "custom material"))
    allowed = set(Lamina.__dataclass_fields__)
    return Lamina(**{k: v for k, v in kw.items() if k in allowed})


def material_to_record(m: Lamina, units: str = "SI") -> dict:
    """Inverse of material_from_record (9 significant digits, so files round-trip exactly)."""
    units = units.upper()
    f = _TO_INTERNAL[units]
    rec = {"format": RECORD_FORMAT, "key": m.key or m.name, "name": m.name, "category": m.category or "other",
           "form": m.form, "units": units}
    for k in ("E1", "E2", "G12", "nu12", "Xt", "Xc", "Yt", "Yc", "S", "S23", "e1t", "e1c", "e2t", "e2c", "g12u",
              "alpha1", "alpha2", "beta1", "beta2", "t_ply", "density", "Vf"):
        v = getattr(m, k)
        if v is None:
            continue
        if k in _FIELD_KIND:
            v = v / f[_FIELD_KIND[k]]
        rec[k] = float(f"{v:.9g}")
    rec["source"] = m.source
    if m.note:
        rec["note"] = m.note
    return rec


def load_material_file(path) -> list[Lamina]:
    """Read a .json file holding one record, a list of records, or {"materials": [...]}."""
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    recs = data["materials"] if isinstance(data, dict) and "materials" in data else data
    recs = recs if isinstance(recs, list) else [recs]
    return [material_from_record(r) for r in recs]


def save_material(m: Lamina, path, units: str = "SI") -> Path:
    p = Path(path)
    p.write_text(json.dumps(material_to_record(m, units), indent=2), encoding="utf-8")
    return p


_DATA = Path(__file__).with_name("data") / "materials.json"
LIBRARY: dict[str, Lamina] = {}
for _rec in json.loads(_DATA.read_text(encoding="utf-8"))["materials"]:
    _m = material_from_record(_rec)
    LIBRARY[_m.key] = _m

ALIASES = {
    "t300": "T300/5208", "t300/5208": "T300/5208", "graphite/epoxy": "T300/5208",
    "as/3501": "AS/3501", "as3501": "AS/3501",
    "im7": "IM7/8552", "im7/8552": "IM7/8552",
    "eglass": "E-glass/epoxy", "e-glass": "E-glass/epoxy", "glass/epoxy": "E-glass/epoxy",
    "e-glass/epoxy": "E-glass/epoxy",
    "kevlar": "Kevlar49/epoxy", "kevlar49": "Kevlar49/epoxy", "kevlar49/epoxy": "Kevlar49/epoxy",
    "as4 tape": "AS4/3501-6 tape (AE project)", "as4 tape rt": "AS4/3501-6 tape (AE project)",
    "as4 tape -65f": "AS4/3501-6 tape -65F dry (AE project)", "as4 tape 250f": "AS4/3501-6 tape 250F dry (AE project)", "as4/3501-6 tape": "AS4/3501-6 tape (AE project)",
    "as4 cloth": "AS4/3501-6 cloth (AE project)", "as4/3501-6 cloth": "AS4/3501-6 cloth (AE project)",
}


def user_material_dirs() -> list[Path]:
    dirs = []
    env = os.environ.get("LAYUPLAB_MATERIALS")
    if env:
        dirs += [Path(d) for d in env.split(os.pathsep) if d]
    dirs += [Path.home() / ".layuplab" / "materials", Path.cwd() / "materials"]
    return [d for d in dirs if d.is_dir()]


def user_materials() -> dict[str, Lamina]:
    out = {}
    for d in user_material_dirs():
        for f in sorted(d.glob("*.json")):
            try:
                for m in load_material_file(f):
                    out[m.key or m.name] = m
            except (ValueError, KeyError, json.JSONDecodeError):
                continue
    return out


def get_material(key: str | Lamina | dict) -> Lamina:
    """Look up a material: Lamina, record dict, library key/alias, user-folder key, or a .json path."""
    if isinstance(key, Lamina):
        return key
    if isinstance(key, dict):
        return material_from_record(key) if "units" in key else Lamina.from_dict(key)
    if key in LIBRARY:
        return LIBRARY[key]
    k = key.strip().lower()
    if k in ALIASES:
        return LIBRARY[ALIASES[k]]
    p = Path(key)
    if p.suffix.lower() == ".json" and p.exists():
        return load_material_file(p)[0]
    um = user_materials()
    if key in um:
        return um[key]
    for name, m in {**LIBRARY, **um}.items():
        if name.lower() == k:
            return m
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
        return (1.0, "MPa") if self.system == "SI" else (1 / KSI, "ksi")

    @property
    def modulus(self):
        return (1e-3, "GPa") if self.system == "SI" else (1 / MSI, "Msi")

    @property
    def length(self):
        return (1.0, "mm") if self.system == "SI" else (1 / 25.4, "in")

    @property
    def force_res(self):  # N/mm -> lbf/in
        return (1.0, "N/mm") if self.system == "SI" else (INCH / LBF, "lbf/in")

    @property
    def moment_res(self):  # N*mm/mm = N -> in*lbf/in = lbf
        return (1.0, "N·mm/mm") if self.system == "SI" else (1 / LBF, "in·lbf/in")

    @property
    def B_unit(self):  # N*mm/mm per curvature... B maps curvature (1/mm) to N (N/mm): units N
        return (1.0, "N") if self.system == "SI" else (1 / LBF, "lbf")

    @property
    def D_unit(self):  # N*mm
        return (1.0, "N·mm") if self.system == "SI" else (1 / (LBF * INCH), "lbf·in")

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
