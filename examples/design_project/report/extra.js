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
const out = {};
for (const key of Object.keys(D)) {
  const pm = pmOf(key), A = LL.plyMapAreas(pm);
  let at = 0, ac = 0; pm.lam.plies.forEach((p, k) => { if (p.tag === "B") ac += A[k]; else at += A[k]; });
  const pieces = pm.lam.plies.length, nonfull = D[key].entries.filter(e => e.x1 != null || e.th1 - e.th0 < 360).length * 2;
  out[key] = { tape_ft2: at / (IN * IN) / 144, cloth_ft2: ac / (IN * IN) / 144, pieces, cut_pieces: nonfull };
  // region-wise min R for the design criteria, combined + reversed (or own cases)
  const crits = D[key].family === "tsai" ? ["tsai_wu", "tsai_hill"] : ["hashin", "max_strain", "max_stress"];
  const reg = {};
  for (const c of D[key].cases.filter(c => c !== "torsion_rev")) { if (!CASES[c]) continue;
    for (const cr of crits) { const m = LL.plyMapStrength(pm, ld(c), { criterion: cr }, DT, 0, 13, 72);
      m.points.forEach(p => { const kk = p.present.join(","); const r = reg[kk] || (reg[kk] = { n: p.nPlies, R: Infinity });
        if (p.R < r.R) Object.assign(r, { R: p.R, x: p.x / IN, theta: p.theta, case: c, crit: cr, Nx: p.Nx * IN / LBF, Nxy: p.Nxy * IN / LBF }); }); } }
  out[key].regionR = Object.values(reg);
}
require('fs').writeFileSync('extra.json', JSON.stringify(out, null, 1));
for (const k in out) console.log(k, out[k].tape_ft2.toFixed(2), out[k].cloth_ft2.toFixed(2), out[k].pieces, JSON.stringify(out[k].regionR.map(r => [r.n, +r.R.toFixed(3), r.x, r.theta, r.case, r.crit])));
