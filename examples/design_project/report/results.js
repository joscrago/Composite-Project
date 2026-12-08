// Every design under every load case and criterion with the app's engine (cross-validated against the Python
// reference); writes results.json for the report.
const path = require("path"), ROOT = path.resolve(__dirname, "../../.."); process.chdir(__dirname);
globalThis.LL_LIBRARY_DATA = require(path.join(ROOT, "layuplab/data/materials.json"));
const LL = require(path.join(ROOT, "ui/src/engine.js"));
const D = require("./designs.json");
const IN = 25.4, LBF = 4.4482216152605, DT = -280 / 1.8, KF = LBF / IN;
const tape = LL.LIBRARY['AS4/3501-6 tape (AE project)'], cloth = LL.LIBRARY['AS4/3501-6 cloth (AE project)'];
const G = { OD: 8 * IN, L: 36 * IN };
const CASES = { torsion: [275000, 0, 0], torsion_rev: [-275000, 0, 0], axial: [0, 65000, 0], bending: [0, 0, 8000],
  combined: [275000, 65000, 8000], reversed: [-275000, 65000, 8000] };
const CRITS = ["max_stress", "max_strain", "tsai_hill", "tsai_wu", "hashin"];
const ld = c => ({ T: CASES[c][0] * LBF * IN, P: CASES[c][1] * LBF, V: CASES[c][2] * LBF });
const fin = v => (v == null || !isFinite(v)) ? null : v;
function pmOf(key) {
  const ent = D[key].entries, lam = LL.fromNotation(D[key].layup, tape, null, { B: cloth }), ext = {};
  ent.forEach((e, i) => { if (e.x1 != null || e.th1 - e.th0 < 360) ext[i + 1] = { x0: 0, x1: e.x1 == null ? null : e.x1 * IN, th0: e.th0, th1: e.th1 }; });
  return LL.plyMapFrom(lam, G, ext);
}
const lab = p => `${p.angle}` + (p.tag === "B" ? "C" : "");
function compress(a) { const o = []; for (const s of a) { if (o.length && o[o.length - 1][0] === s) o[o.length - 1][1]++; else o.push([s, 1]); } return o; }
function family(plies) { let a = 0, b = 0, c = 0; for (const p of plies) { if (Math.abs(p.angle) === 45) b++; else if (p.tag === "B") { a += 0.5; c += 0.5; } else if (Math.abs(p.angle) === 90) c++; else a++; }
  const n = plies.length; return [100 * a / n, 100 * b / n, 100 * c / n]; }
const out = {};
const t0 = Date.now();
for (const key of Object.keys(D)) {
  const pm = pmOf(key), d = D[key];
  const regs = LL.plyMapRegions(pm, 72, 145).map(r => { const lam = LL.plyMapLocal(pm, pm.lam.plies.map((_, k) => r.plies.includes(k + 1)));
    // theta coverage as ranges
    return { n: r.n, h: r.h / IN, x: [r.xRange[0] / IN, r.xRange[1] / IN], theta: r.theta, fraction: r.fraction,
             stack: compress(lam.plies.slice(0, lam.plies.length / 2).map(lab)), family: family(lam.plies), plies: r.plies }; });
  const info = { key, title: d.title, family: d.family, layup: d.layup, n_layers: 2 * d.layers.length, n_entries: pm.lam.plies.length,
    weight: LL.plyMapWeight(pm) / 453.59237, regions: regs, entries: d.entries, layers: d.layers, cases: {} };
  for (const c of d.cases) {
    const r = { crit: {} };
    for (const cr of CRITS) {
      const m = LL.plyMapStrength(pm, ld(c), { criterion: cr }, DT, 0, 13, 72), k = m.critical;
      r.crit[cr] = { R: fin(k.R), x: k.x / IN, theta: k.theta, mode: k.mode, plies: k.plies, n_plies: k.nPlies, Nx: k.Nx / KF, Nxy: k.Nxy / KF };
    }
    const b = LL.plyMapBuckling(pm, ld(c), 72, 13);
    r.buckling = { weakest: fin(b.loadFactor), weakest_bottom: fin(b.loadFactorBottom), x_weakest: b.x / IN, plies_weakest: b.plies,
                   smeared: fin(b.smeared), smeared_bottom: fin(b.smearedBottom), x_smeared: b.smearedX / IN };
    const s = LL.plyMapStiffness(pm, ld(c), 72);
    r.stiffness = { tip: s.tipDeflection / IN, tip_bending: s.tipDeflectionBending / IN, twist: s.tipTwistDeg, stretch: s.stretch / IN,
                    EI_root: s.EIRoot / (LBF * IN * IN), GJ_root: s.GJRoot / (LBF * IN * IN) };
    let best = null;
    for (let j = 0; j < 72; j++) { const lam = LL.plyMapLocal(pm, LL.plyMapMask(pm, 0, j * 5)); const cl = LL.tubeClamp(lam, G, ld(c));
      if (!best || cl.R < best.cl.R) best = { cl, n: lam.plies.length }; }
    r.clamp = { R: fin(best.cl.R), Qx0: best.cl.Qx0 / KF, tau: best.cl.tauMax * 145.0377377, plies: best.n, decay: best.cl.decayLength / IN, w: best.cl.wInf / IN };
    info.cases[c] = r;
    console.log(key, c, CRITS.map(cr => r.crit[cr].R.toFixed(3)).join(" "), "buck", String(r.buckling.weakest), String(r.buckling.smeared), ((Date.now() - t0) / 1000).toFixed(0) + "s");
  }
  out[key] = info;
}
require('fs').writeFileSync('results.json', JSON.stringify(out, null, 1));
console.log("done");
