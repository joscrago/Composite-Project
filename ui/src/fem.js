/* Laminated shell finite elements for Crago's CLA: a NASTRAN bulk data reader and a linear static solver.
 * A port of layuplab/bdf.py and layuplab/fem.py (same elements, loads, constraints and ply checks); results are
 * cross-validated against Python by ui/tests/validate_engine.js.
 *
 *   LLFEM.readBdf(text)                -> model (grids, coordinate systems, CQUAD4/CTRIA3, PCOMP/PSHELL, MAT8/MAT1,
 *                                         loads, SPCs, RBE2/RBE3, subcases; model.ignored lists unused cards)
 *   LLFEM.solve(model, { criterion, dT, residualDT, subcases, f12, ha, onProgress }) -> result
 *                                         dT: a temperature change on every element as a load (restrained by the supports);
 *                                         residualDT: service - cure as a free-laminate residual in every composite ply
 *   LLFEM.f06(result, units)           -> Nastran-style text
 *   LLFEM.tubeBdf(opts), plateBdf(opts), scordelisLoBdf(n) -> sample models
 *
 * Elements: CQUAD4 = QM6 membrane + MITC4 bending/shear; CTRIA3 = CST membrane + MITC3 shear with Lyly-Stenberg-
 * Vihinen stabilization; Hughes-Brezzi drilling penalty. Equations: rigid elements eliminated as MPCs, the free
 * DOFs reordered (reverse Cuthill-McKee) and solved by a skyline LDL^T factorization.
 */
(function (root) {
  "use strict";
  const LL = root.LL || (typeof require !== "undefined" ? require("./engine.js") : null);

  class FEMError extends Error {}

  // ------------------------------------------------------------------ small linear algebra
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const scl3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const norm3 = a => Math.hypot(a[0], a[1], a[2]);
  const unit3 = a => scl3(a, 1 / norm3(a));
  const matT = M => M[0].map((_, j) => M.map(r => r[j]));
  const matMul = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((s, a, k) => s + a * B[k][j], 0)));
  const matVec = (A, v) => A.map(r => r.reduce((s, a, k) => s + a * v[k], 0));
  const det2 = J => J[0][0] * J[1][1] - J[0][1] * J[1][0];
  const inv2 = J => { const d = det2(J); return [[J[1][1] / d, -J[0][1] / d], [-J[1][0] / d, J[0][0] / d]]; };
  function invN(M) {
    const n = M.length, A = M.map((r, i) => r.concat(Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))));
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < 1e-300) throw new FEMError("singular matrix");
      [A[c], A[p]] = [A[p], A[c]];
      const d = A[c][c]; for (let j = 0; j < 2 * n; j++) A[c][j] /= d;
      for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c]; if (f) for (let j = c; j < 2 * n; j++) A[r][j] -= f * A[c][j]; }
    }
    return A.map(r => r.slice(n));
  }

  // ------------------------------------------------------------------ fields
  function nastranFloat(s) {
    let t = String(s).trim().toUpperCase().replace(/D/g, "E");
    if (!t) throw new Error("blank");
    if (!t.includes("E")) { const m = /^([+-]?[0-9]*\.?[0-9]*)([+-][0-9]+)$/.exec(t); if (m && !["", "+", "-"].includes(m[1])) t = m[1] + "E" + m[2]; }
    const v = Number(t); if (!Number.isFinite(v) && t !== "INF") throw new Error("not a number: " + s);
    return v;
  }
  const isInt = s => /^[+-]?\d+$/.test(String(s).trim());
  const isReal = s => { s = String(s).trim(); if (!s || isInt(s)) return false; try { nastranFloat(s); return true; } catch (e) { return false; } };
  class Card {
    constructor(name, fields, line) { this.name = name; this.fields = fields; this.line = line; }
    raw(i) { return i > 0 && i <= this.fields.length ? String(this.fields[i - 1]).trim() : ""; }
    int(i, d = null) { const s = this.raw(i); if (!s) return d; if (isInt(s)) return parseInt(s, 10); throw new FEMError(`${this.name} (line ${this.line}) field ${i + 1}: expected an integer, got '${s}'`); }
    real(i, d = null) { const s = this.raw(i); if (!s) return d; try { return nastranFloat(s); } catch (e) { throw new FEMError(`${this.name} (line ${this.line}) field ${i + 1}: expected a number, got '${s}'`); } }
    str(i, d = "") { const s = this.raw(i); return s ? s.toUpperCase() : d; }
    intsFrom(i) {
      const out = []; let k = i; const n = this.fields.length;
      while (k <= n) {
        const s = this.raw(k).toUpperCase();
        if (s === "THRU") {
          if (!out.length) throw new FEMError(`${this.name} (line ${this.line}): 'THRU' has no starting ID`);
          const a = out[out.length - 1], b = this.int(k + 1);
          if (b === null || b < a) throw new FEMError(`${this.name} (line ${this.line}): invalid range ${a} THRU ${b}`);
          for (let g = a + 1; g <= b; g++) out.push(g); k += 2; continue;
        }
        if (s && isInt(s)) out.push(parseInt(s, 10)); else if (s) break;
        k++;
      }
      return out;
    }
  }
  function splitLine(line) {
    if (line.includes(",")) {
      const parts = line.split(",").map(p => p.trim());
      let rest = parts.slice(1); if (rest.length > 8) rest = rest.slice(0, 8);
      while (rest.length < 8) rest.push("");
      return [parts[0], rest, "free"];
    }
    const first = line.slice(0, 8).trim();
    if (first.endsWith("*") || (first.startsWith("*") && line.length > 8)) return [first, [0, 1, 2, 3].map(k => line.slice(8 + 16 * k, 24 + 16 * k)), "large"];
    return [first, [0, 1, 2, 3, 4, 5, 6, 7].map(k => line.slice(8 + 8 * k, 16 + 8 * k)), "small"];
  }
  const isCont = f => f === "" || f.startsWith("+") || f.startsWith("*");
  function* iterCards(lines, start) {
    let cur = null, large = [];
    for (let i = 0; i < lines.length; i++) {
      let line = lines[i].replace(/\r$/, "");
      if (line.includes("\t")) line = line.replace(/[^\t\n]*\t/g, m => { const s = m.slice(0, -1); return s + " ".repeat(8 - (s.length % 8)); });
      const d = line.indexOf("$"); if (d >= 0) line = line.slice(0, d);
      if (!line.trim()) continue;
      const [first, data, kind] = splitLine(line);
      if (isCont(first)) {
        if (!cur) continue;
        if (kind === "large" || (first.startsWith("*") && kind !== "free")) { large.push(...data); if (large.length === 8) { cur.fields.push(...large); large = []; } }
        else cur.fields.push(...data);
        continue;
      }
      if (cur) { if (large.length) { cur.fields.push(...large, ...Array(8 - large.length).fill("")); large = []; } yield cur; }
      const name = first.replace(/\*+$/, "").toUpperCase();
      if (kind === "large") { cur = new Card(name, [], start + i); large = data.slice(); } else cur = new Card(name, data.slice(), start + i);
    }
    if (cur) { if (large.length) cur.fields.push(...large, ...Array(8 - large.length).fill("")); yield cur; }
  }
  const comps = c => { const s = c == null ? "" : String(c).trim(); if (s === "" || s === "0") return ""; return [...new Set(s.split("").filter(ch => "123456".includes(ch)))].sort().join(""); };

  // ------------------------------------------------------------------ coordinate systems
  function coord(cid, kind, origin, T) {
    return {
      cid, kind, origin, T,
      toBasic(x) {
        const [a, b, c] = x.map(Number); let loc;
        if (kind === "C") { const t = b * Math.PI / 180; loc = [a * Math.cos(t), a * Math.sin(t), c]; }
        else if (kind === "S") { const t = b * Math.PI / 180, p = c * Math.PI / 180; loc = [a * Math.sin(t) * Math.cos(p), a * Math.sin(t) * Math.sin(p), a * Math.cos(t)]; }
        else loc = [a, b, c];
        return add3(origin, matVec(matT(T), loc));
      },
      triadAt(xb) {
        if (kind === "R") return T.map(r => r.slice());
        const loc = matVec(T, sub3(xb, origin)); let e;
        if (kind === "C") { const t = Math.abs(loc[0]) + Math.abs(loc[1]) > 0 ? Math.atan2(loc[1], loc[0]) : 0;
          e = [[Math.cos(t), Math.sin(t), 0], [-Math.sin(t), Math.cos(t), 0], [0, 0, 1]]; }
        else { const r = norm3(loc), th = r > 0 ? Math.acos(loc[2] / r) : 0, ph = Math.abs(loc[0]) + Math.abs(loc[1]) > 0 ? Math.atan2(loc[1], loc[0]) : 0;
          e = [[Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)], [Math.cos(th) * Math.cos(ph), Math.cos(th) * Math.sin(ph), -Math.sin(th)], [-Math.sin(ph), Math.cos(ph), 0]]; }
        return matMul(e, T);
      },
    };
  }
  const BASIC = coord(0, "R", [0, 0, 0], [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);

  // ------------------------------------------------------------------ reader
  function emptyModel() {
    return { title: "", grids: new Map(), coords: new Map([[0, BASIC]]), shells: new Map(), pcomps: new Map(), pshells: new Map(),
             mat8: new Map(), mat1: new Map(), pointLoads: [], pressures: [], gridPressures: [], gravity: [], combos: new Map(),
             spcs: [], spcadds: new Map(), spcds: [], rbe2: [], rbe3: [], temps: new Map(), tempd: new Map(), masses: [],
             subcases: [], ignored: {}, warnings: [] };
  }
  const QUIET = new Set(["PARAM", "EIGRL", "EIGR", "NLPARM", "DOPTPRM", "MDLPRM", "INCLUDE"]);
  function readCard(c, m) {
    const n = c.name;
    if (n === "GRID") { const g = c.int(1); m.grids.set(g, { gid: g, cp: c.int(2, 0), x: [c.real(3, 0), c.real(4, 0), c.real(5, 0)], cd: c.int(6, 0), ps: comps(c.raw(7)) }); }
    else if (n === "CORD2R" || n === "CORD2C" || n === "CORD2S") {
      const pts = [0, 1, 2].map(k => [0, 1, 2].map(j => c.real(3 + 3 * k + j, 0)));
      m.coords.set(c.int(1), { pending: true, kind: n[5], rid: c.int(2, 0), pts });
    } else if (["CQUAD4", "CQUADR", "CTRIA3", "CTRIAR"].includes(n)) {
      const quad = n.startsWith("CQUAD"), nn = quad ? 4 : 3, eid = c.int(1), pid = c.int(2);
      const nodes = Array.from({ length: nn }, (_, k) => c.int(3 + k));
      const tf = 3 + nn, s = c.raw(tf); let theta = 0, mcid = null;
      if (s) { if (isInt(s)) mcid = parseInt(s, 10); else theta = c.real(tf); }
      m.shells.set(eid, { eid, kind: quad ? "QUAD4" : "TRIA3", pid, nodes, theta, mcid, zoffs: c.real(tf + 1, 0) });
    } else if (n === "PCOMP") {
      const pid = c.int(1), plies = []; let mid = null, t = null;
      for (let k = 9; k <= c.fields.length; k += 4) {
        if (![0, 1, 2, 3].some(j => c.raw(k + j))) continue;
        mid = c.int(k, mid); t = c.real(k + 1, t);
        if (mid === null || t === null) throw new FEMError(`PCOMP ${pid} (line ${c.line}): ply ${plies.length + 1} has no material or thickness`);
        plies.push([mid, t, c.real(k + 2, 0), c.str(k + 3, "NO")]);
      }
      m.pcomps.set(pid, { pid, z0: c.real(2), nsm: c.real(3, 0), sb: c.real(4), ft: c.str(5), tref: c.real(6, 0), lam: c.str(8), plies });
    } else if (n === "PSHELL") {
      const pid = c.int(1);
      m.pshells.set(pid, { pid, mid1: c.int(2), t: c.real(3, 0), mid2: c.int(4), bend: c.real(5, 1), mid3: c.int(6), ts: c.real(7, 5 / 6), nsm: c.real(8, 0), mid4: c.int(11) });
    } else if (n === "MAT8") {
      const mid = c.int(1);
      m.mat8.set(mid, { mid, E1: c.real(2), E2: c.real(3), nu12: c.real(4, 0), G12: c.real(5, 0), G1z: c.real(6), G2z: c.real(7), rho: c.real(8, 0),
        a1: c.real(9, 0), a2: c.real(10, 0), tref: c.real(11, 0), Xt: c.real(12), Xc: c.real(13), Yt: c.real(14), Yc: c.real(15), S: c.real(16), f12: c.real(18), strn: c.real(19, 0) });
    } else if (n === "MAT1") {
      const mid = c.int(1); let E = c.real(2), G = c.real(3), nu = c.real(4);
      if (E === null && G !== null && nu !== null) E = 2 * (1 + nu) * G;
      if (G === null && E !== null && nu !== null) G = E / (2 * (1 + nu));
      if (nu === null && E && G) nu = E / (2 * G) - 1;
      m.mat1.set(mid, { mid, E, G, nu: nu ?? 0, rho: c.real(5, 0), a: c.real(6, 0), tref: c.real(7, 0), St: c.real(9), Sc: c.real(10), Ss: c.real(11) });
    } else if (n === "FORCE" || n === "MOMENT") {
      m.pointLoads.push({ sid: c.int(1), kind: n[0], gid: c.int(2), cid: c.int(3, 0), scale: c.real(4, 0), vec: [c.real(5, 0), c.real(6, 0), c.real(7, 0)], g12: null });
    } else if (n === "FORCE1" || n === "MOMENT1") {
      m.pointLoads.push({ sid: c.int(1), kind: n[0], gid: c.int(2), cid: 0, scale: c.real(3, 0), vec: [0, 0, 0], g12: [c.int(4), c.int(5)] });
    } else if (n === "FORCE2" || n === "MOMENT2") {
      m.pointLoads.push({ sid: c.int(1), kind: n[0], gid: c.int(2), cid: 0, scale: c.real(3, 0), vec: [0, 0, 0], g12: [c.int(4), c.int(5), c.int(6), c.int(7)] });
    } else if (n === "PLOAD4") {
      const sid = c.int(1), eid = c.int(2), p1 = c.real(3, 0), ps = [0, 1, 2, 3].map(k => c.real(3 + k, p1));
      let eids = [eid];
      if (c.str(7) === "THRU") {
        const e2 = c.int(8);
        if (e2 === null || e2 < eid) throw new FEMError(`PLOAD4 (line ${c.line}): invalid range ${eid} THRU ${e2}`);
        eids = Array.from({ length: e2 - eid + 1 }, (_, k) => eid + k);
      }
      const nv = [c.real(10, 0), c.real(11, 0), c.real(12, 0)];
      m.pressures.push({ sid, eids, p: ps, cid: c.int(9, 0), n: nv.some(v => v) ? nv : null });
    } else if (n === "PLOAD2") { const p = c.real(2, 0); m.pressures.push({ sid: c.int(1), eids: c.intsFrom(3), p: [p, p, p, p], cid: 0, n: null }); }
    else if (n === "PLOAD") m.gridPressures.push({ sid: c.int(1), p: c.real(2, 0), gids: [3, 4, 5, 6].map(k => c.int(k)).filter(g => g) });
    else if (n === "GRAV") m.gravity.push({ sid: c.int(1), cid: c.int(2, 0), a: c.real(3, 0), n: [c.real(4, 0), c.real(5, 0), c.real(6, 0)] });
    else if (n === "LOAD") {
      const sid = c.int(1), s = c.real(2, 1), parts = [];
      for (let k = 3; k < c.fields.length; k += 2) if (c.raw(k) && c.raw(k + 1)) parts.push([c.real(k), c.int(k + 1)]);
      m.combos.set(sid, { sid, scale: s, parts });
    } else if (n === "SPC" || n === "SPCD") {
      const sid = c.int(1), dest = n === "SPC" ? m.spcs : m.spcds;
      for (const k of [2, 5]) { const g = c.int(k); if (g) dest.push([sid, g, comps(c.raw(k + 1)), c.real(k + 2, 0)]); }
    } else if (n === "SPC1") { const sid = c.int(1), cc = comps(c.raw(2)); for (const g of c.intsFrom(3)) m.spcs.push([sid, g, cc, 0]); }
    else if (n === "SPCADD") m.spcadds.set(c.int(1), c.intsFrom(2));
    else if (n === "RBE2") {
      const gms = [];
      for (let k = 4; k <= c.fields.length; k++) {
        const s = c.raw(k); if (!s) continue;
        if (s.toUpperCase() === "THRU") {
          if (!gms.length) throw new FEMError(`RBE2 (line ${c.line}): 'THRU' has no starting grid`);
          const b = c.int(k + 1);
          if (b === null || b < gms[gms.length - 1]) throw new FEMError(`RBE2 (line ${c.line}): invalid range ${gms[gms.length - 1]} THRU ${b}`);
          for (let g = gms[gms.length - 1] + 1; g < b; g++) gms.push(g);
        }
        else if (isInt(s)) gms.push(parseInt(s, 10)); else break;
      }
      m.rbe2.push({ eid: c.int(1), gn: c.int(2), cm: comps(c.raw(3)), gms });
    } else if (n === "RBE3") {
      const eid = c.int(1), ref = c.int(3), refc = comps(c.raw(4)), groups = [], nf = c.fields.length; let k = 5;
      while (k <= nf) {
        const s = c.raw(k).toUpperCase();
        if (!s) { k++; continue; }
        if (s === "UM" || s === "ALPHA") { if (s === "UM") m.warnings.push(`RBE3 ${eid}: UM (user-chosen dependent DOFs) is not supported; REFC is used`); break; }
        if (isReal(s)) {
          const w = nastranFloat(s), cc = comps(c.raw(k + 1)); k += 2; const gs = [];
          while (k <= nf) { const t = c.raw(k); if (t && isInt(t)) { gs.push(parseInt(t, 10)); k++; } else if (!t) k++; else break; }
          groups.push([w, cc, gs]);
        } else k++;
      }
      m.rbe3.push({ eid, ref, refc, groups });
    } else if (n === "TEMP") {
      const sid = c.int(1); if (!m.temps.has(sid)) m.temps.set(sid, new Map());
      for (const k of [2, 4, 6]) { const g = c.int(k); if (g) m.temps.get(sid).set(g, c.real(k + 1, 0)); }
    } else if (n === "TEMPD") { for (const k of [1, 3, 5, 7]) { const sid = c.int(k); if (sid) m.tempd.set(sid, c.real(k + 1, 0)); } }
    else if (n === "CONM2") m.masses.push([c.int(2), c.real(4, 0)]);
    else if (!QUIET.has(n)) m.ignored[n] = (m.ignored[n] || 0) + 1;
  }
  function readCaseControl(lines, m) {
    const glob = { sid: 0, label: "", load: null, spc: null, tempLoad: null, tempInit: null };
    let cur = null;
    for (const raw of lines) {
      const line = raw.split("$")[0].trim(); if (!line) continue;
      const up = line.toUpperCase(); let mm;
      if ((mm = /^SUBCASE\s+(\d+)/.exec(up))) { cur = Object.assign({}, glob, { sid: +mm[1] }); m.subcases.push(cur); continue; }
      const t = cur || glob;
      if ((mm = /^(TITLE|SUBTITLE|LABEL)\s*=\s*(.*)$/i.exec(line))) { const key = mm[1].toUpperCase(); if (key === "TITLE") m.title = mm[2].trim(); else if (key === "LABEL" || !t.label) t.label = mm[2].trim(); continue; }
      if ((mm = /^(LOAD|SPC)\s*=\s*(\d+)/.exec(up))) { t[mm[1].toLowerCase()] = +mm[2]; continue; }
      if ((mm = /^TEMP(?:ERATURE)?\s*(?:\(\s*(LOAD|INIT(?:IAL)?|BOTH|MAT(?:ERIAL)?)\s*\))?\s*=\s*(\d+)/.exec(up))) {
        const kind = mm[1] || "BOTH", sid = +mm[2];
        if (kind.startsWith("LOAD") || kind === "BOTH") t.tempLoad = sid; else if (kind.startsWith("INIT")) t.tempInit = sid;
      }
    }
    if (!m.subcases.length && (glob.load !== null || glob.spc !== null || glob.tempLoad !== null)) { glob.sid = 1; m.subcases.push(glob); }
  }
  function loadSetIds(m) {
    const s = new Set([...m.pointLoads.map(p => p.sid), ...m.pressures.map(p => p.sid), ...m.gravity.map(p => p.sid), ...m.gridPressures.map(p => p.sid), ...m.spcds.map(d => d[0])]);
    const inner = new Set(); for (const c of m.combos.values()) for (const [, sid] of c.parts) inner.add(sid);
    return [...new Set([...[...s].filter(x => !inner.has(x)), ...m.combos.keys()])].sort((a, b) => a - b);
  }
  function spcSetIds(m) {
    const s = new Set(m.spcs.map(c => c[0])), inner = new Set([...m.spcadds.values()].flat());
    return [...new Set([...[...s].filter(x => !inner.has(x)), ...m.spcadds.keys()])].sort((a, b) => a - b);
  }
  function resolve(m) {
    const pending = new Map([...m.coords].filter(([, v]) => v.pending));
    for (let it = 0; it <= pending.size && pending.size; it++) {
      for (const [cid, p] of [...pending]) {
        const ref = m.coords.get(p.rid); if (!ref || ref.pending) continue;
        const [A, B, C] = p.pts.map(x => ref.toBasic(x));
        let ez = sub3(B, A); if (!norm3(ez)) throw new FEMError(`CORD2${p.kind} ${cid}: points A and B coincide`); ez = unit3(ez);
        let ey = cross(ez, sub3(C, A)); if (!norm3(ey)) throw new FEMError(`CORD2${p.kind} ${cid}: point C lies on the z axis`); ey = unit3(ey);
        m.coords.set(cid, coord(cid, p.kind, A, [cross(ey, ez), ey, ez])); pending.delete(cid);
      }
    }
    if (pending.size) throw new FEMError(`Coordinate systems ${[...pending.keys()].join(", ")} reference undefined systems`);
    for (const g of m.grids.values()) {
      const cs = m.coords.get(g.cp); if (!cs) throw new FEMError(`GRID ${g.gid}: coordinate system ${g.cp} is not defined`);
      g.xb = cs.toBasic(g.x);
      if (g.cd && !m.coords.has(g.cd)) throw new FEMError(`GRID ${g.gid}: displacement coordinate system ${g.cd} is not defined`);
    }
    for (const e of m.shells.values()) {
      const miss = e.nodes.filter(g => !m.grids.has(g));
      if (miss.length) throw new FEMError(`${e.kind === "QUAD4" ? "CQUAD4" : "CTRIA3"} ${e.eid}: grid(s) ${miss.join(", ")} not defined`);
      if (!m.pcomps.has(e.pid) && !m.pshells.has(e.pid)) throw new FEMError(`Element ${e.eid}: property ${e.pid} is not a PCOMP or PSHELL in the file`);
    }
    if (!m.subcases.length) {
      const loads = loadSetIds(m), spcs = spcSetIds(m), spc = spcs.length ? spcs[0] : null;
      if (spcs.length > 1) m.warnings.push(`No case control and ${spcs.length} SPC sets (${spcs.join(", ")}); using set ${spc}`);
      const temps = [...new Set([...m.temps.keys(), ...m.tempd.keys()])].sort((a, b) => a - b);
      (loads.length ? loads : [null]).forEach((sid, i) => m.subcases.push({ sid: i + 1, label: sid !== null ? `Load set ${sid}` : "Thermal", load: sid, spc, tempLoad: temps.length ? temps[0] : null, tempInit: null }));
    }
  }
  function readBdf(text) {
    const lines = String(text).split("\n"), m = emptyModel();
    const bulkAt = lines.findIndex(l => /^\s*BEGIN\s+BULK/i.test(l)), cendAt = lines.findIndex(l => /^\s*CEND\b/i.test(l));
    let bulk, first;
    if (bulkAt >= 0) { readCaseControl(lines.slice(cendAt >= 0 && cendAt < bulkAt ? cendAt + 1 : 0, bulkAt), m); bulk = lines.slice(bulkAt + 1); first = bulkAt + 2; }
    else { bulk = lines; first = 1; }
    const end = bulk.findIndex(l => /^\s*ENDDATA/i.test(l)); if (end >= 0) bulk = bulk.slice(0, end);
    for (const card of iterCards(bulk, first)) { try { readCard(card, m); } catch (e) { m.warnings.push(e.message); } }
    resolve(m);
    return m;
  }
  function summary(m) {
    const nq = [...m.shells.values()].filter(e => e.kind === "QUAD4").length, nt = m.shells.size - nq;
    const parts = [`${m.grids.size} grids`, `${nq} CQUAD4`, `${nt} CTRIA3`, `${m.pcomps.size} PCOMP`, `${m.pshells.size} PSHELL`, `${m.mat8.size} MAT8`, `${m.mat1.size} MAT1`];
    if (m.rbe2.length || m.rbe3.length) parts.push(`${m.rbe2.length} RBE2, ${m.rbe3.length} RBE3`);
    return parts.filter(p => !p.startsWith("0 ")).join(", ");
  }

  // ------------------------------------------------------------------ sections
  const SHEAR_K = 5 / 6, DRILL = 1e-5, TRIA_ALPHA = 0.1;
  const INF = Infinity;
  function laminaFromMat8(mt, t) {
    const have = [mt.Xt, mt.Xc, mt.Yt, mt.Yc, mt.S].every(v => v !== null && v !== 0);
    return [{ name: `MAT8 ${mt.mid}`, E1: mt.E1, E2: mt.E2, G12: mt.G12 || mt.E2 / 2, nu12: mt.nu12, Xt: mt.Xt || INF, Xc: mt.Xc || INF, Yt: mt.Yt || INF, Yc: mt.Yc || INF, S: mt.S || INF,
              alpha1: mt.a1, alpha2: mt.a2, beta1: 0, beta2: 0, t_ply: t, form: balancedMat8(mt) ? "fabric" : "UD" }, have];
  }
  // a MAT8 with the same stiffness and strengths in directions 1 and 2 is read as a balanced woven fabric (MAT8 has no
  // fabric flag), so Hashin checks warp and fill alike (fem.py _balanced)
  function balancedMat8(mt) {
    const same = (a, b) => a !== null && b !== null && a !== undefined && b !== undefined && Math.abs(a - b) <= 1e-6 * Math.max(Math.abs(a), Math.abs(b));
    return !!mt.Xt && same(mt.E1, mt.E2) && same(mt.Xt, mt.Yt) && same(mt.Xc, mt.Yc);
  }
  function laminaFromMat1(mt, t) {
    const st = mt.St || INF, sc = mt.Sc || mt.St || INF, ss = mt.Ss || (mt.St ? mt.St / Math.sqrt(3) : INF);
    return [{ name: `MAT1 ${mt.mid}`, E1: mt.E, E2: mt.E, G12: mt.G, nu12: mt.nu, Xt: st, Xc: sc, Yt: st, Yc: sc, S: ss, alpha1: mt.a, alpha2: mt.a, beta1: 0, beta2: 0, t_ply: t, form: "UD" }, mt.St !== null];
  }
  function buildSections(m) {
    const secs = new Map();
    for (const [pid, p] of m.pcomps) {
      let plies = p.plies.slice(); const notes = [];
      if (p.lam === "SYM") plies = plies.concat(plies.slice().reverse());
      else if (["MEM", "BEND", "SMEAR", "SMCORE"].includes(p.lam)) notes.push(`PCOMP ${pid}: LAM=${p.lam} is treated as a full laminate`);
      const rows = [], shear = [], have = []; let mass = 0;
      for (const [mid, t, th] of plies) {
        let lam, ok, g13, g23, rho;
        if (m.mat8.has(mid)) { const mt = m.mat8.get(mid); [lam, ok] = laminaFromMat8(mt, t); g13 = mt.G1z || lam.G12; g23 = mt.G2z || lam.G12; rho = mt.rho; }
        else if (m.mat1.has(mid)) { const mt = m.mat1.get(mid); [lam, ok] = laminaFromMat1(mt, t); g13 = g23 = mt.G; rho = mt.rho; }
        else throw new FEMError(`PCOMP ${pid}: material ${mid} is not a MAT8 or MAT1 in the file`);
        rows.push([lam, t, th, mid]); shear.push([g13, g23]); have.push(ok); mass += rho * t;
      }
      const h = rows.reduce((s, r) => s + r[1], 0);
      secs.set(pid, { pid, kind: "PCOMP", plies: rows, h, z0: p.z0 !== null ? p.z0 : -h / 2, nsm: p.nsm, massPerArea: mass + p.nsm, shear, have, iso: null, notes });
    }
    for (const [pid, p] of m.pshells) {
      const mid = p.mid1 || p.mid2; if (!mid) throw new FEMError(`PSHELL ${pid}: no membrane or bending material`);
      const isoQ = id => {
        if (m.mat1.has(id)) { const mt = m.mat1.get(id), d = 1 - mt.nu * mt.nu; return [[[mt.E / d, mt.nu * mt.E / d, 0], [mt.nu * mt.E / d, mt.E / d, 0], [0, 0, mt.G]], mt, true]; }
        if (m.mat8.has(id)) { const mt = m.mat8.get(id), [lam] = laminaFromMat8(mt, p.t); return [LL.Qmat(lam), mt, false]; }
        throw new FEMError(`PSHELL ${pid}: material ${id} is not a MAT1 or MAT8 in the file`);
      };
      const [Q1, m1, iso1] = isoQ(mid);
      const A = p.mid1 ? Q1.map(r => r.map(v => v * p.t)) : [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
      const Q2 = p.mid2 ? isoQ(p.mid2)[0] : Q1;
      const D = p.mid2 ? Q2.map(r => r.map(v => v * p.bend * p.t ** 3 / 12)) : [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
      const notes = []; let G;
      if (p.mid3 && m.mat1.has(p.mid3)) G = m.mat1.get(p.mid3).G;
      else if (iso1) { G = m1.G; if (p.mid2 && !p.mid3) notes.push(`PSHELL ${pid}: no MID3, so transverse shear uses MID1's G (a Mindlin plate)`); }
      else G = m1.G12;
      const f = (p.mid3 ? p.ts : SHEAR_K) * G * p.t;
      const iso = { A, D, H: [[f, 0], [0, f]], Q: Q1, alpha: iso1 ? m1.a : 0, t: p.t, St: iso1 ? m1.St : null, Sc: iso1 ? m1.Sc : null, mid };
      secs.set(pid, { pid, kind: "PSHELL", plies: [], h: p.t, z0: -p.t / 2, nsm: p.nsm, massPerArea: ((iso1 ? m1.rho : m1.rho) || 0) * p.t + p.nsm, shear: [], have: [], iso, notes });
    }
    return secs;
  }
  function sectionMatrices(sec, phi, e) {
    let A, B, D, H, lam = null;
    if (sec.kind === "PSHELL") { A = sec.iso.A; D = sec.iso.D; H = sec.iso.H; B = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; }
    else {
      lam = LL.laminate(sec.plies.map(([l, t, th]) => LL.makePly(th + phi, l, t)));
      A = lam.A; B = lam.B; D = lam.D; H = [[0, 0], [0, 0]];
      sec.plies.forEach(([, t, th], i) => {
        const a = (th + phi) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), [g13, g23] = sec.shear[i];
        // H += t R^T diag(g13, g23) R, R = [[c, s], [-s, c]]
        H[0][0] += t * (c * c * g13 + s * s * g23); H[1][1] += t * (s * s * g13 + c * c * g23);
        const off = t * (c * s * g13 - s * c * g23); H[0][1] += off; H[1][0] += off;
      });
      H = H.map(r => r.map(v => v * SHEAR_K));
    }
    const Br = B.map((r, i) => r.map((v, j) => v + e * A[i][j])), Dr = D.map((r, i) => r.map((v, j) => v + 2 * e * B[i][j] + e * e * A[i][j]));
    const ABD = [0, 1, 2].map(i => A[i].concat(Br[i])).concat([0, 1, 2].map(i => Br[i].concat(Dr[i])));
    return { ABD, H, lam };
  }
  function thermalResultants(sec, lam, dT, e) {
    if (!dT) return [[0, 0, 0], [0, 0, 0]];
    if (sec.kind === "PSHELL") { const a = sec.iso.alpha * dT, A = sec.iso.A, NT = [0, 1, 2].map(i => (A[i][0] + A[i][1]) * a); return [NT, scl3(NT, e)]; }
    const [NT, MT] = LL.freeStrainResultants(lam, dT, 0);
    return [NT, add3(MT, scl3(NT, e))];
  }

  // ------------------------------------------------------------------ element geometry and operators
  function elementFrame(X) {
    let z, ex;
    if (X.length === 4) { const d13 = sub3(X[2], X[0]), d24 = sub3(X[3], X[1]); z = cross(d13, d24); ex = sub3(unit3(d13), unit3(d24)); }
    else { z = cross(sub3(X[1], X[0]), sub3(X[2], X[0])); ex = sub3(X[1], X[0]); }
    const nz = norm3(z); if (!nz) throw new FEMError("degenerate element (zero area)");
    z = scl3(z, 1 / nz); ex = sub3(ex, scl3(z, dot3(ex, z))); ex = unit3(ex);
    const ey = cross(z, ex), L = [ex, ey, z];
    const c = [0, 1, 2].map(k => X.reduce((s, p) => s + p[k], 0) / X.length);
    return { L, c, xy: X.map(p => { const d = sub3(p, c); return [dot3(d, ex), dot3(d, ey), dot3(d, z)]; }) };
  }
  function materialAngle(e, m, L, xy, c) {
    if (e.mcid !== null) {
      const cs = m.coords.get(e.mcid); if (!cs) throw new FEMError(`Element ${e.eid}: MCID ${e.mcid} is not defined`);
      let v = cs.triadAt(c)[0]; v = sub3(v, scl3(L[2], dot3(v, L[2])));
      if (norm3(v) < 1e-9) throw new FEMError(`Element ${e.eid}: MCID ${e.mcid} x axis is normal to the element`);
      return Math.atan2(dot3(v, L[1]), dot3(v, L[0])) * 180 / Math.PI;
    }
    if (e.kind === "QUAD4") return Math.atan2(xy[1][1] - xy[0][1], xy[1][0] - xy[0][0]) * 180 / Math.PI + e.theta;
    return e.theta;
  }
  const G2 = 1 / Math.sqrt(3), GQ = [[-G2, -G2], [G2, -G2], [G2, G2], [-G2, G2]], GT = [[1 / 6, 1 / 6], [2 / 3, 1 / 6], [1 / 6, 2 / 3]];
  const DNT = [[-1, -1], [1, 0], [0, 1]];
  function q4(xi, eta) {
    return [[0.25 * (1 - xi) * (1 - eta), 0.25 * (1 + xi) * (1 - eta), 0.25 * (1 + xi) * (1 + eta), 0.25 * (1 - xi) * (1 + eta)],
            [[-0.25 * (1 - eta), -0.25 * (1 - xi)], [0.25 * (1 - eta), -0.25 * (1 + xi)], [0.25 * (1 + eta), 0.25 * (1 + xi)], [-0.25 * (1 + eta), 0.25 * (1 - xi)]]];
  }
  const jac = (dN, P) => [[dN.reduce((s, d, i) => s + d[0] * P[i][0], 0), dN.reduce((s, d, i) => s + d[0] * P[i][1], 0)],
                          [dN.reduce((s, d, i) => s + d[1] * P[i][0], 0), dN.reduce((s, d, i) => s + d[1] * P[i][1], 0)]];
  const dNdx = (Ji, dN) => dN.map(d => [Ji[0][0] * d[0] + Ji[0][1] * d[1], Ji[1][0] * d[0] + Ji[1][1] * d[1]]);
  function shearCovRow(N, dN, J, k) {
    const row = new Float64Array(6 * N.length), xk = J[k][0], yk = J[k][1];
    for (let i = 0; i < N.length; i++) { row[6 * i + 2] = dN[i][k]; row[6 * i + 4] = N[i] * xk; row[6 * i + 3] = -N[i] * yk; }
    return row;
  }
  function Bmb(dNx, n, ncols) {
    const E = Array.from({ length: 6 }, () => new Float64Array(ncols));
    for (let i = 0; i < n; i++) {
      const [nx, ny] = dNx[i];
      E[0][6 * i] = nx; E[1][6 * i + 1] = ny; E[2][6 * i] = ny; E[2][6 * i + 1] = nx;
      E[3][6 * i + 4] = nx; E[4][6 * i + 3] = -ny; E[5][6 * i + 4] = ny; E[5][6 * i + 3] = -nx;
    }
    return E;
  }
  function quadOps(xy, xi, eta, J0i, detJ0) {
    const [N, dN] = q4(xi, eta), J = jac(dN, xy), detJ = det2(J), Ji = inv2(J), dx = dNdx(Ji, dN);
    const E = Bmb(dx, 4, 28);
    const dP = [[-2 * xi, 0], [0, -2 * eta]], dPx = dP.map(d => [(J0i[0][0] * d[0] + J0i[0][1] * d[1]) * detJ0 / detJ, (J0i[1][0] * d[0] + J0i[1][1] * d[1]) * detJ0 / detJ]);
    for (let k = 0; k < 2; k++) { const [px, py] = dPx[k]; E[0][24 + k] = px; E[2][24 + k] = py; E[1][26 + k] = py; E[2][26 + k] = px; }
    const cov = (k, a, b) => { const [Na, dNa] = q4(a, b); return shearCovRow(Na, dNa, jac(dNa, xy), k); };
    const ca = cov(0, 0, 1), cc = cov(0, 0, -1), cd = cov(1, 1, 0), cb = cov(1, -1, 0);
    const gx = new Float64Array(24), ge = new Float64Array(24);
    for (let j = 0; j < 24; j++) { gx[j] = 0.5 * (1 + eta) * ca[j] + 0.5 * (1 - eta) * cc[j]; ge[j] = 0.5 * (1 + xi) * cd[j] + 0.5 * (1 - xi) * cb[j]; }
    const Bs = [new Float64Array(24), new Float64Array(24)];
    for (let j = 0; j < 24; j++) { Bs[0][j] = Ji[0][0] * gx[j] + Ji[0][1] * ge[j]; Bs[1][j] = Ji[1][0] * gx[j] + Ji[1][1] * ge[j]; }
    return { E, Bs, detJ, N };
  }
  function triaOps(xy, r, s) {
    const N = [1 - r - s, r, s], J = jac(DNT, xy), detJ = det2(J), Ji = inv2(J), dx = dNdx(Ji, DNT);
    const E = Bmb(dx, 3, 18);
    const cov = (k, a, b) => shearCovRow([1 - a - b, a, b], DNT, J, k);
    const r1 = cov(0, 0.5, 0), s2 = cov(1, 0, 0.5), q3 = cov(1, 0.5, 0.5).map((v, j) => v - cov(0, 0.5, 0.5)[j]);
    const Bs = [new Float64Array(18), new Float64Array(18)];
    for (let j = 0; j < 18; j++) {
      const c = s2[j] - r1[j] - q3[j], gr = r1[j] + c * s, gs = s2[j] - c * r;
      Bs[0][j] = Ji[0][0] * gr + Ji[0][1] * gs; Bs[1][j] = Ji[1][0] * gr + Ji[1][1] * gs;
    }
    return { E, Bs, detJ, N };
  }
  // K += B^T C B * w  (B: rows Float64Array(n), C: r x r)
  function addBtCB(K, B, C, w, n) {
    const r = B.length, CB = Array.from({ length: r }, () => new Float64Array(n));
    for (let a = 0; a < r; a++) for (let b = 0; b < r; b++) { const c = C[a][b] * w; if (c) { const Bb = B[b], row = CB[a]; for (let j = 0; j < n; j++) row[j] += c * Bb[j]; } }
    for (let a = 0; a < r; a++) { const Ba = B[a], CBa = CB[a]; for (let i = 0; i < n; i++) { const bi = Ba[i]; if (bi) { const Ki = K[i]; for (let j = 0; j < n; j++) Ki[j] += bi * CBa[j]; } } }
  }
  const zerosM = (n, m) => Array.from({ length: n }, () => new Float64Array(m));
  function drilling(ed, gamma) {
    const n = ed.nodes.length, K = zerosM(6 * n, 6 * n), P = ed.xy;
    const pts = n === 4 ? GQ.map(([a, b]) => [a, b, 1]) : GT.map(([a, b]) => [a, b, 1 / 6]);
    for (const [a, b, w] of pts) {
      let N, dN; if (n === 4) [N, dN] = q4(a, b); else { N = [1 - a - b, a, b]; dN = DNT; }
      const J = jac(dN, P), detJ = det2(J), dx = dNdx(inv2(J), dN), row = new Float64Array(6 * n);
      for (let i = 0; i < n; i++) { row[6 * i] = 0.5 * dx[i][1]; row[6 * i + 1] = -0.5 * dx[i][0]; row[6 * i + 5] = N[i]; }
      const f = gamma * detJ * w;
      for (let i = 0; i < 6 * n; i++) if (row[i]) for (let j = 0; j < 6 * n; j++) K[i][j] += f * row[i] * row[j];
    }
    return K;
  }
  function triaShearFactor(ed) {
    const P = ed.xy; let h = 0;
    for (let i = 0; i < 3; i++) h = Math.max(h, Math.hypot(P[i][0] - P[(i + 1) % 3][0], P[i][1] - P[(i + 1) % 3][1]));
    const t = ed.thickness; return t * t / (t * t + TRIA_ALPHA * h * h);
  }
  function quadJ0(xy) { const [, dN0] = q4(0, 0), J0 = jac(dN0, xy); return [inv2(J0), det2(J0)]; }
  // Elements of the same shape and section have the same local stiffness (every element of a ring of the
  // tube, every element of a regular plate), so it is computed once per shape. kcache is per model.
  const ABD_ID = new WeakMap(); let abdNext = 1;
  function elementStiffness(ed, kcache) {
    const n = ed.nodes.length, xy = ed.xy, ABD = ed.ABD, H = ed.H;
    let kk = null;
    if (kcache) {
      let id = ABD_ID.get(ABD); if (!id) { id = abdNext++; ABD_ID.set(ABD, id); }
      kk = id + "|" + n + "|" + (n === 3 ? ed.thickness + "|" : "") + xy.map(p => p.map(v => v.toPrecision(13)).join(",")).join(";");
      const hit = kcache.get(kk);
      if (hit) { ed.area = hit.area; ed.K = hit.K; if (hit.cond) ed.cond = hit.cond; return; }
    }
    let K, area = 0;
    if (n === 4) {
      const [J0i, detJ0] = quadJ0(xy), K28 = zerosM(28, 28), Ks = zerosM(24, 24);
      for (const [xi, eta] of GQ) {
        const o = quadOps(xy, xi, eta, J0i, detJ0);
        if (o.detJ <= 0) throw new FEMError(`Element ${ed.eid}: the quad is folded or its corners are out of order (det J <= 0)`);
        addBtCB(K28, o.E, ABD, o.detJ, 28); addBtCB(Ks, o.Bs, H, o.detJ, 24); area += o.detJ;
      }
      const Kii = [24, 25, 26, 27].map(i => [24, 25, 26, 27].map(j => K28[i][j])), Kii_inv = invN(Kii);
      const Kic = [0, 1, 2, 3].map(a => Array.from({ length: 24 }, (_, j) => K28[24 + a][j]));
      const X = Kii_inv.map(r => Array.from({ length: 24 }, (_, j) => r.reduce((s, v, k) => s + v * Kic[k][j], 0)));     // Kii^-1 Kic
      K = zerosM(24, 24);
      for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) { let s = 0; for (let k = 0; k < 4; k++) s += Kic[k][i] * X[k][j]; K[i][j] = K28[i][j] - s + Ks[i][j]; }
      ed.cond = { Kii_inv, Kic };
    } else {
      const o = triaOps(xy, 1 / 3, 1 / 3);
      if (o.detJ <= 0) throw new FEMError(`Element ${ed.eid}: zero or negative area`);
      area = 0.5 * o.detJ; K = zerosM(18, 18); addBtCB(K, o.E, ABD, area, 18);
      const f = triaShearFactor(ed), Hs = H.map(r => r.map(v => v * f));
      for (const [r, s] of GT) { const q = triaOps(xy, r, s); addBtCB(K, q.Bs, Hs, q.detJ / 6, 18); }
    }
    const Kd = drilling(ed, DRILL * (ABD[0][0] + ABD[1][1] + ABD[2][2]) / 3);
    for (let i = 0; i < 6 * n; i++) for (let j = 0; j < 6 * n; j++) K[i][j] += Kd[i][j];
    ed.area = area; ed.K = K;
    if (kk) kcache.set(kk, { area, K, cond: ed.cond });
  }
  function thermalLoad(ed, NT, MT) {
    const n = ed.nodes.length, sig = NT.concat(MT);
    if (n === 4) {
      const [J0i, detJ0] = quadJ0(ed.xy), f28 = new Float64Array(28);
      for (const [xi, eta] of GQ) { const o = quadOps(ed.xy, xi, eta, J0i, detJ0); for (let a = 0; a < 6; a++) for (let j = 0; j < 28; j++) f28[j] += o.E[a][j] * sig[a] * o.detJ; }
      const { Kii_inv, Kic } = ed.cond, y = Kii_inv.map(r => r.reduce((s, v, k) => s + v * f28[24 + k], 0));
      return { f: Array.from({ length: 24 }, (_, j) => f28[j] - Kic.reduce((s, row, k) => s + row[j] * y[k], 0)), fi: Array.from(f28.slice(24)) };
    }
    const o = triaOps(ed.xy, 1 / 3, 1 / 3), f = new Array(18).fill(0);
    for (let a = 0; a < 6; a++) for (let j = 0; j < 18; j++) f[j] += o.E[a][j] * sig[a] * 0.5 * o.detJ;
    return { f, fi: null };
  }
  function elementStrains(ed, ul, fi) {
    if (ed.nodes.length === 4) {
      const [J0i, detJ0] = quadJ0(ed.xy), o = quadOps(ed.xy, 0, 0, J0i, detJ0), { Kii_inv, Kic } = ed.cond;
      const rhs = [0, 1, 2, 3].map(k => (fi ? fi[k] : 0) - Kic[k].reduce((s, v, j) => s + v * ul[j], 0));
      const alpha = Kii_inv.map(r => r.reduce((s, v, k) => s + v * rhs[k], 0)), u28 = ul.concat(alpha);
      const g = o.E.map(r => r.reduce((s, v, j) => s + v * u28[j], 0));
      return [g.slice(0, 3), g.slice(3), o.Bs.map(r => r.reduce((s, v, j) => s + v * ul[j], 0))];
    }
    const o = triaOps(ed.xy, 1 / 3, 1 / 3), g = o.E.map(r => r.reduce((s, v, j) => s + v * ul[j], 0));
    return [g.slice(0, 3), g.slice(3), o.Bs.map(r => r.reduce((s, v, j) => s + v * ul[j], 0))];
  }
  function pressureNodal(ed, p, d) {
    const n = ed.nodes.length, f = Array.from({ length: n }, () => [0, 0, 0]); d = d || [0, 0, 1];
    if (n === 4) for (const [xi, eta] of GQ) {
      const [N, dN] = q4(xi, eta), detJ = det2(jac(dN, ed.xy)), pv = N.reduce((s, v, i) => s + v * p[i], 0);
      for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) f[i][k] += N[i] * pv * detJ * d[k];
    } else for (const [r, s] of GT) {
      const N = [1 - r - s, r, s], detJ = det2(jac(DNT, ed.xy)), pv = N.reduce((a, v, i) => a + v * p[i], 0);
      for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) f[i][k] += N[i] * pv * detJ / 6 * d[k];
    }
    return f;
  }

  // ------------------------------------------------------------------ model preparation
  function prepare(m) {
    const secs = buildSections(m), gids = [...m.grids.keys()].sort((a, b) => a - b), gindex = new Map(gids.map((g, i) => [g, i]));
    const notes = [...secs.values()].flatMap(s => s.notes), els = [], cache = new Map(), kcache = new Map();
    for (const eid of [...m.shells.keys()].sort((a, b) => a - b)) {
      const e = m.shells.get(eid), X = e.nodes.map(g => m.grids.get(g).xb);
      let fr; try { fr = elementFrame(X); } catch (err) { throw new FEMError(`Element ${eid}: ${err.message}`); }
      const sec = secs.get(e.pid), phi = materialAngle(e, m, fr.L, fr.xy, fr.c), offset = e.zoffs + sec.z0 + sec.h / 2;
      const key = `${e.pid}|${phi.toFixed(9)}|${offset.toPrecision(12)}`;
      if (!cache.has(key)) cache.set(key, sectionMatrices(sec, phi, offset));
      const { ABD, H, lam } = cache.get(key);
      const ed = { eid, kind: e.kind, nodes: e.nodes.slice(), pid: e.pid, L: fr.L, centre: fr.c, xy: fr.xy, phi, offset, ABD, H, lam, thickness: sec.h, warp: 0 };
      if (X.length === 4) { const diag = 0.5 * (norm3(sub3(X[2], X[0])) + norm3(sub3(X[3], X[1]))); ed.warp = Math.max(...fr.xy.map(p => Math.abs(p[2]))) / diag; }
      elementStiffness(ed, kcache); els.push(ed);
    }
    const warped = els.filter(e => e.warp > 0.05).map(e => e.eid);
    if (warped.length) notes.push(`${warped.length} CQUAD4 elements are warped more than 5% of their diagonal (e.g. ${warped.slice(0, 5).join(", ")}); flat elements are projected onto their mean plane`);
    const nodeT = new Map();
    for (const g of gids) { const gr = m.grids.get(g); if (gr.cd) nodeT.set(g, m.coords.get(gr.cd).triadAt(gr.xb)); }
    // element matrices in the grids' displacement systems (6n x 6n), kept for assembly and reactions
    for (const ed of els) { ed.T = elemT(nodeT, ed); ed.Kg = TtKT(ed.T, ed.K); }
    return { model: m, gids, gindex, sections: secs, elements: els, nodeT, notes };
  }
  function elemT(nodeT, ed) {
    const n = ed.nodes.length, T = zerosM(6 * n, 6 * n);
    ed.nodes.forEach((g, i) => {
      const R = nodeT.has(g) ? matMul(ed.L, matT(nodeT.get(g))) : ed.L;
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) { T[6 * i + a][6 * i + b] = R[a][b]; T[6 * i + 3 + a][6 * i + 3 + b] = R[a][b]; }
    });
    return T;
  }
  function TtKT(T, K) {
    const n = K.length, KT = zerosM(n, n), out = zerosM(n, n);
    for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) { const v = K[i][k]; if (v) { const Tk = T[k], r = KT[i]; for (let j = 0; j < n; j++) r[j] += v * Tk[j]; } }
    for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) { const t = T[k][i]; if (t) { const r = KT[k], o = out[i]; for (let j = 0; j < n; j++) o[j] += t * r[j]; } }
    return out;
  }
  const mulT = (T, v) => T.map(r => r.reduce((s, x, j) => s + x * v[j], 0));         // T v
  const mulTt = (T, v) => { const n = T.length, o = new Array(n).fill(0); for (let k = 0; k < n; k++) if (v[k]) for (let i = 0; i < n; i++) o[i] += T[k][i] * v[k]; return o; };   // T^T v

  // ------------------------------------------------------------------ loads
  function setMembers(m, sid) {
    if (sid === null || sid === undefined) return [];
    if (m.combos.has(sid)) { const c = m.combos.get(sid); return c.parts.map(([s, l]) => [c.scale * s, l]); }
    return [[1, sid]];
  }
  function loadVector(fm, sid) {
    const m = fm.model, ng = fm.gids.length, fb = Array.from({ length: ng }, () => new Array(6).fill(0));
    const byid = new Map(fm.elements.map(e => [e.eid, e]));
    for (const [scale, s] of setMembers(m, sid)) {
      for (const pl of m.pointLoads.filter(p => p.sid === s)) {
        const g = m.grids.get(pl.gid); if (!g) throw new FEMError(`${pl.kind === "F" ? "FORCE" : "MOMENT"} on undefined grid ${pl.gid}`);
        let v;
        if (!pl.g12) { const cs = m.coords.get(pl.cid); if (!cs) throw new FEMError(`Load on grid ${pl.gid}: coordinate system ${pl.cid} is not defined`); v = scl3(matVec(matT(cs.triadAt(g.xb)), pl.vec), pl.scale); }
        else {
          const name = (pl.kind === "F" ? "FORCE" : "MOMENT") + (pl.g12.length === 2 ? "1" : "2"), miss = pl.g12.filter(i => !m.grids.has(i));
          if (miss.length) throw new FEMError(`${name} on grid ${pl.gid}: direction grid(s) ${miss.join(", ")} not defined`);
          const X = pl.g12.map(i => m.grids.get(i).xb), d = X.length === 2 ? sub3(X[1], X[0]) : cross(sub3(X[1], X[0]), sub3(X[3], X[2]));
          if (!norm3(d)) throw new FEMError(`${name} on grid ${pl.gid}: the direction grids give a zero-length direction`);
          v = scl3(unit3(d), pl.scale);
        }
        const k = pl.kind === "F" ? 0 : 3, row = fb[fm.gindex.get(pl.gid)];
        for (let j = 0; j < 3; j++) row[k + j] += scale * v[j];
      }
      for (const pr of m.pressures.filter(p => p.sid === s)) for (const eid of pr.eids) {
        const ed = byid.get(eid); if (!ed) continue;
        let d = null;
        if (pr.n) { const cs = m.coords.get(pr.cid); const nb = unit3(matVec(matT(cs.triadAt(ed.centre)), pr.n)); d = matVec(ed.L, nb); }
        const fl = pressureNodal(ed, pr.p, d);
        ed.nodes.forEach((g, i) => { const v = matVec(matT(ed.L), fl[i]), row = fb[fm.gindex.get(g)]; for (let j = 0; j < 3; j++) row[j] += scale * v[j]; });
      }
      for (const gp of m.gridPressures.filter(p => p.sid === s)) {
        const X = gp.gids.map(g => m.grids.get(g).xb);
        const nv = X.length === 3 ? scl3(cross(sub3(X[1], X[0]), sub3(X[2], X[0])), 0.5) : scl3(cross(sub3(X[2], X[0]), sub3(X[3], X[1])), 0.5);
        for (const g of gp.gids) { const row = fb[fm.gindex.get(g)]; for (let j = 0; j < 3; j++) row[j] += scale * gp.p * nv[j] / X.length; }
      }
      for (const gr of m.gravity.filter(p => p.sid === s)) {
        const cs = m.coords.get(gr.cid), acc = scl3(matVec(matT(cs.T), gr.n), gr.a), masses = new Array(ng).fill(0);
        for (const ed of fm.elements) { const mm = fm.sections.get(ed.pid).massPerArea * ed.area; for (const g of ed.nodes) masses[fm.gindex.get(g)] += mm / ed.nodes.length; }
        for (const [g, mm] of m.masses) if (fm.gindex.has(g)) masses[fm.gindex.get(g)] += mm;
        if (!masses.some(v => v)) throw new FEMError("GRAV needs mass: give the materials a density (RHO) or add CONM2 masses");
        masses.forEach((mm, i) => { for (let j = 0; j < 3; j++) fb[i][j] += scale * mm * acc[j]; });
      }
    }
    const f = new Float64Array(6 * ng);
    fm.gids.forEach((g, i) => {
      const T = fm.nodeT.get(g), a = fb[i].slice(0, 3), b = fb[i].slice(3);
      const fa = T ? matVec(T, a) : a, fbb = T ? matVec(T, b) : b;
      for (let j = 0; j < 3; j++) { f[6 * i + j] = fa[j]; f[6 * i + 3 + j] = fbb[j]; }
    });
    return { f, basic: fb };
  }
  function sectionTref(fm, sec) {
    const m = fm.model;
    if (sec.kind === "PCOMP") { const p = m.pcomps.get(sec.pid); if (p.tref) return p.tref; const mid = sec.plies[0][3]; return m.mat8.has(mid) ? m.mat8.get(mid).tref : m.mat1.get(mid).tref; }
    const mid = sec.iso.mid; return m.mat1.has(mid) ? m.mat1.get(mid).tref : m.mat8.get(mid).tref;
  }
  function elementTemperatures(fm, sc) {
    const m = fm.model, out = new Map(); if (sc.tempLoad === null || sc.tempLoad === undefined) return out;
    const tl = m.temps.get(sc.tempLoad) || new Map(), tdl = m.tempd.has(sc.tempLoad) ? m.tempd.get(sc.tempLoad) : null;
    const hasInit = sc.tempInit !== null && sc.tempInit !== undefined;
    const ti = hasInit ? (m.temps.get(sc.tempInit) || new Map()) : null, tdi = hasInit && m.tempd.has(sc.tempInit) ? m.tempd.get(sc.tempInit) : null;
    for (const ed of fm.elements) {
      const Ts = ed.nodes.map(g => (tl.has(g) ? tl.get(g) : tdl)); if (Ts.some(t => t === null)) continue;
      const T = Ts.reduce((s, v) => s + v, 0) / Ts.length; let T0;
      if (ti) { const T0s = ed.nodes.map(g => (ti.has(g) ? ti.get(g) : tdi)); T0 = T0s.some(t => t === null) ? 0 : T0s.reduce((s, v) => s + v, 0) / T0s.length; }
      else T0 = sectionTref(fm, fm.sections.get(ed.pid));
      out.set(ed.eid, T - T0);
    }
    return out;
  }
  function thermalVector(fm, dTel) {
    const f = new Float64Array(6 * fm.gids.length), res = new Map();
    for (const ed of fm.elements) {
      const dT = dTel.get(ed.eid) || 0; if (!dT) continue;
      const [NT, MT] = thermalResultants(fm.sections.get(ed.pid), ed.lam, dT, ed.offset); res.set(ed.eid, [NT, MT]);
      const { f: fl, fi } = thermalLoad(ed, NT, MT); ed.thermalFi = fi;
      const fg = mulTt(ed.T, fl);
      ed.nodes.forEach((g, i) => { const j = 6 * fm.gindex.get(g); for (let k = 0; k < 6; k++) f[j + k] += fg[6 * i + k]; });
    }
    return { f, res };
  }

  // ------------------------------------------------------------------ constraints
  function spcDofs(fm, sid) {
    const m = fm.model, out = new Map();
    fm.gids.forEach((g, i) => { for (const ch of m.grids.get(g).ps) out.set(6 * i + +ch - 1, 0); });
    if (sid === null || sid === undefined) return out;
    const sets = m.spcadds.has(sid) ? m.spcadds.get(sid) : [sid], known = new Set(m.spcs.map(s => s[0]));
    for (const s of sets) if (!known.has(s) && !m.spcadds.has(s)) fm.notes.push(`SPC set ${s} has no SPC or SPC1 cards`);
    for (const s of sets) for (const [sid_, g, cc, val] of m.spcs) {
      if (sid_ !== s) continue;
      if (!fm.gindex.has(g)) throw new FEMError(`SPC on undefined grid ${g}`);
      for (const ch of cc) out.set(6 * fm.gindex.get(g) + +ch - 1, val);
    }
    return out;
  }
  function enforcedFromSpcd(fm, sid, spc) {
    for (const [scale, s] of setMembers(fm.model, sid)) for (const [sid_, g, cc, val] of fm.model.spcds) if (sid_ === s) for (const ch of cc) {
      const d = 6 * fm.gindex.get(g) + +ch - 1;
      if (!spc.has(d)) throw new FEMError(`SPCD on grid ${g} component ${ch} needs that DOF in the SPC set`);
      spc.set(d, scale * val);
    }
  }
  const skew = r => [[0, -r[2], r[1]], [r[2], 0, -r[0]], [-r[1], r[0], 0]];
  function mpcEquations(fm) {
    const m = fm.model, eqs = new Map(), Tn = g => fm.nodeT.get(g) || [[1, 0, 0], [0, 1, 0], [0, 0, 1]], dof = (g, k) => 6 * fm.gindex.get(g) + k;
    const rowOf = (M, k) => M[k];
    for (const r of m.rbe2) {
      if (!fm.gindex.has(r.gn)) throw new FEMError(`RBE2 ${r.eid}: independent grid ${r.gn} is not defined`);
      const xn = m.grids.get(r.gn).xb, Tind = Tn(r.gn), TindT = matT(Tind);
      for (const gm of r.gms) {
        if (!fm.gindex.has(gm)) throw new FEMError(`RBE2 ${r.eid}: dependent grid ${gm} is not defined`);
        const Td = Tn(gm), d = sub3(m.grids.get(gm).xb, xn), sk = skew(d);
        const Mt = [0, 1, 2].map(i => [0, 1, 2].map(j => (i === j ? 1 : 0)).concat(sk[i].map(v => -v)));
        const Mr = [0, 1, 2].map(i => [0, 0, 0].concat([0, 1, 2].map(j => (i === j ? 1 : 0))));
        for (const ch of r.cm) {
          const k = +ch - 1, M = matMul(Td, k < 3 ? Mt : Mr), row = rowOf(M, k % 3);
          // row (1x6 basic of [u_n, th_n]) times block-diag(Tind^T, Tind^T)
          const coef = [0, 1, 2, 3, 4, 5].map(j => { const blk = j < 3 ? 0 : 3; let s = 0; for (let q = 0; q < 3; q++) s += row[blk + q] * TindT[q][j - blk]; return s; });
          const eq = new Map(); coef.forEach((v, j) => { if (Math.abs(v) > 1e-14) eq.set(dof(r.gn, j), v); });
          eqs.set(dof(gm, k), eq);
        }
      }
    }
    for (const r of m.rbe3) {
      if (!fm.gindex.has(r.ref)) throw new FEMError(`RBE3 ${r.eid}: reference grid ${r.ref} is not defined`);
      const xr = m.grids.get(r.ref).xb, pts = [];
      for (const [w, cc, gs] of r.groups) for (const g of gs) pts.push([w, cc, g]);
      if (!pts.length) throw new FEMError(`RBE3 ${r.eid}: no independent grids`);
      const Lc = pts.reduce((s, [, , g]) => s + norm3(sub3(m.grids.get(g).xb, xr)), 0) / pts.length || 1;
      const A = Array.from({ length: 6 }, () => new Array(6).fill(0)), rows = [];
      for (const [w, cc, g] of pts) {
        if (!fm.gindex.has(g)) throw new FEMError(`RBE3 ${r.eid}: independent grid ${g} is not defined`);
        const d = sub3(m.grids.get(g).xb, xr), sk = skew(d), Tg = Tn(g);
        const S1 = [0, 1, 2].map(i => [0, 1, 2].map(j => (i === j ? 1 : 0)).concat(sk[i].map(v => -v)));
        const S2 = [0, 1, 2].map(i => [0, 0, 0].concat([0, 1, 2].map(j => (i === j ? 1 : 0))));
        for (const ch of cc) {
          const k = +ch - 1, srow = matMul(Tg, k < 3 ? S1 : S2)[k % 3], wk = w * (k < 3 ? 1 : Lc * Lc);
          for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) A[i][j] += wk * srow[i] * srow[j];
          rows.push([wk, srow, dof(g, k)]);
        }
      }
      let Ai; try { Ai = invN(A); } catch (e) { throw new FEMError(`RBE3 ${r.eid}: the independent grids cannot define the reference motion (use at least three grids that are not in a line)`); }
      const G = rows.map(([wk, srow]) => Ai.map(rr => rr.reduce((s, v, j) => s + v * wk * srow[j], 0)));   // per independent dof: 6-vector
      const Tr = Tn(r.ref);
      for (const ch of r.refc) {
        const k = +ch - 1, eq = new Map();
        rows.forEach(([, , dInd], j) => {
          const g6 = G[j], v3 = k < 3 ? g6.slice(0, 3) : g6.slice(3), c = dot3(Tr[k % 3], v3);
          if (Math.abs(c) > 1e-14) eq.set(dInd, (eq.get(dInd) || 0) + c);
        });
        eqs.set(dof(r.ref, k), eq);
      }
    }
    for (let it = 0; it < 50; it++) {
      let changed = false;
      for (const [dep, eq] of eqs) {
        if (![...eq.keys()].some(i => eqs.has(i))) continue;
        const nw = new Map();
        for (const [i, c] of eq) {
          if (eqs.has(i)) { if (i === dep) throw new FEMError("Rigid elements form a loop"); for (const [j, cj] of eqs.get(i)) nw.set(j, (nw.get(j) || 0) + c * cj); }
          else nw.set(i, (nw.get(i) || 0) + c);
        }
        eqs.set(dep, nw); changed = true;
      }
      if (!changed) return eqs;
    }
    throw new FEMError("Rigid elements form a loop or a chain deeper than 50");
  }

  // ------------------------------------------------------------------ equation solver
  // reduced DOFs = all grid DOFs not eliminated by rigid elements; dofMap[d] = [[reducedIndex, coef], ...]
  function reducedMap(ndof, eqs) {
    const indep = [], col = new Int32Array(ndof).fill(-1);
    for (let d = 0; d < ndof; d++) if (!eqs.has(d)) { col[d] = indep.length; indep.push(d); }
    const map = new Array(ndof);
    for (let d = 0; d < ndof; d++) map[d] = eqs.has(d) ? [...eqs.get(d)].map(([i, c]) => [col[i], c]) : [[col[d], 1]];
    return { indep, map };
  }
  function elementReducedDofs(fm, ed, map) {
    const out = [];
    ed.nodes.forEach(g => { const b = 6 * fm.gindex.get(g); for (let k = 0; k < 6; k++) out.push(map[b + k]); });
    return out;
  }
  function rcmOrder(nfree, adj) {
    // reverse Cuthill-McKee over the free-DOF graph (adj: array of Sets)
    const deg = adj.map(s => s.size), seen = new Uint8Array(nfree), order = [];
    const byDeg = [...Array(nfree).keys()].sort((a, b) => deg[a] - deg[b]);
    for (const s0 of byDeg) {
      if (seen[s0]) continue;
      // pseudo-peripheral start: BFS twice from the lowest-degree node of the component
      let start = s0;
      for (let pass = 0; pass < 2; pass++) {
        const lvl = new Int32Array(nfree).fill(-1), q = [start]; lvl[start] = 0; let last = start;
        for (let h = 0; h < q.length; h++) { const v = q[h]; for (const w of adj[v]) if (lvl[w] < 0) { lvl[w] = lvl[v] + 1; q.push(w); last = w; } }
        start = last;
      }
      const q = [start]; seen[start] = 1;
      for (let h = 0; h < q.length; h++) {
        const v = q[h], nb = [...adj[v]].filter(w => !seen[w]).sort((a, b) => deg[a] - deg[b]);
        for (const w of nb) { seen[w] = 1; q.push(w); }
      }
      order.push(...q);
    }
    return order.reverse();
  }
  // Factorize the free-free stiffness for one set of constrained DOFs (the values of enforced motions only
  // change the right-hand side, so every subcase with the same SPC set, and the thermal solve, reuse it).
  function factorize(fm, spcKeys, eqs, red, progress) {
    const { indep, map } = red, nr = indep.length;
    for (const d of spcKeys) if (eqs.has(d)) throw new FEMError(`Grid ${fm.gids[Math.floor(d / 6)]} component ${d % 6 + 1} is both constrained (SPC) and dependent in a rigid element`);
    const edofs = fm.edofs || (fm.edofs = fm.elements.map(ed => elementReducedDofs(fm, ed, map)));
    // reduced diagonal for AUTOSPC (DOFs with no stiffness, e.g. drilling at a grid with no shell)
    const diag = new Float64Array(nr);
    fm.elements.forEach((ed, e) => {
      const K = ed.Kg, ds = edofs[e];
      for (let a = 0; a < ds.length; a++) for (let b = 0; b < ds.length; b++) { const kab = K[a][b]; if (!kab) continue;
        for (const [ia, ca] of ds[a]) for (const [ib, cb] of ds[b]) if (ia === ib) diag[ia] += ca * cb * kab; }
    });
    const isFixed = new Uint8Array(nr); for (const d of spcKeys) isFixed[map[d][0][0]] = 1;
    let scale = 0; for (let i = 0; i < nr; i++) scale = Math.max(scale, Math.abs(diag[i]));
    const auto = [];
    for (let i = 0; i < nr; i++) if (!isFixed[i] && Math.abs(diag[i]) <= 1e-12 * scale) { isFixed[i] = 1; auto.push(indep[i]); }
    const freeList = []; for (let i = 0; i < nr; i++) if (!isFixed[i]) freeList.push(i);
    if (!freeList.length) throw new FEMError("Every degree of freedom is constrained");
    const fixed = []; for (let i = 0; i < nr; i++) if (isFixed[i]) fixed.push(i);
    // free-DOF graph, reverse Cuthill-McKee order, skyline profile
    const fpos = new Int32Array(nr).fill(-1); freeList.forEach((i, k) => { fpos[i] = k; });
    const nf = freeList.length, adj = Array.from({ length: nf }, () => new Set());
    for (const ds of edofs) {
      const fr = [...new Set(ds.flat().map(([i]) => fpos[i]).filter(k => k >= 0))];
      for (const a of fr) for (const b of fr) if (a !== b) adj[a].add(b);
    }
    const order = rcmOrder(nf, adj), pos = new Int32Array(nf); order.forEach((k, p) => { pos[k] = p; });
    const P = new Int32Array(nr).fill(-1); for (let i = 0; i < nr; i++) if (fpos[i] >= 0) P[i] = pos[fpos[i]];
    const top = new Int32Array(nf); for (let j = 0; j < nf; j++) top[j] = j;
    for (const ds of edofs) {
      const ps = [...new Set(ds.flat().map(([i]) => P[i]).filter(k => k >= 0))];
      let mn = Infinity; for (const p of ps) mn = Math.min(mn, p);
      for (const p of ps) if (mn < top[p]) top[p] = mn;
    }
    const start = new Float64Array(nf + 1); for (let j = 0; j < nf; j++) start[j + 1] = start[j] + (j - top[j] + 1);
    const start32 = start[nf] < 2147483647 ? Int32Array.from(start) : null;   // integer offsets let the inner loop stay in integer math
    const nnz = start[nf];
    if (nnz > 1.5e8) throw new FEMError(`This model needs about ${Math.round(nnz * 8 / 1e6)} MB for the equation solver, more than the app uses; run it with the Python command line (crago-cla fem model.bdf), which uses a sparse solver`);
    const a = new Float64Array(nnz), at = (r, c) => start[c] + (r - top[c]);
    const cRow = [], cCol = [], cVal = [];          // free-fixed coupling, for enforced motion on the right-hand side
    fm.elements.forEach((ed, e) => {
      const K = ed.Kg, ds = edofs[e];
      for (let A = 0; A < ds.length; A++) for (let B = 0; B < ds.length; B++) {
        const kab = K[A][B]; if (!kab) continue;
        for (const [ia, ca] of ds[A]) { const pa = P[ia]; if (pa < 0) continue;
          for (const [ib, cb] of ds[B]) { const pb = P[ib], v = ca * cb * kab;
            if (pb < 0) { cRow.push(pa); cCol.push(ib); cVal.push(v); } else if (pa <= pb) a[at(pa, pb)] += v; } }
      }
    });
    // LDL^T, column by column (Bathe's active-column solver)
    const kd = new Float64Array(nf); for (let j = 0; j < nf; j++) kd[j] = a[at(j, j)];
    const tick = Math.max(1, Math.floor(nf / 20));
    const st = start32 || start;
    for (let j = 0; j < nf; j++) {
      if (progress && j % tick === 0) progress(j / nf);
      const tj = top[j], sj = st[j], qj = sj - tj;
      for (let i = tj + 1; i < j; i++) {
        const ti = top[i], lo = ti > tj ? ti : tj, pi = st[i] - ti;
        // dot product of the active parts of columns i and j, four accumulators
        let s0 = 0, s1 = 0, s2 = 0, s3 = 0, k = lo;
        for (const k4 = i - 3; k < k4; k += 4) {
          s0 += a[pi + k] * a[qj + k]; s1 += a[pi + k + 1] * a[qj + k + 1];
          s2 += a[pi + k + 2] * a[qj + k + 2]; s3 += a[pi + k + 3] * a[qj + k + 3];
        }
        for (; k < i; k++) s0 += a[pi + k] * a[qj + k];
        a[qj + i] -= (s0 + s1) + (s2 + s3);
      }
      let dj = a[sj + j - tj];
      for (let i = tj; i < j; i++) { const g = a[sj + i - tj], l = g / a[at(i, i)]; dj -= l * g; a[sj + i - tj] = l; }
      if (!(dj > 1e-12 * Math.abs(kd[j])) || !isFinite(dj)) {
        const d = indep[freeList[order[j]]];
        throw new FEMError(`The model is not fully supported (a mechanism): the stiffness matrix is singular at grid ${fm.gids[Math.floor(d / 6)]} component ${d % 6 + 1}. Check that the SPC set stops all six rigid-body motions.`);
      }
      a[sj + j - tj] = dj;
    }
    const ndof = 6 * fm.gids.length;
    function solveFor(f, spcVals) {
      const us = new Float64Array(nr); if (spcVals) for (const [d, v] of spcVals) if (v) us[map[d][0][0]] = v;
      const x = new Float64Array(nf);
      for (let d = 0; d < ndof; d++) if (f[d]) for (const [i, c] of map[d]) { const p = P[i]; if (p >= 0) x[p] += c * f[d]; }
      for (let k = 0; k < cVal.length; k++) { const u = us[cCol[k]]; if (u) x[cRow[k]] -= cVal[k] * u; }
      for (let j = 0; j < nf; j++) { const tj = top[j], sj = start[j]; let s = 0; for (let i = tj; i < j; i++) s += a[sj + i - tj] * x[i]; x[j] -= s; }
      for (let j = 0; j < nf; j++) x[j] /= a[at(j, j)];
      for (let j = nf - 1; j >= 0; j--) { const tj = top[j], sj = start[j], xj = x[j]; for (let i = tj; i < j; i++) x[i] -= a[sj + i - tj] * xj; }
      const ur = us; freeList.forEach((i, k) => { ur[i] = x[P[i]]; });
      const u = new Float64Array(ndof);
      for (let d = 0; d < ndof; d++) { let s = 0; for (const [i, c] of map[d]) s += c * ur[i]; u[d] = s; }
      if (!u.every(Number.isFinite)) throw new FEMError("The solution is not finite: the model is not fully supported (a mechanism)");
      return u;
    }
    return { solve: solveFor, auto, fixed, edofs, nfree: nf, profile: nnz };
  }

  // ------------------------------------------------------------------ solve
  function solve(model, opts = {}) {
    const crit = opts.criterion || "hashin", f12 = opts.f12 ?? -0.5, ha = opts.ha ?? 0, progress = opts.onProgress || (() => {});
    if (!LL.CRITERIA.includes(crit)) throw new FEMError(`Unknown criterion ${crit}`);
    if (!model.shells.size) throw new FEMError("The model has no CQUAD4 or CTRIA3 elements");
    progress("Building element matrices", 0);
    const fm = opts.fm || prepare(model), ndof = 6 * fm.gids.length, eqs = mpcEquations(fm), red = reducedMap(ndof, eqs), out = [];
    const factors = new Map(), todo = model.subcases.filter(sc => !opts.subcases || opts.subcases.includes(sc.sid));
    todo.forEach((sc, k) => {
      const stage = s => `${s}${todo.length > 1 ? ` (subcase ${sc.sid}, ${k + 1} of ${todo.length})` : ""}`;
      const notes = [], { f: fm_, basic } = loadVector(fm, sc.load), spc = spcDofs(fm, sc.spc);
      enforcedFromSpcd(fm, sc.load, spc);
      const dTel = elementTemperatures(fm, sc);
      if (opts.dT) for (const ed of fm.elements) dTel.set(ed.eid, (dTel.get(ed.eid) || 0) + opts.dT);
      const { f: ft, res: thRes } = thermalVector(fm, dTel), thermal = thRes.size > 0;
      const hasMech = fm_.some(v => v) || [...spc.values()].some(v => v);
      if (!hasMech && !thermal) notes.push("This subcase has no loads");
      const key = [...spc.keys()].sort((p, q) => p - q).join(",");
      if (!factors.has(key)) factors.set(key, factorize(fm, [...spc.keys()], eqs, red, x => progress(stage("Solving the equations"), x)));
      const fac = factors.get(key);
      progress(stage("Solving the equations"), 1);
      const um = fac.solve(fm_, spc), ut = thermal ? fac.solve(ft, null) : new Float64Array(ndof);
      const sm = { u: um, auto: fac.auto, fixed: fac.fixed, edofs: fac.edofs };
      if (sm.auto.length) notes.push(`${sm.auto.length} degrees of freedom had no stiffness and were fixed (AUTOSPC), e.g. grid ${fm.gids[Math.floor(sm.auto[0] / 6)]} component ${sm.auto[0] % 6 + 1}`);
      const u = sm.u.map((v, i) => v + ut[i]), fall = fm_.map((v, i) => v + ft[i]);
      // reactions in the reduced set (rigid elements pass forces through): r = T^T (K u - f) at the fixed DOFs
      const rred = new Float64Array(red.indep.length);
      fm.elements.forEach((ed, e) => {
        const ue = []; ed.nodes.forEach(g => { const b = 6 * fm.gindex.get(g); for (let k = 0; k < 6; k++) ue.push(u[b + k]); });
        const ke = ed.Kg.map(r => r.reduce((s, v, j) => s + v * ue[j], 0));
        sm.edofs[e].forEach((terms, a) => { for (const [i, c] of terms) rred[i] += c * ke[a]; });
      });
      for (let d = 0; d < ndof; d++) if (fall[d]) for (const [i, c] of red.map[d]) rred[i] -= c * fall[d];
      const reactions = new Map(), rsum = new Array(6).fill(0);
      for (const i of sm.fixed) { const d = red.indep[i], g = fm.gids[Math.floor(d / 6)]; if (!reactions.has(g)) reactions.set(g, new Array(6).fill(0)); reactions.get(g)[d % 6] = rred[i]; }
      for (const [g, rv] of reactions) {
        const T = fm.nodeT.get(g), f3 = T ? matVec(matT(T), rv.slice(0, 3)) : rv.slice(0, 3), m3 = T ? matVec(matT(T), rv.slice(3)) : rv.slice(3);
        const x = model.grids.get(g).xb, mm = add3(m3, cross(x, f3)); for (let k = 0; k < 3; k++) { rsum[k] += f3[k]; rsum[3 + k] += mm[k]; }
      }
      const applied = new Array(6).fill(0);
      fm.gids.forEach((g, i) => { const fb = basic[i], x = model.grids.get(g).xb, mm = add3(fb.slice(3), cross(x, fb.slice(0, 3))); for (let k = 0; k < 3; k++) { applied[k] += fb[k]; applied[3 + k] += mm[k]; } });
      const disp = fm.gids.map((g, i) => Array.from(u.slice(6 * i, 6 * i + 6)));
      const dispB = disp.map((d, i) => { const T = fm.nodeT.get(fm.gids[i]); return T ? matVec(matT(T), d.slice(0, 3)).concat(matVec(matT(T), d.slice(3))) : d.slice(); });
      const els = recover(fm, sm.u, ut, dTel, thRes, crit, f12, ha, opts.residualDT || 0, x => progress(stage("Checking every ply"), x));
      if (opts.residualDT) notes.push(`Cure residual stresses for a temperature change of ${+opts.residualDT.toPrecision(6)} are included in every composite ply (free laminate, not restrained by the supports)`);
      let critical = null; for (const e of els) if (isFinite(e.R) && (!critical || e.R < critical.R)) critical = e;
      out.push({ sid: sc.sid, label: sc.label, disp, dispBasic: dispB, reactions, applied, reactionSum: rsum, elements: els, critical, thermal, notes: notes.concat(fm.notes) });
    });
    return { fm, criterion: crit, subcases: out, dofs: ndof, freeDofs: [...factors.values()].map(f => f.nfree) };
  }

  // ------------------------------------------------------------------ recovery and ply checks
  const FE_LOC = ["bottom", "mid", "top"], NO_DAMAGE = new Set();
  const W0 = new Float64Array(6), W1 = new Float64Array(6), SF = [0, 0, 0], EF = [0, 0, 0];
  function recover(fm, um, ut, dTel, thRes, crit, f12, ha, dTres, progress) {
    const out = [], tick = Math.max(1, Math.floor(fm.elements.length / 20));
    for (const ed of fm.elements) {
      if (progress && out.length % tick === 0) progress(out.length / fm.elements.length);
      const sec = fm.sections.get(ed.pid), dT = dTel.get(ed.eid) || 0, res = [];
      for (const [u, thermal] of [[um, false], [ut, true]]) {
        const ug = []; ed.nodes.forEach(g => { const b = 6 * fm.gindex.get(g); for (let k = 0; k < 6; k++) ug.push(u[b + k]); });
        const ul = mulT(ed.T, ug);
        let NT = [0, 0, 0], MT = [0, 0, 0], fi = null;
        if (thermal && thRes.has(ed.eid)) { [NT, MT] = thRes.get(ed.eid); fi = ed.thermalFi; }
        const [e0, k, g] = elementStrains(ed, ul, fi), ek = e0.concat(k);
        const NM = ed.ABD.map((r, i) => r.reduce((s, v, j) => s + v * ek[j], 0) - (i < 3 ? NT[i] : MT[i - 3]));
        const Q = [ed.H[0][0] * g[0] + ed.H[0][1] * g[1], ed.H[1][0] * g[0] + ed.H[1][1] * g[1]];
        res.push(NM.concat(Q));
      }
      const [fmech, fth] = res, er = { eid: ed.eid, kind: ed.kind, pid: ed.pid, forces: fmech.map((v, i) => v + fth[i]), forcesMech: fmech, forcesTh: fth, dT, R: Infinity, mode: "", ply: 0, location: "", plies: [], note: "" };
      out.push(er);
      const e_ = ed.offset, mid = fr => [fr.slice(0, 3), [0, 1, 2].map(i => fr[3 + i] - e_ * fr[i])];
      const [Nm, Mm] = mid(fmech), [Nt, Mt] = mid(fth);
      if (sec.kind === "PSHELL") { pshellCheck(er, sec, Nm, Mm, Nt, Mt, dT); continue; }
      // CLT is linear, so the residual (thermal) and mechanical ply states are weighted sums of the laminate's unit
      // responses (cached per laminate) instead of a full solve per element
      const U = LL.laminateUnits(ed.lam), c0 = [Nt[0], Nt[1], Nt[2], Mt[0], Mt[1], Mt[2], dT + dTres], c1 = [Nm[0], Nm[1], Nm[2], Mm[0], Mm[1], Mm[2], 0];
      for (let i = 0; i < U.np; i++) {
        LL.unitCombine(U, c0, i, 1, W0); LL.unitCombine(U, c1, i, 1, W1);
        const s = [W0[0] + W1[0], W0[1] + W1[1], W0[2] + W1[2]], pl = { ply: i + 1, angle: sec.plies[i][2], mid: sec.plies[i][3], s, R: Infinity, mode: "", loc: "" };
        er.plies.push(pl);
        if (!sec.have[i]) continue;
        // the first failure through a ply's thickness is at its top or bottom face (the criteria are convex in z)
        const mat = sec.plies[i][0];
        for (const j of [0, 2]) {
          LL.unitCombine(U, c0, i, j, W0); LL.unitCombine(U, c1, i, j, W1);
          const s0 = W0.subarray(0, 3), e0 = W0.subarray(3), s1 = W1.subarray(0, 3), e1 = W1.subarray(3);
          const ratio = Math.max(Math.abs(s1[0]) / Math.min(mat.Xt, mat.Xc), Math.abs(s1[1]) / Math.min(mat.Yt, mat.Yc), Math.abs(s1[2]) / mat.S);
          let R;
          if (!(ratio > 0)) R = LL.failureIndex(crit, Array.from(s0), Array.from(e0), mat, NO_DAMAGE, f12, ha) >= 1 ? 0 : Infinity;
          else R = LL.fastStrengthRatio(crit, s0, s1, e0, e1, mat, f12, ha, 1e4 / ratio);   // same cap as the layup screen
          if (R < pl.R) { pl.R = R; pl.loc = FE_LOC[j]; if (isFinite(R)) { for (let c = 0; c < 3; c++) { SF[c] = s0[c] + R * s1[c]; EF[c] = e0[c] + R * e1[c]; } } }
        }
        if (isFinite(pl.R)) pl.mode = LL.governingMode(crit, SF.slice(), EF.slice(), mat, NO_DAMAGE, f12, ha);
      }
      let best = null; for (const p of er.plies) if (!best || p.R < best.R) best = p;
      if (best && isFinite(best.R)) Object.assign(er, { R: best.R, mode: best.mode, ply: best.ply, location: best.loc });
      else if (!sec.have.some(Boolean)) er.note = "no strengths in the material cards";
    }
    return out;
  }
  const vm2 = v => v[0] * v[0] - v[0] * v[1] + v[1] * v[1] + 3 * v[2] * v[2];
  function pshellCheck(er, sec, Nm, Mm, Nt, Mt, dT) {
    const { t, Q, A, D, St } = sec.iso, ath = [sec.iso.alpha * dT, sec.iso.alpha * dT, 0], NT = matVec(A, ath);
    const solve3 = (M, v) => (M.flat().some(x => x) ? matVec(invN(M), v) : [0, 0, 0]);
    const stresses = (N, M, th) => {
      const e0 = solve3(A, th ? add3(N, NT) : N), k = solve3(D, M);
      return [t / 2, -t / 2].map(z => matVec(Q, [0, 1, 2].map(c => e0[c] + z * k[c] - (th ? ath[c] : 0))));
    };
    const s0 = stresses(Nt, Mt, true), s1 = stresses(Nm, Mm, false); let best = [Infinity, ""];
    ["top", "bottom"].forEach((loc, i) => {
      const a = s0[i], b = s1[i], pl = { ply: loc === "top" ? 1 : 2, angle: 0, mid: sec.iso.mid, s: add3(a, b), R: Infinity, mode: "", loc };
      er.plies.push(pl);
      if (!St) return;
      const qa = vm2(b), qb = 2 * a[0] * b[0] - (a[0] * b[1] + a[1] * b[0]) + 2 * a[1] * b[1] + 6 * a[2] * b[2], qc = vm2(a) - St * St;
      const R = qc >= 0 ? 0 : qa <= 0 ? Infinity : (-qb + Math.sqrt(qb * qb - 4 * qa * qc)) / (2 * qa);
      Object.assign(pl, { R, mode: isFinite(R) ? "Yield" : "", vm: Math.sqrt(vm2(add3(a, b))) });
      if (R < best[0]) best = [R, loc];
    });
    if (isFinite(best[0])) Object.assign(er, { R: best[0], mode: "Yield", ply: best[1] === "top" ? 1 : 2, location: best[1] });
    else if (!St) er.note = "no ST on the MAT1 card";
  }

  // ------------------------------------------------------------------ .f06
  const E13 = (v, w = 13, d = 6) => { if (v === null || v === undefined || Number.isNaN(v)) return "".padStart(w); if (!isFinite(v)) return (v > 0 ? "INF" : "-INF").padStart(w); if (v === 0) return "0.0".padStart(w);
    const s = v.toExponential(d).toUpperCase().replace(/E([+-])(\d)$/, "E$10$2"); return (v > 0 ? " " + s : s).padStart(w); };
  function f06(res, opts = {}) {
    const fm = res.fm, m = fm.model, L = [], MON = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];
    const now = new Date(), date = `${MON[now.getMonth()]} ${String(now.getDate()).padStart(2, "0")}, ${now.getFullYear()}`; let page = 0;
    const head = (sub, label) => { page++; L.push("1    " + (opts.title || m.title || "CRAGO'S CLA SHELL ANALYSIS").toUpperCase().slice(0, 70).padEnd(70) + date.padStart(20) + "  " + (" " + (opts.version || "CRAGO'S CLA")).toUpperCase().slice(0, 18).padEnd(18) + "PAGE" + String(page).padStart(6));
      L.push("     " + (label || "").toUpperCase().slice(0, 110), "     "); if (sub !== undefined) L.push("0" + ("SUBCASE " + sub).padStart(118)); L.push(" "); };
    const centre = t => " ".repeat(Math.max(1, Math.floor((120 - t.length) / 2))) + t;
    const names = LL.CRITERION_NAMES || {}, modes = LL.MODE_NAMES || {};
    head();
    L.push(centre("C R A G O ' S   C L A   -   L A M I N A T E D   S H E L L   F E   S O L U T I O N"), " ");
    L.push("     MODEL: " + summary(m).toUpperCase(), "     ELEMENTS: MITC4 QUAD4 (QM6 MEMBRANE), MITC3 TRIA3 (SHEAR STABILIZED); LINEAR STATIC");
    L.push(`     PLY CHECK: ${(names[res.criterion] || res.criterion).toUpperCase()}, STRENGTH RATIO R = FACTOR ON THE SUBCASE'S MECHANICAL LOADS`);
    L.push(`     AT FIRST-PLY FAILURE WITH THE THERMAL STATE HELD FIXED.   UNITS: ${(opts.units || "AS IN THE MODEL").toUpperCase()}`);
    if (Object.keys(m.ignored).length) L.push("     CARDS NOT USED: " + Object.entries(m.ignored).sort().map(([k, v]) => `${k} (${v})`).join(", "));
    for (const w of m.warnings) L.push("     *** " + w.toUpperCase().slice(0, 110));
    for (const sc of res.subcases) {
      head(sc.sid, sc.label);
      L.push(centre("O L O A D    R E S U L T A N T"), "  SUBCASE/    LOAD", "  DAREA ID    TYPE       T1            T2            T3            R1            R2            R3");
      const a = sc.applied;
      L.push("0" + String(sc.sid).padStart(9) + "     FX    " + E13(a[0]));
      ["FY", "FZ", "MX", "MY", "MZ"].forEach((t, k) => L.push(" ".repeat(16) + t + "    " + " ".repeat(14 * (k + 1)) + E13(a[k + 1])));
      L.push(" ".repeat(12) + "TOTALS  " + a.map(v => E13(v) + " ").join(""), " ");
      L.push("     EQUILIBRIUM: APPLIED + SPC FORCES = " + a.map((v, i) => E13(v + sc.reactionSum[i], 11, 3)).join(" "));
      for (const n of sc.notes) L.push("     *** " + n.toUpperCase().slice(0, 110));
      head(sc.sid, sc.label);
      L.push(centre("D I S P L A C E M E N T   V E C T O R"), " ", "      POINT ID.   TYPE          T1             T2             T3             R1             R2             R3");
      fm.gids.forEach((g, i) => L.push(String(g).padStart(14) + "      G     " + sc.disp[i].map(v => E13(v, 15)).join("")));
      head(sc.sid, sc.label);
      L.push(centre("F O R C E S   O F   S I N G L E - P O I N T   C O N S T R A I N T"), " ", "      POINT ID.   TYPE          T1             T2             T3             R1             R2             R3");
      [...sc.reactions.keys()].sort((p, q) => p - q).forEach(g => L.push(String(g).padStart(14) + "      G     " + sc.reactions.get(g).map(v => E13(v, 15)).join("")));
      for (const [kind, word] of [["QUAD4", "Q U A D 4"], ["TRIA3", "T R I A 3"]]) {
        const els = sc.elements.filter(e => e.kind === kind); if (!els.length) continue;
        head(sc.sid, sc.label);
        L.push(centre(`F O R C E S   I N   ${word}   E L E M E N T S   ( C E N T R O I D )`),
          "    ELEMENT                - MEMBRANE  FORCES -                      - BENDING   MOMENTS -            - TRANSVERSE SHEAR FORCES -",
          "      ID              FX            FY            FXY           MX            MY            MXY           QX            QY");
        for (const e of els) L.push("0" + String(e.eid).padStart(9) + "    " + e.forces.map(v => E13(v, 14)).join(""));
      }
      const comp = sc.elements.filter(e => e.plies.length && fm.sections.get(e.pid).kind === "PCOMP");
      if (comp.length) {
        head(sc.sid, sc.label);
        L.push(centre("S T R E S S E S   I N   L A Y E R E D   C O M P O S I T E   E L E M E N T S"),
          "   ELEMENT  PLY   ANGLE   STRESSES IN FIBER AND MATRIX DIRECTIONS          STRENGTH    FAILURE   LOCATION",
          "     ID      ID           NORMAL-1      NORMAL-2      SHEAR-12            RATIO R     MODE");
        for (const e of comp) for (const p of e.plies) L.push("0" + String(e.eid).padStart(9) + String(p.ply).padStart(5) + p.angle.toFixed(1).padStart(8) + " " + p.s.map(v => E13(v, 14)).join("") + "   " + E13(p.R, 12, 4) + "    " + p.mode.padEnd(6) + " " + p.loc);
      }
      head(sc.sid, sc.label);
      L.push(centre("F I R S T - P L Y   F A I L U R E   S U M M A R Y"), " ");
      const ranked = sc.elements.filter(e => isFinite(e.R)).sort((p, q) => p.R - q.R);
      if (!ranked.length) L.push("     NO PLY FAILS UNDER ANY MULTIPLE OF THE MECHANICAL LOADS (OR NO STRENGTHS WERE GIVEN).");
      else {
        const c = ranked[0];
        L.push(`     CRITICAL ELEMENT ${c.eid}: R = ${+c.R.toPrecision(4)} (MARGIN ${(c.R - 1 >= 0 ? "+" : "") + +(c.R - 1).toPrecision(4)}), PLY ${c.ply} (${c.location}), ${(modes[c.mode] || c.mode).toUpperCase()}`, " ",
          "     RANK   ELEMENT   TYPE        R        MARGIN   PLY  LOCATION  MODE");
        ranked.slice(0, 20).forEach((e, k) => L.push("     " + String(k + 1).padStart(4) + String(e.eid).padStart(10) + "   " + e.kind.padEnd(6) + String(+e.R.toPrecision(4)).padStart(11) + ((e.R - 1 >= 0 ? "+" : "") + +(e.R - 1).toPrecision(4)).padStart(11) + String(e.ply).padStart(6) + "  " + e.location.padEnd(8) + "  " + (modes[e.mode] || e.mode)));
      }
    }
    L.push("1" + "* * * END OF JOB * * *".padStart(70));
    return L.join("\n") + "\n";
  }

  // ------------------------------------------------------------------ sample models (same decks as layuplab/fem_models.py)
  // card fields: strings are written as given (pass integers as strings), numbers as reals with a decimal point
  function fmtReal(v) {
    if (v === null || v === undefined) return "";
    if (typeof v === "string") return v;
    const x = Number(v), ex = x === 0 ? 0 : Math.floor(Math.log10(Math.abs(x)));
    let s = ex < -4 || ex >= 9 ? x.toExponential(8) : x.toPrecision(9);   // like Python's %.9g
    if (s.includes("e")) { let [mant, ex] = s.split("e"); if (mant.includes(".")) mant = mant.replace(/0+$/, "").replace(/\.$/, ""); s = mant + "e" + (ex[0] === "+" ? "+" : "-") + ex.slice(1).padStart(2, "0"); }
    else if (s.includes(".")) s = s.replace(/0+$/, "").replace(/\.$/, "");
    if (!s.includes("e") && !s.includes(".")) s += ".";
    return s.replace("e", "E");
  }
  function card(name, ...fields) {
    const f = fields.map(fmtReal), lines = [name + "," + f.slice(0, 8).join(",")];
    for (let k = 8; k < f.length; k += 8) lines.push("," + f.slice(k, k + 8).join(","));
    return lines.join("\n");
  }
  const KSI = 6.894757293168361, INCH = 25.4;
  function mat8Card(mid, m, units) {
    const us = units !== "SI", sc = us ? 1000 / KSI : 1, cte = us ? 5 / 9 : 1;
    const rho = us ? (m.density || 0) * 0.036127292 / 386.0886 : (m.density || 0) * 1e-9;
    return card("MAT8", String(mid), m.E1 * sc, m.E2 * sc, m.nu12, m.G12 * sc, m.G12 * sc, m.G12 * sc, rho,
      m.alpha1 * cte, m.alpha2 * cte, 0, m.Xt * sc, m.Xc * sc, m.Yt * sc, m.Yc * sc, m.S * sc);
  }
  const plyT = (m, units) => (units !== "SI" ? m.t_ply / INCH : m.t_ply);
  // MAT8 and PCOMP cards for a laminate: o.plies = [{ angle, mat, t (mm) }] ply 1 first (one MAT8 per material),
  // or o.angles with one o.material at its own ply thickness. Returns the cards and the total thickness.
  function laminateCards(o, units) {
    const plies = o.plies || o.angles.map(a => ({ angle: a, mat: o.material, t: o.material.t_ply })), mats = [];
    for (const p of plies) if (!mats.includes(p.mat)) mats.push(p.mat);
    const f = ["1", null, null, null, null, null, null, null]; let h = 0;
    for (const p of plies) { const t = units !== "SI" ? p.t / INCH : p.t; h += t; f.push(String(mats.indexOf(p.mat) + 1), t, p.angle, "YES"); }
    return { cards: mats.map((m, i) => mat8Card(i + 1, m, units)).concat(card("PCOMP", ...f)), h };
  }
  // the design-project tube: axis +x, root clamped, loads on an RBE2 (or RBE3) spider at the tip centre
  function tubeBdf(o = {}) {
    const OD = o.OD ?? 8, L = o.L ?? 36, nC = o.nCirc ?? 36, nL = o.nLen ?? 24, units = o.units || "US";
    const T = o.T ?? 275000, P = o.P ?? 65000, V = o.V ?? 8000, lc = laminateCards(o, units), h = lc.h, R = OD / 2 - h / 2;
    const out = ["SOL 101", "CEND", `TITLE = ${o.title || "Design-project tube, laminated shell model"}`, "SPC = 1"];
    if (o.dT) out.push("TEMPERATURE(LOAD) = 300");
    out.push("SUBCASE 1", "  LABEL = Torque, axial load and tip load", "  LOAD = 100");
    if (o.angled) out.push("SUBCASE 2", "  LABEL = Angled tip force", "  LOAD = 200");
    out.push("BEGIN BULK", ...lc.cards);
    const gid = (i, j) => 1 + (i % nC) + j * nC;
    for (let j = 0; j <= nL; j++) for (let i = 0; i < nC; i++) { const th = 2 * Math.PI * i / nC; out.push(card("GRID", String(gid(i, j)), "0", L * j / nL, -R * Math.sin(th), R * Math.cos(th))); }
    out.push(card("GRID", "100000", "0", L, 0, 0));
    let eid = 1;
    for (let j = 0; j < nL; j++) for (let i = 0; i < nC; i++) out.push(card("CQUAD4", String(eid++), "1", String(gid(i, j)), String(gid(i, j + 1)), String(gid(i + 1, j + 1)), String(gid(i + 1, j)), 0));
    const tip = Array.from({ length: nC }, (_, i) => String(gid(i, nL)));
    if ((o.tip || "RBE2").toUpperCase() === "RBE3") out.push(card("RBE3", "90001", null, "100000", "123456", 1, "123", ...tip));
    else out.push(card("RBE2", "90001", "100000", "123456", ...tip));
    out.push(card("SPC1", "1", "123456", ...Array.from({ length: nC }, (_, i) => String(gid(i, 0)))));
    out.push(card("FORCE", "100", "100000", "0", 1, P, 0, -V), card("MOMENT", "100", "100000", "0", 1, T, 0, 0));
    if (o.angled) out.push(card("FORCE", "200", "100000", "0", ...o.angled));
    if (o.dT) out.push(card("TEMPD", "300", o.dT));
    out.push("ENDDATA");
    return out.join("\n") + "\n";
  }
  // rectangular laminated plate, corner at the origin; bc 'ss' (hard simply supported), 'clamped' or 'cantilever'
  function plateBdf(o = {}) {
    const a = o.a ?? 12, b = o.b ?? 8, nx = o.nx ?? 12, ny = o.ny ?? 8, units = o.units || "US", bc = o.bc || "ss";
    const out = ["SOL 101", "CEND", `TITLE = ${o.title || "Laminated plate"}`];
    if (o.dT) out.push("TEMPERATURE(LOAD) = 30");
    out.push("SUBCASE 1", `  LABEL = ${o.label || "Uniform pressure"}`, "  LOAD = 10", "  SPC = 20");
    out.push("BEGIN BULK", ...laminateCards(o, units).cards);
    const gid = (i, j) => 1 + i + j * (nx + 1);
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) out.push(card("GRID", String(gid(i, j)), "0", a * i / nx, b * j / ny, 0));
    let eid = 1;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) out.push(card("CQUAD4", String(eid++), "1", String(gid(i, j)), String(gid(i + 1, j)), String(gid(i + 1, j + 1)), String(gid(i, j + 1)), 0));
    if (o.pressure) out.push(card("PLOAD4", "10", "1", o.pressure, null, null, null, "THRU", String(eid - 1)));
    if (bc === "cantilever") out.push(card("SPC1", "20", "123456", ...Array.from({ length: ny + 1 }, (_, j) => String(gid(0, j)))));
    else {
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
        const ox = i === 0 || i === nx, oy = j === 0 || j === ny; if (!ox && !oy) continue;
        out.push(card("SPC1", "20", bc === "clamped" ? "123456" : "3" + (ox ? "4" : "") + (oy ? "5" : ""), String(gid(i, j))));
      }
      if (bc === "ss") out.push(card("SPC1", "20", "12", String(gid(0, 0))), card("SPC1", "20", "2", String(gid(nx, 0))));
    }
    if (o.dT) out.push(card("TEMPD", "30", o.dT));
    out.push("ENDDATA");
    return out.join("\n") + "\n";
  }
  // Scordelis-Lo roof, quarter model (MacNeal-Harder): reference free-edge mid-span deflection -0.3024
  function scordelisLoBdf(n = 8, tria = false) {
    const out = ["SOL 101", "CEND", "TITLE = Scordelis-Lo roof (quarter model)", "SUBCASE 1", "  LABEL = Self weight", "  LOAD = 1", "  SPC = 2",
      "BEGIN BULK", card("MAT1", "1", 4.32e8, null, 0), card("PSHELL", "1", "1", 0.25, "1", null, "1")];
    const R = 25, half = 25, phi0 = 40 * Math.PI / 180, gid = (i, j) => 1 + i + j * (n + 1);
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const ph = phi0 * i / n; out.push(card("GRID", String(gid(i, j)), "0", half * j / n, R * Math.sin(ph), R * Math.cos(ph))); }
    let eid = 1;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const g = [gid(i, j), gid(i, j + 1), gid(i + 1, j + 1), gid(i + 1, j)].map(String);
      if (tria) { out.push(card("CTRIA3", String(eid++), "1", g[0], g[1], g[2]), card("CTRIA3", String(eid++), "1", g[0], g[2], g[3])); }
      else out.push(card("CQUAD4", String(eid++), "1", ...g));
    }
    out.push(card("PLOAD4", "1", "1", 90, null, null, null, "THRU", String(eid - 1), "0", 0, 0, -1));
    out.push(card("SPC1", "2", "156", ...Array.from({ length: n + 1 }, (_, i) => String(gid(i, 0)))));
    out.push(card("SPC1", "2", "246", ...Array.from({ length: n + 1 }, (_, j) => String(gid(0, j)))));
    out.push(card("SPC1", "2", "23", ...Array.from({ length: n + 1 }, (_, i) => String(gid(i, n)))));
    out.push("ENDDATA");
    return out.join("\n") + "\n";
  }

  // ------------------------------------------------------------------ results for the app (plain data: no functions, so it crosses to a worker)
  function pack(res) {
    const fm = res.fm, m = fm.model, n = fm.gids.length, xyz = new Float64Array(3 * n);
    fm.gids.forEach((g, i) => xyz.set(m.grids.get(g).xb, 3 * i));
    const used = new Uint8Array(n); for (const ed of fm.elements) for (const g of ed.nodes) used[fm.gindex.get(g)] = 1;
    return {
      title: m.title, summary: summary(m), ignored: m.ignored, warnings: m.warnings.slice(), criterion: res.criterion,
      gids: Int32Array.from(fm.gids), xyz, used, dofs: res.dofs, freeDofs: res.freeDofs,
      elements: fm.elements.map(ed => ({ eid: ed.eid, kind: ed.kind, pid: ed.pid, nodes: ed.nodes.map(g => fm.gindex.get(g)), phi: ed.phi, area: ed.area })),
      sections: [...fm.sections.values()].map(s => ({ pid: s.pid, kind: s.kind, h: s.h, plies: s.kind === "PCOMP" ? s.plies.map(([, t, th, mid]) => ({ t, angle: th, mid })) : [] })),
      rigid: m.rbe2.map(r => ({ eid: r.eid, kind: "RBE2", ref: fm.gindex.get(r.gn), nodes: r.gms.map(g => fm.gindex.get(g)) }))
        .concat(m.rbe3.map(r => ({ eid: r.eid, kind: "RBE3", ref: fm.gindex.get(r.ref), nodes: r.groups.flatMap(([, , gs]) => gs).map(g => fm.gindex.get(g)) }))),
      subcases: res.subcases.map(s => ({
        sid: s.sid, label: s.label, thermal: s.thermal, notes: s.notes, applied: s.applied, reactionSum: s.reactionSum,
        disp: Float64Array.from(s.dispBasic.flat()), critical: s.critical ? s.critical.eid : null,
        fixed: [...s.reactions.keys()].map(g => fm.gindex.get(g)),
        results: s.elements.map(e => ({ R: e.R, mode: e.mode, ply: e.ply, location: e.location, forces: e.forces, dT: e.dT, note: e.note,
          plies: e.plies.map(p => ({ ply: p.ply, angle: p.angle, mid: p.mid, s: p.s, R: p.R, mode: p.mode, loc: p.loc })) })),
      })),
    };
  }

  const LLFEM = { readBdf, summary, solve, prepare, pack, f06, tubeBdf, plateBdf, scordelisLoBdf, card, FEMError, nastranFloat, loadSetIds, spcSetIds };
  if (typeof module !== "undefined" && module.exports) module.exports = LLFEM; else root.LLFEM = LLFEM;
})(typeof window !== "undefined" ? window : globalThis);
