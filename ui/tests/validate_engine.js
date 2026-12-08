// Cross-validate the browser engine (ui/src/engine.js) against Python reference results.
// Usage: python ui/tests/make_reference.py && node ui/tests/validate_engine.js
globalThis.LL_LIBRARY_DATA = require("../../layuplab/data/materials.json");
const LL = require("../src/engine.js");
const REF = require("./reference.json");
const ref = REF.cases;
let checks = 0, fails = 0;
function close(a, b, rtol, scale, what) {
  checks++;
  if (a === null || b === null || !isFinite(a) || !isFinite(b)) {
    const ok = (a === null || !isFinite(a)) && (b === null || !isFinite(b));
    if (!ok) { fails++; console.log("FAIL", what, a, b); }
    return;
  }
  const tol = rtol * Math.max(Math.abs(b), scale || 0, 1e-12);
  if (Math.abs(a - b) > tol) { fails++; console.log("FAIL", what, a, b); }
}
function same(a, b, what) { checks++; if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; console.log("FAIL", what, JSON.stringify(a), JSON.stringify(b)); } }
// library: same materials after unit conversion
for (const [k, m] of Object.entries(REF.library)) {
  const j = LL.LIBRARY[k];
  checks++; if (!j) { fails++; console.log("FAIL missing library material", k); continue; }
  for (const [f, v] of Object.entries(m)) {
    if (typeof v === "string") same(j[f], v, `lib ${k} ${f}`);
    else close(j[f] ?? null, v, 1e-12, 1e-15, `lib ${k} ${f}`);
  }
}
for (const c of ref) {
  const tag = `${c.layup} ${c.material}`;
  const mats = {}; for (const [t, key] of Object.entries(c.materials || {})) mats[t] = LL.LIBRARY[key];
  const lam = LL.fromNotation(c.layup, LL.LIBRARY[c.material], null, mats);
  const sA = Math.max(...c.A.flat().map(Math.abs)), sD = Math.max(...c.D.flat().map(Math.abs));
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    close(lam.A[i][j], c.A[i][j], 1e-10, sA, tag + ` A${i}${j}`);
    close(lam.B[i][j], c.B[i][j], 1e-10, sA * lam.h, tag + ` B${i}${j}`);
    close(lam.D[i][j], c.D[i][j], 1e-10, sD, tag + ` D${i}${j}`);
  }
  const ec = LL.engineeringConstants(lam);
  for (const k of Object.keys(c.constants)) close(ec[k], c.constants[k], 1e-9, k.startsWith("eta") || k.startsWith("nu") ? 1e-6 : 0, tag + " " + k);
  const th = LL.thermalExpansion(lam);
  for (const k of Object.keys(c.thermal)) close(th[k], c.thermal[k], 1e-8, 1e-12, tag + " " + k);
  const load = { N: c.N, M: c.M, dT: c.dT, dC: 0 };
  const r = LL.solve(lam, c.N, c.M, c.dT, 0);
  const sMax = Math.max(...c.stress_12.flat(2).map(Math.abs));
  r.plies.forEach((p, k) => p.stress_12.forEach((row, q) => row.forEach((v, i) => close(v, c.stress_12[k][q][i], 1e-9, sMax, `${tag} ply${k + 1} s${q}${i}`))));
  for (const cr of LL.CRITERIA) {
    const f = LL.firstPlyFailure(lam, load, cr, -0.5, 0);
    close(f.R, c.fpf[cr].R, 1e-7, 0, `${tag} FPF ${cr}`);
    same(f.critical.map(p => p.ply), c.fpf[cr].plies, `${tag} FPF plies ${cr}`);
    same(f.critical.length ? f.critical[0].mode : "", c.fpf[cr].mode, `${tag} FPF mode ${cr}`);
    f.plies.forEach((p, k) => close(p.R, c.fpf[cr].plyR[k], 1e-7, 0, `${tag} plyR ${cr} ${k + 1}`));
  }
  for (const cr of Object.keys(c.progressive)) {
    const pr = LL.progressiveFailure(lam, load, { criterion: cr });
    const pe = c.progressive[cr];
    close(pr.ultimate, pe.ultimate, 1e-7, 0, `${tag} ultimate ${cr}`);
    same(pr.events.length, pe.events.length, `${tag} #events ${cr}`);
    pr.events.forEach((e, i) => { const q = pe.events[i]; if (!q) return;
      close(e.R, q.R, 1e-7, 0, `${tag} ${cr} ev${i + 1} R`); same(e.plies, q.plies, `${tag} ${cr} ev${i + 1} plies`);
      same(e.mode, q.mode, `${tag} ${cr} ev${i + 1} mode`); same(e.trigger, q.trigger, `${tag} ${cr} ev${i + 1} trigger`); });
  }
  const ils = LL.interlaminarShear(lam, 10, -4, 8);
  const tmax = Math.max(...c.ils.txz.map(Math.abs), ...c.ils.tyz.map(Math.abs));
  ils.forEach((pt, i) => { close(pt.z, c.ils.z[i], 1e-12, lam.h, `${tag} ils z${i}`); close(pt.txz, c.ils.txz[i], 1e-8, tmax, `${tag} txz${i}`); close(pt.tyz, c.ils.tyz[i], 1e-8, tmax, `${tag} tyz${i}`); });
  const fe = LL.freeEdgeIndicator(lam, r, 1), feMax = Math.max(...c.free_edge.map(Math.abs), 1e-12);
  fe.forEach((x, i) => close(x.M, c.free_edge[i], 1e-8, feMax, `${tag} freeEdge ${i}`));
}
// ---- notation, shorthand, family
for (const n of REF.notation) {
  same(LL.parseLayup(n.code), n.angles, `parse ${n.code}`);
  same(LL.compactNotation(LL.parseLayup(n.code)), n.short, `shorthand ${n.code}`);
  const f = LL.laminateFamily(LL.parseLayup(n.code));
  close(f.p0, n.family["0"], 1e-12, 100, `family0 ${n.code}`); close(f.p45, n.family["45"], 1e-12, 100, `family45 ${n.code}`);
  close(f.p90, n.family["90"], 1e-12, 100, `family90 ${n.code}`); close(f.pOther, n.family.other, 1e-12, 100, `familyOther ${n.code}`);
}
for (const mc of REF.micro) {
  const r = LL.propertyEstimates(mc);
  for (const k of ["E1_rom", "nu12_rom", "E2_irom", "E2_ht", "G12_irom", "G12_ht"]) close(r[k], mc[k], 1e-12, 0, `micro ${k} Vf=${mc.Vf}`);
}
for (const o of REF.order) {
  const r = LL.stackingOrderSearch(LL.fromNotation(o.layup, LL.LIBRARY[o.material]), o.term, o.maximize);
  same(r.nOrders, o.n_orders, `order ${o.layup} ${o.term} count`); same(r.nTies, o.n_ties, `order ${o.layup} ${o.term} ties`);
  close(r.best[0].value, o.best, 1e-10, 0, `order ${o.layup} ${o.term} best`); close(r.worst.value, o.worst, 1e-10, 0, `order ${o.layup} ${o.term} worst`);
  close(r.current, o.current, 1e-10, 0, `order ${o.layup} ${o.term} current`); same(r.best[0].notation, o.best_notation, `order ${o.layup} ${o.term} notation`);
}
for (const L of REF.lightest) {
  const op = L.opts, opts = { minFamily: op.min_family || 0, maxPlies: op.max_plies || 16, angles: op.angles || [0, 45, 90] };
  const r = LL.lightestLayup(LL.LIBRARY[L.material], { N: L.N, M: L.M, dT: L.dT, dC: 0 }, { criterion: L.criterion }, opts);
  const tag = `lightest ${L.material} ${L.criterion} N=${L.N.map(x => x.toFixed(1))}`;
  same(r.nPlies, L.n_plies, `${tag} plies`); same(r.passing.map(c => c.notation), L.notation, `${tag} layups`);
  r.passing.forEach((c, i) => close(c.R, L.R[i], 1e-7, 0, `${tag} R${i}`));
  for (const [n, R] of Object.entries(L.best_by_count)) close(r.bestByCount[n] ? r.bestByCount[n].R : NaN, R, 1e-6, 0, `${tag} best@${n}`);
}

// ---- ply maps (plymap.py)
for (const P of REF.plymaps || []) {
  const tagged = {}; if (P.materials) for (const [k, v] of Object.entries(P.materials)) tagged[k] = LL.LIBRARY[v];
  const lam = LL.fromNotation(P.layup, LL.LIBRARY[P.material], null, tagged);
  const ext = {}; for (const [k, v] of Object.entries(P.extents)) ext[k] = Object.assign({ x0: 0, x1: null, th0: 0, th1: 360 }, v);
  const pm = LL.plyMapFrom(lam, { OD: P.geom[0], L: P.geom[1] }, ext);
  const ld = { T: P.loads[0], P: P.loads[1], V: P.loads[2] }, tag = `plymap ${P.name}`;
  for (const S of P.sections) {
    const s = LL.plyMapSection(pm, S.x);
    for (const f of ["h", "R", "k", "a66"]) s[f].forEach((v, j) => close(v, S[f][j], 1e-10, 0, `${tag} section x=${S.x.toFixed(1)} ${f}[${j}]`));
    s.qUnit.forEach((v, j) => close(v, S.q_unit[j], 1e-8, Math.max(...S.q_unit.map(Math.abs)), `${tag} section q[${j}]`));
    [0, 1].forEach(i => [0, 1].forEach(j => close(s.K[i][j], S.K[i][j], 1e-10, Math.abs(S.K[0][0]) * P.geom[0] ** (i + j), `${tag} K${i}${j}`)));   // K01 is round-off around 0 when the section is symmetric
    close(s.Am, S.Am, 1e-12, 0, `${tag} Am`);
  }
  const m = LL.plyMapStrength(pm, ld, { criterion: P.criterion }, P.dT, 0, P.nx);
  same(m.xs.length, P.xs.length, `${tag} stations`);
  m.xs.forEach((x, i) => { close(x, P.xs[i], 1e-12, P.geom[1], `${tag} x${i}`); m.R[i].forEach((r, j) => close(r, P.R[i][j], 1e-6, 0, `${tag} R[${i}][${j}]`)); });   // grid R uses the fast strength path, as tube stations do;
  close(m.critical.R, P.critical.R, 1e-9, 0, `${tag} critical R`); same(m.critical.mode, P.critical.mode, `${tag} critical mode`);
  same(m.critical.plies, P.critical.plies, `${tag} critical plies`); close(m.critical.x, P.critical.x, 1e-12, P.geom[1], `${tag} critical x`);
  same(m.critical.theta, P.critical.theta, `${tag} critical theta`);
  const sk = LL.plyMapStiffness(pm, ld);
  close(sk.tipDeflection, P.stiffness.tip_deflection, 1e-10, 0, `${tag} tip`); close(sk.tipDeflectionBending, P.stiffness.tip_deflection_bending, 1e-10, 0, `${tag} tip bending`);
  close(sk.tipTwistDeg, P.stiffness.tip_twist_deg, 1e-10, 0, `${tag} twist`); close(sk.stretch, P.stiffness.stretch, 1e-10, 1e-9, `${tag} stretch`);
  close(sk.EIRoot, P.stiffness.EI_root, 1e-10, 0, `${tag} EI`); close(sk.GJRoot, P.stiffness.GJ_root, 1e-10, 0, `${tag} GJ`);
  const bk = LL.plyMapBuckling(pm, ld);
  close(bk.loadFactor, P.buckling.load_factor, 1e-9, 0, `${tag} buckling`); close(bk.loadFactorBottom, P.buckling.load_factor_bottom, 1e-9, 0, `${tag} buckling bottom`);
  same(bk.plies, P.buckling.plies, `${tag} buckling plies`);
  close(bk.smeared, P.buckling.smeared, 1e-9, 0, `${tag} smeared buckling`); close(bk.smearedBottom, P.buckling.smeared_bottom, 1e-9, 0, `${tag} smeared bottom`);
  bk.smearedByStation.forEach((r, i) => { close(r.loadFactor, P.buckling.smeared_by_station[i][1], 1e-9, 0, `${tag} smeared ${i}`); close(r.h, P.buckling.smeared_by_station[i][3], 1e-12, 0, `${tag} smeared h ${i}`); });
  bk.byStation.forEach((r, i) => { close(r.x, P.buckling.by_station[i][0], 1e-12, P.geom[1], `${tag} bk x${i}`); close(r.loadFactor, P.buckling.by_station[i][1], 1e-9, 0, `${tag} bk ${i}`); same(r.plies, P.buckling.by_station[i][3], `${tag} bk plies ${i}`); });
  close(LL.plyMapWeight(pm), P.weight, 1e-12, 0, `${tag} weight`);
  LL.plyMapAreas(pm).forEach((a, i) => close(a, P.areas[i], 1e-12, 1, `${tag} area ${i + 1}`));
  const rg = LL.plyMapRegions(pm); same(rg.length, P.regions.length, `${tag} regions`);
  rg.forEach((r, i) => { const Q = P.regions.find(q => JSON.stringify(q.plies) === JSON.stringify(r.plies));
    if (!Q) { checks++; fails++; console.log("FAIL", tag, "region", r.plies); return; }
    close(r.h, Q.h, 1e-12, 0, `${tag} region h`); close(r.fraction, Q.fraction, 1e-12, 0, `${tag} region fraction`);
    same(r.theta, Q.theta, `${tag} region theta`); close(r.xRange[0], Q.x_range[0], 1e-12, 1, `${tag} region x0`); close(r.xRange[1], Q.x_range[1], 1e-12, 1, `${tag} region x1`); });
  LL.plyMapDropTable(pm).forEach((r, i) => { const Q = P.drop_table[i];
    same([r.ply, r.tag, r.full], [Q.ply, Q.tag, Q.full], `${tag} drop row ${i + 1}`); close(r.angle, Q.angle, 1e-12, 1, `${tag} drop angle`);
    for (const f of ["x0", "x1", "th0", "th1"]) close(r[f], Q[f], 1e-12, 1, `${tag} drop ${f} ${i + 1}`); });
}
// ---- tube
for (const T of REF.tube) {
  const tagged = {}; if (T.materials) for (const [k, v] of Object.entries(T.materials)) tagged[k] = LL.LIBRARY[v];
  const m = LL.LIBRARY[T.material], lam = LL.fromNotation(T.layup, m, m.t_ply, tagged);
  const geom = { OD: T.geom[0], L: T.geom[1] }, loads = { T: T.loads[0], P: T.loads[1], V: T.loads[2] };
  const r = LL.checkTube(lam, geom, loads, { criterion: T.criterion }, T.x, 36, T.dT, 0), tag = `tube ${T.layup} ${T.criterion}`;
  for (const k of ["radius", "EA", "EI", "GJ"]) close(r[k], T[k], 1e-12, 0, `${tag} ${k}`);
  close(r.tipDeflection, T.tip, 1e-12, 0, `${tag} tip`); close(r.tipTwistDeg, T.twist, 1e-12, 0, `${tag} twist`);
  const nmax = Math.max(...T.Nx.map(Math.abs), ...T.Nxy.map(Math.abs));
  r.stations.forEach((s, i) => { close(s.Nx, T.Nx[i], 1e-12, nmax, `${tag} Nx${i}`); close(s.Nxy, T.Nxy[i], 1e-12, nmax, `${tag} Nxy${i}`); close(s.R, T.R[i], 1e-6, 0, `${tag} R${i}`); });
  same(r.critical.theta, T.crit_theta, `${tag} critical theta`); close(r.critical.R, T.crit_R, 1e-7, 0, `${tag} critical R`); same(r.critical.mode, T.crit_mode, `${tag} critical mode`);
  // buckling and the rigid-clamp root edge (tube.py tube_buckling / clamp_edge)
  const camel = k => k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), BK = { T_cr: "Tcr", Nxy_cr: "NxyCr" };
  for (const [k, v] of Object.entries(T.buckling)) {
    const jk = BK[k] || camel(k), got = r.buckling[jk];
    if (["m", "n"].includes(k)) same(got, v, `${tag} buckling ${k}`); else close(got, v, 1e-9, 0, `${tag} buckling ${k}`);
  }
  for (const [k, v] of Object.entries(T.clamp)) {
    const jk = { w_inf: "wInf", eps_y: "epsY", Mx0: "Mx0", Qx0: "Qx0" }[k] || camel(k), got = r.clamp[jk];
    if (["ply", "theta"].includes(k)) same(got, v, `${tag} clamp ${k}`); else close(got, v, 1e-9, k === "z_max" ? T.radius : 0, `${tag} clamp ${k}`);
  }
}
{
  const IN = 25.4, LB = 4.4482216152605, m = LL.LIBRARY["AS4/3501-6 tape (AE project)"];
  const g0 = { OD: 8 * IN, L: 36 * IN }, l0 = { T: 275000 * LB * IN, P: 65000 * LB, V: 8000 * LB };
  const r = LL.lightestLayup(m, h => LL.tubeStationLoads(g0, l0, h, 0, 12), { criterion: "max_strain" }, { maxPlies: 40 });
  same(r.nPlies, REF.tube_lightest.n_plies, "tube lightest plies"); same(r.passing.map(c => c.notation), REF.tube_lightest.notation, "tube lightest layups");
  r.passing.forEach((c, i) => close(c.R, REF.tube_lightest.R[i], 1e-7, 0, `tube lightest R${i}`));
}
// ---- CAD import (ui/src/cad.js against layuplab/cad.py)
{
  const fs = require("fs"), path = require("path"), CAD = require("../src/cad.js");
  for (const C of REF.cad) {
    const tag = `cad ${C.file}`, mesh = CAD.readSTL(fs.readFileSync(path.join(__dirname, "_cad", C.file)));
    same(mesh.vertices.length, C.n_vertices, `${tag} vertices`); same(mesh.triangles.length, C.n_triangles, `${tag} triangles`);
    let { origin, axis, length } = CAD.principalAxis(mesh);
    if (C.root_at_end) { origin = origin.map((o, k) => o + length * axis[k]); axis = axis.map(x => -x); }
    for (let k = 0; k < 3; k++) { close(axis[k], C.axis[k], 1e-9, 1, `${tag} axis${k}`); close(origin[k], C.origin[k], 1e-9, C.length, `${tag} origin${k}`); }
    close(length, C.length, 1e-10, 0, `${tag} length`);
    const lam = LL.fromNotation(C.layup, LL.LIBRARY[C.material]);
    const res = CAD.sectionsAlong(mesh, [0, 0.3, 0.7, 1], C.mode, 180, { axis, origin, length });
    for (let k = 0; k < 3; k++) { close(res.u[k], C.u[k], 1e-9, 1, `${tag} u${k}`); close(res.w[k], C.w[k], 1e-9, 1, `${tag} w${k}`); }
    res.stations.forEach((st, i) => {
      const R = C.stations[i], t2 = `${tag} station ${i}`;
      close(st.x, R.x, 1e-12, 0, `${t2} x`); same(st.loops.length, R.n_loops, `${t2} loops`);
      same(st.loops.map(l => l.length).sort((a, b) => a - b), R.loop_sizes.slice().sort((a, b) => a - b), `${t2} loop sizes`);
      same(st.wall.mode, R.wall_mode, `${t2} wall mode`);
      st.wall.midline.forEach((q, j) => { close(q[0], R.midline[j][0], 1e-9, C.length, `${t2} mid u${j}`); close(q[1], R.midline[j][1], 1e-9, C.length, `${t2} mid w${j}`); });
      if (R.thickness) st.wall.thickness.forEach((t, j) => close(t, R.thickness[j], 1e-7, lam.h, `${t2} t${j}`)); else same(st.wall.thickness, null, `${t2} no thickness`);
      const sec = CAD.thinWallSection(st.wall.midline, lam.h);
      for (const k of ["perimeter", "enclosed", "area", "Iuu", "Iww", "J"]) close(sec[k], R[k], 1e-9, 0, `${t2} ${k}`);
      close(sec.Iuw, R.Iuw, 1e-9, Math.sqrt(R.Iuu * R.Iww), `${t2} Iuw`);
      close(sec.centroid[0], R.centroid[0], 1e-9, C.length, `${t2} cu`); close(sec.centroid[1], R.centroid[1], 1e-9, C.length, `${t2} cw`);
      const loads = CAD.cantileverLoads(length, st.x, C.tip.P, C.tip.T, C.tip.Fu, C.tip.Fw);
      const chk = CAD.checkSection(lam, sec, loads, { criterion: C.criterion }, C.dT, 0, 2);
      const nmax = Math.max(...R.Nx.map(Math.abs), ...R.Nxy.map(Math.abs));
      chk.Nx.forEach((v, j) => close(v, R.Nx[j], 1e-9, nmax, `${t2} Nx${j}`));
      chk.Nxy.forEach((v, j) => close(v, R.Nxy[j], 1e-9, nmax, `${t2} Nxy${j}`));
      chk.R.forEach((v, j) => close(v, R.R[j], 1e-6, 0, `${t2} R${j}`));
      same(chk.critical, R.critical, `${t2} critical`); same(chk.mode, R.mode, `${t2} mode`); same(chk.plies, R.plies, `${t2} plies`);
    });
  }
  // generated shapes and the STL writer round-trip
  const tube = CAD.tubeMesh(203.2, 4.75488, 914.4, 90), back = CAD.readSTL(CAD.writeSTL(tube));
  same(back.vertices.length, tube.vertices.length, "cad writeSTL round trip vertices"); same(back.triangles.length, tube.triangles.length, "cad writeSTL round trip triangles");
  const pa = CAD.principalAxis(back); close(pa.length, 914.4, 1e-6, 0, "cad demo tube length"); close(Math.abs(pa.axis[0]), 1, 1e-9, 0, "cad demo tube axis");
}
// ---- STEP through OpenCascade (occt-import-js), when it is installed (CI installs it)
async function stepChecks() {
  let occtMod = null; try { occtMod = require("occt-import-js"); } catch (e) { console.log("occt-import-js not installed: STEP checks skipped (npm install occt-import-js)"); return; }
  const fs = require("fs"), path = require("path"), CAD = require("../src/cad.js"), occt = await occtMod();
  const fx = f => fs.readFileSync(path.join(__dirname, "fixtures", f)), IN = 25.4, LB = 4.4482216152605;
  // true-cylinder tube in inches -> mm; section and first-ply R against the tube formulas
  const tube = await CAD.readCAD("tube_in.step", fx("tube_in.step"), { occt });
  same(tube.format, "STEP", "step format"); same(tube.unitsKnown, true, "step units known");
  const b = CAD.boundsOf(tube.vertices);
  [36 * IN, 8 * IN, 8 * IN].forEach((v, k) => close(b.size[k], v, 3e-4, 0, `step tube size ${k}`));
  const lam = LL.fromNotation("[(0/±45/90)_2/(0/±45)_2/0_4]s", LL.LIBRARY["AS4/3501-6 tape (AE project)"]);
  const part = CAD.checkPart(tube, lam, { P: 65000 * LB, T: 275000 * LB * IN, Fw: -8000 * LB }, { stations: [0, 0.5], settings: { criterion: "max_strain" } });
  const st0 = part.stations[0], Rm = 4 * IN - lam.h / 2;
  same(st0.wall.mode, "solid", "step tube wall mode"); close(st0.cadThickness.median, 0.1872 * IN, 2e-4, 0, "step tube wall");
  close(st0.section.Iww, Math.PI * Rm ** 3 * lam.h, 2e-3, 0, "step tube Iww");
  const ref = LL.checkTube(lam, { OD: 8 * IN, L: 36 * IN }, { T: 275000 * LB * IN, P: 65000 * LB, V: 8000 * LB }, { criterion: "max_strain" }, st0.x, 90);
  close(part.critical.R, ref.critical.R, 5e-3, 0, "step tube critical R vs tube formulas"); same(part.critical.station, 0, "step tube critical station");
  same(part.critical.mode, ref.critical.mode, "step tube mode");
  // planar box spar in mm: same sections as the equivalent STL-style prism
  const box = await CAD.readCAD("box_spar_mm.step", fx("box_spar_mm.step"), { occt });
  const bb = CAD.boundsOf(box.vertices); [1219.2, 152.4, 76.2].forEach((v, k) => close(bb.size[k], v, 1e-9, 0, `step box size ${k}`));
  const prism = CAD.prismMesh(CAD.rectLoop(152.4, 76.2, 1), CAD.rectLoop(152.4 - 9.5, 76.2 - 9.5, 1), 1219.2);
  const s1 = CAD.sectionsAlong(box, [0.5], "auto", 400).stations[0], s2 = CAD.sectionsAlong(prism, [0.5], "auto", 400).stations[0];
  const a1 = CAD.thinWallSection(s1.wall.midline, 4.75), a2 = CAD.thinWallSection(s2.wall.midline, 4.75);
  for (const k of ["perimeter", "enclosed", "Iuu", "Iww", "J"]) close(a1[k], a2[k], 2e-3, 0, `step box ${k}`);
}
// the fast (allocation-free) strength ratios must equal the reference implementations exactly
{
  const mats = Object.values(LL.LIBRARY).slice(0, 12);
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  const DIS = [new Set(), new Set(["MT"]), new Set(["MT", "MC", "S"]), new Set(["FT"]), new Set(["FT", "FC"])];
  for (const crit of LL.CRITERIA) for (let i = 0; i < 600; i++) {
    const m = mats[i % mats.length];
    const s0 = [rnd() * 0.3 * m.Xt, rnd() * 0.5 * m.Yt, rnd() * 0.3 * m.S], s1 = [rnd() * m.Xt, rnd() * m.Yt, rnd() * m.S];
    if (i % 7 === 0) s1[1] = 0; if (i % 11 === 0) { s0[2] = 0; s1[2] = 0; }
    const e0 = s0.map(v => v / m.E1), e1 = s1.map((v, k) => v / [m.E1, m.E2, m.G12][k]);
    const ratio = Math.max(Math.abs(s1[0]) / Math.min(m.Xt, m.Xc), Math.abs(s1[1]) / Math.min(m.Yt, m.Yc), Math.abs(s1[2]) / m.S);
    same(LL.fastStrengthRatio(crit, s0, s1, e0, e1, m, -0.5, 0, 1e4 / ratio), LL.fastStrengthRatioRef(crit, s0, s1, e0, e1, m, -0.5, 0, 1e4 / ratio), `fast ratio ${crit} ${i}`);
    const dis = DIS[i % DIS.length];
    same(LL.strengthRatioPoint(crit, s0, s1, e0, e1, m, dis, -0.5, 0), LL.strengthRatioPointRef(crit, s0, s1, e0, e1, m, dis, -0.5, 0), `grid ratio ${crit} ${i}`);
  }
}
stepChecks().catch(e => { fails++; console.log("FAIL step checks", e.message); }).finally(() => {
  console.log(`${checks} checks, ${fails} failures across ${ref.length} cases`);
  process.exit(fails ? 1 : 0);
});
