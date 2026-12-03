/* Crago's CLA: CAD import. A part exported from NX, SolidWorks, CATIA, Creo, Fusion or Onshape
   (STL here; STEP and IGES through OpenCascade, see loadOCCT) becomes a triangle mesh, which is cut
   into cross-sections along its long axis. Each section's wall mid-line feeds a thin-walled
   closed-section solver for the running loads Nx(s) and Nxy(s), and the wall laminate is checked
   for first-ply failure at every point around every section.

   Mirrors layuplab/cad.py function for function and is cross-validated against it
   (ui/tests/validate_engine.js). Conventions are those of cad.py: beam axis x, section axes (u, w)
   through the centroid with u × w = x, w as close to the CAD "up" axis as possible, s running
   counter-clockwise seen from +x, ply 1 on the outer surface. */
(function (root) {
  "use strict";
  const LL = root.LL || (typeof require !== "undefined" ? require("./engine.js") : null);

  // ------------------------------------------------------------------ small vector helpers
  const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm3 = a => Math.hypot(a[0], a[1], a[2]);
  const unit3 = a => { const n = norm3(a); return [a[0] / n, a[1] / n, a[2] / n]; };

  // ------------------------------------------------------------------ mesh input
  function boundsOf(vertices) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const v of vertices) for (let k = 0; k < 3; k++) { if (v[k] < lo[k]) lo[k] = v[k]; if (v[k] > hi[k]) hi[k] = v[k]; }
    return { min: lo, max: hi, size: hi.map((h, k) => h - lo[k]) };
  }
  // merge coincident points (STL repeats every vertex once per triangle); same rule as cad._weld
  function meshFromPoints(pts, name) {
    if (!pts.length || pts.length % 3) throw new Error("The file has no complete triangles");
    const b = boundsOf(pts), scale = Math.max(...b.size) || 1, tol = scale * 1e-9;
    const index = new Map(), sums = [], counts = [], inv = new Array(pts.length);
    pts.forEach((p, i) => {
      const key = Math.round(p[0] / tol) + "," + Math.round(p[1] / tol) + "," + Math.round(p[2] / tol);
      let k = index.get(key);
      if (k === undefined) { k = sums.length; index.set(key, k); sums.push([0, 0, 0]); counts.push(0); }
      const s = sums[k]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; counts[k]++; inv[i] = k;
    });
    const vertices = sums.map((s, k) => [s[0] / counts[k], s[1] / counts[k], s[2] / counts[k]]), triangles = [];
    for (let i = 0; i < inv.length; i += 3) {
      const a = inv[i], c = inv[i + 1], d = inv[i + 2];
      if (a !== c && c !== d && a !== d) triangles.push([a, c, d]);
    }
    return { vertices, triangles, name: name || "" };
  }
  function readSTL(data, name) {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let pts = null, solid = "";
    if (bytes.length >= 84) {
      const n = dv.getUint32(80, true);
      if (84 + 50 * n === bytes.length) {                               // binary STL
        pts = new Array(3 * n);
        for (let t = 0; t < n; t++) for (let v = 0; v < 3; v++) {
          const o = 84 + 50 * t + 12 + 12 * v;
          pts[3 * t + v] = [dv.getFloat32(o, true), dv.getFloat32(o + 4, true), dv.getFloat32(o + 8, true)];
        }
        let h = ""; for (let i = 0; i < 80 && bytes[i]; i++) h += String.fromCharCode(bytes[i]);
        solid = h.trim();
      }
    }
    if (pts === null) {                                                 // ASCII STL
      let text = ""; for (let i = 0; i < bytes.length; i += 65536) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 65536));
      if (text.indexOf("facet") < 0) throw new Error("Not an STL file (no facets found)");
      pts = [];
      const re = /^\s*vertex\s+(\S+)\s+(\S+)\s+(\S+)/gm; let m;
      while ((m = re.exec(text))) pts.push([+m[1], +m[2], +m[3]]);
      const first = text.trimStart().split(/\r?\n/, 1)[0];
      solid = first.startsWith("solid") ? first.slice(5).trim() : "";
    }
    if (pts.some(p => !p.every(Number.isFinite))) throw new Error("The STL file has unreadable coordinates");
    return meshFromPoints(pts, solid || name);
  }
  function writeSTL(mesh, name = "crago-cla") {
    const m = mesh.triangles.length, buf = new ArrayBuffer(84 + 50 * m), dv = new DataView(buf), u8 = new Uint8Array(buf);
    for (let i = 0; i < Math.min(80, name.length); i++) u8[i] = name.charCodeAt(i) & 127;
    dv.setUint32(80, m, true);
    mesh.triangles.forEach((t, k) => {
      const [a, b, c] = t.map(i => mesh.vertices[i]), n = cross3(sub3(b, a), sub3(c, a)), ln = norm3(n) || 1, o = 84 + 50 * k;
      [n[0] / ln, n[1] / ln, n[2] / ln, ...a, ...b, ...c].forEach((x, j) => dv.setFloat32(o + 4 * j, x, true));
    });
    return u8;
  }
  function scaleMesh(mesh, f) { return { vertices: mesh.vertices.map(v => [v[0] * f, v[1] * f, v[2] * f]), triangles: mesh.triangles, name: mesh.name }; }

  // ------------------------------------------------------------------ shapes (demo parts and tests)
  // closed prismatic wall along +x from 2-D outer and inner loops (counter-clockwise, same point count)
  function prismMesh(outer, inner, L) {
    const n = outer.length, V = [], T = [];
    for (const [P, x] of [[outer, 0], [outer, L], [inner, 0], [inner, L]]) for (const p of P) V.push([x, p[0], p[1]]);
    const o0 = 0, o1 = n, i0 = 2 * n, i1 = 3 * n;
    for (let k = 0; k < n; k++) {
      const k2 = (k + 1) % n;
      T.push([o0 + k, o0 + k2, o1 + k2], [o0 + k, o1 + k2, o1 + k], [i0 + k, i1 + k2, i0 + k2], [i0 + k, i1 + k, i1 + k2],
             [o0 + k, i0 + k2, o0 + k2], [o0 + k, i0 + k, i0 + k2], [o1 + k, o1 + k2, i1 + k2], [o1 + k, i1 + k2, i1 + k]);
    }
    return { vertices: V, triangles: T, name: "" };
  }
  function circleLoop(R, n) { const out = []; for (let k = 0; k < n; k++) { const a = 2 * Math.PI * k / n; out.push([R * Math.cos(a), R * Math.sin(a)]); } return out; }
  function rectLoop(b, d, perSide = 40) {
    const c = [[b / 2, -d / 2], [b / 2, d / 2], [-b / 2, d / 2], [-b / 2, -d / 2]], out = [];
    for (let i = 0; i < 4; i++) { const p = c[i], q = c[(i + 1) % 4]; for (let k = 0; k < perSide; k++) { const t = k / perSide; out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]); } }
    return out;
  }
  function tubeMesh(OD, wall, L, n = 360) { return Object.assign(prismMesh(circleLoop(OD / 2, n), circleLoop(OD / 2 - wall, n), L), { name: "demo tube" }); }
  function boxMesh(b, d, wall, L, perSide = 40) { return Object.assign(prismMesh(rectLoop(b, d, perSide), rectLoop(b - 2 * wall, d - 2 * wall, perSide), L), { name: "demo box spar" }); }

  // ------------------------------------------------------------------ axis and slicing
  // symmetric 3x3 eigen-decomposition (Jacobi): eigenvalues and column eigenvectors
  function eigSym3(A) {
    const a = A.map(r => r.slice()), V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    for (let sweep = 0; sweep < 60; sweep++) {
      const off = Math.abs(a[0][1]) + Math.abs(a[0][2]) + Math.abs(a[1][2]);
      if (off <= 1e-300 || off < 1e-15 * (Math.abs(a[0][0]) + Math.abs(a[1][1]) + Math.abs(a[2][2]))) break;
      for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
        if (a[p][q] === 0) continue;
        const th = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
        const c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < 3; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq; }
        for (let k = 0; k < 3; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk; }
        for (let k = 0; k < 3; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq; }
      }
    }
    return { values: [a[0][0], a[1][1], a[2][2]], vectors: V };
  }
  // beam axis = direction of largest spread of the vertices (PCA); returns origin (axis start), unit axis, length
  function principalAxis(mesh) {
    const v = mesh.vertices, n = v.length, c = [0, 0, 0];
    for (const p of v) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; }
    c[0] /= n; c[1] /= n; c[2] /= n;
    const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (const p of v) { const d = sub3(p, c); for (let i = 0; i < 3; i++) for (let j = i; j < 3; j++) C[i][j] += d[i] * d[j]; }
    C[1][0] = C[0][1]; C[2][0] = C[0][2]; C[2][1] = C[1][2];
    const e = eigSym3(C), k = e.values.indexOf(Math.max(...e.values));
    let ax = unit3([e.vectors[0][k], e.vectors[1][k], e.vectors[2][k]]);
    const big = ax.map(Math.abs).indexOf(Math.max(...ax.map(Math.abs)));
    if (ax[big] < 0) ax = ax.map(x => -x);                              // point along +x/+y/+z of the CAD frame
    let lo = Infinity, hi = -Infinity;
    for (const p of v) { const s = dot3(sub3(p, c), ax); if (s < lo) lo = s; if (s > hi) hi = s; }
    return { origin: [c[0] + lo * ax[0], c[1] + lo * ax[1], c[2] + lo * ax[2]], axis: ax, length: hi - lo };
  }
  // the same frame for a chosen axis (e.g. CAD X, Y or Z): origin at the part's start along that axis
  function axisFrame(mesh, axis) {
    const ax = unit3(axis), v = mesh.vertices, c = [0, 0, 0];
    for (const p of v) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; }
    c[0] /= v.length; c[1] /= v.length; c[2] /= v.length;
    let lo = Infinity, hi = -Infinity;
    for (const p of v) { const s = dot3(sub3(p, c), ax); if (s < lo) lo = s; if (s > hi) hi = s; }
    return { origin: [c[0] + lo * ax[0], c[1] + lo * ax[1], c[2] + lo * ax[2]], axis: ax, length: hi - lo };
  }
  // right-handed section axes (u, w) with u × w = axis; w as close to `up` (CAD +z, or +y) as possible
  function sectionBasis(axis, up) {
    axis = unit3(axis);
    if (!up) up = Math.abs(axis[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0];
    const d = dot3(up, axis), w = unit3([up[0] - d * axis[0], up[1] - d * axis[1], up[2] - d * axis[2]]);
    return { u: cross3(w, axis), w };
  }
  // closed loops (arrays of 3-D points) where the plane through `origin` with `normal` cuts the mesh
  function sliceMesh(mesh, origin, normal) {
    normal = unit3(normal);
    const v = mesh.vertices, b = boundsOf(v), scale = Math.max(...b.size) || 1, eps = 1e-9 * scale;
    const d = v.map(p => { const x = dot3(sub3(p, origin), normal); return Math.abs(x) < eps ? eps : x; });
    const segs = [];
    for (const ids of mesh.triangles) {
      const ds = [d[ids[0]], d[ids[1]], d[ids[2]]];
      if (!(Math.min(...ds) < 0 && Math.max(...ds) > 0)) continue;
      const pts = [], keys = [];
      for (const [a, c] of [[0, 1], [1, 2], [2, 0]]) {
        if ((ds[a] < 0) !== (ds[c] < 0)) {
          const s = ds[a] / (ds[a] - ds[c]), A = v[ids[a]], B = v[ids[c]];
          pts.push([A[0] + s * (B[0] - A[0]), A[1] + s * (B[1] - A[1]), A[2] + s * (B[2] - A[2])]);
          keys.push(Math.min(ids[a], ids[c]) + "," + Math.max(ids[a], ids[c]));   // edge id: exact chaining
        }
      }
      if (pts.length === 2) segs.push([keys[0], keys[1], pts[0], pts[1]]);
    }
    const byEdge = new Map();
    segs.forEach((sg, i) => { for (const k of [sg[0], sg[1]]) { if (!byEdge.has(k)) byEdge.set(k, []); byEdge.get(k).push(i); } });
    const used = new Uint8Array(segs.length), loops = [];
    for (let start = 0; start < segs.length; start++) {
      if (used[start]) continue;
      used[start] = 1;
      const [k0, k1, p0, p1] = segs[start], loop = [p0, p1];
      let endKey = k1;
      while (endKey !== k0) {
        const nxt = (byEdge.get(endKey) || []).filter(j => !used[j]);
        if (!nxt.length) break;                                         // open chain (mesh not watertight)
        const j = nxt[0]; used[j] = 1;
        const [a, c, pa, pb] = segs[j];
        if (a === endKey) { loop.push(pb); endKey = c; } else { loop.push(pa); endKey = a; }
      }
      const closed = endKey === k0, pts = closed ? loop.slice(0, -1) : loop;
      if (pts.length >= 3) loops.push({ points: pts, closed });
    }
    return loops;
  }

  // ------------------------------------------------------------------ 2-D loop geometry
  function toPlane(points3, origin, u, w) { return points3.map(p => { const r = sub3(p, origin); return [dot3(r, u), dot3(r, w)]; }); }
  function polygonArea(p) {
    let s1 = 0, s2 = 0; const n = p.length;
    for (let i = 0; i < n; i++) { const q = p[(i + 1) % n]; s1 += p[i][0] * q[1]; s2 += q[0] * p[i][1]; }
    return 0.5 * (s1 - s2);
  }
  function interp(x, xp, fp) {                                           // numpy.interp for increasing xp
    if (x <= xp[0]) return fp[0];
    const n = xp.length; if (x >= xp[n - 1]) return fp[n - 1];
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xp[m] <= x) lo = m; else hi = m; }
    const dx = xp[hi] - xp[lo]; return dx > 0 ? fp[lo] + (x - xp[lo]) * (fp[hi] - fp[lo]) / dx : fp[lo];
  }
  // n points equally spaced by arc length along a polyline
  function resample(p, n, closed = true) {
    const q = closed ? p.concat([p[0]]) : p, s = [0];
    for (let i = 1; i < q.length; i++) s.push(s[i - 1] + Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]));
    const xs = q.map(r => r[0]), ys = q.map(r => r[1]), total = s[s.length - 1], out = [];
    const step = closed ? total / n : total / (n - 1);
    for (let k = 0; k < n; k++) { const t = k * step; out.push([interp(t, s, xs), interp(t, s, ys)]); }
    return out;
  }
  function nearestOnPolygon(pts, poly) {
    const n = poly.length, near = [], dist = [];
    for (const P of pts) {
      let best = Infinity, bp = null;
      for (let i = 0; i < n; i++) {
        const a = poly[i], b = poly[(i + 1) % n], ab = [b[0] - a[0], b[1] - a[1]], L2 = Math.max(ab[0] * ab[0] + ab[1] * ab[1], 1e-300);
        const t = Math.min(1, Math.max(0, ((P[0] - a[0]) * ab[0] + (P[1] - a[1]) * ab[1]) / L2));
        const q = [a[0] + t * ab[0], a[1] + t * ab[1]], dd = Math.hypot(P[0] - q[0], P[1] - q[1]);
        if (dd < best) { best = dd; bp = q; }
      }
      near.push(bp); dist.push(best);
    }
    return { near, dist };
  }
  /* Wall mid-line (counter-clockwise, closed) and local thickness from the section's loops (2-D).
     solid: the two largest loops are the outer and inner faces of a solid wall; surface: the largest
     loop is the mid-line itself (the laminate gives the thickness); auto: solid when there are two. */
  function wallFromLoops(loops2d, mode = "auto", n = 180) {
    const loops = loops2d.slice().sort((a, b) => Math.abs(polygonArea(b)) - Math.abs(polygonArea(a)));
    if (!loops.length) throw new Error("The cutting plane does not intersect the part");
    const autoMode = mode === "auto";
    if (autoMode) mode = loops.length >= 2 && Math.abs(polygonArea(loops[1])) > 0 ? "solid" : "surface";
    const ccw = p => (polygonArea(p) > 0 ? p : p.slice().reverse());
    const outer = ccw(loops[0]);
    if (mode === "surface") {
      const warning = autoMode ? "Single loop treated as a closed thin-walled mid-line; solid open sections (e.g. C-channels or I-beams) are not valid for closed-cell torsion." : null;
      return { mode, midline: resample(outer, n), thickness: null, outer, inner: null, warning };
    }
    if (loops.length < 2) throw new Error("A solid wall needs an outer and an inner face: this cut has one loop (try the surface mode)");
    const inner = ccw(loops[1]), ro = resample(outer, n), nr = nearestOnPolygon(ro, inner);
    const warning = loops.length > 2 ? `Cut has ${loops.length} loops; only the 2 largest were used (single-cell approximation).` : null;
    return { mode, midline: ro.map((p, i) => [0.5 * (p[0] + nr.near[i][0]), 0.5 * (p[1] + nr.near[i][1])]), thickness: nr.dist,
             outer, inner, solidArea: polygonArea(outer) - polygonArea(inner), warning };
  }

  // ------------------------------------------------------------------ thin-walled section
  // closed single-cell section: mid-line polygon and uniform wall t (exact integrals over straight segments)
  function thinWallSection(midline, t) {
    let p = midline.map(q => [q[0], q[1]]);
    if (polygonArea(p) < 0) p = p.reverse();
    const n = p.length, L = [];
    let per = 0, cu = 0, cw = 0;
    for (let i = 0; i < n; i++) { const q = p[(i + 1) % n], l = Math.hypot(q[0] - p[i][0], q[1] - p[i][1]); L.push(l); per += l; cu += 0.5 * (p[i][0] + q[0]) * l; cw += 0.5 * (p[i][1] + q[1]) * l; }
    const centroid = [cu / per, cw / per];
    let Iuu = 0, Iww = 0, Iuw = 0;
    for (let i = 0; i < n; i++) {
      const a = [p[i][0] - centroid[0], p[i][1] - centroid[1]], q = p[(i + 1) % n], b = [q[0] - centroid[0], q[1] - centroid[1]];
      Iuu += L[i] * (a[0] * a[0] + a[0] * b[0] + b[0] * b[0]) / 3;
      Iww += L[i] * (a[1] * a[1] + a[1] * b[1] + b[1] * b[1]) / 3;
      Iuw += L[i] * (2 * a[0] * a[1] + a[0] * b[1] + b[0] * a[1] + 2 * b[0] * b[1]) / 6;
    }
    const enclosed = polygonArea(p);
    return { midline: p, t, perimeter: per, area: per * t, centroid, Iuu: t * Iuu, Iww: t * Iww, Iuw: t * Iuw, enclosed, J: 4 * enclosed * enclosed * t / per,
             points: p.map(q => [q[0] - centroid[0], q[1] - centroid[1]]) };
  }
  // internal loads at station x (0 = root) of a cantilever with tip forces along u and w, axial P and torque T
  function cantileverLoads(L, x, P = 0, T = 0, Fu = 0, Fw = 0) {
    const arm = L - x; return { N: P, Bu: -Fu * arm, Bw: -Fw * arm, Vu: Fu, Vw: Fw, T };
  }
  // Nx(s) and Nxy(s) at each mid-line point of a single-cell closed section with a uniform wall
  function sectionRunningLoads(sec, loads) {
    if (!(sec.area > 0) || Math.abs(sec.enclosed) <= 1e-12 * sec.perimeter * sec.perimeter) throw new Error("Section has zero enclosed area or zero wall area; cannot solve thin-walled running loads");
    const p = sec.points, n = p.length, det = sec.Iuu * sec.Iww - sec.Iuw * sec.Iuw;
    if (Math.abs(det) <= 1e-18 * (sec.Iuu * sec.Iww + 1e-30)) throw new Error("Section second moments of area are degenerate (collinear mid-line)");
    const solve2 = (x, y) => [(sec.Iww * x - sec.Iuw * y) / det, (sec.Iuu * y - sec.Iuw * x) / det];
    const [a, b] = solve2(loads.Bu || 0, loads.Bw || 0), [a1, b1] = solve2(loads.Vu || 0, loads.Vw || 0);
    const Nx = p.map(q => ((loads.N || 0) / sec.area + a * q[0] + b * q[1]) * sec.t);
    const qb = [0], qbEnd = [], s = [0];
    let acc = 0, mom = 0;
    for (let i = 0; i < n; i++) {
      const q = p[(i + 1) % n], L = Math.hypot(q[0] - p[i][0], q[1] - p[i][1]);
      acc += (a1 * 0.5 * (p[i][0] + q[0]) + b1 * 0.5 * (p[i][1] + q[1])) * L;
      qbEnd.push(-sec.t * acc);
      if (i < n - 1) { qb.push(qbEnd[i]); s.push(s[i] + L); }
      mom += 0.5 * (qb[i] + qbEnd[i]) * (p[i][0] * q[1] - p[i][1] * q[0]);
    }
    const q0 = ((loads.T || 0) - mom) / (2 * sec.enclosed);
    return { s, Nx, Nxy: qb.map(v => v + q0), q0 };
  }
  /* first-ply failure of the laminate wall at every `every`-th mid-line point; the exact fast screen
     (LL.fastFirstPlyFailure) runs at each point, and the critical point is confirmed with the standard solver */
  function checkSection(lam, sec, loads, settings, dT = 0, dC = 0, every = 1) {
    const st = Object.assign({}, LL.DEFAULT_SETTINGS, settings || {}), rl = sectionRunningLoads(sec, loads), idx = [];
    for (let i = 0; i < rl.s.length; i += Math.max(1, every)) idx.push(i);
    const R = idx.map(i => (rl.Nx[i] || rl.Nxy[i]) ? LL.fastFirstPlyFailure(lam, { N: [rl.Nx[i], 0, rl.Nxy[i]], M: [0, 0, 0], dT, dC }, st.criterion, st.f12, st.hashin_alpha) : Infinity);
    let k = 0; R.forEach((r, j) => { if (r < R[k]) k = j; });
    const i = idx[k], f = LL.firstPlyFailure(lam, { N: [rl.Nx[i], 0, rl.Nxy[i]], M: [0, 0, 0], dT, dC }, st.criterion, st.f12, st.hashin_alpha);
    R[k] = f.R;
    return { s: idx.map(j => rl.s[j]), points: idx.map(j => sec.points[j]), Nx: idx.map(j => rl.Nx[j]), Nxy: idx.map(j => rl.Nxy[j]), R, critical: k,
             mode: f.critical.length ? f.critical[0].mode : "", plies: [...new Set(f.critical.map(c => c.ply))].sort((x, y) => x - y) };
  }

  // ------------------------------------------------------------------ one-call helpers
  // cut the part at fractions of its length along the beam axis; one entry per station
  function sectionsAlong(mesh, stations = [0, 0.25, 0.5, 0.75, 1], mode = "auto", n = 180, opts = {}) {
    let { axis, origin, length } = opts;
    const endMargin = opts.endMargin ?? 1e-3;
    if (!axis) ({ origin, axis, length } = principalAxis(mesh));
    axis = unit3(axis);
    if (opts.rootAtEnd) { origin = [origin[0] + length * axis[0], origin[1] + length * axis[1], origin[2] + length * axis[2]]; axis = axis.map(x => -x); }
    const { u, w } = sectionBasis(axis, opts.up), out = [];
    for (const f of stations) {
      const fe = Math.min(Math.max(f, endMargin), 1 - endMargin), o = [0, 1, 2].map(k => origin[k] + fe * length * axis[k]);
      const loops = sliceMesh(mesh, o, axis), loops2 = loops.filter(l => l.closed).map(l => toPlane(l.points, o, u, w));
      const entry = { fraction: f, x: fe * length, origin: o, loops: loops2, openChains: loops.filter(l => !l.closed).length };
      if (loops2.length) { try { entry.wall = wallFromLoops(loops2, mode, n); } catch (e) { entry.error = e.message; } }
      out.push(entry);
    }
    return { axis, origin, length, u, w, stations: out };
  }
  /* Whole-part check in internal units (mm, N, N·mm): the wall laminate at every station, with the part
     treated as a cantilever rooted at the axis start and tip loads P (axial, tension +), T (torque about +x),
     Fu and Fw (along the section axes; a downward load is Fw < 0). Geometry lengths must already be in mm. */
  function checkPart(mesh, lam, tip, opts = {}) {
    // opts.sections: a sectionsAlong result to reuse (cutting is the slow part for a large mesh)
    const res = Object.assign({}, opts.sections || sectionsAlong(mesh, opts.stations || [0, 0.25, 0.5, 0.75, 1], opts.mode || "auto", opts.n || 180, opts));
    const every = opts.every || 2, out = [];
    for (const stn of res.stations) {
      const e = Object.assign({}, stn);
      if (stn.wall) {
        const t = lam.h, sec = thinWallSection(stn.wall.midline, t);
        e.section = sec;
        if (stn.wall.thickness) { const th = stn.wall.thickness.slice().sort((a, b) => a - b); e.cadThickness = { median: th[th.length >> 1], min: th[0], max: th[th.length - 1] }; }
        e.loads = cantileverLoads(res.length, stn.x, tip.P || 0, tip.T || 0, tip.Fu || 0, tip.Fw || 0);
        if (tip.P || tip.T || tip.Fu || tip.Fw || opts.dT || opts.dC) e.check = checkSection(lam, sec, e.loads, opts.settings, opts.dT || 0, opts.dC || 0, every);
      }
      out.push(e);
    }
    let crit = null;
    out.forEach((e, i) => { if (e.check && (!crit || e.check.R[e.check.critical] < crit.R)) crit = { station: i, R: e.check.R[e.check.critical], mode: e.check.mode, plies: e.check.plies }; });
    return Object.assign(res, { stations: out, critical: crit });
  }

  /* STEP / IGES / BREP through OpenCascade (occt-import-js, LGPL-2.1, ~8 MB of WebAssembly). It is not
     bundled into the single-file app: the first STEP or IGES file loads it from the jsDelivr CDN, which
     needs an internet connection. The result is the same triangle mesh an STL gives. */
  const OCCT_VERSION = "0.0.23", OCCT_CDN = `https://cdn.jsdelivr.net/npm/occt-import-js@${OCCT_VERSION}/dist/`;
  let occtPromise = null;
  // the desktop app ships OpenCascade with it (ui/build.py --dist sets CLA_OCCT_BASE), so it works offline there
  function loadOCCT(base = root.CLA_OCCT_BASE || OCCT_CDN) {
    if (occtPromise) return occtPromise;
    occtPromise = new Promise((resolve, reject) => {
      if (typeof document === "undefined") { reject(new Error("STEP import in the browser only (use the Python CLI with node for files on disk)")); return; }
      const s = document.createElement("script");
      s.src = base + "occt-import-js.js"; s.async = true;
      s.onload = () => { if (typeof root.occtimportjs !== "function") { reject(new Error("OpenCascade did not load")); return; }
        root.occtimportjs({ locateFile: f => base + f }).then(resolve, reject); };
      s.onerror = () => reject(new Error(base === OCCT_CDN ? "Could not load OpenCascade from the CDN: STEP and IGES import need an internet connection the first time" : "Could not load OpenCascade from " + base));
      document.head.appendChild(s);
    }).catch(e => { occtPromise = null; throw e; });
    return occtPromise;
  }
  function cadFormat(name) {
    const ext = (name.split(".").pop() || "").toLowerCase();
    return ext === "stl" ? "stl" : ["step", "stp"].includes(ext) ? "step" : ["iges", "igs"].includes(ext) ? "iges" : ["brep", "brp"].includes(ext) ? "brep" : null;
  }
  // tessellated OpenCascade result (occt-import-js "meshes") -> one triangle mesh in millimetres
  function meshFromOCCT(result, name) {
    if (!result || !result.success) throw new Error("OpenCascade could not read the file");
    const pts = [];
    for (const m of result.meshes) {
      const P = m.attributes.position.array, I = m.index ? m.index.array : null, nt = I ? I.length : P.length / 3;
      for (let k = 0; k < nt; k++) { const i = I ? I[k] : k; pts.push([P[3 * i], P[3 * i + 1], P[3 * i + 2]]); }
    }
    if (!pts.length) throw new Error("The file has no solid or surface geometry");
    return meshFromPoints(pts, name);
  }
  async function readCAD(name, data, opts = {}) {
    const fmt = cadFormat(name);
    if (!fmt) throw new Error("Unsupported file type: use STL, STEP (.step/.stp), IGES (.iges/.igs) or BREP");
    if (fmt === "stl") return Object.assign(readSTL(data, name), { format: "STL", unitsKnown: false });
    const occt = await (opts.occt ? Promise.resolve(opts.occt) : loadOCCT(opts.base));
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    // STEP and IGES carry units: OpenCascade converts them to millimetres
    const params = { linearUnit: "millimeter", linearDeflectionType: "bounding_box_ratio", linearDeflection: opts.deflection || 0.0002, angularDeflection: opts.angle || 0.05 };
    const r = fmt === "step" ? occt.ReadStepFile(bytes, params) : fmt === "iges" ? occt.ReadIgesFile(bytes, params) : occt.ReadBrepFile(bytes, params);
    return Object.assign(meshFromOCCT(r, name), { format: fmt.toUpperCase(), unitsKnown: fmt !== "brep" });
  }

  const LLCAD = { readSTL, writeSTL, meshFromPoints, scaleMesh, boundsOf, prismMesh, circleLoop, rectLoop, tubeMesh, boxMesh, eigSym3, principalAxis, axisFrame,
    sectionBasis, sliceMesh, toPlane, polygonArea, resample, nearestOnPolygon, wallFromLoops, thinWallSection, cantileverLoads,
    sectionRunningLoads, checkSection, sectionsAlong, checkPart, loadOCCT, cadFormat, meshFromOCCT, readCAD, OCCT_VERSION };
  if (typeof module !== "undefined" && module.exports) module.exports = LLCAD; else root.LLCAD = LLCAD;
})(typeof window !== "undefined" ? window : globalThis);
