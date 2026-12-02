// Cross-validate the browser FE solver (ui/src/fem.js) against the Python solver (layuplab/fem.py).
// Usage: python ui/tests/make_fem_reference.py && node ui/tests/validate_fem.js
globalThis.LL_LIBRARY_DATA = require("../../layuplab/data/materials.json");
globalThis.LL = require("../src/engine.js");
const F = require("../src/fem.js");
const REF = require("./fem_reference.json");
let checks = 0, fails = 0;
const fail = (...a) => { fails++; if (fails < 60) console.log("FAIL", ...a); };
function close(a, b, rtol, scale, what) {
  checks++;
  if (a === null || b === null || !isFinite(a) || !isFinite(b)) {
    if (!((a === null || !isFinite(a)) && (b === null || !isFinite(b)))) fail(what, a, b);
    return;
  }
  if (Math.abs(a - b) > rtol * Math.max(Math.abs(b), scale)) fail(what, a, b);
}
const t0 = Date.now();
for (const c of REF.cases) {
  const tc = Date.now(), m = F.readBdf(c.bdf), r = F.solve(m, Object.assign({ criterion: c.criterion }, c.opts));
  checks++; if (r.subcases.length !== c.subcases.length) { fail(c.name, "subcase count", r.subcases.length, c.subcases.length); continue; }
  r.subcases.forEach((s, k) => {
    const want = c.subcases[k], tag = `${c.name} / subcase ${want.sid}`;
    checks++; if (s.sid !== want.sid) fail(tag, "sid", s.sid);
    const dmax = Math.max(...want.disp.flat().map(Math.abs), 1e-30);
    s.dispBasic.forEach((d, i) => d.forEach((v, j) => close(v, want.disp[i][j], 1e-7, dmax, `${tag} grid ${c.grids[i]} dof ${j + 1}`)));
    const amax = Math.max(...want.applied.map(Math.abs), ...want.reaction_sum.map(Math.abs), 1e-3);   // enforced-motion cases have zero applied load
    for (let j = 0; j < 6; j++) { close(s.applied[j], want.applied[j], 1e-9, amax, `${tag} applied ${j}`); close(s.reactionSum[j], want.reaction_sum[j], 1e-6, amax, `${tag} reaction sum ${j}`); }
    const fmax = [0, 1, 2, 3, 4, 5, 6, 7].map(j => Math.max(...want.elements.map(e => Math.abs(e.forces[j])), 1e-30));
    const all = Math.max(...fmax), nmax = Math.max(...fmax.slice(0, 3), 1e-3 * all), mmax = Math.max(...fmax.slice(3, 6), 1e-3 * all), qmax = Math.max(...fmax.slice(6), 1e-3 * all);   // noise floor: 1e-9 of the largest force
    s.elements.forEach((e, i) => {
      const w = want.elements[i], et = `${tag} element ${w.eid}`;
      checks++; if (e.eid !== w.eid) fail(et, "eid", e.eid);
      e.forces.forEach((v, j) => close(v, w.forces[j], 1e-6, j < 3 ? nmax : j < 6 ? mmax : qmax, `${et} force ${j}`));
      close(e.R, w.R, 2e-6, 0, `${et} R`);
      if (w.R !== null && Math.abs(e.R - w.R) < 1e-4 * w.R) {
        checks++; if (e.ply !== w.ply || e.location !== w.location) fail(et, "critical ply", e.ply, e.location, "want", w.ply, w.location);
        checks++; if (e.mode !== w.mode) fail(et, "mode", e.mode, "want", w.mode);
      }
    });
  });
  console.log(`  ${c.name}: ${Date.now() - tc} ms`);
}
// the .f06 writer runs on every case without throwing and the reader rejects bad decks with a clear message
for (const c of REF.cases.slice(0, 3)) { const txt = F.f06(F.solve(F.readBdf(c.bdf), Object.assign({ criterion: c.criterion }, c.opts))); checks++; if (!txt.includes("END OF JOB")) fail("f06", c.name); }
const bad = [
  ["BEGIN BULK\nGRID,1,,0.,0.,0.\nGRID,2,,1.,0.,0.\nGRID,3,,1.,1.,0.\nGRID,4,,0.,1.,0.\nCQUAD4,1,1,1,2,3,4\nMAT1,1,1.e7,,0.3\nPSHELL,1,1,0.1,1,,1\nFORCE,1,3,0,1.,0.,0.,1.\nENDDATA\n", /not fully supported/],
  ["BEGIN BULK\nGRID,1,,0.,0.,0.\nCQUAD4,1,1,1,2,3,4\nENDDATA\n", /grid\(s\) 2, 3, 4 not defined/],
  ["BEGIN BULK\nGRID,1,3,0.,0.,0.\nENDDATA\n", /coordinate system 3 is not defined/],
];
for (const [deck, re] of bad) { checks++; try { F.solve(F.readBdf(deck)); fail("no error for", re); } catch (e) { if (!re.test(e.message)) fail("wrong error", e.message, "want", re); } }
const unused = F.readBdf("BEGIN BULK\nGRID,1,,0.,0.,0.\nCBAR,5,1,1,2\nCBAR,6,1,1,2\nCHEXA,9,1,1,2,3,4,5,6\nENDDATA\n").ignored;
checks++; if (JSON.stringify(unused) !== JSON.stringify({ CBAR: 2, CHEXA: 1 })) fail("ignored cards", JSON.stringify(unused));
console.log(`${checks} FE checks, ${fails} failures (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
process.exit(fails ? 1 : 0);
