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
console.log(`${checks} checks, ${fails} failures across ${ref.length} cases`);
process.exit(fails ? 1 : 0);
