const path = require("path"), ROOT = path.resolve(__dirname, "../../.."); process.chdir(__dirname);
globalThis.LL_LIBRARY_DATA = require(path.join(ROOT, "layuplab/data/materials.json"));
const LL = require(path.join(ROOT, "ui/src/engine.js"));
const D = require("./designs.json");
const IN = 25.4, LBF = 4.4482216152605, DT = -280 / 1.8;
const tape = LL.LIBRARY['AS4/3501-6 tape (AE project)'], cloth = LL.LIBRARY['AS4/3501-6 cloth (AE project)'];
const G = { OD: 8 * IN, L: 36 * IN };
const CASES = { torsion: [275000, 0, 0], axial: [0, 65000, 0], bending: [0, 0, 8000], combined: [275000, 65000, 8000], reversed: [-275000, 65000, 8000] };
const ld = c => ({ T: CASES[c][0] * LBF * IN, P: CASES[c][1] * LBF, V: CASES[c][2] * LBF });
function pmOf(key) { const ent = D[key].entries, lam = LL.fromNotation(D[key].layup, tape, null, { B: cloth }), ext = {};
  ent.forEach((e, i) => { if (e.x1 != null || e.th1 - e.th0 < 360) ext[i + 1] = { x0: 0, x1: e.x1 == null ? null : e.x1 * IN, th0: e.th0, th1: e.th1 }; });
  return LL.plyMapFrom(lam, G, ext); }
const jobs = [["torsion", "torsion", "hashin"], ["axial", "axial", "max_strain"], ["bending", "bending", "max_strain"], ["bending_u", "bending", "max_strain"],
  ["c30", "combined", "hashin"], ["c30", "reversed", "hashin"], ["c30_u", "combined", "hashin"], ["c36", "reversed", "tsai_hill"], ["c36_u", "reversed", "tsai_hill"],
  ["c30", "combined", "max_strain"]];
const out = { maps: {}, buck: {}, loads: {} };
for (const [k, c, cr] of jobs) { const m = LL.plyMapStrength(pmOf(k), ld(c), { criterion: cr }, DT, 0, 37, 72);
  out.maps[`${k}_${c}_${cr}`] = { xs: m.xs.map(x => x / IN), theta: m.theta, R: m.R.map(r => r.map(v => isFinite(v) ? v : 99)),
    crit: { R: m.critical.R, x: m.critical.x / IN, theta: m.critical.theta, mode: m.critical.mode, n: m.critical.nPlies, plies: m.critical.plies } }; }
for (const [k, c] of [["bending", "bending"], ["c30", "reversed"], ["c36", "reversed"]]) { const b = LL.plyMapBuckling(pmOf(k), ld(c), 72, 37);
  out.buck[`${k}_${c}`] = { x: b.byStation.map(r => r.x / IN), weakest: b.byStation.map(r => r.loadFactor), smeared: b.smearedByStation.map(r => r.loadFactor) }; }
// running loads at stations for the tailored 30-ply (combined) and uniform
for (const k of ["c30", "c30_u", "bending"]) { const pm = pmOf(k); out.loads[k] = {};
  for (const x of [0, 6, 12.5, 21.5, 30]) { const r = LL.plyMapLoads(pm, ld(k === "bending" ? "bending" : "combined"), x * IN, 72);
    out.loads[k][x] = { theta: r.theta, Nx: r.Nx.map(v => v * IN / LBF), Nxy: r.Nxy.map(v => v * IN / LBF) }; } }
require('fs').writeFileSync('mapdata.json', JSON.stringify(out));
console.log("ok", Object.keys(out.maps).length);
