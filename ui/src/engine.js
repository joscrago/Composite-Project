/*
 * Crago's CLA browser engine — a dependency-free JavaScript port of the Python reference
 * implementation (layuplab/*.py). Cross-validated against Python by ui/validate_engine.js.
 *
 * Units: MPa, mm, N/mm, N*mm/mm, degC.  Engineering shear strain.  Ply 1 at z = -h/2 (top).
 */
(function (root) {
  "use strict";

  // ------------------------------------------------------------------ linear algebra
  function zeros(n, m) { const a = []; for (let i = 0; i < n; i++) a.push(new Array(m).fill(0)); return a; }
  function inv(M) {
    const n = M.length, A = M.map((r, i) => r.concat(Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))));
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < 1e-300) throw new Error("singular matrix");
      [A[c], A[p]] = [A[p], A[c]];
      const d = A[c][c];
      for (let j = 0; j < 2 * n; j++) A[c][j] /= d;
      for (let r = 0; r < n; r++) if (r !== c) {
        const f = A[r][c]; if (f === 0) continue;
        for (let j = 0; j < 2 * n; j++) A[r][j] -= f * A[c][j];
      }
    }
    return A.map(r => r.slice(n));
  }
  function mul(A, B) {
    const n = A.length, m = B[0].length, k = B.length, C = zeros(n, m);
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { let s = 0; for (let t = 0; t < k; t++) s += A[i][t] * B[t][j]; C[i][j] = s; }
    return C;
  }
  function mv(A, v) { return A.map(r => r.reduce((s, a, j) => s + a * v[j], 0)); }
  const add = (a, b) => a.map((x, i) => x + b[i]);
  const sub = (a, b) => a.map((x, i) => x - b[i]);
  const scl = (a, s) => a.map(x => x * s);
  const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
  const maxAbs = a => a.reduce((m, x) => Math.max(m, Math.abs(x)), 0);

  // ------------------------------------------------------------------ materials
  // ---- material records (shared with Python: layuplab/data/materials.json) ----
  const LBF = 4.4482216152605, INCH = 25.4, KSI = 1000 * LBF / (INCH * INCH), MSI = 1000 * KSI, LB_IN3 = 453.59237 / 16.387064;   // exact definitions
  const TO_INT = { SI: { mod: 1000, str: 1, len: 1, cte: 1e-6, eps: 1e-6, rho: 1 },
                   US: { mod: MSI, str: KSI, len: INCH, cte: 1e-6 * 9 / 5, eps: 1e-6, rho: LB_IN3 } };
  const FIELD_KIND = { E1: "mod", E2: "mod", G12: "mod", Xt: "str", Xc: "str", Yt: "str", Yc: "str", S: "str", S23: "str",
    e1t: "eps", e1c: "eps", e2t: "eps", e2c: "eps", g12u: "eps", alpha1: "cte", alpha2: "cte", t_ply: "len", density: "rho" };
  const MAGNITUDE = new Set(["Xc", "Yc", "e1c", "e2c", "Xt", "Yt", "S", "S23", "e1t", "e2t", "g12u"]);
  const REQUIRED = ["E1", "E2", "G12", "nu12", "Xt", "Xc", "Yt", "Yc", "S"];
  function materialFromRecord(rec) {
    const units = String(rec.units || "SI").toUpperCase();
    if (!TO_INT[units]) throw new Error(`units must be SI or US, got ${rec.units}`);
    const f = TO_INT[units], m = { beta1: 0, beta2: 0, alpha1: 0, alpha2: 0, form: "UD", category: "other" };
    for (const [k, v0] of Object.entries(rec)) {
      if (k === "units" || k === "format") continue;
      let v = v0;
      if (FIELD_KIND[k] && v !== null && v !== undefined && v !== "") {
        v = Number(v) * f[FIELD_KIND[k]];
        if (MAGNITUDE.has(k)) v = Math.abs(v);
      }
      if (v !== null && v !== undefined && v !== "") m[k] = v;
    }
    for (const r of REQUIRED) if (!(isFinite(m[r]) && (r === "nu12" ? m[r] >= 0 : m[r] > 0))) throw new Error(`Material is missing ${r}`);
    if (!(1 - m.nu12 * m.nu12 * m.E2 / m.E1 > 0)) throw new Error("Invalid elastic constants: 1 - ν₁₂·ν₂₁ must be positive");
    m.name = m.name || m.key || "custom material";
    m.key = m.key || m.name;
    if (!(m.t_ply > 0)) m.t_ply = 0.125;
    return m;
  }
  function materialToRecord(m, units = "SI") {
    const f = TO_INT[units], rec = { format: "layuplab-material/1", key: m.key || m.name, name: m.name, category: m.category || "other", form: m.form || "UD", units };
    for (const k of ["E1", "E2", "G12", "nu12", "Xt", "Xc", "Yt", "Yc", "S", "S23", "e1t", "e1c", "e2t", "e2c", "g12u", "alpha1", "alpha2", "beta1", "beta2", "t_ply", "density", "Vf"]) {
      let v = m[k]; if (v === null || v === undefined || !isFinite(v)) continue;
      if (FIELD_KIND[k]) v /= f[FIELD_KIND[k]];
      rec[k] = Number(Number(v).toPrecision(9));
    }
    rec.source = m.source || ""; if (m.note) rec.note = m.note;
    return rec;
  }
  const LIBRARY = {};
  const LIB_DATA = root.LL_LIBRARY_DATA;
  if (LIB_DATA && LIB_DATA.materials) LIB_DATA.materials.forEach(r => { const m = materialFromRecord(r); LIBRARY[m.key] = m; });
  const isFabric = m => String(m && m.form || "").toLowerCase() === "fabric";
  const nu21 = m => m.nu12 * m.E2 / m.E1;
  function Qmat(m) {
    const d = 1 - m.nu12 * nu21(m);
    return [[m.E1 / d, m.nu12 * m.E2 / d, 0], [m.nu12 * m.E2 / d, m.E2 / d, 0], [0, 0, m.G12]];
  }
  function strainAllowables(m) {
    return { e1t: m.e1t ?? m.Xt / m.E1, e1c: m.e1c ?? m.Xc / m.E1, e2t: m.e2t ?? m.Yt / m.E2,
             e2c: m.e2c ?? m.Yc / m.E2, g12u: m.g12u ?? m.S / m.G12 };
  }
  const STransverse = m => (m.S23 != null ? m.S23 : 0.5 * m.Yc);
  function degraded(m, matrix, fiber, f) {
    if (!matrix && !fiber) return m;
    const d = Object.assign({}, m, { E2: m.E2 * f, G12: m.G12 * f, nu12: m.nu12 * f });
    if (fiber) d.E1 = m.E1 * f;
    return d;
  }

  // ------------------------------------------------------------------ layup parser
  class LayupError extends Error {}
  const SUBS = "₀₁₂₃₄₅₆₇₈₉";
  function normalize(text) {
    let s = text.trim().replace(/[₀₁₂₃₄₅₆₇₈₉]+/g, m => "_" + m);
    s = s.replace(/[₀₁₂₃₄₅₆₇₈₉ₛ]/g, c => (c === "ₛ" ? "s" : String(SUBS.indexOf(c))));
    s = s.replace(/\s+/g, "").replace(/°/g, "").replace(/−/g, "-");
    s = s.split("+/-").join("±").split("-/+").join("∓").split("+-").join("±").split("-+").join("∓");
    s = s.replace(/\{/g, "(").replace(/\}/g, ")");
    s = s.replace(/[\d.̅]*̅[\d.̅]*/g, m => m.replace(/̅/g, "") + "bar");
    return s;
  }
  class Parser {
    constructor(s) { this.s = s; this.i = 0; }
    peek() { return this.i < this.s.length ? this.s[this.i] : ""; }
    eat(c) { if (this.peek() !== c) throw new LayupError(`Expected '${c}' at position ${this.i + 1}`); this.i++; }
    number() {
      const m = /^(\d+(\.\d+)?|\.\d+)/.exec(this.s.slice(this.i));
      if (!m) throw new LayupError(`Expected a ply angle at position ${this.i + 1}`);
      this.i += m[0].length; return parseFloat(m[0]);
    }
    count(allowBare) {
      if (this.peek() === "_") {
        if (this.s.slice(this.i, this.i + 4).toLowerCase() === "_bar") return 1;
        this.i++;
        const m = /^\d+/.exec(this.s.slice(this.i));
        if (!m) throw new LayupError(`Expected a repeat count after '_' at position ${this.i + 1}`);
        this.i += m[0].length;
        const n = parseInt(m[0], 10);
        if (n < 1) throw new LayupError("Repeat count must be at least 1");
        return n;
      }
      if (allowBare) {
        const m = /^\d+/.exec(this.s.slice(this.i));
        if (m) {
          this.i += m[0].length;
          const n = parseInt(m[0], 10);
          if (n < 1) throw new LayupError("Repeat count must be at least 1");
          return n;
        }
      }
      return 1;
    }
    bar() {
      if (this.s.slice(this.i, this.i + 4).toLowerCase() === "_bar") { this.i += 4; return true; }
      if (this.s.slice(this.i, this.i + 3).toLowerCase() === "bar") { this.i += 3; return true; }
      return false;
    }
    tag() {
      if (this.peek() !== "@") return null;
      this.i++;
      const m = /^[A-Za-z][A-Za-z0-9_]*/.exec(this.s.slice(this.i));
      if (!m) throw new LayupError(`Expected a material tag after '@' at position ${this.i + 1}`);
      this.i += m[0].length; return m[0].toUpperCase();
    }
    seq() { let out = this.item(); while (this.peek() === "/" || this.peek() === ",") { this.i++; out = out.concat(this.item()); } return out; }
    item() {
      const mult = /^(\d+)\(/.exec(this.s.slice(this.i));     // leading multiplier: 2(45/0/-45)
      if (mult) {
        if (parseInt(mult[1], 10) < 1) throw new LayupError("Group multiplier must be at least 1");
        this.i += mult[1].length;
      }
      if (this.peek() === "(") {
        this.i++; let inner = this.seq(); this.eat(")"); const n = this.count(true) * (mult ? parseInt(mult[1], 10) : 1); const t = this.tag();
        if (inner.some(p => p[1])) throw new LayupError("A mid-plane (bar) ply cannot be inside a repeated group");
        if (t) inner = inner.map(p => [p[0], p[1], p[2] || t]);
        let out = []; for (let k = 0; k < n; k++) out = out.concat(inner); return out;
      }
      return this.ply();
    }
    ply() {
      let sign = "+";
      if ("+-±∓".includes(this.peek()) && this.peek() !== "") { sign = this.peek(); this.i++; }
      const a = this.number();
      let isBar = this.bar();
      const n = this.count(false);
      if (this.bar()) isBar = true;
      const t = this.tag();
      const unit = sign === "±" ? [a, -a] : sign === "∓" ? [-a, a] : sign === "-" ? [-a] : [a];
      if (isBar && (unit.length !== 1 || n !== 1)) throw new LayupError("Only a single ply can carry the mid-plane bar");
      let out = []; for (let k = 0; k < n; k++) out = out.concat(unit.map(x => [x, isBar, t])); return out;
    }
  }
  function wrap(a) { a = ((a + 90) % 180 + 180) % 180 - 90; if (a === -90) a = 90; return a === 0 ? 0 : a; }
  function parseLayupTagged(text) {
    if (Array.isArray(text)) return text.map(a => (Array.isArray(a) ? [Number(a[0]), a[1] || null] : [Number(a), null]));
    let s = normalize(String(text));
    if (!s) throw new LayupError("Enter a stacking sequence, for example [0/±45/90]s");
    while (s.startsWith("([") && s.endsWith(")")) s = s.slice(1, -1);     // ([0/±45/90]s) -> [0/±45/90]s
    const p = new Parser(s);
    if (s[0] !== "[") {
      const plies = p.seq();
      if (p.i !== s.length) throw new LayupError(`Unexpected '${s.slice(p.i)}'`);
      if (plies.some(q => q[1])) throw new LayupError("A mid-plane bar needs symmetric notation, e.g. [0/45/90bar]s");
      return plies.map(q => [wrap(q[0]), q[2] || null]);
    }
    p.eat("[");
    let plies = p.seq();
    if (p.peek() !== "]") throw new LayupError(p.peek() ? `Unexpected '${p.peek()}' at position ${p.i + 1}` : "Missing closing ']'");
    p.i++;
    const rest = s.slice(p.i);
    const m = /^_?(\d*)((?:[oO]_?)?[sS]?)(\d*)([tT]?)$/.exec(rest);
    if (!m || (/^[oO]/.test(m[2]) && !/[sS]$/.test(m[2]))) throw new LayupError(`Could not read the suffix '${rest}'`);
    const nb = m[1] ? parseInt(m[1], 10) : 1, sym = !!m[2], na = m[3] ? parseInt(m[3], 10) : 1;
    if ((m[1] && nb < 1) || (m[3] && na < 1)) throw new LayupError("Repeat count must be at least 1");
    if (/^[oO]/.test(m[2])) {          // odd symmetric: the last ply listed is the mid-plane ply
      if (plies.slice(0, -1).some(q => q[1])) throw new LayupError("Use either 'os' or a barred mid-plane ply, not both");
      plies = plies.slice(0, -1).concat([[plies[plies.length - 1][0], true, plies[plies.length - 1][2]]]);
    }
    const bars = plies.map((q, k) => (q[1] ? k : -1)).filter(k => k >= 0);
    if (bars.length) {
      if (!sym) throw new LayupError("A mid-plane bar ply needs an 's' (symmetric) suffix");
      if (bars.length > 1 || bars[0] !== plies.length - 1) throw new LayupError("The bar (mid-plane) ply must be the last ply inside the brackets");
      if (nb !== 1 || na !== 1) throw new LayupError("Repeat counts cannot be combined with a mid-plane bar ply");
    }
    const items = plies.map(q => [q[0], q[2] || null]);
    let full;
    if (bars.length) { const half = items.slice(0, -1); full = half.concat([items[items.length - 1]], half.slice().reverse()); }
    else {
      full = []; for (let k = 0; k < nb; k++) full = full.concat(items);
      if (sym) full = full.concat(full.slice().reverse());
      let f2 = []; for (let k = 0; k < na; k++) f2 = f2.concat(full); full = f2;
    }
    if (full.length > 400) throw new LayupError("More than 400 plies — check the repeat counts");
    return full.map(q => [wrap(q[0]), q[1]]);
  }
  const parseLayup = text => parseLayupTagged(text).map(q => q[0]);
  const fmtAngle = a => (Number.isInteger(a) ? String(a) : String(+a.toFixed(4)));
  const formatLayup = angles => angles.map(fmtAngle).join("/");

  // ------------------------------------------------------------------ shorthand (shortest standard code)
  const fmtA = a => String(+(+a).toFixed(6));
  function encodePlies(unit, groups) {
    // dynamic programming over tokens: θ_n runs, (±θ)_n pair runs, and (block)_n repeats; fewest tokens, then shortest text
    const n = unit.length, same = (x, y) => x[0] === y[0] && x[1] === y[1];
    const best = new Array(n + 1).fill(null); best[n] = [[0, 0], []];
    const eqSlice = (i, j, L) => { for (let k = 0; k < L; k++) if (!same(unit[i + k], unit[j + k])) return false; return true; };
    for (let i = n - 1; i >= 0; i--) {
      const [a, t] = unit[i], tag = t ? "@" + t : "", cands = [];
      for (let c = 1; i + c <= n && same(unit[i + c - 1], [a, t]); c++) cands.push([c, fmtA(a) + (c > 1 ? "_" + c : "") + tag]);
      if (a !== 0 && a !== 90 && i + 1 < n && same(unit[i + 1], [-a, t])) {
        for (let c = 1; i + 2 * c <= n && same(unit[i + 2 * c - 2], [a, t]) && same(unit[i + 2 * c - 1], [-a, t]); c++) {
          const body = (a > 0 ? "±" : "∓") + fmtA(Math.abs(a));
          cands.push([2 * c, (c > 1 ? `(${body})_${c}` : body) + tag]);
        }
      }
      if (groups) for (let L = 2; L <= Math.floor((n - i) / 2); L++) {
        let r = 1; while (i + (r + 1) * L <= n && eqSlice(i, i + r * L, L)) r++;
        if (r >= 2) { const inner = encodePlies(unit.slice(i, i + L), false).join("/");
          for (let k = 2; k <= r; k++) cands.push([k * L, `(${inner})_${k}`]); }
      }
      for (const [used, tok] of cands) {
        const rest = best[i + used], cost = [rest[0][0] + 1, rest[0][1] + tok.length + 1];
        if (!best[i] || cost[0] < best[i][0][0] || (cost[0] === best[i][0][0] && cost[1] < best[i][0][1])) best[i] = [cost, [tok].concat(rest[1])];
      }
    }
    return best[0][1];
  }
  function period(seq) { const n = seq.length;
    for (let p = 1; p <= n; p++) if (n % p === 0 && seq.every((x, k) => x[0] === seq[k % p][0] && x[1] === seq[k % p][1])) return p;
    return n; }
  function compactNotation(plies) {
    const items = plies.map(p => (Array.isArray(p) ? [wrap(+p[0]), p[1] && p[1] !== "A" ? p[1] : null] : [wrap(+p), null]));
    const n = items.length; if (!n) return "[]";
    const eq = (x, y) => x[0] === y[0] && x[1] === y[1];
    if (items.every(x => eq(x, items[0]))) return "[" + encodePlies(items, true)[0] + "]";
    if (n >= 2 && items.every((x, k) => eq(x, items[n - 1 - k]))) {
      const half = items.slice(0, Math.floor(n / 2));
      if (n % 2) return "[" + encodePlies(half, true).concat(encodePlies([items[(n - 1) / 2]], true)).join("/") + "]os";
      const p = period(half), k = half.length / p;
      return "[" + encodePlies(half.slice(0, p), true).join("/") + "]" + (k > 1 ? k + "s" : "s");
    }
    const p = period(items), k = n / p;
    return "[" + encodePlies(items.slice(0, p), true).join("/") + "]" + (k > 1 ? String(k) : "T");
  }
  function laminateFamily(angles, fabric) {
    const fam = { 0: 0, 45: 0, 90: 0, other: 0 };
    const add_ = (a, w) => { a = Math.abs(wrap(a)); fam[a === 0 ? 0 : a === 90 ? 90 : a === 45 ? 45 : "other"] += w; };
    angles.forEach((a, k) => { if (fabric && fabric[k]) { add_(a, 0.5); add_(a + 90, 0.5); } else add_(a, 1); });
    const n = angles.length;
    return { p0: 100 * fam[0] / n, p45: 100 * fam[45] / n, p90: 100 * fam[90] / n, pOther: 100 * fam.other / n };
  }

  // ------------------------------------------------------------------ transforms
  function Tsig(t) { const r = t * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
    return [[c * c, s * s, 2 * c * s], [s * s, c * c, -2 * c * s], [-c * s, c * s, c * c - s * s]]; }
  function Teps(t) { const r = t * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
    return [[c * c, s * s, c * s], [s * s, c * c, -c * s], [-2 * c * s, 2 * c * s, c * c - s * s]]; }

  function makePly(angle, mat, thickness) {
    const Ts = Tsig(angle), Te = Teps(angle), Q = Qmat(mat), Tsi = inv(Ts), Tei = inv(Te);
    return { angle, mat, t: thickness, Ts, Te, Q, Qbar: mul(Tsi, mul(Q, Te)),
             axy: mv(Tei, [mat.alpha1, mat.alpha2, 0]), bxy: mv(Tei, [mat.beta1 || 0, mat.beta2 || 0, 0]) };
  }

  // ------------------------------------------------------------------ laminate
  function laminate(plies, notation) {
    const n = plies.length; if (!n) throw new LayupError("The laminate needs at least one ply");
    const h = plies.reduce((s, p) => s + p.t, 0);
    const z = [-h / 2]; plies.forEach(p => z.push(z[z.length - 1] + p.t));
    const A = zeros(3, 3), B = zeros(3, 3), D = zeros(3, 3);
    plies.forEach((p, k) => {
      const z0 = z[k], z1 = z[k + 1];
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        A[i][j] += p.Qbar[i][j] * (z1 - z0);
        B[i][j] += p.Qbar[i][j] * (z1 * z1 - z0 * z0) / 2;
        D[i][j] += p.Qbar[i][j] * (z1 ** 3 - z0 ** 3) / 3;
      }
    });
    const sA = Math.max(...A.flat().map(Math.abs));
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (Math.abs(B[i][j]) < 1e-12 * sA * h) B[i][j] = 0;
    const ABD = [0, 1, 2].map(i => A[i].concat(B[i])).concat([0, 1, 2].map(i => B[i].concat(D[i])));
    return { plies, notation: notation || `[${formatLayup(plies.map(p => p.angle))}]`, h, z, A, B, D, ABD, abd: inv(ABD) };
  }
  // materials: { B: lamina, C: lamina } for plies tagged @B, @C; untagged (or @A) plies use mat
  function fromNotation(notation, mat, tPly, materials) {
    const tagged = {}; for (const [k, v] of Object.entries(materials || {})) tagged[k.toUpperCase()] = v;
    const cache = {};
    const plies = parseLayupTagged(notation).map(([a, tag]) => {
      let m, t, key;
      if (tag === null || (tag === "A" && !tagged.A)) { m = mat; t = tPly != null ? tPly : mat.t_ply; key = "A"; }
      else if (tagged[tag]) { m = tagged[tag]; t = m.t_ply; key = tag; }
      else throw new LayupError(`Plies tagged @${tag} have no material assigned. Add material ${tag} or remove the tag.`);
      const ck = key + "|" + a;
      const p = cache[ck] || (cache[ck] = makePly(a, m, t));
      p.tag = key;
      return p;
    });
    return laminate(plies, typeof notation === "string" ? notation : null);
  }
  function freeStrainResultants(lam, dT, dC) {
    const NT = [0, 0, 0], MT = [0, 0, 0];
    lam.plies.forEach((p, k) => {
      const ef = add(scl(p.axy, dT), scl(p.bxy, dC)), Qe = mv(p.Qbar, ef);
      const z0 = lam.z[k], z1 = lam.z[k + 1];
      for (let i = 0; i < 3; i++) { NT[i] += Qe[i] * (z1 - z0); MT[i] += Qe[i] * (z1 * z1 - z0 * z0) / 2; }
    });
    return [NT, MT];
  }
  function solve(lam, N = [0, 0, 0], M = [0, 0, 0], dT = 0, dC = 0) {
    const [NT, MT] = freeStrainResultants(lam, dT, dC);
    const sol = mv(lam.abd, add(N, NT).concat(add(M, MT)));
    const eps0 = sol.slice(0, 3), kappa = sol.slice(3);
    const plies = lam.plies.map((p, k) => {
      const zs = [lam.z[k], 0.5 * (lam.z[k] + lam.z[k + 1]), lam.z[k + 1]];
      const ef = add(scl(p.axy, dT), scl(p.bxy, dC));
      const tot = zs.map(zi => add(eps0, scl(kappa, zi)));
      const mech = tot.map(e => sub(e, ef));
      const sxy = mech.map(e => mv(p.Qbar, e));
      return { index: k + 1, angle: p.angle, z: zs, strain_xy: tot, mech_xy: mech, stress_xy: sxy,
               strain_12: mech.map(e => mv(p.Te, e)), stress_12: sxy.map(s => mv(p.Ts, s)) };
    });
    return { N, M, dT, dC, eps0, kappa, NT, MT, plies };
  }

  // Ply stresses and mechanical strains (1-2 axes) per unit N1..N3, M1..M3 and per unit ΔT, at the bottom, middle
  // and top of every ply: any load state is then a weighted sum (CLT is linear), which is what the shell recovery
  // uses instead of a full solve per element. Layout: [case 0..6][ply][point 0..2][σ1 σ2 τ12 ε1 ε2 γ12].
  const UNITS = new WeakMap();
  function laminateUnits(lam) {
    let U = UNITS.get(lam); if (U) return U;
    const np = lam.plies.length, data = new Float64Array(7 * np * 18);
    const cases = [[[1, 0, 0], [0, 0, 0], 0], [[0, 1, 0], [0, 0, 0], 0], [[0, 0, 1], [0, 0, 0], 0],
                   [[0, 0, 0], [1, 0, 0], 0], [[0, 0, 0], [0, 1, 0], 0], [[0, 0, 0], [0, 0, 1], 0], [[0, 0, 0], [0, 0, 0], 1]];
    cases.forEach(([N, M, dT], u) => {
      const r = solve(lam, N, M, dT, 0);
      r.plies.forEach((pl, k) => { for (let j = 0; j < 3; j++) for (let c = 0; c < 3; c++) {
        data[((u * np + k) * 3 + j) * 6 + c] = pl.stress_12[j][c]; data[((u * np + k) * 3 + j) * 6 + 3 + c] = pl.strain_12[j][c]; } });
    });
    U = { np, data }; UNITS.set(lam, U); return U;
  }
  // σ and ε at ply k, point j for the load (N, M, ΔT) given as coef[0..6]; written into out (length 6)
  function unitCombine(U, coef, k, j, out) {
    const { np, data } = U;
    for (let c = 0; c < 6; c++) out[c] = 0;
    for (let u = 0; u < 7; u++) { const w = coef[u]; if (!w) continue; const b = ((u * np + k) * 3 + j) * 6; for (let c = 0; c < 6; c++) out[c] += w * data[b + c]; }
    return out;
  }

  // In-plane constants from [A]^-1 and flexural from [D]^-1 (course convention: B treated as zero)
  function engineeringConstants(lam) {
    const a = inv(lam.A), d = inv(lam.D), h = lam.h;
    return { Ex: 1 / (h * a[0][0]), Ey: 1 / (h * a[1][1]), Gxy: 1 / (h * a[2][2]),
      nuxy: -a[0][1] / a[0][0], nuyx: -a[0][1] / a[1][1], eta_xs: a[0][2] / a[0][0], eta_ys: a[1][2] / a[1][1],
      Exf: 12 / (h ** 3 * d[0][0]), Eyf: 12 / (h ** 3 * d[1][1]), Gxyf: 12 / (h ** 3 * d[2][2]), nuxyf: -d[0][1] / d[0][0] };
  }
  function thermalExpansion(lam) {
    const [NT, MT] = freeStrainResultants(lam, 1, 0), s = mv(lam.abd, NT.concat(MT));
    return { alpha_x: s[0], alpha_y: s[1], alpha_xy: s[2], kappa_x: s[3], kappa_y: s[4], kappa_xy: s[5] };
  }
  function moistureExpansion(lam) {
    const [NH, MH] = freeStrainResultants(lam, 0, 1), s = mv(lam.abd, NH.concat(MH));
    return { beta_x: s[0], beta_y: s[1], beta_xy: s[2] };
  }
  function arealWeight(lam) {
    let t = 0; for (const p of lam.plies) { if (p.mat.density == null) return null; t += p.mat.density * p.t * 1000; } return t;
  }
  function rotated(lam, phi) { return laminate(lam.plies.map(p => makePly(p.angle - phi, p.mat, p.t)), lam.notation); }
  const angJump = (a, b) => Math.abs((((b - a) + 90) % 180 + 180) % 180 - 90);

  function classify(lam, rtol = 1e-6) {
    const { A, B, D } = lam;
    const sA = Math.max(...A.flat().map(Math.abs)), sB = sA * lam.h, sD = Math.max(...D.flat().map(Math.abs));
    const sym = Math.max(...B.flat().map(Math.abs)) <= rtol * sB;
    const balanced = Math.abs(A[0][2]) <= rtol * sA && Math.abs(A[1][2]) <= rtol * sA;
    const bendTwist = Math.max(Math.abs(D[0][2]), Math.abs(D[1][2])) > rtol * sD;
    const qi = balanced && Math.abs(A[0][0] - A[1][1]) <= 1e-4 * sA && Math.abs(A[2][2] - (A[0][0] - A[0][1]) / 2) <= 1e-4 * sA;
    const angs = new Set(lam.plies.map(p => Math.abs(p.angle)));
    const crossPly = [...angs].every(a => a === 0 || a === 90);
    const angleSet = new Set(lam.plies.map(p => p.angle));
    const anglePly = angs.size === 1 && !crossPly;
    const warnings = [];
    if (!sym) warnings.push("Unsymmetric: B ≠ 0, so extension–bending coupling is present and the laminate will warp on cool-down from cure.");
    if (!balanced) warnings.push("Unbalanced: A16/A26 ≠ 0, so in-plane extension–shear coupling is present.");
    if (bendTwist) warnings.push("D16/D26 ≠ 0: bending–twisting coupling (normal for ±θ plies away from the mid-plane).");
    // course taxonomy (Laminate Macromechanics notes)
    let family;
    if (sym && crossPly) family = "Classical orthotropic (symmetric cross-ply)";
    else if (sym && balanced) family = "Pseudo-orthotropic (symmetric, balanced)";
    else if (sym) family = "Classical anisotropic (symmetric, unbalanced)";
    else if (crossPly) family = "Unsymmetrical cross-ply (stretching–bending coupling)";
    else if (anglePly && balanced) family = "Unsymmetrical angle-ply (stretching–twisting coupling)";
    else family = "General laminate (no symmetry)";
    const n = lam.plies.length;
    let maxJump = 0; for (let i = 0; i < n - 1; i++) maxJump = Math.max(maxJump, angJump(lam.plies[i].angle, lam.plies[i + 1].angle));
    const d16 = lam.D[0][0] ? Math.abs(lam.D[0][2]) / lam.D[0][0] : 0, d26 = lam.D[1][1] ? Math.abs(lam.D[1][2]) / lam.D[1][1] : 0;
    return { symmetric: sym, balanced, quasi_isotropic: qi, cross_ply: crossPly, angle_ply: anglePly,
             bend_twist_coupling: bendTwist, family, n_plies: n, max_adjacent_angle_jump: maxJump,
             D16_D11: d16, D26_D22: d26, warnings, distinct_angles: angleSet.size };
  }

  // ------------------------------------------------------------------ failure criteria
  const CRITERIA = ["max_stress", "max_strain", "tsai_hill", "tsai_wu", "hashin"];
  const CRITERION_NAMES = { max_stress: "Maximum stress", max_strain: "Maximum strain", tsai_hill: "Tsai–Hill", tsai_wu: "Tsai–Wu", hashin: "Hashin" };
  const MODES = ["FT", "FC", "MT", "MC", "S"];
  const FIBER = new Set(["FT", "FC"]), MATRIX = new Set(["MT", "MC", "S"]);
  const MODE_NAMES = { FT: "Fiber tension", FC: "Fiber compression", MT: "Matrix tension", MC: "Matrix compression", S: "In-plane shear" };
  const MODE_EFFECTS = {
    FT: "Fiber breakage. Breaks accumulate and join across sections until the ply can no longer carry load in the fiber direction. That load dumps into neighbouring plies at once, which usually triggers ultimate failure. Broken fiber ends also cause fiber pull-out and local debonding.",
    FC: "Fiber microbuckling and kink-band formation (shear mode in typical fiber volume fractions). The ply collapses in compression and loses axial stiffness. Kink bands tend to grow across plies and can trigger delamination and sudden compressive collapse, so this mode is often catastrophic.",
    MT: "Transverse matrix microcracking and fiber–matrix debonding. E₂ and G₁₂ of the ply drop, so load shifts into fiber-dominated plies. Crack tips that reach an interface with a large angle change are prime delamination sites. The cracks also open paths for moisture and relieve that ply's thermal residual stress, redistributing it into the other plies.",
    MC: "Matrix shear failure on an inclined plane (about 53°) under transverse compression. The fracture surfaces can wedge apart and drive delamination at the neighbouring interfaces. The ply's transverse and shear stiffness are lost.",
    S: "In-plane shear failure of the matrix and fiber–matrix interface (matrix shear failure with debonding). G₁₂ and E₂ collapse. Angle-ply laminates lose shear stiffness and can scissor, and the shear cracks act as delamination initiators.",
  };

  const FABRIC_MODE_NAMES = { FT: "Warp tension", FC: "Warp compression", MT: "Fill tension", MC: "Fill compression", S: "In-plane shear" };
  const FABRIC_MODE_EFFECTS = {
    FT: "Warp tow fracture: the fabric ply loses its load capacity along the warp direction and that load transfers to neighbouring plies. In a woven ply the fill tows still carry load, but fracture of one tow family usually leads quickly to ply failure.",
    FC: "Warp tow compression failure (tow kinking, often at crimp points of the weave). Compression failure of fabric plies can trigger delamination and sudden compressive collapse.",
    MT: "Fill tow fracture: the fabric loses its load capacity along the fill direction and load transfers to the remaining plies.",
    MC: "Fill tow compression failure (kinking at crimp points), with load transfer to neighbouring plies.",
    S: "In-plane shear failure of the resin-rich regions and tow interfaces: G₁₂ collapses and the cracks can initiate delamination at ply interfaces.",
  };
  const modeLabel = (mode, fabric) => (fabric ? FABRIC_MODE_NAMES : MODE_NAMES)[mode] || mode || "";
  const modeEffect = (mode, fabric) => (fabric ? FABRIC_MODE_EFFECTS : MODE_EFFECTS)[mode] || "";

  function cleanVec(v) { const m = maxAbs(v), t = 1e-9 * m; return v.map(x => (Math.abs(x) < t ? 0 : x)); }
  // per-mode failure indices at one point (s, e are length-3)
  function modeIndices(crit, s, e, m, f12 = -0.5, ha = 0) {
    s = cleanVec(s); e = cleanVec(e);
    const [s1, s2, t] = s;
    switch (crit) {
      case "max_stress": return { FT: s1 > 0 ? s1 / m.Xt : 0, FC: s1 < 0 ? -s1 / m.Xc : 0, MT: s2 > 0 ? s2 / m.Yt : 0, MC: s2 < 0 ? -s2 / m.Yc : 0, S: Math.abs(t) / m.S };
      case "max_strain": { const a = strainAllowables(m), [e1, e2, g] = e;
        return { FT: e1 > 0 ? e1 / a.e1t : 0, FC: e1 < 0 ? -e1 / a.e1c : 0, MT: e2 > 0 ? e2 / a.e2t : 0, MC: e2 < 0 ? -e2 / a.e2c : 0, S: Math.abs(g) / a.g12u }; }
      case "tsai_hill": { const X = s1 >= 0 ? m.Xt : m.Xc, Y = s2 >= 0 ? m.Yt : m.Yc;
        return { ALL: (s1 / X) ** 2 - s1 * s2 / X ** 2 + (s2 / Y) ** 2 + (t / m.S) ** 2 }; }
      case "tsai_wu": { const F1 = 1 / m.Xt - 1 / m.Xc, F2 = 1 / m.Yt - 1 / m.Yc, F11 = 1 / (m.Xt * m.Xc), F22 = 1 / (m.Yt * m.Yc), F66 = 1 / m.S ** 2, F12 = f12 * Math.sqrt(F11 * F22);
        return { ALL: F1 * s1 + F2 * s2 + F11 * s1 * s1 + F22 * s2 * s2 + F66 * t * t + 2 * F12 * s1 * s2 }; }
      case "hashin": {
        if (isFabric(m)) { const sh = (t / m.S) ** 2;    // woven fabric: warp and fill both fiber-dominated (Matzenmiller–Lubliner–Taylor)
          return { FT: s1 >= 0 ? (s1 / m.Xt) ** 2 + sh : 0, FC: s1 < 0 ? (s1 / m.Xc) ** 2 : 0, MT: s2 >= 0 ? (s2 / m.Yt) ** 2 + sh : 0, MC: s2 < 0 ? (s2 / m.Yc) ** 2 : 0 }; }
        const ST = STransverse(m);
        const mc = (s2 / (2 * ST)) ** 2 + ((m.Yc / (2 * ST)) ** 2 - 1) * s2 / m.Yc + (t / m.S) ** 2;
        return { FT: s1 >= 0 ? (s1 / m.Xt) ** 2 + ha * (t / m.S) ** 2 : 0, FC: s1 < 0 ? (s1 / m.Xc) ** 2 : 0,
                 MT: s2 >= 0 ? (s2 / m.Yt) ** 2 + (t / m.S) ** 2 : 0, MC: s2 < 0 ? mc : 0 }; }
    }
    throw new Error("Unknown criterion " + crit);
  }
  function failureIndex(crit, s, e, m, dis, f12, ha) {
    if (dis.has("FT") && dis.has("FC")) return 0;
    if ((crit === "tsai_hill" || crit === "tsai_wu") && (dis.has("MT") || dis.has("MC") || dis.has("S"))) s = [s[0], 0, 0];
    const idx = modeIndices(crit, s, e, m, f12, ha);
    let mx = 0; for (const k in idx) if (k === "ALL" || !dis.has(k)) mx = Math.max(mx, idx[k]);
    return mx;
  }
  function dominantMode(s, m) {
    s = cleanVec(s);
    const [s1, s2, t] = s, r = {};
    r[s1 >= 0 ? "FT" : "FC"] = Math.abs(s1) / (s1 >= 0 ? m.Xt : m.Xc);
    r[s2 >= 0 ? "MT" : "MC"] = Math.abs(s2) / (s2 >= 0 ? m.Yt : m.Yc);
    r.S = Math.abs(t) / m.S;
    return Object.keys(r).reduce((a, b) => (r[b] > r[a] ? b : a));
  }
  function governingMode(crit, s, e, m, dis, f12, ha) {
    if (crit === "tsai_hill" || crit === "tsai_wu") {
      if (dis.has("MT") || dis.has("MC") || dis.has("S")) return s[0] >= 0 ? "FT" : "FC";
      return dominantMode(s, m);
    }
    const idx = modeIndices(crit, s, e, m, f12, ha);
    let best = null; for (const k of Object.keys(idx)) if (!dis.has(k) && (best === null || idx[k] > idx[best])) best = k;
    return best;
  }
  const shearDominated = (s, m) => Math.abs(s[2]) / m.S > Math.abs(s[1]) / (s[1] >= 0 ? m.Yt : m.Yc);

  // smallest R >= 0 with FI(s0 + R s1) >= 1 at one point (same algorithm as Python)
  const LOGGRID = Array.from({ length: 600 }, (_, i) => Math.pow(10, -5 + (i * 9) / 599));
  function strengthRatioPointRef(crit, s0, s1, e0, e1, m, dis, f12, ha) {
    const fi = R => failureIndex(crit, add(s0, scl(s1, R)), add(e0, scl(e1, R)), m, dis, f12, ha);
    if (failureIndex(crit, s0, e0, m, dis, f12, ha) >= 1) return 0;
    const ratio = Math.max(Math.abs(s1[0]) / Math.min(m.Xt, m.Xc), Math.abs(s1[1]) / Math.min(m.Yt, m.Yc), Math.abs(s1[2]) / m.S);
    if (!(ratio > 0)) return Infinity;
    const lam0 = 1 / ratio;
    let lo = 0, hi = -1;
    for (let i = 0; i < LOGGRID.length; i++) { const R = lam0 * LOGGRID[i]; if (fi(R) >= 1) { hi = R; lo = i ? lam0 * LOGGRID[i - 1] : 0; break; } }
    if (hi < 0) return Infinity;
    for (let r = 0; r < 3; r++) {
      let nlo = lo, nhi = hi;
      for (let j = 0; j <= 64; j++) { const R = lo + (hi - lo) * j / 64; if (j === 64 || fi(R) >= 1) { nhi = R; nlo = j ? lo + (hi - lo) * (j - 1) / 64 : lo; break; } }
      lo = nlo; hi = nhi;
    }
    return hi;
  }
  // allocation-free version of strengthRatioPointRef (identical grid and refinement, identical result)
  const ZERO3 = [0, 0, 0];
  function strengthRatioPoint(crit, s0, s1, e0, e1, m, dis, f12 = -0.5, ha = 0) {
    dis = dis || EMPTY;
    if (dis.has("FT") && dis.has("FC")) return Infinity;
    const ci = CRIT_ID[crit]; if (ci === undefined) throw new Error("Unknown criterion " + crit);
    const c = mconst(m, f12, ha), nm = NMODES[ci], tsai = ci === 2 || ci === 3;
    const fiberOnly = tsai && (dis.has("MT") || dis.has("MC") || dis.has("S"));
    const keep = new Uint8Array(5); ["FT", "FC", "MT", "MC", "S"].forEach((k, i) => { keep[i] = tsai || ci === 4 && i === 4 ? 1 : (dis.has(k) ? 0 : 1); });
    const S0 = fiberOnly ? [s0[0], 0, 0] : s0, S1v = fiberOnly ? [s1[0], 0, 0] : s1;
    const fi = R => { modesAt(MB, ci, c, S0, S1v, e0 || ZERO3, e1 || ZERO3, R); let v = 0; for (let i = 0; i < nm; i++) if (keep[i] && MB[i] > v) v = MB[i]; return v; };
    if (fi(0) >= 1) return 0;
    const ratio = Math.max(Math.abs(s1[0]) / Math.min(m.Xt, m.Xc), Math.abs(s1[1]) / Math.min(m.Yt, m.Yc), Math.abs(s1[2]) / m.S);
    if (!(ratio > 0)) return Infinity;
    const lam0 = 1 / ratio;
    let lo = 0, hi = -1;
    for (let i = 0; i < LOGGRID.length; i++) { const R = lam0 * LOGGRID[i]; if (fi(R) >= 1) { hi = R; lo = i ? lam0 * LOGGRID[i - 1] : 0; break; } }
    if (hi < 0) return Infinity;
    for (let r = 0; r < 3; r++) {
      let nlo = lo, nhi = hi;
      for (let j = 0; j <= 64; j++) { const R = lo + (hi - lo) * j / 64; if (j === 64 || fi(R) >= 1) { nhi = R; nlo = j ? lo + (hi - lo) * (j - 1) / 64 : lo; break; } }
      lo = nlo; hi = nhi;
    }
    return hi;
  }
  const LOC = ["top", "mid", "bottom"];
  const EMPTY = new Set();

  // Exact first-failure load factor along s0 + R·s1 for an undamaged ply (used to screen layups quickly).
  // Between sign changes of σ1, σ2, τ12, ε1, ε2, γ12 every mode index is a polynomial of degree ≤ 2 in R,
  // so each interval is fitted exactly from three samples and solved in closed form.
  function fastStrengthRatioRef(crit, s0, s1, e0, e1, m, f12, ha, cap) {
    const fi = R => modeIndices(crit, add(s0, scl(s1, R)), add(e0, scl(e1, R)), m, f12, ha);
    const max0 = Math.max(...Object.values(fi(0)));
    if (max0 >= 1) return 0;
    const bps = [0];
    for (let c = 0; c < 3; c++) {
      if (s1[c] !== 0) { const r = -s0[c] / s1[c]; if (r > 0 && r < cap) bps.push(r); }
      if (e1[c] !== 0) { const r = -e0[c] / e1[c]; if (r > 0 && r < cap) bps.push(r); }
    }
    bps.sort((x, y) => x - y); bps.push(cap);
    // merge breakpoints closer than 1e-9 (relative): σ and ε components often change sign at the same R,
    // and a fit over a sliver of width ~1e-17 is pure round-off
    const pts = [bps[0]];
    for (const b of bps.slice(1)) if (b - pts[pts.length - 1] > 1e-9 * Math.max(b, 1e-30)) pts.push(b); else pts[pts.length - 1] = Math.max(pts[pts.length - 1], b);
    const fiMax = R => Math.max(...Object.values(fi(R)));
    // polish a candidate root on the true index: bisection in a bracket r(1 ± d), d = 1e-7, then wider;
    // a candidate that does not bracket a real crossing is rejected (returns NaN). Precision ~1e-8 relative.
    const polish = (r, a, b) => {
      for (const d of [1e-7, 1e-4, 1e-2]) {
        let lo = Math.max(a, r * (1 - d)), hi = Math.min(b, r * (1 + d));
        if (fiMax(hi) < 1) continue;
        if (fiMax(lo) >= 1) { if (lo === a) return a; continue; }
        for (let it = 0; it < 60 && hi - lo > 1e-8 * hi; it++) { const md = 0.5 * (lo + hi); if (fiMax(md) >= 1) hi = md; else lo = md; }
        return hi;
      }
      return NaN;
    };
    for (let k = 0; k + 1 < pts.length; k++) {
      const a = pts[k], b = pts[k + 1]; if (!(b > a)) continue;
      const w = Math.min(b - a, Math.max(cap * 1e-3, 1e-12));   // sample near the start: the fit is exact, but better conditioned there
      const xs = [a + 0.25 * w, a + 0.5 * w, a + 0.75 * w], ys = xs.map(fi);
      let first = Infinity;
      for (const key of Object.keys(ys[0])) {
        // quadratic through the three samples: p(R) = c2 R² + c1 R + c0
        const [x0, x1, x2] = xs, [y0, y1, y2] = ys.map(y => y[key]);
        const d01 = (y1 - y0) / (x1 - x0), d12 = (y2 - y1) / (x2 - x1), c2 = (d12 - d01) / (x2 - x0);
        const c1 = d01 - c2 * (x0 + x1), c0 = y0 - c1 * x0 - c2 * x0 * x0;
        const p = R => (c2 * R + c1) * R + c0, scale = Math.max(Math.abs(y0), Math.abs(y1), Math.abs(y2), 1);
        if (p(a) >= 1 - 1e-12 && fiMax(a + 1e-12 * Math.max(a, 1e-30)) >= 1) { first = Math.min(first, a); continue; }
        const roots = [];
        if (Math.abs(c2) * w * w <= 1e-12 * scale) { if (c1 !== 0) roots.push((1 - c0) / c1); }
        else { const disc = c1 * c1 - 4 * c2 * (c0 - 1);
          if (disc >= 0) { const q = -0.5 * (c1 + Math.sign(c1 || 1) * Math.sqrt(disc)); roots.push(q / c2); if (q !== 0) roots.push((c0 - 1) / q); } }
        for (const r of roots.sort((x, y) => x - y)) {
          if (!(r > a && r <= b * (1 + 1e-12))) continue;
          const rp = polish(r, a, b);
          if (rp === rp) { first = Math.min(first, rp); break; }
        }
      }
      if (isFinite(first)) return first;
    }
    return Infinity;
  }
  // ---- allocation-free version of fastStrengthRatioRef (same breakpoints, samples, fits and polishing) ----
  // Material constants per criterion are cached; every mode index is written into a reused buffer, so a point
  // costs no garbage. This is what makes the ply map and the shell recovery fast.
  const MCONST = new WeakMap();
  function mconst(m, f12, ha) {
    let c = MCONST.get(m);
    if (!c || c.f12 !== f12 || c.ha !== ha) {
      const a = strainAllowables(m), F11 = 1 / (m.Xt * m.Xc), F22 = 1 / (m.Yt * m.Yc);
      c = { f12, ha, Xt: m.Xt, Xc: m.Xc, Yt: m.Yt, Yc: m.Yc, S: m.S, e1t: a.e1t, e1c: a.e1c, e2t: a.e2t, e2c: a.e2c, g12u: a.g12u,
            fabric: isFabric(m), ST: STransverse(m), F1: 1 / m.Xt - 1 / m.Xc, F2: 1 / m.Yt - 1 / m.Yc, F11, F22, F66: 1 / m.S ** 2,
            F12: f12 * Math.sqrt(F11 * F22), cap0: [Math.min(m.Xt, m.Xc), Math.min(m.Yt, m.Yc), m.S] };
      c.mcK = (m.Yc / (2 * c.ST)) ** 2 - 1;
      MCONST.set(m, c);
    }
    return c;
  }
  const CRIT_ID = { max_stress: 0, max_strain: 1, tsai_hill: 2, tsai_wu: 3, hashin: 4 };
  const NMODES = [5, 5, 1, 1, 4];
  // mode indices of s0 + R s1 (and e0 + R e1) into out[]; same cleaning and formulas as modeIndices
  function modesAt(out, ci, c, s0, s1, e0, e1, R) {
    let a = s0[0] + R * s1[0], b = s0[1] + R * s1[1], t = s0[2] + R * s1[2];
    let mx = Math.max(Math.abs(a), Math.abs(b), Math.abs(t)), tol = 1e-9 * mx;
    if (Math.abs(a) < tol) a = 0; if (Math.abs(b) < tol) b = 0; if (Math.abs(t) < tol) t = 0;
    switch (ci) {
      case 0: out[0] = a > 0 ? a / c.Xt : 0; out[1] = a < 0 ? -a / c.Xc : 0; out[2] = b > 0 ? b / c.Yt : 0; out[3] = b < 0 ? -b / c.Yc : 0; out[4] = Math.abs(t) / c.S; return;
      case 1: {
        let x = e0[0] + R * e1[0], y = e0[1] + R * e1[1], g = e0[2] + R * e1[2];
        mx = Math.max(Math.abs(x), Math.abs(y), Math.abs(g)); tol = 1e-9 * mx;
        if (Math.abs(x) < tol) x = 0; if (Math.abs(y) < tol) y = 0; if (Math.abs(g) < tol) g = 0;
        out[0] = x > 0 ? x / c.e1t : 0; out[1] = x < 0 ? -x / c.e1c : 0; out[2] = y > 0 ? y / c.e2t : 0; out[3] = y < 0 ? -y / c.e2c : 0; out[4] = Math.abs(g) / c.g12u; return; }
      case 2: { const X = a >= 0 ? c.Xt : c.Xc, Y = b >= 0 ? c.Yt : c.Yc; out[0] = (a / X) ** 2 - a * b / X ** 2 + (b / Y) ** 2 + (t / c.S) ** 2; return; }
      case 3: out[0] = c.F1 * a + c.F2 * b + c.F11 * a * a + c.F22 * b * b + c.F66 * t * t + 2 * c.F12 * a * b; return;
      default: {
        const sh = (t / c.S) ** 2;
        if (c.fabric) { out[0] = a >= 0 ? (a / c.Xt) ** 2 + sh : 0; out[1] = a < 0 ? (a / c.Xc) ** 2 : 0; out[2] = b >= 0 ? (b / c.Yt) ** 2 + sh : 0; out[3] = b < 0 ? (b / c.Yc) ** 2 : 0; return; }
        out[0] = a >= 0 ? (a / c.Xt) ** 2 + c.ha * sh : 0; out[1] = a < 0 ? (a / c.Xc) ** 2 : 0;
        out[2] = b >= 0 ? (b / c.Yt) ** 2 + sh : 0; out[3] = b < 0 ? (b / (2 * c.ST)) ** 2 + c.mcK * b / c.Yc + sh : 0; return; }
    }
  }
  const MB = new Float64Array(5), Y0 = new Float64Array(5), Y1 = new Float64Array(5), Y2 = new Float64Array(5), BPS = new Float64Array(16);
  function fiMaxAt(ci, c, s0, s1, e0, e1, R) { modesAt(MB, ci, c, s0, s1, e0, e1, R); let v = MB[0]; for (let i = 1; i < NMODES[ci]; i++) if (MB[i] > v) v = MB[i]; return v; }
  function fastStrengthRatio(crit, s0, s1, e0, e1, m, f12 = -0.5, ha = 0, cap) {
    const ci = CRIT_ID[crit]; if (ci === undefined) throw new Error("Unknown criterion " + crit);
    const c = mconst(m, f12, ha), nm = NMODES[ci];
    if (fiMaxAt(ci, c, s0, s1, e0, e1, 0) >= 1) return 0;
    let nb = 0; BPS[nb++] = 0;
    for (let k = 0; k < 3; k++) {
      if (s1[k] !== 0) { const r = -s0[k] / s1[k]; if (r > 0 && r < cap) BPS[nb++] = r; }
      if (e1[k] !== 0) { const r = -e0[k] / e1[k]; if (r > 0 && r < cap) BPS[nb++] = r; }
    }
    // insertion sort (at most 7 values), then the cap
    for (let i = 1; i < nb; i++) { const v = BPS[i]; let j = i - 1; while (j >= 0 && BPS[j] > v) { BPS[j + 1] = BPS[j]; j--; } BPS[j + 1] = v; }
    BPS[nb++] = cap;
    let np = 1;   // merge breakpoints closer than 1e-9 relative (in place)
    for (let i = 1; i < nb; i++) { const b = BPS[i]; if (b - BPS[np - 1] > 1e-9 * Math.max(b, 1e-30)) BPS[np++] = b; else BPS[np - 1] = Math.max(BPS[np - 1], b); }
    const fiMax = R => fiMaxAt(ci, c, s0, s1, e0, e1, R);
    const polish = (r, a, b) => {
      for (const d of [1e-7, 1e-4, 1e-2]) {
        let lo = Math.max(a, r * (1 - d)), hi = Math.min(b, r * (1 + d));
        if (fiMax(hi) < 1) continue;
        if (fiMax(lo) >= 1) { if (lo === a) return a; continue; }
        for (let it = 0; it < 60 && hi - lo > 1e-8 * hi; it++) { const md = 0.5 * (lo + hi); if (fiMax(md) >= 1) hi = md; else lo = md; }
        return hi;
      }
      return NaN;
    };
    for (let k = 0; k + 1 < np; k++) {
      const a = BPS[k], b = BPS[k + 1]; if (!(b > a)) continue;
      const w = Math.min(b - a, Math.max(cap * 1e-3, 1e-12));
      const x0 = a + 0.25 * w, x1 = a + 0.5 * w, x2 = a + 0.75 * w;
      modesAt(Y0, ci, c, s0, s1, e0, e1, x0); modesAt(Y1, ci, c, s0, s1, e0, e1, x1); modesAt(Y2, ci, c, s0, s1, e0, e1, x2);
      let first = Infinity;
      for (let q = 0; q < nm; q++) {
        const y0 = Y0[q], y1 = Y1[q], y2 = Y2[q];
        const d01 = (y1 - y0) / (x1 - x0), d12 = (y2 - y1) / (x2 - x1), c2 = (d12 - d01) / (x2 - x0);
        const c1 = d01 - c2 * (x0 + x1), c0 = y0 - c1 * x0 - c2 * x0 * x0;
        const scale = Math.max(Math.abs(y0), Math.abs(y1), Math.abs(y2), 1);
        if ((c2 * a + c1) * a + c0 >= 1 - 1e-12 && fiMax(a + 1e-12 * Math.max(a, 1e-30)) >= 1) { if (a < first) first = a; continue; }
        let r1 = NaN, r2 = NaN;
        if (Math.abs(c2) * w * w <= 1e-12 * scale) { if (c1 !== 0) r1 = (1 - c0) / c1; }
        else { const disc = c1 * c1 - 4 * c2 * (c0 - 1);
          if (disc >= 0) { const qq = -0.5 * (c1 + Math.sign(c1 || 1) * Math.sqrt(disc)); r1 = qq / c2; if (qq !== 0) r2 = (c0 - 1) / qq; } }
        if (r2 < r1) { const tmp = r1; r1 = r2; r2 = tmp; }
        for (const r of [r1, r2]) {
          if (!(r > a && r <= b * (1 + 1e-12))) continue;
          const rp = polish(r, a, b);
          if (rp === rp) { if (rp < first) first = rp; break; }
        }
      }
      if (isFinite(first)) return first;
    }
    return Infinity;
  }
  // Unit responses of a laminate grouped into ply "types": plies with the same material and the same stresses
  // per unit Nx, Ny, Nxy and under the residual (every ply of one angle under membrane load) are solved once.
  // Cached by the laminate's content, so a new ply map (every edit) reuses the work.
  const EVAL_CACHE = new Map();
  let matIds = new WeakMap(), matNext = 1;
  const matId = m => { let i = matIds.get(m); if (!i) { i = matNext++; matIds.set(m, i); } return i; };
  const lamSig = lam => lam.plies.map(p => `${matId(p.mat)}:${p.angle}:${p.t}`).join("|");
  function laminateEvaluator(lam, dT = 0, dC = 0) {
    if (lam._ev && lam._ev.dT === dT && lam._ev.dC === dC) return lam._ev.ev;
    if (lam._evSig === undefined) lam._evSig = lamSig(lam);
    const key = lam._evSig + "#" + dT + "#" + dC;
    let ev = EVAL_CACHE.get(key);
    if (ev) { lam._ev = { dT, dC, ev }; return ev; }
    const r0 = solve(lam, [0, 0, 0], [0, 0, 0], dT, dC), rx = solve(lam, [1, 0, 0], [0, 0, 0], 0, 0),
          ry = solve(lam, [0, 1, 0], [0, 0, 0], 0, 0), rs = solve(lam, [0, 0, 1], [0, 0, 0], 0, 0);
    const types = [], seen = new Map();
    lam.plies.forEach((p, k) => {
      for (const j of [0, 2]) {      // ply surfaces decide first failure (criteria are largest there)
        const P = [r0, rx, ry, rs].map(r => r.plies[k]);
        const v = new Float64Array(24);
        for (let q = 0; q < 4; q++) for (let i = 0; i < 3; i++) { v[q * 6 + i] = P[q].stress_12[j][i]; v[q * 6 + 3 + i] = P[q].strain_12[j][i]; }
        const kk = matId(p.mat) + ":" + Array.from(v, x => x.toPrecision(13)).join(",");
        let ti = seen.get(kk);
        if (ti === undefined) { ti = types.length; seen.set(kk, ti); types.push({ m: p.mat, v, plies: [] }); }
        if (!types[ti].plies.includes(k + 1)) types[ti].plies.push(k + 1);
      }
    });
    ev = { types, s0: types.map(t => t.v.subarray(0, 3)), e0: types.map(t => t.v.subarray(3, 6)) };
    if (EVAL_CACHE.size > 5000) EVAL_CACHE.delete(EVAL_CACHE.keys().next().value);
    EVAL_CACHE.set(key, ev); lam._ev = { dT, dC, ev };
    return ev;
  }
  const S1 = new Float64Array(3), E1 = new Float64Array(3);
  // first-failure load factor of a laminate under membrane loads (Nx, Ny, Nxy) with the residual held fixed
  function membraneR(ev, Nx, Ny, Nxy, crit, f12 = -0.5, ha = 0) {
    let R = Infinity;
    for (let t = 0; t < ev.types.length; t++) {
      const T = ev.types[t], v = T.v, m = T.m;
      for (let i = 0; i < 3; i++) { S1[i] = Nx * v[6 + i] + Ny * v[12 + i] + Nxy * v[18 + i]; E1[i] = Nx * v[9 + i] + Ny * v[15 + i] + Nxy * v[21 + i]; }
      const c = mconst(m, f12, ha);
      const ratio = Math.max(Math.abs(S1[0]) / c.cap0[0], Math.abs(S1[1]) / c.cap0[1], Math.abs(S1[2]) / c.cap0[2]);
      if (!(ratio > 0)) { if (fiMaxAt(CRIT_ID[crit], c, ev.s0[t], S1, ev.e0[t], E1, 0) >= 1) R = 0; continue; }
      const Rk = fastStrengthRatio(crit, ev.s0[t], S1, ev.e0[t], E1, m, f12, ha, 1e4 / ratio);
      if (Rk < R) R = Rk;
    }
    return R;
  }

  function fastFirstPlyFailure(lam, load, crit, f12 = -0.5, ha = 0) {
    const r0 = solve(lam, [0, 0, 0], [0, 0, 0], load.dT || 0, load.dC || 0), r1 = solve(lam, load.N, load.M, 0, 0);
    let R = Infinity;
    const seen = new Map();          // plies with identical material and stresses (e.g. every ply of one angle under membrane load) are solved once
    lam.plies.forEach((p, k) => {
      const m = p.mat;
      // stresses vary linearly through a ply and every criterion here is largest at a ply surface,
      // so the top (0) and bottom (2) points decide first failure; the mid-ply point is skipped
      for (const j of [0, 2]) {
        const s1 = r1.plies[k].stress_12[j];
        const ratio = Math.max(Math.abs(s1[0]) / Math.min(m.Xt, m.Xc), Math.abs(s1[1]) / Math.min(m.Yt, m.Yc), Math.abs(s1[2]) / m.S);
        const cap = ratio > 0 ? 1e4 / ratio : Infinity;
        if (!isFinite(cap)) { if (failureIndex(crit, r0.plies[k].stress_12[j], r0.plies[k].strain_12[j], m, EMPTY, f12, ha) >= 1) R = 0; continue; }
        const key = [r0.plies[k].stress_12[j], s1, r0.plies[k].strain_12[j], r1.plies[k].strain_12[j]].map(v => v.map(x => x.toPrecision(13)).join(",")).join(";");
        let mk = seen.get(m); if (!mk) { mk = new Map(); seen.set(m, mk); }
        if (mk.has(key)) continue;
        const Rk = fastStrengthRatio(crit, r0.plies[k].stress_12[j], s1, r0.plies[k].strain_12[j], r1.plies[k].strain_12[j], m, f12, ha, cap);
        mk.set(key, Rk); R = Math.min(R, Rk);
      }
    });
    return R;
  }

  function plyStrengths(lam, load, crit, disabled, f12 = -0.5, ha = 0, baseMats) {
    disabled = disabled || lam.plies.map(() => EMPTY);
    const r0 = solve(lam, [0, 0, 0], [0, 0, 0], load.dT || 0, load.dC || 0);
    const r1 = solve(lam, load.N, load.M, 0, 0);
    return lam.plies.map((p, k) => {
      const m = baseMats ? baseMats[k] : p.mat, dis = disabled[k];
      if (dis.has("FT") && dis.has("FC")) return { ply: k + 1, angle: p.angle, R: Infinity, mode: "", location: "", fi: 0 };
      const P0 = r0.plies[k], P1 = r1.plies[k];
      let j = 0, best = Infinity, fiApp = 0;
      for (let q = 0; q < 3; q++) {
        const R = strengthRatioPoint(crit, P0.stress_12[q], P1.stress_12[q], P0.strain_12[q], P1.strain_12[q], m, dis, f12, ha);
        if (R < best) { best = R; j = q; }
        fiApp = Math.max(fiApp, failureIndex(crit, add(P0.stress_12[q], P1.stress_12[q]), add(P0.strain_12[q], P1.strain_12[q]), m, dis, f12, ha));
      }
      let mode = "";
      if (isFinite(best)) mode = governingMode(crit, add(P0.stress_12[j], scl(P1.stress_12[j], best)), add(P0.strain_12[j], scl(P1.strain_12[j], best)), m, dis, f12, ha);
      return { ply: k + 1, angle: p.angle, R: best, mode, location: LOC[j], fi: fiApp };
    });
  }
  function firstPlyFailure(lam, load, crit, f12, ha) {
    const ps = plyStrengths(lam, load, crit, null, f12, ha);
    const Rmin = Math.min(...ps.map(p => p.R));
    const critical = isFinite(Rmin) ? ps.filter(p => p.R <= Rmin * (1 + 1e-6) + 1e-12) : [];
    return { R: Rmin, critical, plies: ps };
  }
  function criteriaComparison(lam, load, st) {
    const out = {};
    for (const c of CRITERIA) { const f = firstPlyFailure(lam, load, c, st.f12, st.hashin_alpha);
      out[c] = { R: f.R, plies: f.critical.map(p => p.ply), mode: f.critical.length ? f.critical[0].mode : "",
                 angles: f.critical.map(p => p.angle), location: f.critical.length ? f.critical[0].location : "" }; }
    return out;
  }

  // ------------------------------------------------------------------ progressive failure
  const DEFAULT_SETTINGS = { criterion: "hashin", f12: -0.5, hashin_alpha: 0, degradation: 1e-6, collapse_ratio: 100, max_events: 200 };
  const LOADC = ["Nx", "Ny", "Nxy", "Mx", "My", "Mxy"];
  function dominantComponent(load) {
    const N = load.N.map(Math.abs); if (Math.max(...N) > 0) return N.indexOf(Math.max(...N));
    const M = load.M.map(Math.abs); return 3 + M.indexOf(Math.max(...M));
  }
  function progressiveFailure(lam0, load, settings) {
    const st = Object.assign({}, DEFAULT_SETTINGS, settings || {});
    if (!(st.degradation > 0 && st.degradation < 1)) st.degradation = DEFAULT_SETTINGS.degradation;
    if (!isFinite(st.f12)) st.f12 = DEFAULT_SETTINGS.f12;
    const crit = st.criterion, n = lam0.plies.length;
    const base = lam0.plies.map(p => p.mat);
    const flags = lam0.plies.map(() => ({ matrix: false, fiber: false }));
    const disabled = lam0.plies.map(() => EMPTY);
    const cache = {};
    const build = () => laminate(lam0.plies.map((p, k) => {
      const key = k + ":" + flags[k].matrix + ":" + flags[k].fiber;
      if (!cache[key]) cache[key] = (!flags[k].matrix && !flags[k].fiber) ? p : makePly(p.angle, degraded(base[k], flags[k].matrix, flags[k].fiber, st.degradation), p.t);
      return cache[key];
    }), lam0.notation);
    const strengths = lam => plyStrengths(lam, load, crit, disabled, st.f12, st.hashin_alpha, base);
    const L = load.N.concat(load.M);
    if (!L.some(x => x !== 0)) throw new Error("Progressive failure needs a non-zero mechanical load");
    const nrm = Math.sqrt(dot(L, L)), Lh = L.map(x => x / nrm);
    const c0 = dot(Lh, mv(lam0.abd, Lh));
    const comp = dominantComponent(load);
    const resp = (lam, lf) => solve(lam, scl(load.N, lf), scl(load.M, lf), load.dT || 0, load.dC || 0);
    const strainAt = (lam, lf) => { const r = resp(lam, lf); return r.eps0.concat(r.kappa)[comp]; };
    const snap = lam => { const e = engineeringConstants(lam); return { Ex: e.Ex, Ey: e.Ey, Gxy: e.Gxy, nuxy: e.nuxy }; };

    let lam = build(), level = 0, fpf = null, ultimate = Infinity, reason = "", collapsed = false;
    const events = [], curveL = [0], curveE = [strainAt(lam, 0)];
    let ps = strengths(lam);
    let step;
    for (step = 1; step <= st.max_events; step++) {
      const alive = ps.filter(p => isFinite(p.R));
      if (!alive.length) { ultimate = events.length ? level : Infinity;
        reason = "No ply reaches the failure criterion along this load path (the remaining plies are not stressed in any active mode)."; break; }
      const Rmin = Math.min(...alive.map(p => p.R));
      let trigger, at, failing;
      if (Rmin <= level * (1 + 1e-9)) { trigger = events.length ? "cascade" : "residual stress"; at = level; failing = alive.filter(p => p.R <= level * (1 + 1e-9)); }
      else { trigger = Rmin === 0 ? "residual stress" : "load increase"; at = Rmin; failing = alive.filter(p => p.R <= Rmin * (1 + 1e-6) + 1e-12); }
      if (fpf === null) fpf = at;
      const before = snap(lam), clsB = classify(lam), Rb = {}; ps.forEach(p => (Rb[p.ply] = p.R));
      const sigB = resp(lam, at).plies.map(p => p.stress_12);
      if (at > level) { curveL.push(at); curveE.push(strainAt(lam, at)); }
      level = at;
      for (const p of failing) {
        const k = p.ply - 1;
        if (FIBER.has(p.mode)) { flags[k].fiber = true; flags[k].matrix = true; disabled[k] = new Set(MODES); }
        else { flags[k].matrix = true; disabled[k] = new Set([...disabled[k], ...MATRIX]); }
      }
      lam = build();
      const after = snap(lam), clsA = classify(lam), cte = thermalExpansion(lam);
      ps = strengths(lam);
      const sigA = resp(lam, level).plies.map(p => p.stress_12);
      curveL.push(level); curveE.push(strainAt(lam, level));
      const failedNow = new Set(failing.map(p => p.ply));
      let changes = [];
      for (const q of ps) {
        if (failedNow.has(q.ply) || flags[q.ply - 1].fiber) continue;
        const a = sigA[q.ply - 1], b = sigB[q.ply - 1];
        const d = a.map((row, i) => [row[0] - b[i][0], row[1] - b[i][1], Math.abs(row[2]) - Math.abs(b[i][2])]);
        let j = 0, mj = -1; d.forEach((r, i) => { const v = maxAbs(r); if (v > mj) { mj = v; j = i; } });
        changes.push({ ply: q.ply, angle: q.angle, R_before: Rb[q.ply], R_after: q.R, dsig: d[j] });
      }
      const key = c => (isFinite(c.R_before) && c.R_before > 0 ? c.R_after / c.R_before : Infinity);
      changes.sort((x, y) => key(x) - key(y));
      const coupling = [];
      if (clsB.symmetric && !clsA.symmetric) coupling.push("The damage is unsymmetric about the mid-plane, so B ≠ 0. In-plane load now also bends and warps the laminate, and a temperature change produces curvature.");
      if (clsB.balanced && !clsA.balanced) coupling.push("The damage unbalanced the laminate (A16/A26 ≠ 0), so axial load now induces shear strain.");
      const ifs = new Set();
      for (const p of failing) if (MATRIX.has(p.mode)) {
        const k = p.ply - 1;
        for (const nb of [k - 1, k + 1]) if (nb >= 0 && nb < n && !failedNow.has(nb + 1)) {
          const a1 = lam0.plies[k].angle, a2 = lam0.plies[nb].angle, jmp = angJump(a1, a2);
          if (jmp >= 45) ifs.add(JSON.stringify([Math.min(k, nb) + 1, Math.max(k, nb) + 1, jmp]));
        }
      }
      const interfaces = [...ifs].map(s => JSON.parse(s)).sort((x, y) => x[0] - y[0]).map(([i, j, jmp]) => ({ upper: i, lower: j, jump: jmp }));
      const lead = failing[0], m = base[lead.ply - 1];
      const fab = isFabric(m);
      let detail = modeLabel(lead.mode, fab);
      if ((lead.mode === "MT" || lead.mode === "MC") && crit === "hashin" && !fab) {
        const s_f = sigB[lead.ply - 1][LOC.indexOf(lead.location)];
        if (shearDominated(s_f, m)) detail += " (τ₁₂-dominated)";
      }
      const leadLabel = modeLabel(lead.mode, fab);
      const others = [...new Set(failing.slice(1).map(p => modeLabel(p.mode, isFabric(base[p.ply - 1]))).filter(x => x !== leadLabel))].sort();
      if (others.length) detail += " + " + others.join(", ");
      events.push({ step, R: level, plies: failing.map(p => p.ply), modes: failing.map(p => p.mode), mode: lead.mode, detail,
        location: lead.location, trigger, before, after, cte, redistribution: changes.slice(0, 6), coupling, interfaces,
        effect: modeEffect(lead.mode, fab), curveIndex: curveL.length - 1, A: lam.A, B: lam.B, D: lam.D });
      const c = dot(Lh, mv(lam.abd, Lh)), allDead = flags.every(f => f.fiber);
      if (allDead || c / c0 > st.collapse_ratio) {
        ultimate = level; collapsed = true;
        reason = allDead ? "Every ply has fiber failure." :
          `After this event the laminate keeps less than ${Math.round(100 / st.collapse_ratio)}% of its stiffness along the load path (compliance ×${Math.round(c / c0).toLocaleString()}), so there is no remaining load path.`;
        break;
      }
    }
    if (step > st.max_events) { ultimate = level; reason = "Stopped after the maximum number of events."; }
    return { criterion: crit, events, fpf: fpf === null ? Infinity : fpf, ultimate, reason, collapsed, curveL, curveE,
             component: comp, componentName: LOADC[comp],
             finalState: flags.map(f => (f.fiber ? "fiber" : f.matrix ? "matrix" : "intact")) };
  }

  // ply state (intact / matrix / fiber) at load factor R, from the event list
  function stateAt(prog, R, n) {
    const s = new Array(n).fill("intact"); let count = 0, lastStep = 0;
    for (const e of prog.events) {
      if (e.R <= R * (1 + 1e-9) + 1e-15) { count++; lastStep = e.step;
        e.plies.forEach((p, i) => { const md = e.modes[i]; if (FIBER.has(md)) s[p - 1] = "fiber"; else if (s[p - 1] !== "fiber") s[p - 1] = "matrix"; }); }
    }
    return { state: s, events: count, lastStep };
  }

  function failureEnvelope(lam, settings, dT, dC, n = 72, progressive = false, axes = [0, 1]) {
    const st = Object.assign({}, DEFAULT_SETTINGS, settings || {});
    const pts = [];
    for (let i = 0; i < n; i++) {
      const phi = 2 * Math.PI * i / n, v = [0, 0, 0, 0, 0, 0];
      v[axes[0]] = Math.cos(phi); v[axes[1]] = Math.sin(phi);
      const load = { N: v.slice(0, 3), M: v.slice(3), dT, dC };
      let r = progressive ? progressiveFailure(lam, load, st).ultimate : firstPlyFailure(lam, load, st.criterion, st.f12, st.hashin_alpha).R;
      if (!isFinite(r)) r = NaN;
      pts.push([r * Math.cos(phi), r * Math.sin(phi)]);
    }
    return pts;
  }

  // ------------------------------------------------------------------ interlaminar (course notes 15)
  // tau_xz^k = -Qx * sum_{i<=k} [ XB_i (z_i - z_{i-1}) + 1/2 XD_i (z_i^2 - z_{i-1}^2) ]
  // XB_i = sum_j Qbar_1j b_j1 ,  XD_i = sum_j Qbar_1j d_j1   (b, d from the inverted ABD)
  function interlaminarShear(lam, Qx, Qy, perPly = 8) {
    const abd = lam.abd, out = [];
    const bcol = c => [abd[0][3 + c], abd[1][3 + c], abd[2][3 + c]];
    const dcol = c => [abd[3][3 + c], abd[4][3 + c], abd[5][3 + c]];
    const bx = bcol(0), dx = dcol(0), by = bcol(1), dy = dcol(1);
    let accX = 0, accY = 0;
    out.push({ z: lam.z[0], txz: 0, tyz: 0, interface: true, k: 0 });
    lam.plies.forEach((p, k) => {
      const XB = dot(p.Qbar[0], bx), XD = dot(p.Qbar[0], dx), YB = dot(p.Qbar[1], by), YD = dot(p.Qbar[1], dy);
      const z0 = lam.z[k];
      for (let s = 1; s <= perPly; s++) {
        const zz = z0 + (lam.z[k + 1] - z0) * s / perPly;
        const tx = accX + XB * (zz - z0) + 0.5 * XD * (zz * zz - z0 * z0);
        const ty = accY + YB * (zz - z0) + 0.5 * YD * (zz * zz - z0 * z0);
        out.push({ z: zz, txz: -Qx * tx, tyz: -Qy * ty, interface: s === perPly, k: k + 1 });
        if (s === perPly) { accX = tx; accY = ty; }
      }
    });
    return out;
  }
  // Free-edge interlaminar normal stress tendency (Pagano–Pipes moment argument).
  // For a free edge parallel to x (edges at y = ±b, coupon loaded along x) the CLT sigma_y carried by the plies above
  // interface i has a moment about that interface, M_i = sum ∫ sigma_y (z - z_i) dz, that must be reacted by a
  // sigma_z couple in the edge boundary layer. With z positive downward, M_i > 0 -> tensile sigma_z at the edge.
  function freeEdgeIndicator(lam, resp, comp = 1) {
    const n = lam.plies.length, res = [];
    for (let i = 1; i < n; i++) {
      const zi = lam.z[i]; let M = 0, F = 0;
      for (let k = 0; k < i; k++) {
        const P = resp.plies[k], t = lam.z[k + 1] - lam.z[k];
        const sv = [P.stress_xy[0][comp], P.stress_xy[1][comp], P.stress_xy[2][comp]];
        F += t * (sv[0] + 4 * sv[1] + sv[2]) / 6;
        M += t * ((P.z[0] - zi) * sv[0] + 4 * (P.z[1] - zi) * sv[1] + (P.z[2] - zi) * sv[2]) / 6;
      }
      res.push({ upper: i, lower: i + 1, z: zi, M, F, jump: angJump(lam.plies[i - 1].angle, lam.plies[i].angle) });
    }
    return res;
  }

  // ------------------------------------------------------------------ design guidelines
  function plyFamily(lam) {
    const n = lam.plies.length, fam = { 0: 0, 45: 0, 90: 0, other: 0 };
    const addDir = (a, w) => { a = Math.abs(a); if (a === 0) fam[0] += w; else if (a === 90) fam[90] += w; else if (a === 45) fam[45] += w; else fam.other += w; };
    // a woven ply at θ carries fibers at θ and θ+90
    lam.plies.forEach(p => { if (isFabric(p.mat)) { addDir(p.angle, 0.5); addDir(wrap(p.angle + 90), 0.5); } else addDir(p.angle, 1); });
    return { p0: 100 * fam[0] / n, p45: 100 * fam[45] / n, p90: 100 * fam[90] / n, pOther: 100 * fam.other / n };
  }
  function designChecks(lam, cls) {
    const n = lam.plies.length, ang = lam.plies.map(p => p.angle), out = [];
    const add_ = (status, title, detail, source) => out.push({ status, title, detail, source });
    add_(cls.symmetric ? "pass" : "fail", "Symmetric about the mid-plane", cls.symmetric ? "B = 0: no extension–bending coupling and no cure warping." : "B ≠ 0: the part warps on cool-down and in-plane loads cause bending.", "Macromechanics notes");
    add_(cls.balanced ? "pass" : "warn", "Balanced (+θ paired with −θ)", cls.balanced ? "A16 = A26 = 0: no extension–shear coupling." : "A16/A26 ≠ 0: axial load produces shear strain.", "Macromechanics notes");
    const fam = plyFamily(lam);
    const lows = [["0°", fam.p0], ["±45°", fam.p45], ["90°", fam.p90]].filter(x => x[1] < 10 - 1e-9);
    const hasOnlyFam = fam.pOther === 0;
    add_(hasOnlyFam ? (lows.length ? "warn" : "pass") : "info", "At least 10% of plies in each of 0°, ±45°, 90°",
      hasOnlyFam ? (lows.length ? `Below 10%: ${lows.map(x => `${x[0]} (${x[1].toFixed(0)}%)`).join(", ")}. A minimum in every direction guards against unanticipated loads and matrix-dominated failures.` : `Ply family ${fam.p0.toFixed(0)}/${fam.p45.toFixed(0)}/${fam.p90.toFixed(0)} (% 0/±45/90).`)
        : `The laminate uses angles outside the 0/±45/90 family (${fam.pOther.toFixed(0)}% of plies), so the 10% rule does not apply directly.`,
      "Common practice (verify against your design manual)");
    let run = 1, maxRun = 1, at = 0;
    for (let i = 1; i < n; i++) { if (ang[i] === ang[i - 1]) { run++; if (run > maxRun) { maxRun = run; at = i - run + 2; } } else run = 1; }
    add_(maxRun <= 4 ? "pass" : "warn", "No more than 4 adjacent plies of the same angle",
      maxRun <= 4 ? `Largest block: ${maxRun} ${maxRun === 1 ? "ply" : "plies"}.` : `A block of ${maxRun} plies at ${fmtAngle(ang[at - 1])}° starts at ply ${at}. Thick blocks crack early (low in-situ strength) and concentrate interlaminar stress.`,
      "Common practice; ply-drop guidance in Global Laminate Design notes");
    const outer = [ang[0], ang[n - 1]].map(Math.abs);
    add_(outer.every(a => a === 45) ? "pass" : "info", "±45° plies on the outer surfaces",
      outer.every(a => a === 45) ? "Outer ±45° plies improve damage tolerance and buckling (D66) performance." : `Outer plies are ${fmtAngle(ang[0])}° and ${fmtAngle(ang[n - 1])}°. ±45° outer plies are often preferred for impact damage tolerance and buckling.`,
      "Common practice");
    const big = []; for (let i = 0; i < n - 1; i++) { const j = angJump(ang[i], ang[i + 1]); if (j >= 90 && ang[i] !== -ang[i + 1]) big.push(`${i + 1}/${i + 2}`); }
    add_(big.length ? "warn" : "pass", "No 90° jumps between adjacent plies (other than ±θ pairs)",
      big.length ? `90° jumps at interfaces ${big.slice(0, 8).join(", ")}${big.length > 8 ? "…" : ""}. Large mismatches raise interlaminar stresses at free edges, holes and cutouts. Consider a ±45° ply between them.` : "No 0°/90°-type mismatches between neighbouring plies, which keeps interlaminar stresses lower.",
      "Interlaminar Stresses notes");
    const dd = Math.max(cls.D16_D11, cls.D26_D22);
    add_(dd < 0.1 ? "pass" : "info", "Bending–twisting coupling small (D16/D11, D26/D22)",
      `Largest ratio ${dd.toFixed(3)}. ${n <= 16 ? "These terms shrink as the ply count grows (often negligible above ~16 plies)." : "With more than 16 plies they are usually negligible."}`,
      "Macromechanics notes");
    // bolted joint suitability (Joints notes: 40/50/10 starting point)
    const target = { p0: 40, p45: 50, p90: 10 };
    const dev = Math.max(Math.abs(fam.p0 - target.p0), Math.abs(fam.p45 - target.p45), Math.abs(fam.p90 - target.p90));
    const tips = [];
    if (fam.p0 < 30) tips.push("more 0° plies for tension and bearing");
    if (fam.p45 < 40) tips.push("more ±45° plies against shear-out");
    if (fam.p90 + fam.p45 < 40) tips.push("more 90°/45° plies against splitting");
    add_(!hasOnlyFam ? "info" : dev <= 15 && !tips.length ? "pass" : "info", "Bolted-joint region: about 40/50/10 (0/±45/90), e/D = 4–5",
      hasOnlyFam ? `This laminate is ${fam.p0.toFixed(0)}/${fam.p45.toFixed(0)}/${fam.p90.toFixed(0)}.${tips.length ? " If it will be bolted, consider " + tips.join("; ") + "." : " A reasonable starting point for bolted regions."}` : "Uses angles outside the 0/±45/90 family; compare its stiffness and strength directly.",
      "Joints notes");
    return { checks: out, family: fam };
  }

  // ------------------------------------------------------------------ full analysis
  function analyze(lam, load, settings, opts = {}) {
    const st = Object.assign({}, DEFAULT_SETTINGS, settings || {});
    const hasMech = load.N.concat(load.M).some(x => x !== 0);
    const residual = solve(lam, [0, 0, 0], [0, 0, 0], load.dT, load.dC);
    const applied = solve(lam, load.N, load.M, load.dT, load.dC);
    const loadForStrength = hasMech ? load : { N: [1, 0, 0], M: [0, 0, 0], dT: load.dT, dC: load.dC };
    const ps = plyStrengths(lam, loadForStrength, st.criterion, null, st.f12, st.hashin_alpha);
    const cls = classify(lam);
    return {
      lam, load, settings: st, cls, constants: engineeringConstants(lam), thermal: thermalExpansion(lam),
      moisture: moistureExpansion(lam), residual, applied, plyStrengths: ps, hasMech,
      comparison: hasMech ? criteriaComparison(lam, load, st) : null,
      progressive: hasMech ? progressiveFailure(lam, load, st) : null,
      design: designChecks(lam, cls),
    };
  }


  // ------------------------------------------------------------------ micromechanics
  function halpinTsai(Pf, Pm, Vf, xi) { const eta = (Pf / Pm - 1) / (Pf / Pm + xi); return Pm * (1 + xi * eta * Vf) / (1 - eta * Vf); }
  function propertyEstimates({ E1f, G12f, nu12f, Em, num, Vf, E2f = null, Gm = null }) {
    if (!(Vf >= 0 && Vf <= 1)) throw new Error("Vf must be between 0 and 1");
    E2f = E2f == null ? E1f : E2f; Gm = Gm == null ? Em / (2 * (1 + num)) : Gm;
    const Vm = 1 - Vf;
    return { Vf, E1_rom: E1f * Vf + Em * Vm, nu12_rom: nu12f * Vf + num * Vm, E2_irom: 1 / (Vf / E2f + Vm / Em),
      E2_ht: halpinTsai(E2f, Em, Vf, 2), G12_irom: 1 / (Vf / G12f + Vm / Gm), G12_ht: halpinTsai(G12f, Gm, Vf, 1), Gm };
  }

  // ------------------------------------------------------------------ design searches
  const D_TERMS = { D11: [0, 0], D22: [1, 1], D12: [0, 1], D66: [2, 2], D16: [0, 2], D26: [1, 2] };
  const termValue = (D, term) => (term === "bend_twist" ? Math.abs(D[0][2]) + Math.abs(D[1][2]) : D[D_TERMS[term][0]][D_TERMS[term][1]]);
  function nPermutations(keys) { const c = {}; keys.forEach(k => (c[k] = (c[k] || 0) + 1));
    let f = 1; for (let i = 2; i <= keys.length; i++) f *= i; Object.values(c).forEach(v => { for (let i = 2; i <= v; i++) f /= i; }); return Math.round(f); }
  function* multisetPermutations(keys) {
    const uniq = [...new Set(keys)], counts = {}; keys.forEach(k => (counts[k] = (counts[k] || 0) + 1));
    const n = keys.length, out = new Array(n);
    function* rec(pos) { if (pos === n) { yield out.slice(); return; }
      for (const u of uniq) if (counts[u]) { counts[u]--; out[pos] = u; yield* rec(pos + 1); counts[u]++; } }
    yield* rec(0);
  }
  function isSymmetricStack(plies) { const n = plies.length;
    for (let k = 0; k < Math.floor(n / 2); k++) { const a = plies[k], b = plies[n - 1 - k]; if (a.angle !== b.angle || a.mat !== b.mat || a.t !== b.t) return false; }
    return true; }
  function stackingOrderSearch(lam, term = "D66", maximize = true, keepSymmetric = true, top = 5, limit = 400000) {
    if (!(term in D_TERMS) && term !== "bend_twist") throw new Error("Unknown stiffness term " + term);
    const plies = lam.plies, n = plies.length, sym = keepSymmetric && isSymmetricStack(plies);
    const movable = sym ? plies.slice(0, Math.floor(n / 2)) : plies.slice(), mid = sym && n % 2 ? [plies[(n - 1) / 2]] : [];
    const keyOf = p => `${p.angle}|${p.tag || "A"}|${p.t}|${p.mat.key || p.mat.name}`, byKey = {};
    movable.forEach(p => { const k = keyOf(p); if (!byKey[k]) byKey[k] = p; });
    const keys = movable.map(keyOf), total = nPermutations(keys);
    if (total > limit) throw new Error(`${total.toLocaleString()} distinct orders is too many to search (limit ${limit.toLocaleString()}). Search a smaller laminate.`);
    const sign = maximize ? 1 : -1, res = [];
    for (const order of multisetPermutations(keys)) {
      let seq = order.map(k => byKey[k]); if (sym) seq = seq.concat(mid, seq.slice().reverse());
      const h = seq.reduce((a, p) => a + p.t, 0); let z0 = -h / 2; const D = zeros(3, 3);
      for (const p of seq) { const z1 = z0 + p.t, w = (z1 ** 3 - z0 ** 3) / 3; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) D[i][j] += p.Qbar[i][j] * w; z0 = z1; }
      res.push([sign * termValue(D, term), order]);
    }
    res.sort((x, y) => y[0] - x[0]);
    const cand = r => { let seq = r[1].map(k => byKey[k]); if (sym) seq = seq.concat(mid, seq.slice().reverse());
      const pl = seq.map(p => [p.angle, p.tag || null]); return { value: sign * r[0], plies: pl, notation: compactNotation(pl) }; };
    const bv = res[0][0], ties = res.filter(r => Math.abs(r[0] - bv) <= 1e-9 * Math.max(Math.abs(bv), 1e-30)).length;
    return { term, maximize, symmetric: sym, nOrders: res.length, best: res.slice(0, top).map(cand), worst: cand(res[res.length - 1]),
             nTies: ties, current: termValue(lam.D, term) };
  }
  function layupUnits(angles, balanced) {
    const seen = new Set(), units = [];
    const push = u => { const k = u.join(","); if (!seen.has(k)) { seen.add(k); units.push(u); } };
    angles.forEach(a => { a = +a; if (a === 0 || a === 90) push([a]); else if (balanced) { push([a, -a]); push([-a, a]); } else { push([a]); push([-a]); } });
    return units;
  }
  function* unitSequences(units, size) {
    if (size === 0) { yield []; return; }
    for (const u of units) if (u.length <= size) for (const rest of unitSequences(units, size - u.length)) yield u.concat(rest);
  }
  function repOrder(counts, units) {
    // one representative half-stack for a composition: round-robin so no long runs of one angle
    const left = counts.slice(), out = [];
    let guard = 0;
    while (left.some(c => c > 0) && guard++ < 1000) for (let u = 0; u < units.length; u++) if (left[u] > 0) { out.push(...units[u]); left[u]--; }
    return out;
  }
  function* compositions(sizes, total, k = 0) {
    // counts c_k >= 0 with sum(c_k * sizes[k]) == total
    if (k === sizes.length - 1) { if (total % sizes[k] === 0) yield [total / sizes[k]]; return; }
    for (let c = 0; c * sizes[k] <= total; c++) for (const rest of compositions(sizes, total - c * sizes[k], k + 1)) yield [c].concat(rest);
  }
  // Generator form: yields {evaluated, n} about every 200 candidates so a page can show progress and stay responsive.
  function* lightestLayupSteps(mat, load, settings, opts = {}) {
    const st = Object.assign({}, DEFAULT_SETTINGS, settings || {});
    const o = Object.assign({ angles: [0, 45, 90], balanced: true, allowOdd: true, maxPlies: 16, requiredR: 1, minFamily: 0, tPly: null, top: 5, maxEvals: 60000 }, opts);
    const t = o.tPly != null ? o.tPly : mat.t_ply;
    // load: one load case, an array of them (R = smallest over all), or a function of thickness h returning an array
    const loadsAt = typeof load === "function" ? load : (Array.isArray(load) ? () => load : () => [load]);
    const probe = loadsAt(2 * t);
    const mech = c => c.N.concat(c.M).some(x => x !== 0);
    if (!probe.some(mech)) throw new Error("The lightest-layup search needs a mechanical load");
    // With no moments, a symmetric laminate's ply stresses depend only on [A]: the stacking order
    // cannot change R, so only ply counts per angle are searched (exact, and far fewer candidates).
    const inPlane = probe.every(c => c.M.every(x => x === 0));
    // With no shear or twist load (Nxy = Mxy = 0) a laminate and its mirror image (+θ <-> -θ) have the same R,
    // so sequences whose first ±θ pair starts with -θ are skipped.
    const mirrorFree = probe.every(c => c.N[2] === 0 && c.M[2] === 0);
    const units = inPlane ? layupUnits(o.angles, o.balanced).filter(u => !(u.length === 2 && u[0] < 0)) : layupUnits(o.angles, o.balanced);
    const angSet = new Set(o.angles.map(Number));
    const mids = o.allowOdd ? [0, 90].filter(a => angSet.has(a)) : [];
    const fams = [["p0", 0], ["p45", 45], ["p90", 90]].filter(([, a]) => o.angles.some(x => Math.abs(+x) === a)).map(([k]) => k);
    const cache = {}, ply = a => (cache[a] || (cache[a] = makePly(a, mat, t)));
    const sizes = units.map(u => u.length);
    let cases = probe;
    const worstCase = (lamC, cs) => { let best = [Infinity, 0];
      cs.forEach((c, i) => { if (!mech(c)) return; const R = fastFirstPlyFailure(lamC, c, st.criterion, st.f12, st.hashin_alpha); if (R < best[0]) best = [R, i]; });
      return best; };
    const confirm = full => {       // same solver as the analysis tabs, so reported R and mode match them
      const lamC = laminate(full.map(ply)), cs = loadsAt(full.length * t), w = cs.length > 1 ? worstCase(lamC, cs)[1] : 0;
      const f = firstPlyFailure(lamC, cs[w], st.criterion, st.f12, st.hashin_alpha);
      return { plies: full, notation: compactNotation(full), R: f.R, mode: f.critical.length ? f.critical[0].mode : "",
               critical: [...new Set(f.critical.map(p => p.ply))].sort((x, y) => x - y), family: laminateFamily(full) };
    };
    const firstPairNegative = seq => { for (let i = 0; i + 1 < seq.length; i++) if (seq[i] !== 0 && seq[i] !== 90) return seq[i] < 0; return false; };
    let evaluated = 0; const fastBest = {};
    const finish = (nPlies, passing, extra) => {
      const bestByCount = {};
      for (const n of Object.keys(fastBest)) bestByCount[n] = confirm(fastBest[n].plies);
      return Object.assign({ nPlies, passing, bestByCount, evaluated, requiredR: o.requiredR, inPlane, incomplete: false }, extra || {});
    };
    for (let n = 1; n <= o.maxPlies; n++) {
      const half = Math.floor(n / 2), options = n % 2 === 0 ? [[]] : mids.map(m => [m]);
      if (!options.length) continue;
      const passing = [];
      const halves = inPlane ? (function* () { for (const c of compositions(sizes, half)) yield repOrder(c, units); })() : unitSequences(units, half);
      cases = loadsAt(n * t);
      for (const seq of halves) {
        if (mirrorFree && !inPlane && firstPairNegative(seq)) continue;
        for (const mid of options) {
          const full = seq.concat(mid, seq.slice().reverse());
          if (o.minFamily) { const f = laminateFamily(full); if (fams.some(k => f[k] < o.minFamily - 1e-9)) continue; }
          if (++evaluated > o.maxEvals) { evaluated--; return finish(null, [], { incomplete: true, searchedTo: n - 1 }); }
          if (evaluated % 200 === 0) yield { evaluated, n };
          const lamC = laminate(full.map(ply));
          const R = cases.length > 1 ? worstCase(lamC, cases)[0] : fastFirstPlyFailure(lamC, cases[0], st.criterion, st.f12, st.hashin_alpha);
          if (!fastBest[n] || R > fastBest[n].R) fastBest[n] = { R, plies: full };
          if (R >= o.requiredR * (1 - 1e-6)) passing.push({ R, plies: full });
        }
      }
      const confirmed = passing.map(c => confirm(c.plies)).filter(c => c.R >= o.requiredR * (1 - 1e-12));
      if (confirmed.length) { confirmed.sort((x, y) => y.R - x.R); return finish(n, confirmed.slice(0, o.top)); }
    }
    return finish(null, []);
  }
  function lightestLayup(mat, load, settings, opts) {
    const it = lightestLayupSteps(mat, load, settings, opts);
    for (;;) { const r = it.next(); if (r.done) return r.value; }
  }




  // ------------------------------------------------------------------ thin-walled tube (cantilever)
  // R = OD/2 - h/2; M(x) = V (L - x); Nx(θ) = P/2πR + M cosθ/πR²; Nxy(θ) = T/2πR² + V sinθ/πR (θ from the top)
  function tubeRadius(OD, h) { const R = OD / 2 - h / 2; if (!(R > 0)) throw new Error("The wall is thicker than the tube radius"); return R; }
  function tubeRunningLoads(geom, loads, h, x = 0, n = 72) {
    if (!(x >= 0 && x <= geom.L)) throw new Error("Station x must lie between the root (0) and the tip (L)");
    const R = tubeRadius(geom.OD, h), M = loads.V * (geom.L - x), out = [];
    for (let k = 0; k < n; k++) { const th = k * 360 / n, t = th * Math.PI / 180;
      out.push({ theta: th, Nx: loads.P / (2 * Math.PI * R) + M * Math.cos(t) / (Math.PI * R * R), Nxy: loads.T / (2 * Math.PI * R * R) + loads.V * Math.sin(t) / (Math.PI * R) }); }
    return out;
  }
  function tubeStationLoads(geom, loads, h, x = 0, n = 72, dT = 0, dC = 0) {
    return tubeRunningLoads(geom, loads, h, x, n).map(s => ({ N: [s.Nx, 0, s.Nxy], M: [0, 0, 0], dT, dC }));
  }
  function checkTube(lam, geom, loads, settings, x = 0, n = 72, dT = 0, dC = 0) {
    const st = Object.assign({}, DEFAULT_SETTINGS, settings || {}), h = lam.h, R = tubeRadius(geom.OD, h), c = engineeringConstants(lam);
    const res = { radius: R, h, x, moment: loads.V * (geom.L - x), stations: [] };
    res.EA = c.Ex * h * 2 * Math.PI * R; res.EI = c.Ex * h * Math.PI * R ** 3; res.GJ = c.Gxy * h * 2 * Math.PI * R ** 3; res.GAs = c.Gxy * h * Math.PI * R;
    res.tipDeflectionBending = loads.V * geom.L ** 3 / (3 * res.EI);
    res.tipDeflection = res.tipDeflectionBending + loads.V * geom.L / res.GAs;
    res.tipTwistDeg = loads.T * geom.L / res.GJ * 180 / Math.PI;
    res.stretch = loads.P * geom.L / res.EA;
    for (const s of tubeRunningLoads(geom, loads, h, x, n)) {
      if (s.Nx === 0 && s.Nxy === 0) { res.stations.push(Object.assign({ R: Infinity, mode: "", plies: [] }, s)); continue; }
      const Rf = fastFirstPlyFailure(lam, { N: [s.Nx, 0, s.Nxy], M: [0, 0, 0], dT, dC }, st.criterion, st.f12, st.hashin_alpha);
      res.stations.push(Object.assign({ R: Rf, mode: "", plies: [] }, s));
    }
    // the critical station is confirmed with the standard solver (same R and mode as the analysis tabs)
    let ci = 0; res.stations.forEach((s, i) => { if (s.R < res.stations[ci].R) ci = i; });
    const cs = res.stations[ci], f = firstPlyFailure(lam, { N: [cs.Nx, 0, cs.Nxy], M: [0, 0, 0], dT, dC }, st.criterion, st.f12, st.hashin_alpha);
    cs.R = f.R; cs.mode = f.critical.length ? f.critical[0].mode : ""; cs.plies = [...new Set(f.critical.map(p => p.ply))].sort((a, b) => a - b);
    res.critical = cs; res.criticalIndex = ci;
    res.buckling = tubeBuckling(lam, geom, loads, x);
    res.clamp = tubeClamp(lam, geom, loads);
    return res;
  }

  // Buckling of the tube wall (hand method, as tube.py): orthotropic Donnell axial search, NASA SP-8007
  // knockdowns and moderate-length torsion formula, interaction Rc + Rs^2 = 1 (load factor λ: λRc + (λRs)^2 = 1)
  function tubeInteraction(Rc, Rs) {
    if (Rs <= 0) return Rc > 0 ? 1 / Rc : Infinity;
    return (-Rc + Math.sqrt(Rc * Rc + 4 * Rs * Rs)) / (2 * Rs * Rs);
  }
  function tubeBuckling(lam, geom, loads, x = 0, gammaTorsion = 0.67, mMax = 400, nMax = 80) {
    return bucklingFromStiffness(lam.A, lam.D, lam.h, geom, loads, x, gammaTorsion, mMax, nMax);
  }
  const NCR_CACHE = new Map();
  function bucklingFromStiffness(A, D, h, geom, loads, x = 0, gammaTorsion = 0.67, mMax = 400, nMax = 80) {
    const R = tubeRadius(geom.OD, h), L = geom.L, a = inv(A);
    // the Donnell search depends only on the wall's stiffness and the geometry, so it is cached
    const ck = [A[0][0], A[0][1], A[1][1], A[2][2], D[0][0], D[0][1], D[1][1], D[2][2], h, geom.OD, L, mMax, nMax].join(",");
    let hit = NCR_CACHE.get(ck), Ncr = Infinity, bm = 1, bn = 0;
    if (hit) [Ncr, bm, bn] = hit;
    else {
      const D11 = D[0][0], D12x = 2 * (D[0][1] + 2 * D[2][2]), D22 = D[1][1], a22 = a[1][1], a12x = 2 * a[0][1] + a[2][2], a11 = a[0][0], R2 = R * R;
      for (let m = 1; m <= mMax; m++) {
        const al = m * Math.PI / L, al2 = al * al, al4 = al2 * al2;
        for (let n = 0; n <= nMax; n++) {
          const be = n / R, be2 = be * be;
          const Dw = D11 * al4 + D12x * al2 * be2 + D22 * be2 * be2;
          const Am = a22 * al4 + a12x * al2 * be2 + a11 * be2 * be2;
          const N = (Dw + al4 / (R2 * Am)) / al2;
          if (N < Ncr) { Ncr = N; bm = m; bn = n; }
        }
      }
      if (NCR_CACHE.size > 20000) NCR_CACHE.delete(NCR_CACHE.keys().next().value);
      NCR_CACHE.set(ck, [Ncr, bm, bn]);
    }
    const tEq = Math.pow(D[0][0] * D[1][1] / (A[0][0] * A[1][1]), 0.25), phi = Math.sqrt(R / tEq) / 29.8;
    const gA = 1 - 0.901 * (1 - Math.exp(-phi)), gB = 1 - 0.731 * (1 - Math.exp(-phi));
    const Tcr = 21.75 * Math.pow(D[1][1], 0.625) * Math.pow(1 / a[0][0], 0.375) * Math.pow(R, 1.25) / Math.sqrt(L);
    const NxyCr = gammaTorsion * Tcr / (2 * Math.PI * R * R);
    const M = Math.abs(loads.V * (L - x)), Na = loads.P / (2 * Math.PI * R), Nb = M / (Math.PI * R * R);
    let NcAxial, net, Rc;
    if (loads.P >= 0) { NcAxial = 0; net = Math.max(Nb - Na, 0); Rc = net / (gB * Ncr); }
    else { NcAxial = -Na; net = Nb - Na; Rc = NcAxial / (gA * Ncr) + Nb / (gB * Ncr); }
    const NsSide = Math.abs(loads.T) / (2 * Math.PI * R * R) + Math.abs(loads.V) / (Math.PI * R), NsBottom = Math.abs(loads.T) / (2 * Math.PI * R * R);
    const RsSide = NsSide / NxyCr, RsBottom = NsBottom / NxyCr;
    return { Ncr, m: bm, n: bn, halfWave: L / bm, phi, gammaAxial: gA, gammaBending: gB, Tcr, gammaTorsion, NxyCr,
      Z: L * L / (R * h) * Math.sqrt(1 - 0.09), NcAxial, NcBending: Nb, NcNet: Math.max(net, 0), Rc, NsSide, NsBottom, RsSide, RsBottom,
      loadFactor: tubeInteraction(Rc, RsSide), loadFactorBottom: tubeInteraction(Rc, RsBottom) };
  }
  // Rigid-clamp boundary layer at the root (as tube.py clamp_edge): w∞ = εy R, β⁴ = 1/(4R²D11 a22),
  // Mx(0) = 2β²D11|w∞|, Qx(0) = 4β³D11|w∞|, and the interlaminar shear that Qx drives (S13 = S12 per ply)
  function tubeClamp(lam, geom, loads, n = 72) {
    const h = lam.h, R = tubeRadius(geom.OD, h), a = inv(lam.A), D11 = lam.D[0][0];
    let k = 0, best = -1, eps = 0, th = 0;
    tubeRunningLoads(geom, loads, h, 0, n).forEach((s, i) => { const e = a[1][0] * s.Nx + a[1][2] * s.Nxy; if (Math.abs(e) > best) { best = Math.abs(e); k = i; eps = e; th = s.theta; } });
    const w = eps * R, beta = Math.pow(1 / (4 * R * R * D11 * a[1][1]), 0.25);
    const Mx0 = 2 * beta * beta * D11 * Math.abs(w), Qx0 = 4 * beta ** 3 * D11 * Math.abs(w), per = 16;
    const pts = interlaminarShear(lam, 1, 0, per);
    let im = 0; pts.forEach((p, i) => { if (Math.abs(p.txz) > Math.abs(pts[im].txz)) im = i; });
    let Rmin = Infinity, ply = 1;
    lam.plies.forEach((p, pi) => {
      let seg = 0; for (let i = pi * per; i <= (pi + 1) * per; i++) seg = Math.max(seg, Math.abs(pts[i].txz));
      seg *= Qx0; if (seg > 0 && p.mat.S / seg < Rmin * (1 - 1e-9)) { Rmin = p.mat.S / seg; ply = pi + 1; }
    });
    return { beta, decayLength: Math.PI / beta, theta: th, epsY: eps, wInf: w, Mx0, Qx0, tauFactor: Math.abs(pts[im].txz) * h,
      tauMax: Math.abs(pts[im].txz) * Qx0, zMax: pts[im].z, ply, R: Rmin };
  }

  // ------------------------------------------------------------------ ply map: a tube with ply drops (as plymap.py)
  // Each ply covers x0..x1 along the length (root at 0) and th0..th1 around (degrees from the top; th0 > th1 wraps).
  const plyFullAround = e => e.th1 - e.th0 >= 360 - 1e-9;
  function plyCoversX(e, x, L) { const x1 = e.x1 == null ? L : e.x1; return (e.x0 <= x && x < x1) || (x === L && x1 >= L && e.x0 < L); }
  function plyCoversTh(e, th) {
    if (plyFullAround(e)) return true;
    const md = v => ((v % 360) + 360) % 360, a = md(e.th0), b = md(e.th1), t = md(th);
    return a < b ? (a <= t && t < b) : (t >= a || t < b);
  }
  const plyArc = e => plyFullAround(e) ? 360 : (((e.th1 - e.th0) % 360) + 360) % 360;
  function plyMap(lam, geom, extents) {
    const ext = lam.plies.map((_, k) => Object.assign({ x0: 0, x1: null, th0: 0, th1: 360 }, (extents || [])[k] || {}));
    return { lam, geom, extents: ext, cache: new Map() };
  }
  // extents given for some plies by number ({ 6: {...} }); mirror plies follow when mirror is true
  function plyMapFrom(lam, geom, byPly, mirror = true) {
    const n = lam.plies.length, ext = lam.plies.map(() => null);
    for (const [k, e] of Object.entries(byPly || {})) { ext[+k - 1] = e; if (mirror) ext[n - +k] = e; }
    return plyMap(lam, geom, ext);
  }
  const plyMapMask = (pm, x, th) => pm.extents.map(e => plyCoversX(e, x, pm.geom.L) && plyCoversTh(e, th));
  const MASK_LAM = new WeakMap();      // mask array -> its laminate (section masks are looked up many times)
  function plyMapLocal(pm, mask) {
    const hit = MASK_LAM.get(mask); if (hit && hit.pm === pm) return hit.lam;
    const lam = plyMapLocalByKey(pm, mask); MASK_LAM.set(mask, { pm, lam }); return lam;
  }
  function plyMapLocalByKey(pm, mask) {
    const key = mask.map(v => v ? 1 : 0).join("");
    if (!pm.cache.has(key)) { const pl = pm.lam.plies.filter((_, k) => mask[k]); pm.cache.set(key, pl.length ? laminate(pl) : null); }
    return pm.cache.get(key);
  }
  function plyMapBreakpoints(pm) {
    const L = pm.geom.L, xs = new Set([0, L]);
    pm.extents.forEach(e => { xs.add(Math.min(Math.max(e.x0, 0), L)); xs.add(e.x1 == null ? L : Math.min(Math.max(e.x1, 0), L)); });
    return [...xs].sort((a, b) => a - b);
  }
  function plyMapSection(pm, x, n = 72) {
    const d = 2 * Math.PI / n, th = [], masks = [], h = [], R = [], k = [], a66 = [];
    for (let j = 0; j < n; j++) {
      const t = j * 360 / n, m = plyMapMask(pm, x, t), lam = plyMapLocal(pm, m);
      if (!lam) throw new Error(`The wall has no plies at x = ${x}`);
      const a = inv(lam.A);
      th.push(t); masks.push(m); h.push(lam.h); R.push(pm.geom.OD / 2 - lam.h / 2); k.push(1 / a[0][0]); a66.push(a[2][2]);
    }
    let K0 = 0, K1 = 0, K2 = 0, Am = 0;
    const tr = th.map(t => t * Math.PI / 180), lo = tr.map(t => t - d / 2), hi = tr.map(t => t + d / 2);
    const I1 = tr.map((_, j) => Math.sin(hi[j]) - Math.sin(lo[j])), I2 = tr.map((_, j) => d / 2 + (Math.sin(2 * hi[j]) - Math.sin(2 * lo[j])) / 4);
    for (let j = 0; j < n; j++) { K0 += k[j] * R[j] * d; K1 += k[j] * R[j] ** 2 * I1[j]; K2 += k[j] * R[j] ** 3 * I2[j]; Am += 0.5 * R[j] ** 2 * d; }
    const det = K0 * K2 - K1 * K1, de0 = K1 / det, dk = -K0 / det;          // K⁻¹ [0; −1]
    const half = tr.map((t, j) => k[j] * R[j] * (de0 * d / 2 + dk * R[j] * (Math.sin(t) - Math.sin(lo[j]))));
    const full = tr.map((_, j) => k[j] * R[j] * (de0 * d + dk * R[j] * I1[j]));
    const cum = new Array(n).fill(0);
    let acc = k[0] * R[0] * (de0 * d / 2 + dk * R[0] * (Math.sin(hi[0]) - Math.sin(tr[0])));
    for (let j = 1; j < n; j++) { cum[j] = acc + half[j]; acc += full[j]; }
    let sq = 0, s2 = 0; for (let j = 0; j < n; j++) { sq += -cum[j] * R[j] ** 2; s2 += R[j] ** 2; }
    const q0 = -sq / s2, qUnit = cum.map(c => -c + q0);
    return { x, theta: th, masks, h, R, k, a66, K: [[K0, K1], [K1, K2]], Am, qUnit };
  }
  function plyMapLoads(pm, loads, x, n = 72, sec) {
    let s = sec;
    if (!s) { const sk = x + "|" + n; pm._sec = pm._sec || new Map(); s = pm._sec.get(sk); if (!s) { s = plyMapSection(pm, x, n); pm._sec.set(sk, s); } }
    const M = loads.V * (pm.geom.L - x);
    const [[K0, K1], [, K2]] = s.K, det = K0 * K2 - K1 * K1;
    const e0 = (K2 * loads.P - K1 * M) / det, kap = (K0 * M - K1 * loads.P) / det;
    const Nx = s.theta.map((t, j) => s.k[j] * (e0 + kap * s.R[j] * Math.cos(t * Math.PI / 180)));
    const Nxy = s.qUnit.map(q => loads.T / (2 * s.Am) + loads.V * q);
    return { theta: s.theta, Nx, Nxy, section: s };
  }
  function plyMapStations(pm, nx = 37) {
    const L = pm.geom.L, xs = new Set();
    for (let i = 0; i < nx; i++) xs.add(nx === 1 ? 0 : i === nx - 1 ? L : L * i / (nx - 1));
    for (const b of plyMapBreakpoints(pm)) if (b > 0 && b < L) { xs.add(b); xs.add(b - 1e-6 * L); }
    return [...xs].sort((a, b) => a - b);
  }

  // R at one point of a ply map, by superposition: the residual and the responses to unit Nx and Nxy are solved once
  // per local laminate (same arithmetic as fastFirstPlyFailure, which solves the laminate at every point)
  function plyMapPointR(pm, mask, a, b, dT, dC, st) {
    return membraneR(laminateEvaluator(plyMapLocal(pm, mask), dT, dC), a, 0, b, st.criterion, st.f12, st.hashin_alpha);
  }
  const STATION_CACHE = new Map();
  let evNext = 1;
  const evId = ev => ev.id || (ev.id = evNext++);
  function plyMapStrength(pm, loads, settings, dT = 0, dC = 0, nx = 37, n = 72, xs) {
    const st = Object.assign({}, DEFAULT_SETTINGS, settings || {});
    xs = xs || plyMapStations(pm, nx);
    const R = [], points = [];
    let crit = null;
    const head = [pm.geom.OD, pm.geom.L, n, loads.T || 0, loads.P || 0, loads.V || 0, st.criterion, st.f12, st.hashin_alpha, dT, dC].join(",");
    for (const x of xs) {
      const { theta, Nx, Nxy, section: s } = plyMapLoads(pm, loads, x, n);
      // a station's loads and R depend only on the walls around it, so a station whose walls did not change
      // since an earlier map (e.g. away from a ply end being dragged) is reused
      const evs = s.masks.map(mask => laminateEvaluator(plyMapLocal(pm, mask), dT, dC));
      const key = head + "|" + x + "|" + evs.map(ev => evId(ev)).join(".");
      let row = STATION_CACHE.get(key);
      if (row) { STATION_CACHE.delete(key); STATION_CACHE.set(key, row); }   // keep recently used stations
      else {
        row = new Float64Array(n);
        for (let j = 0; j < n; j++) row[j] = (Nx[j] !== 0 || Nxy[j] !== 0) ? membraneR(evs[j], Nx[j], 0, Nxy[j], st.criterion, st.f12, st.hashin_alpha) : Infinity;
        if (STATION_CACHE.size > 20000) STATION_CACHE.delete(STATION_CACHE.keys().next().value);
        STATION_CACHE.set(key, row);
      }
      for (let j = 0; j < n; j++) {
        const mask = s.masks[j], idx = []; mask.forEach((v, q) => { if (v) idx.push(q + 1); });
        const p = { x, theta: theta[j], Nx: Nx[j], Nxy: Nxy[j], R: row[j], mode: "", plies: [], nPlies: idx.length, h: s.h[j], present: idx };
        points.push(p);
        if (!crit || p.R < crit.R) crit = p;
      }
      R.push(Array.from(row));
    }
    // the critical point is confirmed with the standard solver for its mode and plies (as checkTube)
    if (crit && isFinite(crit.R)) {
      const f = firstPlyFailure(plyMapLocal(pm, plyMapMask(pm, crit.x, crit.theta)), { N: [crit.Nx, 0, crit.Nxy], M: [0, 0, 0], dT, dC }, st.criterion, st.f12, st.hashin_alpha);
      crit.R = f.R; crit.mode = f.critical.length ? f.critical[0].mode : "";
      crit.plies = [...new Set(f.critical.map(p => crit.present[p.ply - 1]))].sort((a, b) => a - b);
    }
    return { criterion: st.criterion, xs, theta: Array.from({ length: n }, (_, j) => j * 360 / n), R, points, critical: crit };
  }
  function plyMapStiffness(pm, loads, n = 72) {
    const L = pm.geom.L, bp = plyMapBreakpoints(pm), d = 2 * Math.PI / n;
    let wb = 0, ws = 0, phi = 0, ext = 0, EI0 = null, GJ0 = null;
    for (let i = 0; i + 1 < bp.length; i++) {
      const x0 = bp[i], x1 = bp[i + 1]; if (x1 <= x0) continue;
      const s = plyMapSection(pm, 0.5 * (x0 + x1), n), [[K0, K1], [, K2]] = s.K, det = K0 * K2 - K1 * K1;
      const S00 = K2 / det, S01 = -K1 / det, S11 = K0 / det;
      let ca = 0, gs = 0; for (let j = 0; j < n; j++) { ca += s.a66[j] * s.R[j] * d; gs += s.qUnit[j] ** 2 * s.a66[j] * s.R[j] * d; }
      const GJ = 4 * s.Am ** 2 / ca, u0 = L - x1, u1 = L - x0;
      wb += S01 * loads.P * (u1 ** 2 - u0 ** 2) / 2 + S11 * loads.V * (u1 ** 3 - u0 ** 3) / 3;
      ws += loads.V * gs * (x1 - x0); phi += loads.T / GJ * (x1 - x0);
      ext += S00 * loads.P * (x1 - x0) + S01 * loads.V * (u1 ** 2 - u0 ** 2) / 2;
      if (x0 === 0) { EI0 = 1 / S11; GJ0 = GJ; }
    }
    return { tipDeflection: wb + ws, tipDeflectionBending: wb, tipTwistDeg: phi * 180 / Math.PI, stretch: ext, EIRoot: EI0, GJRoot: GJ0 };
  }
  function plyMapBuckling(pm, loads, n = 72, nx = 13) {
    const rows = [], srows = [];
    for (const x of plyMapStations(pm, nx)) {
      let best = null; const A = zeros(3, 3), D = zeros(3, 3); let h = 0;
      for (let j = 0; j < n; j++) {
        const lam = plyMapLocal(pm, plyMapMask(pm, x, j * 360 / n));
        if (!best || lam.D[1][1] < best.D[1][1] || (lam.D[1][1] === best.D[1][1] && lam.h < best.h)) best = lam;
        for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++) { A[p][q] += lam.A[p][q] / n; D[p][q] += lam.D[p][q] / n; }
        h += lam.h / n;
      }
      const b = tubeBuckling(best, pm.geom, loads, x), bs = bucklingFromStiffness(A, D, h, pm.geom, loads, x);
      rows.push({ x, loadFactor: b.loadFactor, loadFactorBottom: b.loadFactorBottom, plies: best.plies.length });
      srows.push({ x, loadFactor: bs.loadFactor, loadFactorBottom: bs.loadFactorBottom, h });
    }
    let w = rows[0]; rows.forEach(r => { if (r.loadFactor < w.loadFactor) w = r; });
    let sw = srows[0]; srows.forEach(r => { if (r.loadFactor < sw.loadFactor) sw = r; });
    return { loadFactor: w.loadFactor, loadFactorBottom: Math.min(...rows.map(r => r.loadFactorBottom)), x: w.x, plies: w.plies, byStation: rows,
             smeared: sw.loadFactor, smearedBottom: Math.min(...srows.map(r => r.loadFactorBottom)), smearedX: sw.x, smearedByStation: srows };
  }
  // area of each ply (mm²) at its own radius: OD less the plies above it that cover the middle of its extent
  function plyMapAreas(pm) {
    const L = pm.geom.L, OD = pm.geom.OD, plies = pm.lam.plies, ext = pm.extents;
    return plies.map((p, k) => {
      const e = ext[k], x1 = e.x1 == null ? L : Math.min(e.x1, L);
      const xm = 0.5 * (Math.max(e.x0, 0) + x1), tm = (((e.th0 + 0.5 * plyArc(e)) % 360) + 360) % 360;
      let depth = 0;
      for (let j = 0; j < k; j++) if (plyCoversX(ext[j], xm, L) && plyCoversTh(ext[j], tm)) depth += plies[j].t;
      const Rk = OD / 2 - depth - p.t / 2;
      return Math.max(x1 - Math.max(e.x0, 0), 0) * plyArc(e) * Math.PI / 180 * Rk;
    });
  }
  // mass in grams (lengths in mm, density in g/cm³)
  const plyMapWeight = (pm, rho0 = 1.6) => plyMapAreas(pm).reduce((m, A, k) => m + (pm.lam.plies[k].mat.density || rho0) * 1e-3 * A * pm.lam.plies[k].t, 0);
  function plyMapRegions(pm, n = 72, nx = 145) {
    const out = new Map(), L = pm.geom.L; let tot = 0;
    for (let i = 0; i < nx; i++) {
      const x = i === nx - 1 ? L : L * i / (nx - 1);
      for (let j = 0; j < n; j++) {
        const m = plyMapMask(pm, x, j * 360 / n), key = m.map(v => v ? 1 : 0).join("");
        let r = out.get(key); if (!r) out.set(key, r = { mask: m, count: 0, x: [x, x], theta: new Set() });
        r.count++; r.x[0] = Math.min(r.x[0], x); r.x[1] = Math.max(r.x[1], x); r.theta.add(j * 360 / n); tot++;
      }
    }
    return [...out.values()].map(r => { const lam = plyMapLocal(pm, r.mask);
      return { plies: r.mask.map((v, k) => v ? k + 1 : 0).filter(Boolean), n: r.mask.filter(Boolean).length, h: lam ? lam.h : 0,
               xRange: r.x, theta: [...r.theta].sort((a, b) => a - b), fraction: r.count / tot }; }).sort((a, b) => b.n - a.n);
  }
  function plyMapDropTable(pm) {
    const L = pm.geom.L, md = v => ((v % 360) + 360) % 360;
    return pm.lam.plies.map((p, k) => { const e = pm.extents[k], x1 = e.x1 == null ? L : e.x1, full = plyFullAround(e);
      return { ply: k + 1, angle: p.angle, tag: p.tag || "A", x0: e.x0, x1, th0: md(e.th0), th1: full ? e.th1 : md(e.th1), full: e.x0 <= 0 && x1 >= L && full }; });
  }

  const LL = { tubeRunningLoads, tubeStationLoads, checkTube, tubeBuckling, tubeClamp, plyMap, plyMapFrom, plyMapMask, plyMapLocal, plyMapBreakpoints, plyMapSection, plyMapLoads, plyMapStations, plyMapStrength, plyMapPointR, plyMapStiffness, bucklingFromStiffness, fastStrengthRatioRef, strengthRatioPointRef, strengthRatioPoint, laminateEvaluator, membraneR, laminateUnits, unitCombine, plyMapBuckling, plyMapAreas, plyMapWeight, plyMapRegions, plyMapDropTable, plyCoversX, plyCoversTh, plyArc, tubeRadius, lightestLayupSteps, fastStrengthRatio, fastFirstPlyFailure, compactNotation, laminateFamily, propertyEstimates, stackingOrderSearch, lightestLayup, D_TERMS, LIBRARY, materialFromRecord, materialToRecord, isFabric, modeLabel, modeEffect, parseLayupTagged, Qmat, strainAllowables, degraded, parseLayup, formatLayup, fmtAngle, LayupError, Tsig, Teps,
    makePly, laminate, fromNotation, solve, freeStrainResultants, engineeringConstants, thermalExpansion, moistureExpansion,
    arealWeight, rotated, classify, CRITERIA, CRITERION_NAMES, MODES, MODE_NAMES, MODE_EFFECTS, modeIndices, failureIndex, governingMode,
    plyStrengths, firstPlyFailure, criteriaComparison, progressiveFailure, stateAt, failureEnvelope, interlaminarShear,
    freeEdgeIndicator, designChecks, plyFamily, analyze, inv, mv, angJump, DEFAULT_SETTINGS, LOADC };
  if (typeof module !== "undefined" && module.exports) module.exports = LL; else root.LL = LL;
})(typeof window !== "undefined" ? window : globalThis);
