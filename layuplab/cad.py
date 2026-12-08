"""CAD geometry import (groundwork): STL meshes -> cross-sections -> thin-walled section analysis.

NX, SolidWorks, CATIA, Creo and most other CAD tools export STL and STEP. This module reads STL
(ASCII or binary) with no dependencies. STEP, IGES and BREP go through OpenCascade, using the
occt-import-js WebAssembly build (LGPL-2.1) under Node.js: `npm install occt-import-js` once, then
read_cad() tessellates the file to the same triangle mesh, in millimetres.

Pipeline
--------
1. read_stl(path)                       -> Mesh (vertices (n,3), triangles (m,3))
2. principal_axis(mesh)                 -> beam axis (largest spread of the vertices) and extent
3. slice_mesh(mesh, origin, normal)     -> closed loops (lists of 3-D points) where a plane cuts the mesh
4. wall_from_loops(loops, basis)        -> wall mid-line polygon (2-D, in the section plane) and thickness
     * two nested loops (a solid wall)  -> mid-line between them, local thickness = gap
     * one loop with mode="surface"     -> the loop is the mid-line (surface/shell model)
5. ThinWallSection(midline, t)          -> thin-walled properties: perimeter, centroid, Iuu, Iww, Iuw,
                                           enclosed area, torsion constant J = 4A²/∮ds/t
6. section_running_loads(section, loads) -> Nx(s), Nxy(s) around a single-cell closed section from the
                                           internal loads N, Bu, Bw, Vu, Vw, T at the station

Conventions (section running loads)
-----------------------------------
Beam axis x; section axes (u, w) through the centroid, right-handed with x. Internal loads act on the
+x face of the cut: N = ∫σ dA (tension +), Bu = ∫σ u dA and Bw = ∫σ w dA (a positive Bw puts +w in
tension), Vu = ∫τxu dA, Vw = ∫τxw dA, and T = ∫(u τxw − w τxu) dA about the centroid. Equilibrium of a
beam slice gives dBu/dx = Vu and dBw/dx = Vw. The mid-line coordinate s runs counter-clockwise viewed
from +x; the shear flow q = τxs·t is positive along +s. For a uniform laminate wall:

    σ = N/A + a u + b w,          [Iuu Iuw; Iuw Iww] [a; b] = [Bu; Bw]
    q(s) = q0 − t ∫₀ˢ (a' u + b' w) ds,   [Iuu Iuw; Iuw Iww] [a'; b'] = [Vu; Vw]
    q0 = (T − ∮ q_b (u dw − w du)) / (2 A_enclosed)

Laminate axes at each point: x = beam axis, y = +s, so Nx = σ t and Nxy = q; the laminate normal
x × s points inward, so ply 1 (z = −h/2) is the outer surface, as in the tube module.
"""
from __future__ import annotations

import struct
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np


# --------------------------------------------------------------------------- mesh input
@dataclass
class Mesh:
    vertices: np.ndarray            # (n, 3)
    triangles: np.ndarray           # (m, 3) vertex indices
    name: str = ""
    units_note: str = "STL files carry no units; lengths are taken as given (use the CAD export units)"

    @property
    def bounds(self):
        return self.vertices.min(axis=0), self.vertices.max(axis=0)


def _weld(points: np.ndarray, tol: float):
    """Merge coincident points (STL repeats every vertex per triangle)."""
    key = np.round(points / tol).astype(np.int64)
    uniq, inverse = np.unique(key, axis=0, return_inverse=True)
    verts = np.zeros((len(uniq), 3))
    np.add.at(verts, inverse.ravel(), points)
    counts = np.bincount(inverse.ravel(), minlength=len(uniq))[:, None]
    return verts / counts, inverse.ravel()


def read_stl(path) -> Mesh:
    """Read an ASCII or binary STL file into a welded triangle mesh."""
    data = Path(path).read_bytes()
    pts = None
    if len(data) >= 84:
        n = struct.unpack_from("<I", data, 80)[0]
        if 84 + 50 * n == len(data):                                  # binary STL
            rec = np.frombuffer(data, dtype=np.dtype([("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")]),
                                count=n, offset=84)
            pts = rec["v"].reshape(-1, 3).astype(float)
            name = data[:80].split(b"\0")[0].decode("ascii", "replace").strip()
    if pts is None:                                                   # ASCII STL
        text = data.decode("ascii", "replace")
        if "facet" not in text:
            raise ValueError("Not an STL file (no facets found)")
        vals = [line.split()[1:4] for line in text.splitlines() if line.strip().startswith("vertex")]
        pts = np.array(vals, dtype=float)
        first = text.lstrip().splitlines()[0]
        name = first[5:].strip() if first.startswith("solid") else ""
    if len(pts) == 0 or len(pts) % 3:
        raise ValueError("STL file has no complete triangles")
    scale = float(np.ptp(pts, axis=0).max()) or 1.0
    verts, inv = _weld(pts, scale * 1e-9)
    tris = inv.reshape(-1, 3)
    tris = tris[(tris[:, 0] != tris[:, 1]) & (tris[:, 1] != tris[:, 2]) & (tris[:, 0] != tris[:, 2])]
    return Mesh(verts, tris, name)


_OCCT_JS = r"""
const fs = require('fs');
const [file, fmt, out, lin, ang] = process.argv.slice(1);
let mod = null;
for (const t of [process.env.OCCT_IMPORT_JS, 'occt-import-js'].filter(Boolean)) { try { mod = require(t); break; } catch (e) {} }
if (!mod) { console.error('occt-import-js is not installed: run  npm install occt-import-js'); process.exit(3); }
mod().then(occt => {
  const data = fs.readFileSync(file), p = { linearUnit: 'millimeter', linearDeflectionType: 'bounding_box_ratio', linearDeflection: +lin, angularDeflection: +ang };
  const r = fmt === 'step' ? occt.ReadStepFile(data, p) : fmt === 'iges' ? occt.ReadIgesFile(data, p) : occt.ReadBrepFile(data, p);
  if (!r || !r.success) { console.error('OpenCascade could not read the file'); process.exit(4); }
  const pts = [];
  for (const m of r.meshes) { const P = m.attributes.position.array, I = m.index ? m.index.array : null, n = I ? I.length : P.length / 3;
    for (let k = 0; k < n; k++) { const i = I ? I[k] : k; pts.push(P[3 * i], P[3 * i + 1], P[3 * i + 2]); } }
  fs.writeFileSync(out, Buffer.from(new Float64Array(pts).buffer));
}).catch(e => { console.error(String(e)); process.exit(5); });
"""

CAD_FORMATS = {".stl": "stl", ".step": "step", ".stp": "step", ".iges": "iges", ".igs": "iges", ".brep": "brep", ".brp": "brep"}


def read_cad(path, linear_deflection: float = 2e-4, angular_deflection: float = 0.05, node: str = "node") -> Mesh:
    """Read STL directly, or STEP / IGES / BREP through OpenCascade (occt-import-js under Node.js).

    STEP and IGES carry units and come back in millimetres; STL is returned in its own (unknown) units.
    The mesh's `units_note` says which. Deflections are those of the browser app (fractions of the
    bounding box, and radians), so both give the same tessellation.
    """
    import os
    import subprocess
    import tempfile
    path = Path(path)
    fmt = CAD_FORMATS.get(path.suffix.lower())
    if fmt is None:
        raise ValueError(f"Unsupported CAD file type {path.suffix!r}: use STL, STEP (.step/.stp), IGES (.iges/.igs) or BREP")
    if fmt == "stl":
        return read_stl(path)
    here = Path(__file__).resolve().parents[1]
    env = dict(os.environ)
    env["NODE_PATH"] = os.pathsep.join(filter(None, [env.get("NODE_PATH"), str(Path.cwd() / "node_modules"), str(here / "node_modules")]))
    with tempfile.TemporaryDirectory() as td:
        out = Path(td) / "mesh.f64"
        try:
            r = subprocess.run([node, "-e", _OCCT_JS, str(path), fmt, str(out), repr(linear_deflection), repr(angular_deflection)],
                               capture_output=True, text=True, env=env, timeout=600)
        except FileNotFoundError:
            raise RuntimeError("STEP and IGES import needs Node.js (https://nodejs.org) and  npm install occt-import-js") from None
        if r.returncode:
            raise RuntimeError((r.stderr or r.stdout).strip().splitlines()[-1] if (r.stderr or r.stdout).strip() else "OpenCascade failed")
        pts = np.fromfile(out, dtype="<f8").reshape(-1, 3)
    if len(pts) == 0 or len(pts) % 3:
        raise ValueError("The file has no solid or surface geometry")
    scale = float(np.ptp(pts, axis=0).max()) or 1.0
    verts, inv = _weld(pts, scale * 1e-9)
    tris = inv.reshape(-1, 3)
    tris = tris[(tris[:, 0] != tris[:, 1]) & (tris[:, 1] != tris[:, 2]) & (tris[:, 0] != tris[:, 2])]
    return Mesh(verts, tris, path.stem, units_note=f"{fmt.upper()} file: OpenCascade converted the lengths to millimetres" if fmt != "brep"
                else "BREP files carry no units; lengths are taken as given")


def write_stl(path, vertices: np.ndarray, triangles: np.ndarray, name: str = "crago-cla", binary: bool = True):
    """Write a triangle mesh as STL (used by the tests and for exporting generated shapes)."""
    v = vertices[triangles]                                           # (m, 3, 3)
    nrm = np.cross(v[:, 1] - v[:, 0], v[:, 2] - v[:, 0])
    ln = np.linalg.norm(nrm, axis=1, keepdims=True)
    nrm = np.divide(nrm, ln, out=np.zeros_like(nrm), where=ln > 0)
    if binary:
        rec = np.zeros(len(v), dtype=np.dtype([("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")]))
        rec["n"], rec["v"] = nrm, v
        Path(path).write_bytes(name.encode()[:80].ljust(80, b"\0") + struct.pack("<I", len(v)) + rec.tobytes())
    else:
        lines = [f"solid {name}"]
        for n_, tri in zip(nrm, v):
            lines += [f"  facet normal {n_[0]:.9e} {n_[1]:.9e} {n_[2]:.9e}", "    outer loop"]
            lines += [f"      vertex {p[0]:.9e} {p[1]:.9e} {p[2]:.9e}" for p in tri]
            lines += ["    endloop", "  endfacet"]
        lines.append(f"endsolid {name}")
        Path(path).write_text("\n".join(lines) + "\n")


# --------------------------------------------------------------------------- axis and slicing
def principal_axis(mesh: Mesh):
    """Beam axis = direction of largest spread of the vertices (PCA). Returns (origin, unit axis, length)."""
    v = mesh.vertices
    c = v.mean(axis=0)
    _, _, vt = np.linalg.svd(v - c, full_matrices=False)
    ax = vt[0] / np.linalg.norm(vt[0])
    k = int(np.argmax(np.abs(ax)))
    if ax[k] < 0:
        ax = -ax                                                       # point along +x/+y/+z of the CAD frame
    proj = (v - c) @ ax
    origin = c + proj.min() * ax
    return origin, ax, float(np.ptp(proj))


def section_basis(axis: np.ndarray, up=None):
    """Right-handed section axes (u, w) with u × w = axis; w is as close to `up` (CAD +z, or +y) as possible."""
    axis = axis / np.linalg.norm(axis)
    if up is None:
        up = np.array([0.0, 0.0, 1.0]) if abs(axis[2]) < 0.9 else np.array([0.0, 1.0, 0.0])
    w = np.asarray(up, float) - np.dot(up, axis) * axis
    w /= np.linalg.norm(w)
    u = np.cross(w, axis)
    return u, w


def slice_mesh(mesh: Mesh, origin, normal) -> list:
    """Closed loops (arrays of 3-D points) where the plane through `origin` with `normal` cuts the mesh."""
    normal = np.asarray(normal, float) / np.linalg.norm(normal)
    v = mesh.vertices
    scale = float(np.ptp(v, axis=0).max()) or 1.0
    d = (v - np.asarray(origin, float)) @ normal
    d = np.where(np.abs(d) < 1e-9 * scale, 1e-9 * scale, d)          # nudge vertices lying on the plane
    tri = mesh.triangles
    dt = d[tri]
    cut = (dt.min(axis=1) < 0) & (dt.max(axis=1) > 0)
    segs = []
    for t_idx in np.nonzero(cut)[0]:
        ids, ds = tri[t_idx], dt[t_idx]
        pts, keys = [], []
        for a, b in ((0, 1), (1, 2), (2, 0)):
            if (ds[a] < 0) != (ds[b] < 0):
                s = ds[a] / (ds[a] - ds[b])
                pts.append(v[ids[a]] + s * (v[ids[b]] - v[ids[a]]))
                keys.append(tuple(sorted((int(ids[a]), int(ids[b])))))     # edge id: exact chaining
        if len(pts) == 2:
            segs.append((keys[0], keys[1], pts[0], pts[1]))
    # chain segments through shared mesh edges
    by_edge: dict = {}
    for i, (k0, k1, _, _) in enumerate(segs):
        by_edge.setdefault(k0, []).append(i)
        by_edge.setdefault(k1, []).append(i)
    used = np.zeros(len(segs), bool)
    loops = []
    for start in range(len(segs)):
        if used[start]:
            continue
        used[start] = True
        k0, k1, p0, p1 = segs[start]
        loop, end_key, first_key = [p0, p1], k1, k0
        while end_key != first_key:
            nxt = [j for j in by_edge.get(end_key, []) if not used[j]]
            if not nxt:
                break                                                   # open chain (mesh not watertight)
            j = nxt[0]
            used[j] = True
            a, b, pa, pb = segs[j]
            if a == end_key:
                loop.append(pb); end_key = b
            else:
                loop.append(pa); end_key = a
        closed = end_key == first_key
        pts = np.array(loop[:-1] if closed else loop)
        if len(pts) >= 3:
            loops.append({"points": pts, "closed": closed})
    return loops


# --------------------------------------------------------------------------- 2-D loop geometry
def to_plane(points3: np.ndarray, origin, u, w) -> np.ndarray:
    rel = points3 - np.asarray(origin, float)
    return np.column_stack([rel @ u, rel @ w])


def polygon_area(p: np.ndarray) -> float:
    x, y = p[:, 0], p[:, 1]
    return 0.5 * float(np.dot(x, np.roll(y, -1)) - np.dot(np.roll(x, -1), y))


def resample(p: np.ndarray, n: int, closed: bool = True) -> np.ndarray:
    """n points equally spaced by arc length along a polyline."""
    q = np.vstack([p, p[:1]]) if closed else p
    seg = np.linalg.norm(np.diff(q, axis=0), axis=1)
    s = np.concatenate([[0.0], np.cumsum(seg)])
    targets = np.linspace(0.0, s[-1], n, endpoint=not closed)
    return np.column_stack([np.interp(targets, s, q[:, 0]), np.interp(targets, s, q[:, 1])])


def _nearest_on_polygon(pts: np.ndarray, poly: np.ndarray):
    """Nearest point on a closed polygon for each query point (vectorized over segments)."""
    a, b = poly, np.roll(poly, -1, axis=0)
    ab = b - a
    L2 = np.maximum((ab ** 2).sum(1), 1e-300)
    t = np.clip(((pts[:, None, :] - a[None]) * ab[None]).sum(-1) / L2[None], 0.0, 1.0)
    proj = a[None] + t[..., None] * ab[None]
    dist = np.linalg.norm(pts[:, None, :] - proj, axis=-1)
    k = dist.argmin(axis=1)
    return proj[np.arange(len(pts)), k], dist[np.arange(len(pts)), k]


def wall_from_loops(loops2d: list, mode: str = "auto", n: int = 180):
    """Wall mid-line (counter-clockwise, closed) and local thickness from section loops (2-D).

    mode="solid":   the two largest nested loops are the outer and inner faces of a solid wall
    mode="surface": the largest loop is the mid-line itself (thickness comes from the laminate)
    mode="auto":    "solid" when there are two nested loops, else "surface"
    """
    loops = sorted(loops2d, key=lambda p: -abs(polygon_area(p)))
    if not loops:
        raise ValueError("The cutting plane does not intersect the part")
    auto_mode = mode == "auto"
    if auto_mode:
        mode = "solid" if len(loops) >= 2 and abs(polygon_area(loops[1])) > 0 else "surface"
    outer = loops[0] if polygon_area(loops[0]) > 0 else loops[0][::-1]
    if mode == "surface":
        mid = resample(outer, n)
        warn = ("Single loop treated as a closed thin-walled mid-line; solid open sections "
                "(e.g. C-channels or I-beams) are not valid for closed-cell torsion.") if auto_mode else None
        return {"mode": "surface", "midline": mid, "thickness": None, "outer": outer, "inner": None, "warning": warn}
    if len(loops) < 2:
        raise ValueError("A solid wall needs an outer and an inner face: this cut has one loop (try mode='surface')")
    inner = loops[1] if polygon_area(loops[1]) > 0 else loops[1][::-1]
    ro = resample(outer, n)
    near, gap = _nearest_on_polygon(ro, inner)
    mid = 0.5 * (ro + near)
    warn = f"Cut has {len(loops)} loops; only the 2 largest were used (single-cell approximation)." if len(loops) > 2 else None
    return {"mode": "solid", "midline": mid, "thickness": gap, "outer": outer, "inner": inner,
            "solid_area": polygon_area(outer) - polygon_area(inner), "warning": warn}


# --------------------------------------------------------------------------- thin-walled section
@dataclass
class ThinWallSection:
    """Closed single-cell thin-walled section: mid-line polygon (counter-clockwise) and uniform thickness t."""
    midline: np.ndarray
    t: float
    perimeter: float = 0.0
    centroid: np.ndarray = field(default_factory=lambda: np.zeros(2))
    area: float = 0.0                 # wall material area = perimeter * t
    enclosed: float = 0.0             # area inside the mid-line (Bredt)
    Iuu: float = 0.0                  # ∫u² dA about the centroid
    Iww: float = 0.0
    Iuw: float = 0.0
    J: float = 0.0                    # 4 A_enc² / ∮ ds/t

    def __post_init__(self):
        p = np.asarray(self.midline, float)
        if polygon_area(p) < 0:
            p = p[::-1]
        self.midline = p
        q = np.roll(p, -1, axis=0)
        L = np.linalg.norm(q - p, axis=1)
        self.perimeter = float(L.sum())
        self.area = self.perimeter * self.t
        mid = 0.5 * (p + q)
        self.centroid = (mid * L[:, None]).sum(0) / self.perimeter
        a, b = p - self.centroid, q - self.centroid
        # exact integrals of quadratic functions over straight segments
        self.Iuu = float(self.t * (L * (a[:, 0] ** 2 + a[:, 0] * b[:, 0] + b[:, 0] ** 2) / 3).sum())
        self.Iww = float(self.t * (L * (a[:, 1] ** 2 + a[:, 1] * b[:, 1] + b[:, 1] ** 2) / 3).sum())
        self.Iuw = float(self.t * (L * (2 * a[:, 0] * a[:, 1] + a[:, 0] * b[:, 1] + b[:, 0] * a[:, 1]
                                         + 2 * b[:, 0] * b[:, 1]) / 6).sum())
        self.enclosed = polygon_area(p)
        self.J = 4 * self.enclosed ** 2 * self.t / self.perimeter

    def points(self) -> np.ndarray:
        """Mid-line points relative to the centroid."""
        return self.midline - self.centroid


@dataclass
class SectionLoads:
    N: float = 0.0       # axial force, tension positive
    Bu: float = 0.0      # ∫σ u dA: puts +u in tension
    Bw: float = 0.0      # ∫σ w dA: puts +w in tension
    Vu: float = 0.0      # shear resultant along u
    Vw: float = 0.0      # shear resultant along w
    T: float = 0.0       # torque about the centroid (right-handed about +x)


def cantilever_loads(L: float, x: float, P: float = 0.0, T: float = 0.0, Fu: float = 0.0, Fw: float = 0.0) -> SectionLoads:
    """Internal loads at station x (0 = root) of a cantilever with tip forces Fu, Fw (components along u, w),
    axial tip force P (tension +) and tip torque T. A downward tip load is Fw < 0."""
    arm = L - x
    return SectionLoads(N=P, Bu=-Fu * arm, Bw=-Fw * arm, Vu=Fu, Vw=Fw, T=T)


def section_running_loads(sec: ThinWallSection, loads: SectionLoads):
    """Nx(s) and Nxy(s) at each mid-line point of a single-cell closed section with a uniform wall."""
    if sec.area <= 0 or abs(sec.enclosed) <= 1e-12 * sec.perimeter ** 2:
        raise ValueError("Section has zero enclosed area or zero wall area; cannot solve thin-walled running loads")
    p = sec.points()
    I = np.array([[sec.Iuu, sec.Iuw], [sec.Iuw, sec.Iww]])
    det = sec.Iuu * sec.Iww - sec.Iuw ** 2
    if abs(det) <= 1e-18 * (sec.Iuu * sec.Iww + 1e-30):
        raise ValueError("Section second moments of area are degenerate (collinear mid-line)")
    a, b = np.linalg.solve(I, [loads.Bu, loads.Bw])
    a1, b1 = np.linalg.solve(I, [loads.Vu, loads.Vw])
    sigma = loads.N / sec.area + a * p[:, 0] + b * p[:, 1]
    Nx = sigma * sec.t
    # open-section shear flow from the cut at point 0, exact for linear u, w along each segment
    q_ = np.roll(p, -1, axis=0)
    L = np.linalg.norm(q_ - p, axis=1)
    f_mid = a1 * 0.5 * (p[:, 0] + q_[:, 0]) + b1 * 0.5 * (p[:, 1] + q_[:, 1])
    qb_end = -sec.t * np.cumsum(f_mid * L)                             # q_b at the end of each segment
    qb = np.concatenate([[0.0], qb_end[:-1]])                          # q_b at each point (start of segment)
    # moment of the open-section shear flow about the centroid; along a segment q varies linearly
    cross = p[:, 0] * q_[:, 1] - p[:, 1] * q_[:, 0]                    # u dw − w du per segment (= 2 × triangle area)
    q_avg = 0.5 * (qb + qb_end)
    q0 = (loads.T - float((q_avg * cross).sum())) / (2 * sec.enclosed)
    Nxy = qb + q0
    s = np.concatenate([[0.0], np.cumsum(L)[:-1]])
    return s, Nx, Nxy


@dataclass
class SectionCheck:
    s: np.ndarray            # arc length of each mid-line point from point 0
    points: np.ndarray       # mid-line points relative to the centroid (u, w)
    Nx: np.ndarray
    Nxy: np.ndarray
    R: np.ndarray            # first-ply failure load factor at each point
    critical: int            # index of the smallest R
    mode: str
    plies: list


def check_section(lam, sec: ThinWallSection, loads: SectionLoads, settings=None, dT: float = 0.0, dC: float = 0.0,
                  every: int = 1) -> SectionCheck:
    """First-ply failure of the laminate wall at every mid-line point (or every `every`-th point)."""
    from .analysis import LoadCase, Settings, first_ply_failure
    st = settings or Settings()
    s, Nx, Nxy = section_running_loads(sec, loads)
    idx = np.arange(0, len(s), max(1, every))
    R = np.full(len(idx), np.inf)
    for j, i in enumerate(idx):
        if Nx[i] or Nxy[i]:
            R[j] = first_ply_failure(lam, LoadCase(N=(float(Nx[i]), 0.0, float(Nxy[i])), dT=dT, dC=dC), st.criterion,
                                     f12=st.f12, hashin_alpha=st.hashin_alpha)[0]
    k = int(np.argmin(R))
    i = idx[k]
    _, crit, _ = first_ply_failure(lam, LoadCase(N=(float(Nx[i]), 0.0, float(Nxy[i])), dT=dT, dC=dC), st.criterion,
                                   f12=st.f12, hashin_alpha=st.hashin_alpha)
    return SectionCheck(s[idx], sec.points()[idx], Nx[idx], Nxy[idx], R, k, crit[0].mode if crit else "",
                        sorted({p_.ply for p_ in crit}))


# --------------------------------------------------------------------------- one-call helpers
def sections_along(mesh: Mesh, stations=(0.0, 0.25, 0.5, 0.75, 1.0), mode: str = "auto", n: int = 180,
                   axis=None, origin=None, length=None, end_margin: float = 1e-3):
    """Cut the part at fractions of its length along the beam axis; returns one dict per station."""
    if axis is None:
        origin, axis, length = principal_axis(mesh)
    axis = np.asarray(axis, float) / np.linalg.norm(axis)
    u, w = section_basis(axis)
    out = []
    for f in stations:
        f_eff = min(max(f, end_margin), 1 - end_margin)                  # end faces are degenerate cuts
        o = np.asarray(origin, float) + f_eff * length * axis
        loops = slice_mesh(mesh, o, axis)
        loops2 = [to_plane(L_["points"], o, u, w) for L_ in loops if L_["closed"]]
        entry = {"fraction": f, "x": f_eff * length, "origin": o, "loops": loops2, "open_chains": sum(not L_["closed"] for L_ in loops)}
        if loops2:
            entry["wall"] = wall_from_loops(loops2, mode, n)
        out.append(entry)
    return {"axis": axis, "origin": origin, "length": length, "u": u, "w": w, "stations": out}
