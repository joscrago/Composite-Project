/* NASTRAN/PATRAN-style .f06 writer for Crago's CLA (no dependencies).
 *
 * LLF06.write(model) -> text laid out like an MSC Nastran .f06: page headers with carriage-control
 * characters, a sorted bulk data echo (MAT8 and PCOMP cards in small-field format), the equivalent
 * PSHELL/MAT2 that Nastran prints for a PCOMP, then for one subcase: element forces (QUAD4), layered
 * composite stresses and strains at each ply's mid-plane, failure indices, and strength ratios.
 * It is a classical-laminate-theory result written in Nastran's layout, not a finite-element solution:
 * each "element" is one laminate load point (one station of a structure).
 *
 * model = {
 *   title, subtitle, label, units, version, notes: [..],
 *   materials: [{ mid, name, E1, E2, nu12, G12, rho, a1, a2, Xt, Xc, Yt, Yc, S, tref }],
 *   pcomp: { pid, z0, ft, plies: [{ mid, t, theta }] },
 *   equivalent: { h, A, B, D },                      // 3x3 matrices
 *   subcase: { id, label, elements: [{ eid, label, F: [Fx, Fy, Fxy], M: [Mx, My, Mxy], Q: [Qx, Qy],
 *              plies: [{ ply, s: [s1, s2, t12], e: [e1, e2, g12], fi, R, mode, location }] }] },
 *   events: [{ step, R, plies, mode, trigger, Ex, Ey, Gxy }]   // optional ply failure sequence
 * }
 */
(function (root) {
  "use strict";
  const MONTHS = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];
  const E = (v, w = 13, d = 6) => {                       // Nastran-style E format, e.g. " 1.234567E+04"
    if (v === null || v === undefined || Number.isNaN(v)) return "".padStart(w);
    if (!isFinite(v)) return (v > 0 ? "INF" : "-INF").padStart(w);
    if (v === 0) return "0.0".padStart(w);
    let s = v.toExponential(d).toUpperCase().replace(/E([+-])(\d)$/, "E$10$2");
    return (v > 0 ? " " + s : s).padStart(w);
  };
  const F = (v, w = 10, d = 4) => (v === null || v === undefined || !isFinite(v) ? (v > 0 ? "INF" : "").padStart(w) : v.toFixed(d).padStart(w));
  // small-field (8 character) bulk data number, Nastran style: 18700000. -> "1.87+7", 0.3 -> ".3"
  // Real fields always carry a decimal point; integer fields (IDs) are passed as strings. Of the forms that fit
  // in 8 characters, the most accurate wins (ties go to the shorter one, so exact values leave a gap):
  // 18700000 -> "1.87+7", 0.3 -> ".3", 1.2345678e-5 -> "1.2346-5".
  function f8(v) {
    if (v === null || v === undefined || v === "") return "".padEnd(8);
    if (typeof v === "string") return v.slice(0, 8).padEnd(8);
    if (v === 0) return "0.".padEnd(8);
    const cands = [];
    for (let p = 1; p <= 8; p++) {
      let d = String(+v.toPrecision(p));
      if (!/e/i.test(d)) { if (!d.includes(".")) d += "."; d = d.replace(/^0\./, ".").replace(/^-0\./, "-."); cands.push(d); }
      const [m, e] = v.toExponential(p - 1).split("e");
      cands.push((m.includes(".") ? m.replace(/0+$/, "").replace(/\.$/, ".") : m + ".") + (+e >= 0 ? "+" : "-") + Math.abs(+e));
    }
    const val = c => +c.replace(/^(-?)\./, "$10.").replace(/([0-9.])([+-]\d+)$/, "$1e$2");
    const fit = [...new Set(cands)].filter(c => c.length <= 8).map(c => [c, Math.abs(val(c) - v) / Math.abs(v)]);
    fit.sort((a, b) => (Math.abs(a[1] - b[1]) > 1e-12 ? a[1] - b[1] : a[0].length - b[0].length));
    return (fit.length ? fit[0][0] : String(v).slice(0, 8)).padEnd(8);
  }
  const clean = row => { const m = Math.max(...row.map(Math.abs)); return row.map(x => (Math.abs(x) < 1e-10 * m ? 0 : x)); };
  function card(name, fields) {                           // returns small-field lines with continuations
    const out = []; let line = name.padEnd(8), n = 0;
    for (const f of fields) {
      if (n === 8) { out.push(line + "+"); line = "+".padEnd(8); n = 0; }
      line += f8(f); n++;
    }
    out.push(line);
    return out;
  }
  const spaced = s => s.split("").join(" ").replace(/ {3}/g, "   ");
  function write(model) {
    const L = [], now = new Date(), date = `${MONTHS[now.getMonth()]} ${String(now.getDate()).padStart(3)}, ${now.getFullYear()}`;
    let page = 0;
    const head = (sub) => {
      page++;
      L.push("1    " + (model.title || "CRAGO'S CLA COMPOSITE LAYER ANALYSIS").toUpperCase().padEnd(70).slice(0, 70) + date.padStart(20) + "  " +
        (model.version || "CRAGO'S CLA").toUpperCase().slice(0, 16).padEnd(17) + "PAGE" + String(page).padStart(6));
      L.push("     " + (model.subtitle || "").toUpperCase().slice(0, 110));
      L.push("     " + (model.label || "").toUpperCase().slice(0, 110));
      if (sub) L.push("0" + ("SUBCASE " + sub).padStart(118));
      L.push(" ");
    };
    const center = t => " ".repeat(Math.max(1, Math.floor((120 - t.length) / 2))) + t;
    // ---- title page / notes
    head(null);
    L.push(center("C R A G O ' S   C L A   -   N A S T R A N   S T Y L E   O U T P U T"), " ");
    for (const n of model.notes || []) L.push("     " + n.toUpperCase());
    L.push(" ", "     UNITS: " + (model.units || "").toUpperCase(), " ");
    // ---- bulk data echo
    head(null);
    L.push(center("S O R T E D   B U L K   D A T A   E C H O"));
    L.push("                 ENTRY", "                 COUNT        .   1  ..   2  ..   3  ..   4  ..   5  ..   6  ..   7  ..   8  ..   9  ..  10  .");
    const cards = [];
    for (const m of model.materials) {
      cards.push(...card("MAT8", [String(m.mid), m.E1, m.E2, m.nu12, m.G12, "", "", m.rho, m.a1, m.a2, m.tref, m.Xt, m.Xc, m.Yt, m.Yc, m.S]));
    }
    const pc = model.pcomp;
    cards.push(...card("PCOMP", [String(pc.pid), pc.z0, "", "", pc.ft, "", "", "", ...pc.plies.flatMap(p => [String(p.mid), p.t, p.theta, "YES"])]));
    cards.forEach((c, i) => L.push(String(i + 1).padStart(21) + "-        " + c));
    L.push("                              ENDDATA", " ");
    for (const m of model.materials) L.push(`     MAT8 ${m.mid} = ${m.name.toUpperCase()}`);
    L.push(" ");
    // ---- equivalent PSHELL / MAT2 (as Nastran prints for a PCOMP)
    head(null);
    const eq = model.equivalent, h = eq.h;
    L.push(center("E Q U I V A L E N T   P S H E L L   A N D   M A T 2   E N T R I E S   F O R   P C O M P   " + pc.pid), " ");
    L.push(`     PSHELL  PID=${pc.pid}  MID1=${pc.pid + 100}  T=${E(h).trim()}  MID2=${pc.pid + 200}  12I/T**3=1.0  MID4=${pc.pid + 400}`, " ");
    const mat2 = (mid, M, f, what) => {
      L.push(`     MAT2  MID=${mid}   (${what})`);
      L.push(`        G11=${E(M[0][0] * f)}  G12=${E(M[0][1] * f)}  G13=${E(M[0][2] * f)}`);
      L.push(`        G22=${E(M[1][1] * f)}  G23=${E(M[1][2] * f)}  G33=${E(M[2][2] * f)}`, " ");
    };
    mat2(pc.pid + 100, eq.A, 1 / h, "MEMBRANE: A / T");
    mat2(pc.pid + 200, eq.D, 12 / h ** 3, "BENDING: 12 D / T**3");
    mat2(pc.pid + 400, eq.B, 1 / (h * h), "MEMBRANE-BENDING COUPLING: B / T**2");
    L.push("     LAMINATE STIFFNESS MATRICES (A, B, D):");
    for (const [nm, M] of [["A", eq.A], ["B", eq.B], ["D", eq.D]]) {
      L.push(`        ${nm} =`); M.forEach(r => L.push("          " + r.map(v => E(v)).join("")));
    }
    L.push(" ");
    // ---- subcase results
    const sc = model.subcase;
    const elements = sc.elements;
    head(sc.id);
    L.push(center("F O R C E S   I N   Q U A D R I L A T E R A L   E L E M E N T S   ( Q U A D 4 )"));
    L.push("    ELEMENT                    - MEMBRANE  FORCES -                      - BENDING   MOMENTS -            - TRANSVERSE SHEAR FORCES -");
    L.push("      ID       FX            FY            FXY           MX            MY            MXY           QX            QY");
    for (const el of elements) L.push(String(el.eid).padStart(10) + " " + clean([...el.F, ...el.M, ...el.Q]).map(v => E(v, 14)).join(""));
    if (elements.some(e => e.label)) {
      L.push(" ", "    ELEMENT   LOCATION");
      for (const el of elements) if (el.label) L.push(String(el.eid).padStart(10) + "   " + el.label.toUpperCase());
    }
    L.push(" ");
    const plyTable = (titleText, key) => {
      head(sc.id);
      L.push(center(titleText));
      L.push(`   ELEMENT      PLY  ${key === "s" ? "STRESSES" : "STRAINS "} IN FIBER AND MATRIX DIRECTIONS    INTER-LAMINAR  ${key === "s" ? "STRESSES" : "STRAINS "}  PRINCIPAL ${key === "s" ? "STRESSES" : "STRAINS "} (ZERO SHEAR)      MAX`);
      L.push("     ID          ID    NORMAL-1     NORMAL-2     SHEAR-12     SHEAR XZ-MAT  SHEAR YZ-MAT  ANGLE    MAJOR        MINOR        SHEAR");
      for (const el of elements) for (const p of el.plies) {
        const [a, b, c] = clean(p[key]), cc = key === "s" ? c : c / 2;    // tensor shear for principal strains
        const avg = (a + b) / 2, rad = Math.sqrt(((a - b) / 2) ** 2 + cc * cc), ang = 0.5 * Math.atan2(2 * cc, a - b) * 180 / Math.PI + 0;
        const maxs = key === "s" ? rad : 2 * rad;
        L.push(String(el.eid).padStart(10) + String(p.ply).padStart(9) + E(a, 14) + E(b, 14) + E(c, 14) + E(0, 14) + E(0, 14) + F(Math.abs(ang) < 5e-3 ? 0 : ang, 9, 2) + E(avg + rad, 14) + E(avg - rad, 14) + E(maxs, 14));
      }
      L.push(" ");
    };
    plyTable("S T R E S S E S   I N   L A Y E R E D   C O M P O S I T E   E L E M E N T S   ( Q U A D 4 )", "s");
    plyTable("S T R A I N S   I N   L A Y E R E D   C O M P O S I T E   E L E M E N T S   ( Q U A D 4 )", "e");
    head(sc.id);
    L.push(center("F A I L U R E   I N D I C E S   F O R   L A Y E R E D   C O M P O S I T E   E L E M E N T S   ( Q U A D 4 )"));
    L.push("   ELEMENT  FAILURE    PLY   FP=FAILURE INDEX FOR PLY    FB=FAILURE INDEX FOR BONDING   MAX OF FP,FB FOR ALL PLIES");
    L.push("     ID      THEORY     ID  (DIRECT STRESSES/STRAINS)     (INTER-LAMINAR STRESSES)");
    for (const el of elements) {
      el.plies.forEach((p, i) => L.push((i === 0 ? String(el.eid).padStart(10) + "   " + pc.ft.padEnd(8) : "".padStart(21)) + String(p.ply).padStart(7) + "   " + F(p.fi, 14, 4) + "".padStart(14) + "   "));
      L.push("".padStart(92) + F(Math.max(...el.plies.map(p => p.fi)), 10, 4));
    }
    L.push(" ");
    head(sc.id);
    L.push(center("S T R E N G T H   R A T I O S   F O R   L A Y E R E D   C O M P O S I T E   E L E M E N T S   ( Q U A D 4 )"));
    L.push("     (CRAGO'S CLA: R = FACTOR ON THE MECHANICAL LOAD AT FAILURE WITH RESIDUAL STRESS HELD FIXED; MARGIN = R - 1)");
    L.push("   ELEMENT  FAILURE    PLY   STRENGTH RATIO      MARGIN     MODE                              SURFACE");
    L.push("     ID      THEORY     ID");
    for (const el of elements) {
      el.plies.forEach((p, i) => L.push((i === 0 ? String(el.eid).padStart(10) + "   " + pc.ft.padEnd(8) : "".padStart(21)) + String(p.ply).padStart(7) + "   " + F(p.R, 14, 4) + F(isFinite(p.R) ? p.R - 1 : null, 12, 4) + "     " + (p.mode || "").toUpperCase().padEnd(34) + (p.location || "").toUpperCase()));
      const mn = el.plies.reduce((a, p) => (p.R < a.R ? p : a), el.plies[0]);
      L.push(`        *** ELEMENT ${el.eid} MINIMUM STRENGTH RATIO ${F(mn.R, 0, 4).trim()} (PLY ${mn.ply}), MARGIN OF SAFETY ${isFinite(mn.R) ? (mn.R - 1).toFixed(4) : "INF"}`);
    }
    L.push(" ");
    if (model.events && model.events.length) {
      head(sc.id);
      L.push(center("P L Y   F A I L U R E   S E Q U E N C E   ( P R O G R E S S I V E   P L Y   D I S C O U N T )"));
      L.push("   EVENT   LOAD FACTOR   TRIGGER          PLIES                 MODE                                  EX AFTER      EY AFTER      GXY AFTER");
      for (const e of model.events) {
        const pl = e.plies.join(","), short = pl.length <= 21 ? pl : `${e.plies.length} PLIES`;
        L.push(String(e.step).padStart(8) + F(e.R, 14, 4) + "   " + (e.trigger || "").toUpperCase().padEnd(17) + short.padEnd(22) + (e.mode || "").toUpperCase().padEnd(38).slice(0, 38) + E(e.Ex, 14) + E(e.Ey, 14) + E(e.Gxy, 14));
        if (pl.length > 21) for (let i = 0; i < pl.length; i += 90) L.push("".padStart(28) + (i ? "" : "PLIES ") + pl.slice(i, i + 90));
      }
      L.push(" ");
    }
    L.push("1".padEnd(40) + "* * * *  E N D   O F   J O B  * * * *");
    return L.join("\n") + "\n";
  }
  const api = { write, f8, E };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.LLF06 = api;
})(typeof window !== "undefined" ? window : globalThis);
