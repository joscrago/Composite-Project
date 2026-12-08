const path = require("path"), ROOT = path.resolve(__dirname, "../../.."); process.chdir(__dirname);
globalThis.LL_LIBRARY_DATA = require(path.join(ROOT, "layuplab/data/materials.json"));
const LL = require(path.join(ROOT, "ui/src/engine.js"));
const ENT = require("./entries.json");
const IN = 25.4, LBF = 4.4482216152605, DT = -280 / 1.8;
const tape0 = LL.LIBRARY['AS4/3501-6 tape (AE project)'], cloth0 = LL.LIBRARY['AS4/3501-6 cloth (AE project)'];
const CASES = { bending: [0, 0, 8000], combined: [275000, 65000, 8000], reversed: [-275000, 65000, 8000] };
const ld = (c, psi = 0) => ({ T: CASES[c][0] * LBF * IN, P: CASES[c][1] * LBF, V: CASES[c][2] * LBF });
function pm(key, o = {}) {
  const d = o.delta || 0, sh = o.psi || 0, tf = o.tscale || 1;
  const tape = Object.assign({}, tape0, { t_ply: tape0.t_ply * tf }), cloth = Object.assign({}, cloth0, { t_ply: cloth0.t_ply * tf });
  const ent = ENT[key];
  const lay = "[" + ent.map(e => `${e.angle + d}` + (e.tag === "B" ? "@B" : "")).join("/") + "]s";
  const lam = LL.fromNotation(lay, tape, null, { B: cloth });
  const ext = {};
  ent.forEach((e, i) => { const full = e.th1 - e.th0 >= 360;
    if (e.x1 != null || !full) ext[i + 1] = { x0: 0, x1: e.x1 == null ? null : e.x1 * IN, th0: full ? 0 : e.th0 + sh, th1: full ? 360 : e.th1 + sh }; });
  return LL.plyMapFrom(lam, { OD: (o.OD || 8) * IN, L: (o.L || 36) * IN }, ext);
}
function run(key, cases, crits, o) {
  const p = pm(key, o); let R = Infinity, b = Infinity, w = "";
  for (const c of cases) { for (const cr of crits) { const m = LL.plyMapStrength(p, ld(c), { criterion: cr }, DT, 0, 13, 72); if (m.critical.R < R) { R = m.critical.R; w = `${c} ${cr} x=${(m.critical.x / IN).toFixed(1)} th=${m.critical.theta}`; } }
    b = Math.min(b, LL.plyMapBuckling(p, ld(c), 72, 13).smeared); }
  return { R: +R.toFixed(3), b: +b.toFixed(3), w };
}
const H = ["hashin", "max_strain", "max_stress"], TS = ["tsai_wu", "tsai_hill"];
const SETS = [["c30", ["combined", "reversed"], H], ["c36", ["combined", "reversed"], TS], ["bending", ["bending"], H]];
const PERT = [["nominal", {}], ["plies rotated +3 deg", { delta: 3 }], ["plies rotated -3 deg", { delta: -3 }],
  ["plies rotated +5 deg", { delta: 5 }], ["plies rotated -5 deg", { delta: -5 }],
  ["tip load turned 10 deg (pattern rotated)", { psi: 10 }], ["tip load turned 20 deg", { psi: 20 }],
  ["ply thickness -5%", { tscale: 0.95 }], ["ply thickness +5%", { tscale: 1.05 }], ["OD 7.9 in", { OD: 7.9 }], ["L 38 in", { L: 38 }]];
const out = {};
for (const [key, cases, crits] of SETS) { out[key] = {};
  for (const [lab, o] of PERT) { const r = run(key, cases, crits, o); out[key][lab] = r; console.log(key, lab, JSON.stringify(r)); } }
require('fs').writeFileSync('sens.json', JSON.stringify(out, null, 1));
