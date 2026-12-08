/* Crago's CLA UI controller. Depends on window.LL (engine.js) and window.LLXLSX (xlsx.js). */
(function () {
  "use strict";
  const LL = window.LL;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // ------------------------------------------------------------------ settings (per browser)
  const SETTINGS_KEY = "cragocla.settings.v1";
  const MAT_DEFAULT_COLORS = { A: "#2d6fb8", B: "#c8613a", C: "#1c9a80", D: "#b8841a" };
  const SET_DEFAULTS = { theme: "light", sheet: "white", density: "comfortable", text: "m", sig: "auto", notation: "auto",
    plyColor: "hatch", palette: "color", lw: "medium", grid: "on", side: "left", sidebarW: 316, sidebar: "on", strip: "on", titleblock: "on",
    view: "section", splash: "on", flash: "on", collapsed: [], matColors: Object.assign({}, MAT_DEFAULT_COLORS) };
  function loadSettings() {
    let o = {};
    try { o = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") || {}; } catch (e) { o = {}; }
    const st = Object.assign(JSON.parse(JSON.stringify(SET_DEFAULTS)), o);
    st.matColors = Object.assign({}, MAT_DEFAULT_COLORS, o.matColors || {});
    if (!Array.isArray(st.collapsed)) st.collapsed = [];
    return st;
  }
  let settings = loadSettings();
  function saveSettings() { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) { /* private mode: settings last for this visit */ } }
  function applySettings() {
    const r = document.documentElement, d = r.dataset;
    d.theme = settings.theme; d.sheet = settings.sheet; d.density = settings.density; d.text = settings.text;
    d.lw = settings.lw; d.grid = settings.grid; d.palette = settings.palette; d.strip = settings.strip; d.titleblock = settings.titleblock;
    d.flash = settings.flash;
    r.style.setProperty("--sidebar", Math.round(Math.min(560, Math.max(240, settings.sidebarW))) + "px");
    TAGS.forEach(t => r.style.setProperty("--m" + t, settings.matColors[t] || MAT_DEFAULT_COLORS[t]));
    const app = document.getElementById("app");
    if (app) { app.dataset.side = settings.side; app.classList.toggle("no-sidebar", settings.sidebar === "off"); }
    document.querySelectorAll(".group[data-group]").forEach(g => {
      const c = settings.collapsed.includes(g.dataset.group); g.classList.toggle("collapsed", c);
      const b = g.querySelector(".grp-toggle"); if (b) b.setAttribute("aria-expanded", String(!c));
    });
  }

  // ------------------------------------------------------------------ colours: theme variables, so light, dark, blueprint and print all work
  const FAMV = { 0: "var(--p0)", 22.5: "var(--p22)", 30: "var(--p30)", 45: "var(--p45)", 60: "var(--p60)", 90: "var(--p90)" };
  const famColor = a => FAMV[Math.abs(a)] || "var(--pX)";
  const matColor = tag => `var(--m${tag || "A"})`;
  // colour of a ply in drawings and tables, or null for monochrome hatching
  const plyColor = p => (settings.plyColor === "angle" ? famColor(p.angle) : settings.plyColor === "material" ? matColor(p.tag) : null);
  const S1 = "var(--plot-1)", S2 = "var(--plot-2)", S3 = "var(--plot-3)", INK = "var(--ink)", INK2 = "var(--ink-2)", RED = "var(--critical)";
  const DASHES = ["", "6 4", "2 3", "9 3 2 3"];
  // small square glyph: the fibre direction at angle a (seen from above, x to the right, y up), fabric drawn as a cross
  function plyGlyph(p, size = 12, color) {
    const c = color || plyColor(p) || "var(--ink-2)", r = -p.angle * Math.PI / 180, h = size / 2, L = h * 0.95;
    const ln = t => { const dx = Math.cos(t) * L, dy = Math.sin(t) * L; return `<line x1="${(h - dx).toFixed(2)}" y1="${(h - dy).toFixed(2)}" x2="${(h + dx).toFixed(2)}" y2="${(h + dy).toFixed(2)}"/>`; };
    const fab = (p.mat && LL.isFabric(p.mat)) || p.pair;
    if (p.pair) return `<svg class="glyph" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true" style="vertical-align:-1px;margin-right:6px;overflow:visible"><rect x="0.5" y="0.5" width="${size - 1}" height="${size - 1}" fill="none" stroke="var(--ink-3)" stroke-width="1"/><g stroke="${c}" stroke-width="1.3" stroke-linecap="square">${ln(r)}${ln(-r)}</g></svg>`;
    return `<svg class="glyph" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true" style="vertical-align:-1px;margin-right:6px;overflow:visible">` +
      `<rect x="0.5" y="0.5" width="${size - 1}" height="${size - 1}" fill="none" stroke="var(--ink-3)" stroke-width="1"/>` +
      `<g stroke="${c}" stroke-width="1.5" stroke-linecap="square">${ln(r)}${fab ? ln(r + Math.PI / 2) : ""}</g></svg>`;
  }

  // ------------------------------------------------------------------ units
  const UNITS = {
    SI: { stress: [1, "MPa"], modulus: [1e-3, "GPa"], length: [1, "mm"], force: [1, "N/mm"], moment: [1, "N·mm/mm"],
          cte: [1e6, "µε/°C"], dtemp: [1, "°C"], curv: [1, "1/mm"], Bu: [1, "N"], Du: [1, "N·mm"], temp: c => c, tempInv: c => c, tempUnit: "°C",
          ue: [1e6, "µε"], density: [1, "g/cm³"] },
    // exact: 1 lbf = 4.4482216152605 N, 1 in = 25.4 mm, 1 lb = 453.59237 g
    US: { stress: [645.16 / 4448.2216152605, "ksi"], modulus: [645.16 / 4448221.6152605, "Msi"], length: [1 / 25.4, "in"], force: [25.4 / 4.4482216152605, "lbf/in"],
          moment: [1 / 4.4482216152605, "in·lbf/in"], cte: [1e6 * 5 / 9, "µε/°F"], dtemp: [9 / 5, "°F"], curv: [25.4, "1/in"],
          Bu: [1 / 4.4482216152605, "lbf"], Du: [1 / (4.4482216152605 * 25.4), "lbf·in"], temp: c => c * 9 / 5 + 32, tempInv: f => (f - 32) * 5 / 9, tempUnit: "°F",
          ue: [1e6, "µε"], density: [16.387064 / 453.59237, "lb/in³"] },
  };
  const U = () => UNITS[state.units];

  // ------------------------------------------------------------------ number formatting
  function fmt(v, sig = 4) {
    if (v === null || v === undefined || Number.isNaN(v)) return "—";
    if (!isFinite(v)) return "∞";
    if (Math.abs(v) < 1e-10) return "0";
    if (settings.sig !== "auto") sig = +settings.sig;
    const a = Math.abs(v), nt = settings.notation;
    let s;
    if (nt === "sci") s = v.toExponential(Math.max(sig - 1, 0)).replace("e+", "e");
    else if (nt === "eng") {
      const e = Math.floor(Math.log10(a) / 3) * 3; let m = v / Math.pow(10, e);
      if (Math.abs(Number(m.toPrecision(sig))) >= 1000) { m /= 1000; s = m.toPrecision(sig) + "e" + (e + 3); }
      else s = m.toPrecision(sig) + (e ? "e" + e : "");
    } else if (nt === "fixed") {
      s = a >= 1e12 || a < 1e-9 ? v.toExponential(Math.max(sig - 1, 0)).replace("e+", "e") : String(Number(v.toPrecision(sig)));
      if (s.includes("e")) s = v.toExponential(Math.max(sig - 1, 0)).replace("e+", "e");
    } else if (a >= 1e5 || a < 1e-3) s = v.toExponential(Math.max(sig - 2, 1)).replace("e+", "e");
    else { s = v.toPrecision(sig); if (s.includes(".") && !s.includes("e")) s = s.replace(/0+$/, "").replace(/\.$/, ""); }
    return s.replace(/^-/, "−");
  }
  const fmtR = v => (!isFinite(v) ? "∞" : v.toFixed(v >= 100 ? 0 : v >= 10 ? 1 : 2));
  const fmtA = a => (a > 0 ? "+" : a < 0 ? "−" : "") + LL.fmtAngle(Math.abs(a)) + "°";
  const fmtA0 = a => (a === 0 ? "0°" : fmtA(a));
  function angleSet(angles) {
    const u = [...new Set(angles)].sort((x, y) => x - y);
    if (u.length === 2 && u[0] === -u[1]) return "±" + LL.fmtAngle(Math.abs(u[0])) + "°";
    return u.map(fmtA0).join(", ");
  }
  const plyList = ps => {
    if (ps.length > 6) return `${ps.length} plies`;
    return (ps.length > 1 ? "plies " : "ply ") + ps.join(", ");
  };

  // ------------------------------------------------------------------ state
  const MD_GROUPS = [
    { title: "Stiffness", fields: [["E1", "E₁", "modulus"], ["E2", "E₂", "modulus"], ["G12", "G₁₂", "modulus"], ["nu12", "ν₁₂", null]] },
    { title: "Strength", note: "Compressive strengths can be typed as magnitudes or with a minus sign.",
      fields: [["Xt", "Xt", "stress"], ["Xc", "Xc", "stress"], ["Yt", "Yt", "stress"], ["Yc", "Yc", "stress"], ["S", "S₁₂", "stress"]] },
    { title: "Strain allowables", note: "Used by the maximum-strain criterion. Leave a field blank to use strength ÷ modulus.",
      fields: [["e1t", "ε₁t", "ue"], ["e1c", "ε₁c", "ue"], ["e2t", "ε₂t", "ue"], ["e2c", "ε₂c", "ue"], ["g12u", "γ₁₂ ultimate", "ue"]] },
    { title: "Thermal and moisture expansion", fields: [["alpha1", "α₁", "cte"], ["alpha2", "α₂", "cte"], ["beta1", "β₁", null], ["beta2", "β₂", null]] },
    { title: "Physical", fields: [["t_ply", "Cured ply thickness", "length"], ["density", "Density", "density"], ["Vf", "Fiber volume fraction", null]] },
  ];
  const REQ = ["E1", "E2", "G12", "nu12", "Xt", "Xc", "Yt", "Yc", "S", "t_ply"];
  const TAGS = ["A", "B", "C", "D"];
  const mrow = (tag, key) => ({ tag, key, edits: null, custom: null });
  // Opens on the course material: AS4/3501-6 tape at its 0.0052 in reference thickness, US units,
  // Nx = 1000 lbf/in, Ny = 300 lbf/in, 350 °F cure, 70 °F service (stored internally in N/mm and °C).
  const TAPE = "AS4/3501-6 tape (AE project)", CLOTH = "AS4/3501-6 cloth (AE project)", LBF_IN = 4.4482216152605 / 25.4;
  const DEFAULTS = { layup: "[0/±45/90]s", mats: [mrow("A", TAPE)], active: "A", N: [1000 * LBF_IN, 300 * LBF_IN, 0], M: [0, 0, 0], Tcure: (350 - 32) / 1.8, Tservice: (70 - 32) / 1.8,
    dC: 0, criterion: "hashin", degradation: 1e-6, f12: -0.5, units: "US", Qx: 10, Qy: 0, ilss: null, envPlane: "xy",
    stressAxes: "12", stressLoad: "applied", feEdge: "x" };
  const INLB_IN = 4.4482216152605, F2C = f => (f - 32) / 1.8, COLD = "AS4/3501-6 tape -65F dry (AE project)", HOT = "AS4/3501-6 tape 250F dry (AE project)";
  const HWLAY = "[0,45,-45,22.5,-22.5,90]s";
  const EXAMPLES = [
    { name: "HW: [0/±45/±22.5/90]s, Nx = 500 lb/in, max stress (RT dry)", s: { layup: HWLAY, mats: [mrow("A", TAPE)], N: [500 * LBF_IN, 0, 0], M: [0, 0, 0], Tcure: 21, Tservice: 21, criterion: "max_stress", units: "US" } },
    { name: "HW: same laminate, Mx = 50 in·lb/in, max strain (RT dry)", s: { layup: HWLAY, mats: [mrow("A", TAPE)], N: [0, 0, 0], M: [50 * INLB_IN, 0, 0], Tcure: 21, Tservice: 21, criterion: "max_strain", units: "US" } },
    { name: "HW: -65 °F dry, 350 °F cure, Nx 1000 / Ny -540 / Mx 100, max strain", s: { layup: HWLAY, mats: [mrow("A", COLD)], N: [1000 * LBF_IN, -540 * LBF_IN, 0], M: [100 * INLB_IN, 0, 0], Tcure: F2C(350), Tservice: F2C(-65), criterion: "max_strain", units: "US" } },
    { name: "HW: 250 °F dry, 350 °F cure, Nx 1000 / Ny -540 / Mx 100, max strain", s: { layup: HWLAY, mats: [mrow("A", HOT)], N: [1000 * LBF_IN, -540 * LBF_IN, 0], M: [100 * INLB_IN, 0, 0], Tcure: F2C(350), Tservice: F2C(250), criterion: "max_strain", units: "US" } },
    { name: "HW: [45,-45,0,90]os, Nx 100 / Ny -50 / Mx 25, max strain (RT dry)", s: { layup: "[45,-45,0,90]os", mats: [mrow("A", TAPE)], N: [100 * LBF_IN, -50 * LBF_IN, 0], M: [25 * INLB_IN, 0, 0], Tcure: 21, Tservice: 21, criterion: "max_strain", units: "US" } },
    { name: "HW: Design-project tube wall, 0° tape + cloth, at its critical root point (θ = 50°)", s: { layup: "[0_4@B/45@B/0_2/45@B/0_4/45@B/0_2]s", mats: [mrow("A", TAPE), mrow("B", CLOTH)], N: [6514.8 * LBF_IN, 0, 3370.5 * LBF_IN], M: [0, 0, 0], Tcure: F2C(350), Tservice: F2C(70), criterion: "hashin", units: "US" } },
    { name: "AS4/3501-6 tape + cloth hybrid (RT dry)", s: { layup: "[45@B/0_3/45@B/90]s", mats: [mrow("A", TAPE), mrow("B", CLOTH)], N: [1500 * LBF_IN, 0, 600 * LBF_IN], M: [0, 0, 0], Tcure: 21, Tservice: 21, criterion: "max_strain", units: "US" } },
    { name: "Quasi-isotropic, biaxial tension", s: { layup: "[0/±45/90]s", mats: [mrow("A", "T300/5208")], N: [150, 50, 0], M: [0, 0, 0], Tcure: 177, Tservice: 21, criterion: "hashin" } },
    { name: "IM7/8552 skin, axial + shear", s: { layup: "[0/±30/±60/90]s", mats: [mrow("A", "IM7/8552")], N: [200, 0, 60], M: [0, 0, 0], Tcure: 180, Tservice: 20, criterion: "tsai_wu" } },
    { name: "E-glass plate in bending", s: { layup: "[±22.5/0_2]s", mats: [mrow("A", "E-glass/epoxy")], N: [0, 0, 0], M: [111, 0, 0], Tcure: 120, Tservice: 9, criterion: "hashin" } },
    { name: "Kevlar fabric skin over carbon tape", s: { layup: "[0@B/45@B/0_2/90/0]s", mats: [mrow("A", "Std carbon/epoxy UD"), mrow("B", "Kevlar49/epoxy fabric")], N: [250, 60, 40], M: [0, 0, 0], Tcure: 121, Tservice: 21, criterion: "hashin" } },
    { name: "±45 shear web", s: { layup: "[±45]2s", mats: [mrow("A", "AS/3501")], N: [0, 0, 80], M: [0, 0, 0], Tcure: 177, Tservice: 27, criterion: "hashin" } },
    { name: "Unsymmetric [0/90]: cure warping", s: { layup: "[0_2/90_2]", mats: [mrow("A", "T300/5208")], N: [60, 0, 0], M: [0, 0, 0], Tcure: 177, Tservice: 21, criterion: "max_stress" } },
    { name: "Bolted-joint region (≈40/50/10)", s: { layup: "[45/0/-45/0/45/90/-45/0/45/0/-45]s", mats: [mrow("A", "IM7/8552")], N: [300, 0, 80], M: [0, 0, 0], Tcure: 180, Tservice: 20, criterion: "hashin" } },
    { name: "Cross-ply [0/90]2s, uniaxial", s: { layup: "[0/90]2s", mats: [mrow("A", "T300/5208")], N: [100, 0, 0], M: [0, 0, 0], Tcure: 177, Tservice: 21, criterion: "max_stress" } },
  ];
  let state = JSON.parse(JSON.stringify(DEFAULTS));
  let res = null, lam = null, lastGood = null, scrubR = 1, scrubMax = 1.2, selectedEvent = null, activeTab = "sequence";
  const envCache = {};

  // ---- My materials: saved in this browser (localStorage), portable through Export/Import files
  const MY_KEY = "layuplab.myMaterials.v1";
  function loadMy() { try { const o = JSON.parse(localStorage.getItem(MY_KEY) || "{}"); return o && typeof o === "object" ? o : {}; } catch (e) { return {}; } }
  let MY = loadMy();
  function saveMy() { try { localStorage.setItem(MY_KEY, JSON.stringify(MY)); return true; } catch (e) { toast("This browser blocked local storage. Export the material to a file instead."); return false; } }

  function baseOf(row) {
    if (row.custom) { try { return LL.materialFromRecord(row.custom); } catch (e) { /* fall through */ } }
    if (LL.LIBRARY[row.key]) return LL.LIBRARY[row.key];
    if (MY[row.key]) { try { return LL.materialFromRecord(MY[row.key]); } catch (e) { /* fall through */ } }
    return LL.LIBRARY["T300/5208"];
  }
  function matOf(row) {
    const b = baseOf(row);
    return row.edits ? Object.assign({}, b, row.edits, { name: b.name + " (edited)" }) : b;
  }
  const rowOf = tag => state.mats.find(r => r.tag === tag);
  const material = () => matOf(state.mats[0]);
  const plyMat = k => lam.plies[k].mat;
  const multiMat = () => lam && new Set(lam.plies.map(p => p.tag || "A")).size > 1;
  const plyModeLabel = (k, mode) => (mode ? LL.modeLabel(mode, LL.isFabric(plyMat(k))) : "—");
  const usedMaterials = () => { const seen = new Map(); (lam ? lam.plies : []).forEach(p => { if (!seen.has(p.tag || "A")) seen.set(p.tag || "A", p.mat); }); return seen; };

  function encodeState() {
    const keep = ["layup", "active", "N", "M", "Tcure", "Tservice", "dC", "criterion", "degradation", "f12", "units", "Qx", "Qy", "ilss"];
    const o = {}; keep.forEach(k => (o[k] = state[k]));
    // embed full records for materials that live only in this browser, so the link works anywhere
    o.mats = state.mats.map(r => (!r.custom && !LL.LIBRARY[r.key] && MY[r.key]) ? Object.assign({}, r, { custom: MY[r.key] }) : r);
    return btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function decodeState(h) {
    try { const s = h.replace(/-/g, "+").replace(/_/g, "/"); return JSON.parse(decodeURIComponent(escape(atob(s)))); } catch (e) { return null; }
  }
  function upgradeState(s) { // v0.2 links stored a single material
    if (s && !s.mats && s.matKey) s.mats = [Object.assign(mrow("A", s.matKey), { edits: s.matEdits || null })];
    if (s) { delete s.matKey; delete s.matEdits; if (!s.mats || !s.mats.length) s.mats = [mrow("A", "T300/5208")]; }
    return s;
  }

  const dT = () => state.Tservice - state.Tcure;

  // ------------------------------------------------------------------ sidebar
  function buildSidebar() {
    const opt = (e, i) => `<option value="${i}">${esc(e.name.replace(/^HW: /, ""))}</option>`;
    $("#example").innerHTML = `<option value="">Choose an example…</option>` +
      `<optgroup label="Course homework (AS4/3501-6)">${EXAMPLES.map((e, i) => (e.name.startsWith("HW: ") ? opt(e, i) : "")).join("")}</optgroup>` +
      `<optgroup label="Other examples">${EXAMPLES.map((e, i) => (e.name.startsWith("HW: ") ? "" : opt(e, i))).join("")}</optgroup>`;
    const chips = [[0, "0"], [90, "90"], [22.5, "±22.5"], [30, "±30"], [45, "±45"], [60, "±60"]];
    $("#ply-chips").innerHTML = chips.map(([a, t]) => `<button class="chip" data-add="${t}" title="Add ${t}° ${t.startsWith("±") ? "pair" : "ply"}">${plyGlyph({ angle: a, tag: state.active, pair: t.startsWith("±") }, 11, settings.plyColor === "angle" ? famColor(a) : undefined).replace("margin-right:6px", "margin-right:0")}${t}°</button>`).join("");
    $("#criterion").innerHTML = LL.CRITERIA.map(c => `<option value="${c}">${LL.CRITERION_NAMES[c]}</option>`).join("");
  }
  const CRIT_HINTS = {
    hashin: "Hashin separates fiber and matrix modes, so the failure mode comes straight from the criterion.",
    tsai_wu: "Tsai–Wu is interactive: all stresses count toward one index. The mode shown is the largest stress-to-strength ratio.",
    tsai_hill: "Tsai–Hill is interactive and picks tension or compression strengths by the sign of each stress.",
    max_stress: "Maximum stress compares each stress with its own strength; the mode is the governing component.",
    max_strain: "Maximum strain compares mechanical strains with strain allowables (strength ÷ modulus).",
  };

  function fieldHTML(id, label, value, unit, extra = "") {
    return `<div class="field ${extra}"><label for="${id}">${label}${unit ? ` <span class="unit">${unit}</span>` : ""}</label><input id="${id}" type="number" step="any" value="${value}"></div>`;
  }
  function roundIn(v) { if (!isFinite(v)) return ""; const r = Number(v.toPrecision(6)); return String(r); }

  function renderInputs() {
    const u = U();
    $("#layup").value = state.layup;
    $("#criterion").value = state.criterion;
    $("#degradation").value = String(state.degradation);
    $("#f12").value = state.f12;
    $$("#units button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.u === state.units)));
    renderMatRows();
    // loads
    $("#load-units").textContent = `${u.force[1]}, ${u.moment[1]}`;
    $("#load-fields").innerHTML = ["Nx", "Ny", "Nxy"].map((k, i) => fieldHTML("load-" + k, k, roundIn(state.N[i] * u.force[0]), "")).join("") +
      ["Mx", "My", "Mxy"].map((k, i) => fieldHTML("load-" + k, k, roundIn(state.M[i] * u.moment[0]), "")).join("");
    $("#env-fields").innerHTML = fieldHTML("env-cure", "Cure (stress-free)", roundIn(u.temp(state.Tcure)), u.tempUnit) +
      fieldHTML("env-service", "Service", roundIn(u.temp(state.Tservice)), u.tempUnit) +
      fieldHTML("env-dc", "Moisture uptake ΔC", roundIn(state.dC * 100), "% by mass", "full");
    updateDtReadout();
    updateCritHint();
    syncSymBox();
  }
  function updateCritHint() {
    const badF12 = state.criterion === "tsai_wu" && !(Math.abs(state.f12) < 1);
    $("#crit-hint").innerHTML = esc(CRIT_HINTS[state.criterion]) +
      (badF12 ? ` <span class="warn-text">Tsai–Wu requires |f₁₂*| &lt; 1 for a closed failure surface (typically −0.5).</span>` : "");
    $("#f12").classList.toggle("bad", badF12);
    $("#f12").closest(".field").style.opacity = state.criterion === "tsai_wu" ? 1 : 0.5;
  }
  function updateDtReadout() {
    const u = U(), d = dT();
    $("#dt-readout").innerHTML = d === 0 ? "ΔT = 0: no thermal residual stress." :
      `ΔT = ${fmt(d * u.dtemp[0], 4)} ${u.dtemp[1]} (service − cure). ${d < 0 ? "Cooling from cure locks residual stress into the plies." : "Heating above the stress-free temperature."}`;
  }
  function syncSymBox() { $("#sym").checked = /\]\s*_?\d*(?:[oO]_?)?[sS]\d*[tT]?$/.test(state.layup.trim()); }

  function readInputs(evtTarget) {
    const u = U(), num = id => { const v = parseFloat($(id).value); return isFinite(v) ? v : 0; };
    state.N = ["Nx", "Ny", "Nxy"].map(k => num("#load-" + k) / u.force[0]);
    state.M = ["Mx", "My", "Mxy"].map(k => num("#load-" + k) / u.moment[0]);
    state.Tcure = u.tempInv(num("#env-cure")); state.Tservice = u.tempInv(num("#env-service"));
    state.dC = num("#env-dc") / 100;
    state.criterion = $("#criterion").value; const dg = parseFloat($("#degradation").value); state.degradation = dg > 0 && dg < 1 ? dg : 1e-6; state.f12 = num("#f12");
    updateDtReadout();
    updateCritHint();
  }

  // ------------------------------------------------------------------ materials panel
  function optionsHTML(selKey, row) {
    const groups = { course: "Your course and project", carbon: "Carbon", glass: "Glass", aramid: "Aramid", other: "Other" };
    const by = {};
    Object.values(LL.LIBRARY).forEach(m => (by[m.category || "other"] = by[m.category || "other"] || []).push(m));
    let h = Object.keys(groups).filter(g => by[g]).map(g => `<optgroup label="${groups[g]}">${by[g].map(m =>
      `<option value="${esc(m.key)}" ${m.key === selKey ? "selected" : ""}>${esc(m.key)}${m.form === "fabric" && !/fabric|cloth/i.test(m.key) ? " (fabric)" : ""}</option>`).join("")}</optgroup>`).join("");
    const mine = Object.keys(MY).sort();
    if (mine.length) h += `<optgroup label="My materials">${mine.map(k => `<option value="${esc(k)}" ${k === selKey ? "selected" : ""}>${esc(k)}</option>`).join("")}</optgroup>`;
    if (row && row.custom && !LL.LIBRARY[selKey] && !MY[selKey]) h += `<optgroup label="From a link or file"><option value="${esc(selKey)}" selected>${esc(selKey)}</option></optgroup>`;
    return h;
  }
  function renderMatRows() {
    const u = U();
    $("#mat-rows").innerHTML = state.mats.map(r => {
      const m = matOf(r), act = r.tag === state.active && state.mats.length > 1;
      const src = (r.edits ? "Edited copy. " : "") + (m.source || "") + (m.note ? " " + m.note : "");
      return `<div class="mat-row${act ? " active" : ""}" data-tag="${r.tag}">
        <div class="mat-line">
          <label class="mat-pick" title="Ply buttons add plies of the selected material"><input type="radio" name="active-mat" value="${r.tag}" ${r.tag === state.active ? "checked" : ""} ${state.mats.length > 1 ? "" : "hidden"}><span class="tagb" style="--mat:var(--m${r.tag})">${r.tag}</span></label>
          <select class="select mat-select" aria-label="Material ${r.tag}">${optionsHTML(r.key, r)}</select>
          <span>${r.tag !== "A" ? `<button class="mini-btn rm" data-rm="${r.tag}" title="Remove material ${r.tag}" aria-label="Remove material ${r.tag}">✕</button>` : ""}</span>
        </div>
        <div class="mat-meta">
          <label>Ply t <input type="number" step="any" class="mat-t" value="${roundIn(m.t_ply * u.length[0])}" aria-label="Ply thickness for material ${r.tag}"></label> ${u.length[1]}
          <span class="sep">|</span> ${m.form === "fabric" ? "Woven fabric" : "UD tape"}
          <button class="mini-btn edit" data-edit="${r.tag}">Edit properties</button>
          <input type="color" class="mat-color" data-color="${r.tag}" value="${settings.matColors[r.tag] || MAT_DEFAULT_COLORS[r.tag]}" title="Color for material ${r.tag} in drawings (Settings, Plots: ply colors by material)" aria-label="Color for material ${r.tag}">
        </div>
        <div class="mat-src" title="${esc(src)}">${esc(src.slice(0, 170))}${src.length > 170 ? "…" : ""}</div>
      </div>`;
    }).join("");
    $("#add-mat").style.display = state.mats.length >= TAGS.length ? "none" : "";
    $("#export-my").style.display = Object.keys(MY).length ? "" : "none";
    $("#mat-aux").textContent = state.mats.length > 1 ? `ply buttons add ${state.active}` : "";
    $("#mat-hint").innerHTML = state.mats.length > 1
      ? `Untagged plies use material <b>A</b>. Tag other plies in the sequence, for example <b>[45@B/0_3/90]s</b> or <b>(±45)@C</b>. The selected material (radio button) is what the ply buttons add.`
      : `To mix materials, such as tape and cloth, add a second material and tag its plies: <b>[45@B/0_3/90]s</b>.`;
  }
  function onMatRowsChange(e) {
    const rowEl = e.target.closest(".mat-row"); if (!rowEl) return;
    const r = rowOf(rowEl.dataset.tag);
    if (e.target.matches(".mat-select")) {
      r.key = e.target.value; r.edits = null;
      if (LL.LIBRARY[r.key] || MY[r.key]) r.custom = null;
      renderMatRows(); schedule(0);
    } else if (e.target.matches("input[name=active-mat]")) { state.active = e.target.value; renderMatRows(); }
    else if (e.target.matches(".mat-t")) {
      const v = parseFloat(e.target.value) / U().length[0];
      if (!(v > 0)) return;
      const b = baseOf(r);
      r.edits = Object.assign({}, r.edits || {}, { t_ply: v });
      if (Math.abs(b.t_ply - v) <= 1e-9 * b.t_ply) { delete r.edits.t_ply; if (!Object.keys(r.edits).length) r.edits = null; }
      schedule();
    }
  }
  function addMaterial() {
    const tag = TAGS.find(t => !rowOf(t)); if (!tag) return;
    const firstIsTape = state.mats[0].key === TAPE && !rowOf("B");
    state.mats.push(mrow(tag, firstIsTape ? CLOTH : state.mats[0].key));
    state.active = tag; renderMatRows(); schedule(0);
    toast(`Material ${tag} added. Tag its plies with @${tag}, or keep ${tag} selected and use the ply buttons.`);
  }
  function removeMaterial(tag) {
    state.mats = state.mats.filter(r => r.tag !== tag);
    if (state.active === tag) state.active = "A";
    renderMatRows(); schedule(0);
    if (new RegExp("@" + tag + "\\b", "i").test(state.layup)) toast(`Plies tagged @${tag} now have no material. Change their tags or add ${tag} back.`);
  }

  // ---- property editor dialog
  let mdTag = null, mdOrig = null;
  const MD_FIELDS = MD_GROUPS.flatMap(g => g.fields);
  function openEditor(tag) {
    mdTag = tag;
    const r = rowOf(tag), m = matOf(r), u = U();
    mdOrig = m;
    $("#md-title").textContent = `Material ${tag}: properties`;
    $("#md-sub").textContent = `Values in ${state.units === "US" ? "US units (Msi, ksi, in, µε, µε/°F, lb/in³)" : "SI units (GPa, MPa, mm, µε, µε/°C, g/cm³)"}. For woven fabric, direction 1 is warp and 2 is fill.`;
    $("#md-name").value = r.edits ? m.name : (m.key || m.name);
    $("#md-category").value = m.category || "other";
    $("#md-form").value = m.form === "fabric" ? "fabric" : "UD";
    $("#md-source").value = [m.source, m.note].filter(Boolean).join(" ");
    $("#md-fields").innerHTML = MD_GROUPS.map(g => `<div class="md-group"><h3>${g.title}</h3>${g.note ? `<p>${g.note}</p>` : ""}<div class="md-grid">${g.fields.map(([k, lab, kind]) => {
      const f = kind ? u[kind][0] : 1, unit = kind ? u[kind][1] : "", v = m[k];
      const opt = ["e1t", "e1c", "e2t", "e2c", "g12u", "Vf", "beta1", "beta2", "density"].includes(k);
      const shown = v == null || !isFinite(v) ? "" : String(roundIn(v * f));
      return `<div class="field"><label for="md-${k}">${lab}${unit ? ` <span class="unit">${unit}</span>` : ""}</label><input id="md-${k}" data-k="${k}" data-init="${shown}" type="number" step="any" value="${shown}" ${opt ? 'placeholder="optional"' : ""}></div>`;
    }).join("")}</div></div>`).join("");
    $("#md-error").textContent = "";
    $("#md-name").classList.remove("bad");
    $("#md-delete").style.display = MY[r.key] ? "" : "none";
    $("#md-reset").style.display = r.edits ? "" : "none";
    const dlg = $("#mat-dialog");
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
    setTimeout(() => $("#md-E1").focus(), 30);
  }
  function closeEditor() { const d = $("#mat-dialog"); if (d.close) d.close(); else d.removeAttribute("open"); }
  function readEditor() {
    const u = U(), name = $("#md-name").value.trim() || "Custom material";
    const m = { key: name, name, category: $("#md-category").value, form: $("#md-form").value, source: $("#md-source").value.trim(), beta1: 0, beta2: 0, alpha1: 0, alpha2: 0 };
    const bad = [];
    $$("#md-fields input").forEach(inp => {
      inp.classList.remove("bad");
      const k = inp.dataset.k, raw = inp.value.trim(); if (raw === "") return;
      const kind = MD_FIELDS.find(f => f[0] === k)[2];
      // An untouched field keeps its exact stored value, so display rounding never counts as an edit.
      if (raw === inp.dataset.init && mdOrig && isFinite(mdOrig[k])) { m[k] = mdOrig[k]; return; }
      let v = parseFloat(raw);
      if (!isFinite(v)) { bad.push(inp); return; }
      v /= kind ? u[kind][0] : 1;
      if (["Xc", "Yc", "e1c", "e2c"].includes(k)) v = Math.abs(v);
      m[k] = v;
    });
    REQ.forEach(k => { const ok = isFinite(m[k]) && (k === "nu12" ? m[k] >= 0 && m[k] < 1 : m[k] > 0); if (!ok) bad.push($("#md-" + k)); });
    const stable = isFinite(m.E1) && isFinite(m.E2) && isFinite(m.nu12) && m.E1 > 0 && m.E2 > 0 && (1 - m.nu12 * m.nu12 * m.E2 / m.E1 > 0);
    if (!stable && !bad.includes($("#md-nu12"))) { bad.push($("#md-nu12"), $("#md-E1"), $("#md-E2")); }
    if (bad.length) {
      bad.forEach(i => i && i.classList.add("bad"));
      $("#md-error").textContent = !stable
        ? "Check E₁, E₂, and ν₁₂: orthotropic stability requires 1 − ν₁₂·ν₂₁ > 0 (ν₁₂²·E₂/E₁ < 1)."
        : "Check the highlighted fields: stiffness, strengths and ply thickness must be positive numbers, and ν₁₂ must be between 0 and 1.";
      return null;
    }
    return m;
  }
  const toRecordSI = m => LL.materialToRecord(m, "SI");
  function applyEditor() {
    const m = readEditor(); if (!m) return;
    const r = rowOf(mdTag), base = baseOf(r);
    const sameIdentity = (m.category || "") === (base.category || "") && (m.form || "UD") === (base.form || "UD") &&
      [base.key, base.name, base.name + " (edited)"].includes(m.key);
    if (sameIdentity && (LL.LIBRARY[r.key] || MY[r.key])) {
      const edits = {};
      MD_FIELDS.forEach(([k]) => { const a = m[k], b = base[k]; if (a !== undefined && (b == null || Math.abs(a - b) > 1e-9 * Math.max(Math.abs(b), 1e-12))) edits[k] = a; });
      MD_FIELDS.forEach(([k]) => { if (m[k] === undefined && base[k] != null && ["e1t", "e1c", "e2t", "e2c", "g12u"].includes(k)) edits[k] = undefined; });
      r.edits = Object.keys(edits).length ? edits : null;
    } else { r.custom = toRecordSI(m); r.key = m.key; r.edits = null; }
    closeEditor(); renderMatRows(); schedule(0);
  }
  function saveEditorToMy() {
    const m = readEditor(); if (!m) return;
    if (LL.LIBRARY[m.key]) {
      $("#md-error").textContent = "That name belongs to a library material. Give your version its own name, for example add “(my data)”.";
      $("#md-name").classList.add("bad"); return;
    }
    MY[m.key] = toRecordSI(m);
    if (!saveMy()) return;
    const r = rowOf(mdTag); r.key = m.key; r.custom = null; r.edits = null;
    closeEditor(); renderMatRows(); schedule(0);
    toast(`Saved “${m.key}” to My materials in this browser. Use Export to take it to another computer.`);
  }
  function exportEditor() {
    const m = readEditor(); if (!m) return;
    download(`${m.key.replace(/[^\w.+-]+/g, "_")}.json`, JSON.stringify(LL.materialToRecord(m, state.units), null, 2), "application/json");
  }
  function deleteFromMy() {
    const r = rowOf(mdTag); if (!MY[r.key]) return;
    r.custom = MY[r.key]; delete MY[r.key]; saveMy();
    closeEditor(); renderMatRows(); toast("Removed from My materials. This laminate keeps a copy until you pick another material.");
  }
  function resetEditor() { const r = rowOf(mdTag); r.edits = null; closeEditor(); renderMatRows(); schedule(0); }
  function importFiles(files) {
    const list = Array.from(files || []); if (!list.length) return;
    let added = 0, firstKey = null; const errors = [];
    Promise.all(list.map(f => f.text().then(txt => {
      try {
        const data = JSON.parse(txt);
        const recs = Array.isArray(data) ? data : data.materials ? data.materials : [data];
        recs.forEach(rec => { const m = LL.materialFromRecord(rec); MY[m.key] = toRecordSI(m); added++; firstKey = firstKey || m.key; });
      } catch (e) { errors.push(`${f.name}: ${e.message}`); }
    }))).then(() => {
      if (added) { saveMy(); renderMatRows(); }
      toast(added ? `Imported ${added} material${added > 1 ? "s" : ""} (${firstKey}${added > 1 ? ", …" : ""}). Pick ${added > 1 ? "them" : "it"} from “My materials” in a material list.${errors.length ? ` ${errors.length} file(s) could not be read.` : ""}` : `No materials imported. ${errors[0] || ""}`);
      $("#import-file").value = "";
    });
  }
  function exportMy() {
    const recs = Object.values(MY).map(r => LL.materialToRecord(LL.materialFromRecord(r), state.units));
    download("my_materials.json", JSON.stringify({ format: "layuplab-library/1", materials: recs }, null, 2), "application/json");
  }

  // layup text helpers
  function splitBrackets(t) {
    const m = /^\s*\[(.*)\]\s*(_?\d*(?:[oO]_?)?[sS]?\d*[tT]?)\s*$/.exec(t);
    return m ? { inner: m[1], suffix: m[2] } : null;
  }
  function splitTopTokens(inner) {
    const out = []; let depth = 0, start = 0;
    for (let i = 0; i < inner.length; i++) {
      const ch = inner[i];
      if (ch === "(" || ch === "{") depth++;
      else if ((ch === ")" || ch === "}") && depth > 0) depth--;
      else if ((ch === "/" || ch === ",") && depth === 0) {
        const tok = inner.slice(start, i).trim();
        if (tok) out.push({ tok, sep: ch });
        start = i + 1;
      }
    }
    const tail = inner.slice(start).trim();
    if (tail) out.push({ tok: tail, sep: "/" });
    return out;
  }
  function addPly(tok) {
    if (state.active && state.active !== "A" && state.mats.length > 1) tok += "@" + state.active;
    let t = state.layup.trim();
    const b = splitBrackets(t);
    if (!t) t = `[${tok}]`;
    else if (b) t = `[${b.inner ? b.inner + "/" : ""}${tok}]${b.suffix}`;
    else t = `[${t}/${tok}]`;
    setLayup(t);
  }
  function removePly() {
    const b = splitBrackets(state.layup); if (!b) return;
    const parts = splitTopTokens(b.inner); parts.pop();
    if (!parts.length) { setLayup(""); return; }
    let s = "";
    parts.forEach((p, i) => { s += p.tok + (i < parts.length - 1 ? p.sep : ""); });
    setLayup(`[${s}]${b.suffix}`);
  }
  function setLayup(t) { state.layup = t; $("#layup").value = t; syncSymBox(); schedule(); }
  function toggleSym(on) {
    const b = splitBrackets(state.layup); if (!b) return;
    let sfx = b.suffix.replace(/(?:[oO]_?)?[sS]/g, "");
    if (on) sfx = sfx.replace(/^(_?\d*)/, "$1s");
    else sfx = sfx.replace(/bar/gi, "");
    let inner = b.inner; if (!on) inner = inner.replace(/bar|\u0305/gi, "");
    setLayup(`[${inner}]${sfx}`);
  }

  // ------------------------------------------------------------------ analysis
  let timer = null;
  function schedule(delay = 90) { clearTimeout(timer); timer = setTimeout(run, delay); }
  function run() {
    const st = $("#layup-status"), inp = $("#layup");
    if (!state.layup.trim()) {
      inp.classList.remove("invalid");
      st.innerHTML = `<span class="hint">Enter a stacking sequence or use the ply buttons below.</span>`;
      $("#banner").innerHTML = lastGood ? `<div class="banner">Enter a stacking sequence to update results (showing the last valid layup).</div>` : "";
      return;
    }
    let lamNew;
    try {
      const A = matOf(state.mats[0]), tagged = {};
      state.mats.slice(1).forEach(r => (tagged[r.tag] = matOf(r)));
      lamNew = LL.fromNotation(state.layup, A, A.t_ply, tagged);
      inp.classList.remove("invalid");
      const n = lamNew.plies.length, u = U(), mm = new Set(lamNew.plies.map(p => p.tag)).size > 1;
      const seq = lamNew.plies.map(p => LL.fmtAngle(p.angle) + (mm && p.tag !== "A" ? "@" + p.tag : "")).join("/");
      const fam = LL.laminateFamily(lamNew.plies.map(p => p.angle), lamNew.plies.map(p => LL.isFabric(p.mat)));
      const short = LL.compactNotation(lamNew.plies.map(p => [p.angle, p.tag]));
      const pc = v => (Math.abs(v - Math.round(v)) < 0.05 ? Math.round(v) : v.toFixed(1));
      st.innerHTML = `<b>${n} ${n === 1 ? "ply" : "plies"}</b>, ${fmt(lamNew.h * u.length[0], 4)} ${u.length[1]} thick: ${esc(seq)}` +
        `<span class="short-line">Shorthand <b>${esc(short)}</b>. Family 0/±45/90: <b>${pc(fam.p0)}/${pc(fam.p45)}/${pc(fam.p90)}</b>%` +
        (fam.pOther > 0 ? ` (other angles ${pc(fam.pOther)}%)` : "") + `</span>`;
    } catch (e) {
      inp.classList.add("invalid");
      st.innerHTML = `<div class="error-text">${esc(e.message)}</div>`;
      $("#banner").innerHTML = lastGood ? `<div class="banner">The stacking sequence can't be read yet, so results show the last valid layup.</div>` : "";
      return;
    }
    $("#banner").innerHTML = "";
    lam = lamNew;
    const load = { N: state.N.slice(), M: state.M.slice(), dT: dT(), dC: state.dC };
    try {
      res = LL.analyze(lam, load, { criterion: state.criterion, degradation: state.degradation, f12: state.f12 });
    } catch (e) {
      $("#banner").innerHTML = `<div class="banner">${esc(e.message)}</div>`; return;
    }
    lastGood = res;
    const pr = res.progressive;
    if (pr) {
      const lastR = pr.events.length ? pr.events[pr.events.length - 1].R : 1;
      scrubMax = isFinite(pr.ultimate) ? Math.max(pr.ultimate * 1.12, 1.1) : Math.max(1.2, lastR * 1.2);
    } else scrubMax = 1.2;
    scrubR = Math.min(1, scrubMax);
    selectedEvent = null;
    history.replaceState(null, "", "#s=" + encodeState());
    renderAll();
  }

  function renderAll() {
    renderHero(); renderFigures(); renderScrubTicks();
    renderTab(activeTab, true);
  }

  // ------------------------------------------------------------------ drawing view: section (default) or isometric stack
  const C30 = Math.cos(Math.PI / 6), S30 = 0.5;
  const statusText = stt => (stt === "fiber" ? "fiber failed" : stt === "matrix" ? "matrix cracked" : "");
  function renderStack(stateArr, highlight) {
    if (!lam) return;
    const iso = settings.view === "iso";
    $$("#view-seg button").forEach(b => b.setAttribute("aria-pressed", String((b.dataset.v === "iso") === iso)));
    $("#dv-title").innerHTML = iso ? `Laminate, exploded isometric view<small>θ measured from x toward y, seen from above</small>`
      : `Section through the laminate<small>x–z plane, ply 1 on top, thickness to scale</small>`;
    const svg = iso ? isoSVG(stateArr, highlight) : sectionSVG(stateArr, highlight), wrap = $("#stack");
    wrap.innerHTML = svg + `<div class="tooltip" id="stack-tip"></div>`;
    attachPlyTip(wrap, stateArr);
    renderDvLegend(iso);
  }
  function attachPlyTip(wrap, stateArr) {
    const svg = $("svg", wrap), tip = $("#stack-tip"), u = U(), mm = multiMat();
    svg.addEventListener("mousemove", e => {
      const t = e.target.closest(".plate");
      if (!t) { tip.style.display = "none"; return; }
      const k = +t.dataset.k, p = lam.plies[k], stt = stateArr ? stateArr[k] : "intact";
      const ev = res && res.progressive ? res.progressive.events.find(v => v.plies.includes(k + 1) && v.R <= scrubR * (1 + 1e-9)) : null;
      const ps = res.plyStrengths[k];
      tip.innerHTML = `<b>Ply ${k + 1}</b>, ${fmtA0(p.angle)}, ${esc(p.mat.key || p.mat.name)}${mm ? ` (${p.tag})` : ""}<br><span class="muted">z ${fmt(lam.z[k] * u.length[0], 3)} to ${fmt(lam.z[k + 1] * u.length[0], 3)} ${u.length[1]}</span><br>` +
        (stt === "intact" ? `Intact. Fails first at R = ${fmt(ps.R, 4)} (${plyModeLabel(k, ps.mode)})` :
          `${stt === "fiber" ? "Fiber failed" : "Matrix cracked"}${ev ? ` at R = ${fmt(ev.R, 4)}, event ${ev.step}` : ""}`);
      const r = wrap.getBoundingClientRect(), left = e.clientX - r.left;
      tip.style.left = left + "px"; tip.style.top = (e.clientY - r.top) + "px"; tip.style.display = "block";
      tip.style.transform = left > r.width * 0.6 ? "translate(calc(-100% - 12px), -50%)" : "translate(12px, -50%)";
    });
    svg.addEventListener("mouseleave", () => (tip.style.display = "none"));
  }
  // hatching for one ply band: lines at the fibre angle (θ from x toward y, drawn rising to the right), dots for
  // fibres cut end-on (90°); fabric gets both families, dashed
  function hatch(angle, x0, y0, w, h, sp, color, op, dashed) {
    const a = ((angle % 180) + 180) % 180;
    if (Math.abs(a - 90) < 1e-9) {
      let d = ""; const rows = Math.max(1, Math.floor(h / 5)), dy = h / rows;
      for (let r = 0; r < rows; r++) for (let x = x0 + 3 + (r % 2) * 3.5; x < x0 + w; x += 7) d += `M${x.toFixed(1)},${(y0 + dy * (r + 0.5)).toFixed(1)}h0.01`;
      return `<path d="${d}" stroke="${color}" stroke-opacity="${op}" stroke-width="1.8" stroke-linecap="round" fill="none"/>`;
    }
    if (a < 1e-9) {
      let d = ""; const rows = Math.max(1, Math.floor(h / 4)), dy = h / rows;
      for (let r = 0; r < rows; r++) d += `M${x0},${(y0 + dy * (r + 0.5)).toFixed(1)}h${w}`;
      return `<path d="${d}" stroke="${color}" stroke-opacity="${op}" stroke-width="0.8" fill="none"${dashed ? ` stroke-dasharray="5 3"` : ""}/>`;
    }
    const t = Math.tan(a * Math.PI / 180), dx = h / t, step = sp / Math.abs(Math.sin(a * Math.PI / 180));
    let d = "";
    for (let x = x0 - Math.abs(dx) - step; x < x0 + w + Math.abs(dx) + step; x += step) d += `M${x.toFixed(1)},${(y0 + h).toFixed(1)}l${dx.toFixed(1)},${(-h).toFixed(1)}`;
    return `<path d="${d}" stroke="${color}" stroke-opacity="${op}" stroke-width="0.8" fill="none"${dashed ? ` stroke-dasharray="4 3"` : ""}/>`;
  }
  function labelled(n, every) {
    const out = new Set(); let last = -1;
    for (let k = 0; k < n; k += every) { out.add(k); last = k; }
    if (last !== n - 1) { if (n - 1 - last < every) out.delete(last); out.add(n - 1); }
    return out;
  }
  function sectionSVG(stateArr, highlight) {
    const n = lam.plies.length, u = U(), mm = multiMat(), h = lam.h;
    const Hs = n * Math.max(5, Math.min(30, 300 / n)), x0 = 96, x1 = 330, y0 = 26, W = 600, H = y0 + Hs, total = H + 54;
    const yz = z => y0 + (z - lam.z[0]) / h * Hs;
    const every = Hs / n >= 13 ? 1 : Math.ceil(13 / (Hs / n));
    let s = `<svg viewBox="0 0 ${W} ${total.toFixed(0)}" role="img" aria-label="Section through the ${n}-ply laminate, ply 1 on top"><defs>`;
    for (let k = 0; k < n; k++) s += `<clipPath id="cp${k}"><rect x="${x0}" y="${yz(lam.z[k]).toFixed(2)}" width="${x1 - x0}" height="${(yz(lam.z[k + 1]) - yz(lam.z[k])).toFixed(2)}"/></clipPath>`;
    s += `</defs>`;
    for (let k = 0; k < n; k++) {
      const p = lam.plies[k], top = yz(lam.z[k]), bh = yz(lam.z[k + 1]) - top, stt = stateArr ? stateArr[k] : "intact";
      const col = plyColor(p), fab = LL.isFabric(p.mat), dead = stt === "fiber", cracked = stt === "matrix";
      const hc = col || "var(--dv-ink)", op = dead ? 0.3 : cracked ? 0.55 : 0.85;
      s += `<rect class="plate" data-k="${k}" x="${x0}" y="${top.toFixed(2)}" width="${x1 - x0}" height="${bh.toFixed(2)}" fill="${dead ? "var(--dv-red)" : col || "var(--dv-fill)"}" fill-opacity="${dead ? 0.12 : col ? 0.13 : 1}"/>`;
      s += `<g clip-path="url(#cp${k})" pointer-events="none">${hatch(p.angle, x0, top, x1 - x0, bh, 6, hc, op, fab)}${fab ? hatch(p.angle + 90, x0, top, x1 - x0, bh, 6, hc, op, true) : ""}`;
      if (cracked) [0.2, 0.48, 0.75].forEach(f => {
        const cx = x0 + (x1 - x0) * (f + 0.045 * (k % 3)), pts = []; const q = Math.max(2, Math.round(bh / 4));
        for (let i = 0; i <= q; i++) pts.push(`${(cx + (i % 2 ? 1.8 : -1.8)).toFixed(1)},${(top + bh * i / q).toFixed(1)}`);
        s += `<polyline points="${pts.join(" ")}" fill="none" stroke="var(--dv-red)" stroke-width="1.3"/>`;
      });
      if (dead) { const cx = x0 + (x1 - x0) * 0.5, pts = []; const q = Math.max(2, Math.round(bh / 3));
        for (let i = 0; i <= q; i++) pts.push(`${(cx + (i % 2 ? 4 : -4)).toFixed(1)},${(top + bh * i / q).toFixed(1)}`);
        s += `<polyline points="${pts.join(" ")}" fill="none" stroke="var(--dv-red)" stroke-width="2"/>`; }
      s += `</g>`;
    }
    // interfaces, left edge, break line on the right (the laminate continues)
    let d = `M${x0},${y0}V${H}`;
    for (let k = 0; k <= n; k++) d += `M${x0},${yz(lam.z[k]).toFixed(2)}H${x1}`;
    const ym = (y0 + H) / 2;
    d += `M${x1},${y0}V${(ym - 7).toFixed(1)}L${x1 + 5},${(ym - 2).toFixed(1)}L${x1 - 5},${(ym + 2).toFixed(1)}L${x1},${(ym + 7).toFixed(1)}V${H}`;
    s += `<path d="${d}" fill="none" stroke="var(--dv-ink)" stroke-width="1" pointer-events="none" style="stroke-width:var(--lw)"/>`;
    for (let k = 0; k < n; k++) if (highlight && highlight.has(k + 1)) {
      const top = yz(lam.z[k]), bh = yz(lam.z[k + 1]) - top;
      s += `<rect x="${x0 + 1}" y="${(top + 1).toFixed(2)}" width="${x1 - x0 - 2}" height="${Math.max(bh - 2, 1).toFixed(2)}" fill="none" stroke="var(--dv-hl)" stroke-width="2" pointer-events="none"/>`;
    }
    // mid-plane centre line
    if (lam.z[0] < 0 && lam.z[n] > 0) { const yM = yz(0).toFixed(1); s += `<line x1="${x0 - 12}" x2="${x1 + 12}" y1="${yM}" y2="${yM}" stroke="var(--dv-ink)" stroke-width="0.8" stroke-dasharray="14 3 2 3" pointer-events="none"/>`; }
    // thickness dimension
    const dx = x0 - 30, ar = (y, up) => `M${dx},${y}l-2.6,${up ? 8 : -8}h5.2z`;
    s += `<g stroke="var(--dv-ink)" stroke-width="0.8" fill="none"><path d="M${x0 - 4},${y0}H${dx - 6}M${x0 - 4},${H}H${dx - 6}M${dx},${y0}V${H}"/></g>`;
    s += `<path d="${ar(y0, true)}${ar(H, false)}" fill="var(--dv-ink)"/>`;
    s += `<text x="${dx - 8}" y="${(y0 + H) / 2}" transform="rotate(-90 ${dx - 8} ${(y0 + H) / 2})" text-anchor="middle" font-size="12" fill="var(--dv-ink)">h = ${fmt(h * u.length[0], 4)} ${u.length[1]}</text>`;
    // ply call-outs: number, angle, material, state
    const cx = x1 + 12, colN = x1 + 50, colA = x1 + 58, colM = x1 + 106, colS = mm ? x1 + 136 : x1 + 106;
    s += `<g font-size="11" fill="var(--dv-ink-2)" style="font-family:var(--cond)"><text x="${colN}" y="${y0 - 9}" text-anchor="end">Ply</text><text x="${colA}" y="${y0 - 9}">θ</text>${mm ? `<text x="${colM}" y="${y0 - 9}">Mat.</text>` : ""}<text x="${colS}" y="${y0 - 9}">State</text></g>`;
    const lab = labelled(n, every);
    for (let k = 0; k < n; k++) {
      if (!lab.has(k)) continue;
      const p = lam.plies[k], yc = (yz(lam.z[k]) + yz(lam.z[k + 1])) / 2, stt = stateArr ? stateArr[k] : "intact", st = statusText(stt);
      const hl = highlight && highlight.has(k + 1);
      s += `<line x1="${cx}" x2="${colN - 22}" y1="${yc.toFixed(1)}" y2="${yc.toFixed(1)}" stroke="var(--dv-rule)" stroke-width="0.8" pointer-events="none"/>`;
      s += `<text x="${colN}" y="${(yc + 4).toFixed(1)}" text-anchor="end" font-size="12" fill="var(--dv-ink)" style="font-variant-numeric:tabular-nums">${k + 1}</text>`;
      s += `<text x="${colA}" y="${(yc + 4).toFixed(1)}" font-size="12" fill="${plyColor(p) || "var(--dv-ink)"}" font-weight="${hl ? 600 : 500}">${fmtA0(p.angle)}</text>`;
      if (mm) s += `<text x="${colM}" y="${(yc + 4).toFixed(1)}" font-size="12" fill="var(--dv-ink-2)">${p.tag || "A"}${LL.isFabric(p.mat) ? " fabric" : ""}</text>`;
      if (st) s += `<text x="${colS}" y="${(yc + 4).toFixed(1)}" font-size="12" fill="${stt === "fiber" ? "var(--dv-red)" : "var(--dv-ink-2)"}">${st}</text>`;
    }
    // axes: x to the right, z down (course convention)
    const ox = x0, oy = H + 22;
    s += `<g stroke="var(--dv-ink-2)" stroke-width="1" fill="none"><path d="M${ox},${oy}h30M${ox},${oy}v22"/></g><path d="M${ox + 30},${oy}l-7,-2.6v5.2zM${ox},${oy + 22}l-2.6,-7h5.2z" fill="var(--dv-ink-2)"/>`;
    s += `<text x="${ox + 35}" y="${oy + 4}" font-size="12" fill="var(--dv-ink-2)">x</text><text x="${ox + 6}" y="${oy + 26}" font-size="12" fill="var(--dv-ink-2)">z</text>`;
    s += `<text x="${ox + 56}" y="${oy + 4}" font-size="11.5" fill="var(--dv-ink-2)">${n} ${n === 1 ? "ply" : "plies"}${every > 1 ? `, every ${every === 2 ? "second" : every === 3 ? "third" : every + "th"} ply labelled` : ""}. Hover a ply for its stresses and state.</text>`;
    return s + `</svg>`;
  }
  function isoSVG(stateArr, highlight) {
    const n = lam.plies.length, P = 158, x0 = 34, gap = n > 1 ? Math.max(3.2, Math.min(36, 260 / (n - 1))) : 0;
    const top = 22 + S30 * P, th = Math.max(1.6, Math.min(5, gap * 0.3)), H = top + S30 * P + (n - 1) * gap + th + 52, W = 600;
    const proj = (x, y, k) => [x0 + (x + y) * C30 * P, top + (x - y) * S30 * P + k * gap];
    const pt = (x, y, k, dy = 0) => { const [a, b] = proj(x, y, k); return `${a.toFixed(1)},${(b + dy).toFixed(1)}`; };
    const every = gap >= 12 ? 1 : Math.ceil(12 / Math.max(gap, 0.1)), mm = multiMat(), u = U(), isoLab = labelled(n, every);
    let s = `<svg viewBox="0 0 ${W} ${H.toFixed(0)}" role="img" aria-label="Exploded view of the ${n}-ply stack">`;
    for (let k = n - 1; k >= 0; k--) {
      const p = lam.plies[k], col = plyColor(p), stt = stateArr ? stateArr[k] : "intact", dead = stt === "fiber", cracked = stt === "matrix";
      const hl = highlight && highlight.has(k + 1), line = col || "var(--dv-ink-2)";
      s += `<polygon points="${pt(0, 0, k)} ${pt(1, 0, k)} ${pt(1, 0, k, th)} ${pt(0, 0, k, th)}" fill="var(--dv-ink)" fill-opacity="0.32"/>`;
      s += `<polygon points="${pt(1, 0, k)} ${pt(1, 1, k)} ${pt(1, 1, k, th)} ${pt(1, 0, k, th)}" fill="var(--dv-ink)" fill-opacity="0.2"/>`;
      s += `<polygon points="${pt(0, 0, k)} ${pt(1, 0, k)} ${pt(1, 1, k)} ${pt(0, 1, k)}" fill="var(--dv-fill)"/>`;
      s += `<polygon class="plate" data-k="${k}" points="${pt(0, 0, k)} ${pt(1, 0, k)} ${pt(1, 1, k)} ${pt(0, 1, k)}" fill="${dead ? "var(--dv-red)" : col || "var(--dv-fill)"}" fill-opacity="${dead ? 0.12 : col ? 0.14 : 1}" stroke="${hl ? "var(--dv-hl)" : "var(--dv-ink)"}" stroke-width="${hl ? 2 : 0.9}"/>`;
      const fabric = LL.isFabric(p.mat), fam = fiberFamily(p.angle, fabric ? (n > 24 ? 0.14 : 0.1) : (n > 24 ? 0.11 : 0.075));
      const seg = (a, b) => { const P0 = pt(a[0], a[1], k).split(","), P1 = pt(b[0], b[1], k).split(","); return `M${P0[0]},${P0[1]}L${P1[0]},${P1[1]}`; };
      let fd = "", fd2 = "";
      if (fabric && !dead) fiberFamily(p.angle + 90, n > 24 ? 0.14 : 0.1).lines.forEach(({ L }) => (fd2 += seg(L[0], L[1])));
      fam.lines.forEach(({ L }) => {
        const a = L[0], b = L[1];
        if (dead) { const m1 = [a[0] + (b[0] - a[0]) * 0.44, a[1] + (b[1] - a[1]) * 0.44], m2 = [a[0] + (b[0] - a[0]) * 0.56, a[1] + (b[1] - a[1]) * 0.56]; fd += seg(a, m1) + seg(m2, b); }
        else fd += seg(a, b);
      });
      s += `<path d="${fd}" stroke="${line}" stroke-opacity="${dead ? 0.35 : cracked ? 0.55 : 0.9}" stroke-width="1" fill="none" pointer-events="none"${fabric ? ` stroke-dasharray="6 5"` : ""}/>`;
      if (fd2) s += `<path d="${fd2}" stroke="${line}" stroke-opacity="${cracked ? 0.45 : 0.75}" stroke-width="1" fill="none" stroke-dasharray="0 5.5 6 0" pointer-events="none"/>`;
      if (cracked) [0.22, 0.47, 0.71].forEach((f, i) => {
        const c = fam.lo + (fam.hi - fam.lo) * f + 0.013 * i, L = clipLine(c, fam.d, fam.nrm); if (!L) return;
        const a = L[0], b = L[1], segs = [];
        for (let q = 0; q <= 8; q++) { const t = q / 8, w = (q % 2 ? 1 : -1) * 0.006; segs.push(pt(a[0] + (b[0] - a[0]) * t + fam.nrm[0] * w, a[1] + (b[1] - a[1]) * t + fam.nrm[1] * w, k)); }
        s += `<polyline points="${segs.join(" ")}" fill="none" stroke="var(--dv-red)" stroke-width="1.1" stroke-dasharray="7 3" pointer-events="none"/>`;
      });
      if (dead) {
        const segs = [];
        for (let q = 0; q <= 10; q++) { const c = fam.lo + (fam.hi - fam.lo) * q / 10, w = (q % 2 ? 0.035 : -0.035), L = clipLine(c, fam.d, fam.nrm); if (!L) continue;
          segs.push(pt(L[0][0] + (L[1][0] - L[0][0]) * (0.5 + w), L[0][1] + (L[1][1] - L[0][1]) * (0.5 + w), k)); }
        if (segs.length > 1) s += `<polyline points="${segs.join(" ")}" fill="none" stroke="var(--dv-red)" stroke-width="1.6" pointer-events="none"/>`;
      }
      if (isoLab.has(k)) {
        const [lx, ly] = proj(1, 1, k), st = statusText(stt);
        s += `<text x="${(lx + 14).toFixed(1)}" y="${(ly + 4).toFixed(1)}" fill="var(--dv-ink)" font-size="12" style="font-variant-numeric:tabular-nums">${k + 1}</text>`;
        s += `<text x="${(lx + 40).toFixed(1)}" y="${(ly + 4).toFixed(1)}" fill="${col || "var(--dv-ink)"}" font-size="12" font-weight="500">${fmtA0(p.angle)}</text>`;
        if (mm) s += `<text x="${(lx + 84).toFixed(1)}" y="${(ly + 4).toFixed(1)}" fill="var(--dv-ink-2)" font-size="11.5">${p.tag || "A"}${fabric ? " fabric" : ""}</text>`;
        if (st) s += `<text x="${(lx + (mm ? 134 : 84)).toFixed(1)}" y="${(ly + 4).toFixed(1)}" fill="${stt === "fiber" ? "var(--dv-red)" : "var(--dv-ink-2)"}" font-size="11.5">${st}</text>`;
      }
    }
    const ox = 24, oy = H - 34, ax = [ox + C30 * 36, oy + S30 * 36], ay = [ox + C30 * 36, oy - S30 * 36];
    s += `<g stroke="var(--dv-ink-2)" stroke-width="1" fill="none"><line x1="${ox}" y1="${oy}" x2="${ax[0]}" y2="${ax[1]}"/><line x1="${ox}" y1="${oy}" x2="${ay[0]}" y2="${ay[1]}"/></g>`;
    s += `<g fill="var(--dv-ink-2)"><path d="M${ax[0]},${ax[1]} l-8,-1 l3,-5 z"/><path d="M${ay[0]},${ay[1]} l-8,1 l3,5 z"/></g>`;
    s += `<text x="${ax[0] + 5}" y="${ax[1] + 10}" fill="var(--dv-ink-2)" font-size="12">x</text><text x="${ay[0] + 5}" y="${ay[1] - 3}" fill="var(--dv-ink-2)" font-size="12">y</text>`;
    s += `<text x="${ox + 48}" y="${oy + 4}" fill="var(--dv-ink-2)" font-size="11.5">Total ${fmt(lam.h * u.length[0], 4)} ${u.length[1]}.${lam.plies.some(q => LL.isFabric(q.mat)) ? " Dashed weave = fabric." : ""}</text>`;
    return s + `</svg>`;
  }
  function clipLine(c, d, nrm) {
    // line {p : n·p = c}, direction d, clipped to unit square. returns [p0, p1] or null
    const o = [nrm[0] * c, nrm[1] * c];
    let t0 = -Infinity, t1 = Infinity;
    for (let i = 0; i < 2; i++) {
      if (Math.abs(d[i]) < 1e-12) { if (o[i] < 0 || o[i] > 1) return null; continue; }
      let a = (0 - o[i]) / d[i], b = (1 - o[i]) / d[i]; if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    }
    if (t1 - t0 < 1e-6) return null;
    return [[o[0] + t0 * d[0], o[1] + t0 * d[1]], [o[0] + t1 * d[0], o[1] + t1 * d[1]]];
  }
  function fiberFamily(theta, spacing) {
    const r = theta * Math.PI / 180, d = [Math.cos(r), Math.sin(r)], nrm = [-Math.sin(r), Math.cos(r)];
    const proj = [[0, 0], [1, 0], [0, 1], [1, 1]].map(p => p[0] * nrm[0] + p[1] * nrm[1]);
    const lo = Math.min(...proj), hi = Math.max(...proj), out = [];
    for (let c = lo + spacing / 2; c < hi; c += spacing) { const L = clipLine(c, d, nrm); if (L) out.push({ c, L }); }
    return { lines: out, d, nrm, lo, hi };
  }
  function renderDvLegend(iso) {
    const sw = inner => `<svg width="24" height="12" viewBox="0 0 24 12" aria-hidden="true">${inner}</svg>`;
    const items = iso ? [
      [sw(`<path d="M1 6 L12 1 L23 6 L12 11 Z" fill="none" stroke="currentColor"/>`), "Intact ply"],
      [sw(`<path d="M1 6 L12 1 L23 6 L12 11 Z" fill="none" stroke="currentColor"/><path d="M6 4 L18 8" stroke="var(--dv-red)" stroke-dasharray="3 2"/>`), "Matrix cracked"],
      [sw(`<path d="M1 6 L12 1 L23 6 L12 11 Z" fill="var(--dv-red)" fill-opacity=".15" stroke="currentColor"/><path d="M11 2 L13 6 L11 10" stroke="var(--dv-red)" fill="none" stroke-width="1.5"/>`), "Fiber failed"],
      [sw(`<path d="M1 6 L12 1 L23 6 L12 11 Z" fill="none" stroke="var(--dv-hl)" stroke-width="2"/>`), "Plies in the selected event"]]
    : [
      [sw(`<rect x="0.5" y="2.5" width="23" height="7" fill="none" stroke="currentColor"/><path d="M0.5 6H23.5" stroke="currentColor" stroke-width=".8"/>`), "Hatch at the fiber angle; dots = 90°, cut end-on"],
      [sw(`<path d="M0 6H24" stroke="currentColor" stroke-dasharray="7 2 1.5 2"/>`), "Mid-plane"],
      [sw(`<rect x="0.5" y="2.5" width="23" height="7" fill="none" stroke="currentColor"/><polyline points="10,2.5 13,5 10,7.5 13,9.5" fill="none" stroke="var(--dv-red)" stroke-width="1.3"/>`), "Matrix cracked"],
      [sw(`<rect x="0.5" y="2.5" width="23" height="7" fill="var(--dv-red)" fill-opacity=".15" stroke="currentColor"/><polyline points="9,2.5 15,5 9,7.5 15,9.5" fill="none" stroke="var(--dv-red)" stroke-width="1.8"/>`), "Fiber failed"],
      [sw(`<rect x="1" y="2.5" width="22" height="7" fill="none" stroke="var(--dv-hl)" stroke-width="2"/>`), "Selected event"]];
    $("#state-legend").innerHTML = items.map(([g, t]) => `<span>${g}${esc(t)}</span>`).join("");
  }

  function loadString(R) {
    const u = U(), parts = [];
    state.N.forEach((v, i) => { if (v) parts.push(`${["Nx", "Ny", "Nxy"][i]} = ${fmt(v * R * u.force[0], 4)} ${u.force[1]}`); });
    state.M.forEach((v, i) => { if (v) parts.push(`${["Mx", "My", "Mxy"][i]} = ${fmt(v * R * u.moment[0], 4)} ${u.moment[1]}`); });
    return parts.length ? parts.join(", ") : "no mechanical load";
  }

  const deltaSVG = n => { const w = String(n).length > 2 ? 30 : 20, c = w / 2; return `<svg class="delta" width="${w}" height="16" viewBox="0 0 ${w} 16" aria-hidden="true"><path d="M${c} 1.2 L${w - 1.2} 14.6 H1.2 Z"/><text x="${c}" y="12.8" text-anchor="middle">${n}</text></svg>`; };
  function renderHero() {
    const pr = res.progressive, n = lam.plies.length;
    $("#readout").innerHTML = `R = ${fmtR(scrubR)}${Math.abs(scrubR - 1) < 5e-4 ? "<small>applied load</small>" : ""}`;
    $("#readout-load").textContent = loadString(scrubR) + (dT() ? `, ΔT = ${fmt(dT() * U().dtemp[0], 4)} ${U().dtemp[1]}` : "");
    let narrative = "", stateArr = new Array(n).fill("intact"), highlight = new Set();
    if (!pr) {
      narrative = "Enter a mechanical load (any N or M) to see first-ply failure and the progressive failure sequence. Properties, thermal expansion and residual stresses are already shown below.";
    } else {
      const sa = LL.stateAt(pr, scrubR, n);
      stateArr = sa.state;
      const done = pr.events.filter(e => e.R <= scrubR * (1 + 1e-9) + 1e-15);
      const shown = selectedEvent && done.includes(selectedEvent) ? selectedEvent : done[done.length - 1];
      if (shown) shown.plies.forEach(p => highlight.add(p));
      const cracked = stateArr.filter(s => s === "matrix").length, broken = stateArr.filter(s => s === "fiber").length;
      if (!done.length) {
        const first = pr.events[0];
        narrative = first ? `Every ply is intact. The first ply fails at <b>R = ${fmt(pr.fpf, 3)}</b>: ${esc(first.detail.toLowerCase())} in ${plyList(first.plies)} (${angleSet(first.plies.map(p => lam.plies[p - 1].angle))}).`
          : "No ply reaches the failure criterion along this load path.";
      } else if (pr.collapsed && scrubR >= pr.ultimate * (1 - 1e-9)) {
        narrative = `<b>Collapse at R = ${fmt(pr.ultimate, 3)}.</b> ${esc(pr.events[pr.events.length - 1].detail)} in ${plyList(pr.events[pr.events.length - 1].plies)} leaves no load path. ${cracked} cracked and ${broken} broken ${n === 1 ? "ply" : "plies"}.`;
      } else {
        const sameR = done.filter(e => Math.abs(e.R - shown.R) <= 1e-9 * shown.R + 1e-15);
        const casc = shown.trigger === "cascade";
        narrative = `Event ${shown.step} of ${pr.events.length}: ${esc(shown.detail.toLowerCase())} in ${plyList(shown.plies)} (${angleSet(shown.plies.map(p => lam.plies[p - 1].angle))})` +
          `<span class="tag${casc ? " cascade" : ""}">${casc ? "cascade at constant load" : shown.trigger === "residual stress" ? "from residual stress alone" : "load increase"}</span>. ` +
          `${sameR.length > 1 ? `${sameR.length} events happen together at this load. ` : ""}So far ${cracked} ${cracked === 1 ? "ply is" : "plies are"} cracked and ${broken} broken; Ex is ${Math.round(100 * shown.after.Ex / res.constants.Ex)}% of intact.`;
      }
    }
    $("#narrative").innerHTML = narrative;
    const mini = $("#mini-events");
    if (pr && pr.events.length) {
      const doneN = pr.events.filter(e => e.R <= scrubR * (1 + 1e-9) + 1e-15);
      const cur = selectedEvent && doneN.includes(selectedEvent) ? selectedEvent : doneN[doneN.length - 1];
      mini.innerHTML = pr.events.map(e => `<tr data-step="${e.step}" tabindex="0" class="${doneN.includes(e) ? "done" : ""}${e.trigger === "cascade" ? " cascade" : ""}${cur === e ? " current" : ""}" title="${esc(e.detail)}${e.trigger === "cascade" ? ": cascade at constant load" : ""}">` +
        `<td class="l">${deltaSVG(e.step)}</td><td>${fmtR(e.R)}</td><td class="d">${esc(e.detail.replace(/ \(τ₁₂-dominated\)/, ""))}, ${angleSet(e.plies.map(p => lam.plies[p - 1].angle))}</td></tr>`).join("");
      $("#revs-wrap").style.display = "";
      const curEl = $("tr.current", mini), wrap = $("#revs-wrap");
      if (curEl && wrap.scrollHeight > wrap.clientHeight) wrap.scrollTop = Math.max(0, curEl.offsetTop - wrap.clientHeight / 2);
    } else { mini.innerHTML = ""; $("#revs-wrap").style.display = "none"; }
    renderStack(stateArr, highlight);
    renderTitleBlock();
    const sc = $("#scrubber");
    sc.value = Math.round(1000 * scrubR / scrubMax);
    sc.setAttribute("aria-valuetext", `R ${fmt(scrubR, 3)}`);
    $("#play").disabled = !pr;
    updateScrubCursor();
  }
  const FACE_MARK = (document.getElementById("tpl-face") || { innerHTML: "" }).innerHTML.trim();
  function renderTitleBlock() {
    const u = U(), mats = [...usedMaterials()].map(([t, m]) => (multiMat() ? t + " " : "") + (m.key || m.name)).join("; ");
    const short = LL.compactNotation(lam.plies.map(p => [p.angle, p.tag])), today = new Date().toISOString().slice(0, 10);
    const cell = (k, v, cls = "") => `<div class="tb-cell ${cls}"><span class="k">${k}</span><span class="v" title="${esc(String(v).replace(/<[^>]+>/g, ""))}">${v}</span></div>`;
    $("#title-block").innerHTML =
      cell("Program", `<span class="tb-mark">${FACE_MARK}</span>Crago’s CLA`, "w2 name") + cell("Laminate", esc(short), "w2") +
      cell(multiMat() ? "Materials" : "Material", esc(mats), "w4") +
      cell("Criterion", esc(LL.CRITERION_NAMES[state.criterion])) + cell("ΔT", dT() ? `${fmt(dT() * u.dtemp[0], 4)} ${u.dtemp[1]}` : "0") +
      cell("Plies", String(lam.plies.length)) + cell("Thickness", `${fmt(lam.h * u.length[0], 4)} ${u.length[1]}`) +
      cell("Load factor", `R = ${fmtR(scrubR)}`, "last") + cell("Units", state.units === "US" ? "US (lbf, in)" : "SI (N, mm)", "last") +
      cell("Date", today, "last") + cell("Version", VERSION.replace("Crago's CLA ", ""), "last");
  }
  // the load-factor slider drawn as a drafting scale: ticks, event deltas (filled once passed), applied and
  // ultimate marks, a filled bar up to the current load and a cursor with its value
  const scalePos = f => `calc(5.5px + ${f.toFixed(5)} * (100% - 11px))`;
  const rulerDelta = lab => { const w = String(lab).length > 2 ? 44 : 24; return `<svg width="${w}" height="21" viewBox="0 0 ${w} 21" aria-hidden="true"><path d="M${w / 2} 1.2 L${w - 1.2} 19.6 H1.2 Z"/><text x="${w / 2}" y="17" text-anchor="middle">${lab}</text></svg>`; };
  function renderScrubTicks() {
    const box = $("#scrub-ticks"), pr = res.progressive, pos = R => scalePos(R / scrubMax);
    const tk = ticks(0, scrubMax, 6), minor = tk.step / 2;
    let h = `<span class="ru-base"></span><span class="ru-fill" id="ru-fill"></span>`;
    for (let v = 0; v <= scrubMax + 1e-9; v += minor) { const major = Math.abs(v / tk.step - Math.round(v / tk.step)) < 1e-6;
      h += `<span class="ru-tick${major ? " major" : ""}" style="left:${pos(v)}"></span>`;
      if (major) h += `<span class="ru-num" style="left:${pos(v)}">${axisFmt(v, tk.step)}</span>`; }
    if (pr) {
      const groups = [];
      pr.events.forEach(e => { const g = groups[groups.length - 1];
        if (g && (e.R - g.R0) / scrubMax < 0.04) { g.last = e; g.casc = g.casc || e.trigger === "cascade"; g.tip.push(`${e.step}: ${e.detail} at R = ${fmt(e.R, 4)}`); }
        else groups.push({ R0: e.R, first: e, last: e, casc: e.trigger === "cascade", tip: [`${e.step}: ${e.detail} at R = ${fmt(e.R, 4)}`] }); });
      groups.forEach(g => {
        const lab = g.first === g.last ? String(g.first.step) : `${g.first.step}–${g.last.step}`;
        h += `<span class="ru-ev${g.casc ? " cascade" : ""}" data-r="${g.R0}" style="left:${pos(g.R0)}" title="Event ${esc(g.tip.join("; event "))}">${rulerDelta(lab)}</span>`;
      });
    }
    if (1 <= scrubMax) h += `<span class="ru-mark" style="left:${pos(1)}"></span><span class="ru-lab" style="left:${pos(1)}">applied</span>`;
    if (pr && isFinite(pr.ultimate) && pr.ultimate <= scrubMax) {
      const close = Math.abs(pr.ultimate - 1) / scrubMax < 0.14;
      h += `<span class="ru-mark ult" style="left:${pos(pr.ultimate)}"></span><span class="ru-lab ult" style="left:${pos(pr.ultimate)}${close ? ";transform:translateX(0)" : ""}">ultimate</span>`;
    }
    h += `<span class="ru-cursor" id="ru-cursor"></span><span class="ru-flag" id="ru-flag"></span>`;
    box.innerHTML = h;
    updateScrubCursor();
  }
  function updateScrubCursor() {
    const cur = $("#ru-cursor"); if (!cur) return;
    const f = Math.max(0, Math.min(1, scrubR / scrubMax)), flag = $("#ru-flag");
    cur.style.left = scalePos(f); flag.style.left = scalePos(f);
    $("#ru-fill").style.width = `calc(${f.toFixed(5)} * (100% - 11px))`;
    flag.textContent = `R ${fmtR(scrubR)}`;
    flag.style.transform = f < 0.07 ? "translateX(-6px)" : f > 0.93 ? "translateX(calc(-100% + 6px))" : "translateX(-50%)";
    $$("#scrub-ticks .ru-ev").forEach(el => el.classList.toggle("passed", +el.dataset.r <= scrubR * (1 + 1e-9) + 1e-15));
  }

  // ------------------------------------------------------------------ key figures
  function renderFigures() {
    const u = U(), c = res.constants, t = res.thermal, pr = res.progressive;
    const mod = v => fmt(v * u.modulus[0], 3), cte = v => fmt(v * u.cte[0], 3);
    const aw = LL.arealWeight(lam);
    let fpf = `<div class="kf emph"><div class="kf-label">First-ply failure</div><div class="kf-value">—</div><div class="kf-sub">Add a mechanical load</div></div>`;
    let ult = `<div class="kf emph"><div class="kf-label">Ultimate (last-ply) failure</div><div class="kf-value">—</div><div class="kf-sub">&nbsp;</div></div>`;
    if (pr && pr.events.length) {
      const e = pr.events[0], ms = pr.fpf - 1;
      fpf = `<div class="kf emph"><div class="kf-label">First-ply failure</div><div class="kf-value">R = ${fmt(pr.fpf, 3)}<small class="${ms < 0 ? "ms-neg" : "ms-pos"}">MS ${fmt(ms, 2)}</small></div><div class="kf-sub" title="${esc(e.detail)}">${esc(e.detail)}, ${plyList(e.plies)} (${angleSet(e.plies.map(p => lam.plies[p - 1].angle))})</div></div>`;
      const msu = pr.ultimate - 1, nc = pr.events.filter(x => x.trigger === "cascade").length;
      ult = `<div class="kf emph"><div class="kf-label">Ultimate (last-ply) failure</div><div class="kf-value">R = ${fmt(pr.ultimate, 3)}<small class="${msu < 0 ? "ms-neg" : "ms-pos"}">MS ${fmt(msu, 2)}</small></div><div class="kf-sub">${pr.events.length} failure events, ${nc} in cascade</div></div>`;
    }
    $("#figures").innerHTML =
      `<div class="kf"><div class="kf-label">In-plane Ex / Ey</div><div class="kf-value">${mod(c.Ex)} / ${mod(c.Ey)}<small>${u.modulus[1]}</small></div><div class="kf-sub">Flexural ${mod(c.Exf)} / ${mod(c.Eyf)}</div></div>` +
      `<div class="kf"><div class="kf-label">Gxy, νxy</div><div class="kf-value">${mod(c.Gxy)}<small>${u.modulus[1]}</small>, ${fmt(c.nuxy, 3)}</div><div class="kf-sub">νyx ${fmt(c.nuyx, 3)}</div></div>` +
      `<div class="kf"><div class="kf-label">CTE αx / αy</div><div class="kf-value">${cte(t.alpha_x)} / ${cte(t.alpha_y)}</div><div class="kf-sub">${u.cte[1]}${Math.abs(t.alpha_xy) > 1e-12 ? `, αxy ${cte(t.alpha_xy)}` : ""}</div></div>` +
      `<div class="kf"><div class="kf-label">Thickness</div><div class="kf-value">${fmt(lam.h * u.length[0], 4)}<small>${u.length[1]}</small></div><div class="kf-sub">${aw ? fmt(aw, 4) + " g/m²" : "density not set"}</div></div>` + fpf + ult;
  }

  // ------------------------------------------------------------------ chart kit
  function niceStep(span, n) { const raw = span / n, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p; return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p; }
  function ticks(lo, hi, n = 5) {
    if (!(hi > lo)) { const d = Math.abs(lo) || 1; lo -= d * 0.5; hi += d * 0.5; }
    const st = niceStep(hi - lo, n), a = Math.floor(lo / st) * st, b = Math.ceil(hi / st) * st, out = [];
    for (let v = a; v <= b + st * 1e-6; v += st) out.push(Math.abs(v) < st * 1e-9 ? 0 : v);
    return { lo: a, hi: b, ticks: out, step: st };
  }
  const sc = (d0, d1, r0, r1) => v => r0 + (v - d0) / (d1 - d0 || 1) * (r1 - r0);
  function axisFmt(v, step) { const d = Math.max(0, -Math.floor(Math.log10(step) + 1e-9)); return (Math.abs(v) >= 1e5 ? v.toExponential(1) : v.toFixed(Math.min(d, 6))).replace(/^-/, "−"); }

  // generic XY chart: series = [{name, color, dash, pts:[[x,y]...], markers?}], points for hover: [{x,y,html}]
  function xyChart(opt) {
    const W = opt.w || 640, H = opt.h || 340, m = Object.assign({ l: 62, r: 18, t: 28, b: 44 }, opt.m || {});
    const allx = [], ally = [];
    opt.series.forEach(s => s.pts.forEach(p => { if (isFinite(p[0]) && isFinite(p[1])) { allx.push(p[0]); ally.push(p[1]); } }));
    (opt.extraX || []).forEach(v => allx.push(v)); (opt.extraY || []).forEach(v => ally.push(v));
    let xlo = opt.xmin ?? Math.min(...allx), xhi = opt.xmax ?? Math.max(...allx), ylo = opt.ymin ?? Math.min(...ally), yhi = opt.ymax ?? Math.max(...ally);
    if (opt.equal) {
      const cx = (xlo + xhi) / 2, cy = (ylo + yhi) / 2, pw = W - m.l - m.r, ph = H - m.t - m.b;
      const span = Math.max((xhi - xlo) / pw, (yhi - ylo) / ph) * 1.08;
      xlo = cx - span * pw / 2; xhi = cx + span * pw / 2; ylo = cy - span * ph / 2; yhi = cy + span * ph / 2;
    }
    const tx = ticks(xlo, xhi, opt.xticks || Math.max(3, Math.min(7, Math.floor((W - m.l - m.r) / 75)))), ty = ticks(ylo, yhi, opt.yticks || 5);
    if (opt.equal) { tx.lo = xlo; tx.hi = xhi; ty.lo = ylo; ty.hi = yhi; tx.ticks = tx.ticks.filter(v => v >= xlo && v <= xhi); ty.ticks = ty.ticks.filter(v => v >= ylo && v <= yhi); }
    const X = sc(tx.lo, tx.hi, m.l, W - m.r), Y = opt.flipY ? sc(ty.lo, ty.hi, m.t, H - m.b) : sc(ty.lo, ty.hi, H - m.b, m.t);
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opt.title || "chart")}">`;
    if (opt.title) s += `<text class="title" x="${m.l}" y="16">${esc(opt.title)}</text>`;
    s += `<g class="grid">` + ty.ticks.map(v => `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}"/>`).join("") +
         tx.ticks.map(v => `<line y1="${m.t}" y2="${H - m.b}" x1="${X(v)}" x2="${X(v)}"/>`).join("") + `</g>`;
    const inY = v => v >= Math.min(ty.lo, ty.hi) && v <= Math.max(ty.lo, ty.hi), inX = v => v >= tx.lo && v <= tx.hi;
    if (opt.hlines) opt.hlines.filter(h => inY(h.y)).forEach(h => { s += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(h.y)}" y2="${Y(h.y)}" stroke="${h.color || "var(--plot-ref)"}" stroke-dasharray="${h.dash || "4 3"}"/>`; if (h.label) s += `<text x="${W - m.r - 2}" y="${Y(h.y) - 4}" text-anchor="end">${esc(h.label)}</text>`; });
    if (opt.vlines) opt.vlines.filter(h => inX(h.x)).forEach(h => { s += `<line y1="${m.t}" y2="${H - m.b}" x1="${X(h.x)}" x2="${X(h.x)}" stroke="${h.color || "var(--plot-ref)"}" stroke-dasharray="${h.dash || "4 3"}"/>`; if (h.label) s += `<text x="${X(h.x) + 4}" y="${m.t + 10}">${esc(h.label)}</text>`; });
    if (ty.lo < 0 && ty.hi > 0) s += `<line class="zero" x1="${m.l}" x2="${W - m.r}" y1="${Y(0)}" y2="${Y(0)}"/>`;
    if (tx.lo < 0 && tx.hi > 0) s += `<line class="zero" y1="${m.t}" y2="${H - m.b}" x1="${X(0)}" x2="${X(0)}"/>`;
    s += `<g class="axis"><line x1="${m.l}" x2="${W - m.r}" y1="${H - m.b}" y2="${H - m.b}"/><line x1="${m.l}" x2="${m.l}" y1="${m.t}" y2="${H - m.b}"/></g>`;
    s += tx.ticks.map(v => `<text x="${X(v)}" y="${H - m.b + 16}" text-anchor="middle">${axisFmt(v, tx.step)}</text>`).join("");
    s += ty.ticks.map(v => `<text x="${m.l - 7}" y="${Y(v) + 4}" text-anchor="end">${axisFmt(v, ty.step)}</text>`).join("");
    if (opt.xlabel) s += `<text x="${(m.l + W - m.r) / 2}" y="${H - 6}" text-anchor="middle">${esc(opt.xlabel)}</text>`;
    if (opt.ylabel) s += `<text transform="translate(14 ${(m.t + H - m.b) / 2}) rotate(-90)" text-anchor="middle">${esc(opt.ylabel)}</text>`;
    if (opt.bands) opt.bands.forEach(b => { s += `<rect x="${m.l}" width="${W - m.r - m.l}" y="${Math.min(Y(b.y0), Y(b.y1))}" height="${Math.abs(Y(b.y1) - Y(b.y0))}" fill="${b.fill}" opacity="${b.opacity || 0.5}"/>`; });
    opt.series.forEach((se, si) => {
      const dash = se.dash || (settings.palette === "mono" ? DASHES[si % DASHES.length] : "");
      const segs = []; let cur = [];
      se.pts.forEach(p => { if (isFinite(p[0]) && isFinite(p[1])) cur.push(`${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`); else if (cur.length) { segs.push(cur); cur = []; } });
      if (cur.length) segs.push(cur);
      segs.forEach(g => { if (g.length > 1) s += `<polyline points="${g.join(" ")}" fill="none" stroke="${se.color}" style="stroke-width:${se.width || "var(--plot-w)"}" ${dash ? `stroke-dasharray="${dash}"` : ""} stroke-linejoin="round" stroke-linecap="round"/>`; });
      (se.markers || []).forEach(mk => {
        const x = X(mk.x), y = Y(mk.y);
        if (mk.shape === "diamond") s += `<rect x="${x - 4.5}" y="${y - 4.5}" width="9" height="9" transform="rotate(45 ${x} ${y})" fill="${mk.color}" stroke="var(--sheet)" stroke-width="1.5"/>`;
        else s += `<circle cx="${x}" cy="${y}" r="${mk.r || 4.5}" fill="${mk.color}" stroke="var(--sheet)" stroke-width="1.5"/>`;
        if (mk.label) s += `<text x="${x + 7}" y="${y + 14}" fill="${INK}" style="fill:${INK}">${esc(mk.label)}</text>`;
      });
      if (se.label && se.pts.length) { const lp = se.labelAt || se.pts[se.pts.length - 1]; if (isFinite(lp[0]) && isFinite(lp[1])) s += `<text x="${X(lp[0]) + 6}" y="${Y(lp[1]) - 6}" style="fill:${se.color};font-weight:500">${esc(se.label)}</text>`; }
    });
    if (opt.cursor) { const c = opt.cursor; s += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(c.y)}" y2="${Y(c.y)}" stroke="${INK}" stroke-width="1" stroke-dasharray="2 3"/>`; if (isFinite(c.x)) s += `<circle cx="${X(c.x)}" cy="${Y(c.y)}" r="6" fill="none" stroke="${INK}" stroke-width="1.5"/>`; }
    s += `<circle class="hl" r="5.5" fill="none" stroke="${INK}" stroke-width="2" style="display:none"/>`;
    s += `</svg>`;
    const hover = (opt.hover || []).map(h => ({ x: X(h.x), y: Y(h.y), html: h.html, onClick: h.onClick }));
    return { svg: s, hover, W, H, X, Y, mode: opt.hoverMode || "nearest" };
  }
  function mount(container, chart) {
    container.classList.add("chart");
    container.innerHTML = chart.svg + `<div class="tooltip"></div>`;
    const svg = $("svg", container), tip = $(".tooltip", container), hl = $(".hl", svg);
    if (!chart.hover.length) return;
    let active = null;
    svg.addEventListener("mousemove", e => {
      const r = svg.getBoundingClientRect(), k = chart.W / r.width;
      const mx = (e.clientX - r.left) * k, my = (e.clientY - r.top) * k;
      let best = null, bd = Infinity;
      chart.hover.forEach(h => { const d = chart.mode === "y" ? Math.abs(h.y - my) : Math.hypot(h.x - mx, h.y - my); if (d < bd) { bd = d; best = h; } });
      if (!best || (chart.mode !== "y" && bd > 40)) { tip.style.display = "none"; hl.style.display = "none"; active = null; svg.style.cursor = ""; return; }
      active = best;
      hl.setAttribute("cx", best.x); hl.setAttribute("cy", best.y); hl.style.display = "";
      tip.innerHTML = best.html; tip.style.display = "block";
      const cr = container.getBoundingClientRect();
      let left = best.x / k + (r.left - cr.left);
      tip.style.left = left + "px"; tip.style.top = (best.y / k + (r.top - cr.top)) + "px";
      tip.style.transform = left > cr.width * 0.62 ? "translate(calc(-100% - 12px), -50%)" : "translate(12px, -50%)";
      svg.style.cursor = best.onClick ? "pointer" : "";
    });
    svg.addEventListener("mouseleave", () => { tip.style.display = "none"; hl.style.display = "none"; active = null; });
    svg.addEventListener("click", () => { if (active && active.onClick) active.onClick(); });
  }
  const widthOf = (el, pad = 0, fb = 600) => { const w = el ? el.getBoundingClientRect().width - pad : 0; return w > 80 ? Math.round(w) : fb; };
  const legend = items => `<div class="chart-legend">${items.map(i => `<span><i class="${i.kind || ""}" style="${i.kind === "dot" || i.kind === "dia" ? `background:${i.color}` : `border-color:${i.color}`}"></i>${esc(i.name)}</span>`).join("")}</div>`;

  // ------------------------------------------------------------------ tabs
  function renderTab(tab, force) {
    activeTab = tab;
    $$(".tab").forEach(b => b.setAttribute("aria-selected", String(b.dataset.tab === tab)));
    $$(".panel").forEach(p => (p.hidden = p.id !== "panel-" + tab));
    const fn = { sequence: tabSequence, stresses: tabStresses, properties: tabProperties, criteria: tabCriteria,
                 envelope: tabEnvelope, interlaminar: tabInterlaminar, design: tabDesign, tools: tabTools }[tab];
    if (tab === "tools") { tabTools($("#panel-tools"), force); return; }
    if (res) fn($("#panel-" + tab), force);
  }

  // ---- failure sequence
  function tabSequence(el) {
    const pr = res.progressive, u = U();
    if (!pr) { el.innerHTML = `<div class="empty">Add a mechanical load in the sidebar to run the progressive failure analysis.</div>`; return; }
    const ci = pr.component, isStrain = ci < 3, loadVal = state.N.concat(state.M)[ci];
    const lf = ci < 3 ? u.force : u.moment;
    const xs = pr.curveE.map(v => (isStrain ? v * 1e6 : v * u.curv[0])), ys = pr.curveL.map(v => v * loadVal * lf[0]);
    const cut = pr.collapsed && xs.length > 2 ? xs.length - 1 : xs.length;
    const pts = xs.slice(0, cut).map((x, i) => [x, ys[i]]);
    const markers = [], hover = [];
    pr.events.forEach(e => {
      const i = Math.min(e.curveIndex, cut - 1), casc = e.trigger === "cascade";
      markers.push({ x: xs[i], y: ys[i], color: casc ? RED : S1, shape: casc ? "diamond" : "circle" });
      hover.push({ x: xs[i], y: ys[i], html: `<b>Event ${e.step}</b>: ${esc(e.detail)}<br>${plyList(e.plies)} (${angleSet(e.plies.map(p => lam.plies[p - 1].angle))})<br><span class="muted">R = ${fmt(e.R, 4)}, ${e.trigger}</span>`, onClick: () => selectEvent(e) });
    });
    // label groups
    const groups = [];
    pr.events.forEach(e => { const i = Math.min(e.curveIndex, cut - 1); const g = groups[groups.length - 1];
      if (g && Math.abs(ys[i] - g.y) < 1e-9 * Math.abs(g.y || 1) + 1e-12 && Math.abs(xs[i] - g.x) < 0.04 * ((Math.max(...xs.slice(0, cut)) - Math.min(...xs.slice(0, cut))) || 1)) g.steps.push(e.step);
      else groups.push({ x: xs[i], y: ys[i], steps: [e.step] }); });
    groups.forEach(g => markers.push({ x: g.x, y: g.y, color: "transparent", r: 0, label: g.steps.length === 1 ? String(g.steps[0]) : `${g.steps[0]}–${g.steps[g.steps.length - 1]}` }));
    // cursor at scrubber
    let curX = NaN; const curY = scrubR * loadVal * lf[0];
    for (let i = 0; i < pts.length - 1; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
      if ((curY - y0) * (curY - y1) <= 0 && y1 !== y0) { curX = x0 + (x1 - x0) * (curY - y0) / (y1 - y0); break; } }
    const sym = { Nx: "εx⁰", Ny: "εy⁰", Nxy: "γxy⁰", Mx: "κx", My: "κy", Mxy: "κxy" }[pr.componentName];
    const mkChart = w => xyChart({ title: "Load vs. strain as plies fail", series: [{ name: "response", color: S1, pts, markers }], w,
      xlabel: isStrain ? `mid-plane strain ${sym} [µε]` : `curvature ${sym} [${u.curv[1]}]`, ylabel: `${pr.componentName} [${lf[1]}]`,
      hlines: [{ y: loadVal * lf[0], label: "applied", color: "var(--accent)" }], extraY: [0, loadVal * lf[0] * 1.05], hover, cursor: { x: curX, y: curY }, h: 340 });
    const nc = pr.events.filter(e => e.trigger === "cascade").length;
    el.innerHTML = `<p class="lede">When a ply fails, its stiffness is knocked down (matrix modes lose E₂, G₁₂ and ν₁₂; fiber modes lose all of them). Then the laminate is re-solved, residual stresses are recomputed, and every surviving ply is re-checked <b>at the same load</b>. A ply that now fails without any load increase is a <b>cascade</b>. This sequence has ${pr.events.length} events, ${nc} of them cascades.</p>
      <div class="grid2"><div class="sheet"><div id="seq-chart"></div>${legend([{ name: "Laminate response", color: S1 }, { name: "Failure after a load increase", color: S1, kind: "dot" }, { name: "Cascade at constant load", color: RED, kind: "dia" }, { name: "Scrubber position", color: INK, kind: "dash" }])}</div>
      <div><h3>Events</h3><div class="events" id="events"></div><div class="endstate"><b>End state:</b> ${esc(pr.reason)}</div></div></div>`;
    mount($("#seq-chart", el), mkChart(widthOf($("#seq-chart", el))));
    const evEl = $("#events", el);
    evEl.innerHTML = pr.events.map((e, i) => eventRow(e, i)).join("");
    $$(".event > button", evEl).forEach((b, i) => b.addEventListener("click", () => {
      const row = b.parentElement, open = !row.classList.contains("open");
      row.classList.toggle("open", open); b.setAttribute("aria-expanded", String(open));
      if (open) selectEvent(pr.events[i], true);
    }));
    markCurrentEvent();
  }
  function eventRow(e) {
    const u = U(), casc = e.trigger === "cascade", angs = angleSet(e.plies.map(p => lam.plies[p - 1].angle));
    const pct = k => (e.before[k] ? `${Math.round(100 * e.after[k] / e.before[k])}%` : "—");
    const red = [];
    const groups = new Map();
    e.redistribution.forEach(c => {
      if (!isFinite(c.R_before) && !isFinite(c.R_after)) return;
      const will = c.R_after <= e.R * (1 + 1e-9);
      const ds = [["Δσ₁", c.dsig[0]], ["Δσ₂", c.dsig[1]], ["Δ|τ₁₂|", c.dsig[2]]].filter(x => Math.abs(x[1] * u.stress[0]) > 1e-3).map(x => `${x[0]} ${x[1] >= 0 ? "+" : ""}${fmt(x[1] * u.stress[0], 3)}`).join(", ");
      const key = `R ${fmt(c.R_before, 3)} → ${fmt(c.R_after, 3)}${will ? " <b>(fails next, at this load)</b>" : ""}${ds ? `; ${ds} ${u.stress[1]}` : ""}`;
      if (!groups.has(key)) groups.set(key, []); groups.get(key).push(c);
    });
    groups.forEach((cs, key) => red.push(`<li>${plyList(cs.map(c => c.ply))} (${angleSet(cs.map(c => c.angle))}): ${key}</li>`));
    const ifs = e.interfaces.map(f => `plies ${f.upper}/${f.lower} (${fmtA0(lam.plies[f.upper - 1].angle)}/${fmtA0(lam.plies[f.lower - 1].angle)}, Δθ = ${LL.fmtAngle(f.jump)}°)`);
    return `<div class="event${casc ? " cascade" : ""}" data-step="${e.step}">
      <button aria-expanded="false"><span class="step">${e.step}</span>
        <span class="ev-r">R ${fmt(e.R, 4)}<small>${esc(loadString(e.R).split(",")[0])}</small></span>
        <span class="ev-title"><b>${esc(e.detail)}</b><span>${plyList(e.plies)} (${angs}), at ply ${e.location}; Ex now ${pct("Ex")} of previous</span></span>
        <span class="badge${casc ? " cascade" : e.trigger === "residual stress" ? " residual" : ""}">${casc ? "Cascade" : e.trigger === "residual stress" ? "Residual stress" : "Load increase"}</span>
        <svg class="caret" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M3 1 L7 5 L3 9" stroke="currentColor" fill="none" stroke-width="1.5"/></svg></button>
      <div class="ev-body"><dl>
        <dt>What physically happens</dt><dd>${esc(e.effect)}</dd>
        <dt>Load redistribution</dt><dd>${red.length ? `<ul>${red.join("")}</ul>` : "No surviving ply picks up significant load."}</dd>
        ${e.coupling.length ? `<dt>New coupling</dt><dd>${e.coupling.map(esc).join(" ")}</dd>` : ""}
        ${ifs.length ? `<dt>Delamination-prone interfaces</dt><dd>${ifs.join("; ")}. Matrix-crack tips that meet a large angle change are likely delamination starters (heuristic; CLT does not compute interlaminar stress).</dd>` : ""}
        <dt>Laminate after this event</dt><dd>Ex ${pct("Ex")}, Ey ${pct("Ey")}, Gxy ${pct("Gxy")} of the previous state; αx ${fmt(e.cte.alpha_x * u.cte[0], 3)}, αy ${fmt(e.cte.alpha_y * u.cte[0], 3)} ${u.cte[1]}</dd>
      </dl></div></div>`;
  }
  function selectEvent(e, fromList) {
    selectedEvent = e; scrubR = e.R; renderHero(); updateSequenceCursor();
    if (!fromList) { const row = $(`.event[data-step="${e.step}"]`); if (row && !row.classList.contains("open")) { row.classList.add("open"); row.scrollIntoView({ block: "nearest", behavior: "smooth" }); } }
    markCurrentEvent();
  }
  function markCurrentEvent() {
    const pr = res && res.progressive; if (!pr) return;
    const done = pr.events.filter(e => e.R <= scrubR * (1 + 1e-9) + 1e-15);
    const cur = selectedEvent && done.includes(selectedEvent) ? selectedEvent : done[done.length - 1];
    $$(".event").forEach(r => r.classList.toggle("current", !!cur && +r.dataset.step === cur.step));
  }
  function updateSequenceCursor() { if (activeTab === "sequence") { const open = $$(".event.open").map(r => r.dataset.step); tabSequence($("#panel-sequence")); open.forEach(s => { const r = $(`.event[data-step="${s}"]`); if (r) r.classList.add("open"); }); } else if (activeTab === "stresses" && state.stressLoad === "scrub") tabStresses($("#panel-stresses")); }

  // ---- ply stresses
  function damagedLaminateAt(R) {
    const pr = res.progressive; if (!pr) return lam;
    const sa = LL.stateAt(pr, R, lam.plies.length).state, f = state.degradation;
    return LL.laminate(lam.plies.map((p, k) => sa[k] === "intact" ? p : LL.makePly(p.angle, LL.degraded(p.mat, true, sa[k] === "fiber", f), p.t)), lam.notation);
  }
  function tabStresses(el) {
    const u = U(), axes = state.stressAxes, atScrub = state.stressLoad === "scrub" && res.progressive;
    const L = atScrub ? damagedLaminateAt(scrubR) : lam, R = atScrub ? scrubR : 1;
    const resp = LL.solve(L, state.N.map(v => v * R), state.M.map(v => v * R), dT(), state.dC);
    const resid = LL.solve(L, [0, 0, 0], [0, 0, 0], dT(), state.dC);
    const sa = atScrub ? LL.stateAt(res.progressive, scrubR, lam.plies.length).state : null;
    const key = axes === "12" ? "stress_12" : "stress_xy";
    const names = axes === "12" ? ["σ₁ (fiber direction)", "σ₂ (transverse)", "τ₁₂ (in-plane shear)"] : ["σx", "σy", "τxy"];
    const hasRes = dT() !== 0 || state.dC !== 0;
    el.innerHTML = `<div class="toolbar">
        <div class="seg" id="ax-seg"><button data-v="12" aria-pressed="${axes === "12"}">Material axes (1-2)</button><button data-v="xy" aria-pressed="${axes === "xy"}">Laminate axes (x-y)</button></div>
        <div class="seg" id="ld-seg"><button data-v="applied" aria-pressed="${!atScrub}">Applied load, intact</button><button data-v="scrub" aria-pressed="${!!atScrub}" ${res.progressive ? "" : "disabled"}>Scrubber load, with damage</button></div>
      </div>
      <p class="lede">${atScrub ? `Stresses at R = ${fmt(scrubR, 3)} in the damaged laminate: failed plies are discounted, so you can see where their load went.` : "Stresses at the applied load in the undamaged laminate (the classical CLT answer)."}${hasRes ? " Dashed lines show the hygrothermal residual stress alone." : ""} Stresses in ${u.stress[1]}.</p>
      <div class="grid3" id="prof"></div>
      ${legend([{ name: hasRes ? "Applied + residual" : "Applied", color: S1 }].concat(hasRes ? [{ name: "Residual only", color: S2, kind: "dash" }] : []))}
      <h3>Ply-by-ply ${atScrub ? `at R = ${fmt(scrubR, 3)} (damaged, scrubber load)` : res.hasMech ? `at the critical point (${LL.CRITERION_NAMES[state.criterion]})` : `under hygrothermal residual load (${LL.CRITERION_NAMES[state.criterion]})`}</h3><div class="tbl-wrap" id="ply-table"></div>`;
    const prof = $("#prof", el);
    for (let c = 0; c < 3; c++) {
      const series = [], hover = [];
      const mk = (r, color, dash, name) => { const pts = []; r.plies.forEach(p => { pts.push([p[key][0][c] * u.stress[0], p.z[0] * u.length[0]]); pts.push([p[key][2][c] * u.stress[0], p.z[2] * u.length[0]]); }); series.push({ name, color, dash, pts }); };
      mk(resp, S1, null, "applied");
      if (hasRes) mk(resid, S2, "5 4", "residual");
      resp.plies.forEach((p, k) => [0, 1, 2].forEach(q => hover.push({ x: p[key][q][c] * u.stress[0], y: p.z[q] * u.length[0],
        html: `<b>Ply ${k + 1}</b> ${fmtA0(p.angle)}, ${["top", "mid", "bottom"][q]}${sa && sa[k] !== "intact" ? ` (${sa[k] === "fiber" ? "fiber failed" : "cracked"})` : ""}<br>${names[c].split(" ")[0]} = ${fmt(p[key][q][c] * u.stress[0], 4)} ${u.stress[1]}${hasRes ? `<br><span class="muted">residual ${fmt(resid.plies[k][key][q][c] * u.stress[0], 4)}</span>` : ""}` })));
      const zl = L.z.map(z => z * u.length[0]);
      const box = document.createElement("div"); box.className = "sheet"; prof.appendChild(box);
      mount(box, xyChart({ title: names[c], series, flipY: true, ymin: zl[0], ymax: zl[zl.length - 1], xlabel: `[${u.stress[1]}]`, ylabel: `z [${u.length[1]}]`,
        hover, hoverMode: "y", w: widthOf(box, 32, 330), h: 360, m: { l: 56, r: 12, t: 26, b: 40 }, extraX: [0],
        bands: lam.plies.map((p, k) => sa && sa[k] !== "intact" ? { y0: zl[k], y1: zl[k + 1], fill: sa[k] === "fiber" ? "var(--critical-wash)" : "var(--field-off)", opacity: 0.9 } : null).filter(Boolean) }));
    }
    $$("#ax-seg button", el).forEach(b => b.addEventListener("click", () => { state.stressAxes = b.dataset.v; tabStresses(el); }));
    $$("#ld-seg button", el).forEach(b => b.addEventListener("click", () => { state.stressLoad = b.dataset.v; tabStresses(el); }));
    const ps = res.plyStrengths, loc = { top: 0, mid: 1, bottom: 2 }, mmT = multiMat();
    const DAM_MATRIX = new Set(["MT", "MC", "S"]), DAM_ALL = new Set(["FT", "FC", "MT", "MC", "S"]), NO_DIS = new Set();
    let rows;
    if (atScrub) {
      rows = resp.plies.map((p, k) => {
        const m = lam.plies[k].mat, dis = sa[k] === "fiber" ? DAM_ALL : sa[k] === "matrix" ? DAM_MATRIX : NO_DIS;
        let bestJ = 0, bestFi = -1;
        [0, 1, 2].forEach(q => {
          const fi = LL.failureIndex(state.criterion, p.stress_12[q], p.strain_12[q], m, dis, state.f12, 0);
          if (fi > bestFi) { bestFi = fi; bestJ = q; }
        });
        const s = p.stress_12[bestJ], sx = p.stress_xy[bestJ], e = p.strain_12[bestJ];
        const stTxt = sa[k] === "fiber" ? "Fiber failed" : sa[k] === "matrix" ? "Matrix cracked" : bestFi >= 1 ? plyModeLabel(k, LL.governingMode(state.criterion, s, e, m, dis, state.f12, 0)) : "Intact";
        return `<tr class="${sa[k] !== "intact" || bestFi >= 1 ? "crit" : ""}"><td class="l">${plyGlyph(lam.plies[k])}${k + 1}</td><td>${fmtA0(p.angle)}</td>${mmT ? `<td class="l">${lam.plies[k].tag}</td>` : ""}<td class="l">${["top", "mid", "bottom"][bestJ]}</td>
          <td>${fmt(sx[0] * u.stress[0])}</td><td>${fmt(sx[1] * u.stress[0])}</td><td>${fmt(sx[2] * u.stress[0])}</td>
          <td>${fmt(s[0] * u.stress[0])}</td><td>${fmt(s[1] * u.stress[0])}</td><td>${fmt(s[2] * u.stress[0])}</td>
          <td>${fmt(e[0] * 1e6)}</td><td>${fmt(e[1] * 1e6)}</td><td>${fmt(e[2] * 1e6)}</td>
          <td>${fmt(bestFi, 3)}</td><td>—</td><td class="l">${stTxt}</td></tr>`;
      }).join("");
    } else if (!res.hasMech) {
      rows = res.applied.plies.map((p, k) => {
        const m = lam.plies[k].mat;
        let bestJ = 0, bestFi = -1;
        [0, 1, 2].forEach(q => {
          const fi = LL.failureIndex(state.criterion, p.stress_12[q], p.strain_12[q], m, NO_DIS, state.f12, 0);
          if (fi > bestFi) { bestFi = fi; bestJ = q; }
        });
        const s = p.stress_12[bestJ], sx = p.stress_xy[bestJ], e = p.strain_12[bestJ];
        const failed = bestFi >= 1;
        const modeTxt = failed ? plyModeLabel(k, LL.governingMode(state.criterion, s, e, m, NO_DIS, state.f12, 0)) : "—";
        return `<tr class="${failed ? "crit" : ""}"><td class="l">${plyGlyph(lam.plies[k])}${k + 1}</td><td>${fmtA0(p.angle)}</td>${mmT ? `<td class="l">${lam.plies[k].tag}</td>` : ""}<td class="l">${["top", "mid", "bottom"][bestJ]}</td>
          <td>${fmt(sx[0] * u.stress[0])}</td><td>${fmt(sx[1] * u.stress[0])}</td><td>${fmt(sx[2] * u.stress[0])}</td>
          <td>${fmt(s[0] * u.stress[0])}</td><td>${fmt(s[1] * u.stress[0])}</td><td>${fmt(s[2] * u.stress[0])}</td>
          <td>${fmt(e[0] * 1e6)}</td><td>${fmt(e[1] * 1e6)}</td><td>${fmt(e[2] * 1e6)}</td>
          <td>${fmt(bestFi, 3)}</td><td><b>${failed ? "0" : "—"}</b></td><td class="l">${modeTxt}</td></tr>`;
      }).join("");
    } else {
      const minR = Math.min(...ps.map(p => p.R));
      rows = res.applied.plies.map((p, k) => {
        const j = loc[ps[k].location] ?? 0, s = p.stress_12[j], sx = p.stress_xy[j], e = p.strain_12[j];
        return `<tr class="${ps[k].R <= minR * (1 + 1e-6) ? "crit" : ""}"><td class="l">${plyGlyph(lam.plies[k])}${k + 1}</td><td>${fmtA0(p.angle)}</td>${mmT ? `<td class="l">${lam.plies[k].tag}</td>` : ""}<td class="l">${ps[k].location || "—"}</td>
          <td>${fmt(sx[0] * u.stress[0])}</td><td>${fmt(sx[1] * u.stress[0])}</td><td>${fmt(sx[2] * u.stress[0])}</td>
          <td>${fmt(s[0] * u.stress[0])}</td><td>${fmt(s[1] * u.stress[0])}</td><td>${fmt(s[2] * u.stress[0])}</td>
          <td>${fmt(e[0] * 1e6)}</td><td>${fmt(e[1] * 1e6)}</td><td>${fmt(e[2] * 1e6)}</td>
          <td>${fmt(ps[k].fi, 3)}</td><td><b>${fmt(ps[k].R, 4)}</b></td><td class="l">${plyModeLabel(k, ps[k].mode)}</td></tr>`;
      }).join("");
    }
    $("#ply-table", el).innerHTML = `<table><thead><tr><th class="l">Ply</th><th>θ</th>${mmT ? '<th class="l">Mat</th>' : ""}<th class="l">at</th><th>σx</th><th>σy</th><th>τxy</th><th>σ₁</th><th>σ₂</th><th>τ₁₂</th><th>ε₁ µε</th><th>ε₂ µε</th><th>γ₁₂ µε</th><th>FI</th><th>R</th><th class="l">${atScrub ? "State / mode" : "Mode"}</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  // ---- properties
  function matTable(M, f, unit) {
    const s = Math.max(...M.flat().map(Math.abs)) || 1;
    return `<table class="matrix"><thead><tr><th class="l">${esc(unit)}</th><th>1</th><th>2</th><th>6</th></tr></thead><tbody>` +
      M.map((r, i) => `<tr><td class="l">${["1", "2", "6"][i]}</td>${r.map(v => `<td class="${Math.abs(v) < 1e-9 * s ? "zero" : ""}">${Math.abs(v) < 1e-9 * s ? "0" : fmt(v * f, 5)}</td>`).join("")}</tr>`).join("") + `</tbody></table>`;
  }
  function tabProperties(el) {
    const u = U(), c = res.constants, t = res.thermal, cls = res.cls, mo = res.moisture, mats = usedMaterials();
    const mod = v => `${fmt(v * u.modulus[0], 4)} ${u.modulus[1]}`;
    const kv = rows => `<table class="kv"><tbody>${rows.map(r => `<tr><td class="l">${r[0]}</td><td>${r[1]}</td></tr>`).join("")}</tbody></table>`;
    const qbarKeys = [...new Map(lam.plies.map(p => [p.angle + "|" + (p.tag || "A"), [p.angle, p.tag || "A"]])).values()].sort((x, y) => x[0] - y[0] || (x[1] < y[1] ? -1 : 1));
    el.innerHTML = `<div class="grid2">
      <div><h3>Laminate</h3><div class="tbl-wrap">${kv([
        ["Type (course terminology)", esc(cls.family)],
        ["Flags", ["symmetric", "balanced", "quasi_isotropic", "cross_ply", "angle_ply"].filter(k => cls[k]).map(k => k.replace("_", "-")).join(", ") || "none"],
        ["Ex / Ey (in-plane, from [A]⁻¹)", `${mod(c.Ex)} / ${mod(c.Ey)}`], ["Gxy", mod(c.Gxy)], ["νxy / νyx", `${fmt(c.nuxy)} / ${fmt(c.nuyx)}`],
        ["ηxy,x / ηxy,y (shear–extension)", `${fmt(c.eta_xs)} / ${fmt(c.eta_ys)}`],
        ["Exᶠ / Eyᶠ / Gxyᶠ (flexural, from [D]⁻¹)", `${fmt(c.Exf * u.modulus[0], 4)} / ${fmt(c.Eyf * u.modulus[0], 4)} / ${fmt(c.Gxyf * u.modulus[0], 4)} ${u.modulus[1]}`],
        ["αx / αy / αxy", `${fmt(t.alpha_x * u.cte[0])} / ${fmt(t.alpha_y * u.cte[0])} / ${fmt(t.alpha_xy * u.cte[0])} ${u.cte[1]}`],
        ["Free thermal curvature κx / κy / κxy", `${fmt(t.kappa_x * u.curv[0] / u.dtemp[0])} / ${fmt(t.kappa_y * u.curv[0] / u.dtemp[0])} / ${fmt(t.kappa_xy * u.curv[0] / u.dtemp[0])} ${u.curv[1]} per ${u.dtemp[1]}`],
        ["Moisture swelling βx / βy", `${fmt(mo.beta_x)} / ${fmt(mo.beta_y)}`],
        ["D16/D11, D26/D22", `${fmt(cls.D16_D11, 3)}, ${fmt(cls.D26_D22, 3)}`],
      ])}</div>${cls.warnings.length ? `<p class="footnote">${cls.warnings.map(esc).join(" ")}</p>` : ""}</div>
      <div class="sheet"><div id="polar"></div>${legend([{ name: "E(φ), in-plane modulus", color: S1 }, { name: "G(φ), in-plane shear modulus", color: S2, kind: "dash" }])}</div></div>
      <h3>Stiffness matrices</h3>
      <div class="grid3"><div class="tbl-wrap">${matTable(lam.A, u.force[0], "[A] " + u.force[1])}</div><div class="tbl-wrap">${matTable(lam.B, u.Bu[0], "[B] " + u.Bu[1])}</div><div class="tbl-wrap">${matTable(lam.D, u.Du[0], "[D] " + u.Du[1])}</div></div>
      <div class="grid2" style="margin-top:14px">
        <div>${[...mats.entries()].sort((x, y) => (x[0] < y[0] ? -1 : 1)).map(([tg, m]) => `<h3>${mats.size > 1 ? `Material ${tg}: ` : "Ply material: "}${esc(m.name)}</h3><div class="tbl-wrap">${kv([
          ["Form", m.form === "fabric" ? "Woven fabric (1 = warp, 2 = fill)" : "Unidirectional tape"],
          ["E₁ / E₂ / G₁₂", `${fmt(m.E1 * u.modulus[0])} / ${fmt(m.E2 * u.modulus[0])} / ${fmt(m.G12 * u.modulus[0])} ${u.modulus[1]}`],
          ["ν₁₂ / ν₂₁", `${fmt(m.nu12)} / ${fmt(m.nu12 * m.E2 / m.E1)}`],
          ["Xt / Xc", `${fmt(m.Xt * u.stress[0])} / ${fmt(m.Xc * u.stress[0])} ${u.stress[1]}`], ["Yt / Yc", `${fmt(m.Yt * u.stress[0])} / ${fmt(m.Yc * u.stress[0])} ${u.stress[1]}`],
          ["S₁₂", `${fmt(m.S * u.stress[0])} ${u.stress[1]}`],
          ...(() => { const a = { e1t: m.e1t ?? m.Xt / m.E1, e1c: m.e1c ?? m.Xc / m.E1, e2t: m.e2t ?? m.Yt / m.E2, e2c: m.e2c ?? m.Yc / m.E2, g: m.g12u ?? m.S / m.G12 };
            const ue = ks => ks.map(k => Math.round(a[k] * 1e6).toLocaleString("en-US")).join(" / ") + " µε", note = m.e1t == null ? " (strength ÷ modulus)" : "";
            return [["Strain allowables ε₁t / ε₁c", ue(["e1t", "e1c"]) + note], ["Strain allowables ε₂t / ε₂c / γ₁₂", ue(["e2t", "e2c", "g"]) + note]]; })(),
          ["α₁ / α₂", `${fmt(m.alpha1 * u.cte[0])} / ${fmt(m.alpha2 * u.cte[0])} ${u.cte[1]}`],
          ["β₁ / β₂", `${fmt(m.beta1 || 0)} / ${fmt(m.beta2 || 0)}`], ["Ply thickness", `${fmt(m.t_ply * u.length[0], 4)} ${u.length[1]}`],
          ["Density", m.density ? `${fmt(m.density * u.density[0], 4)} ${u.density[1]}` : "—"]])}</div>
          <h3>Reduced stiffness [Q]${mats.size > 1 ? ` of ${tg}` : ""}</h3><div class="tbl-wrap">${matTable(LL.Qmat(m), u.modulus[0], "[Q] " + u.modulus[1])}</div>`).join("")}</div>
        <div><h3>Transformed stiffness [Q̄] by ply</h3>${qbarKeys.map(([a, tg]) => `<div class="tbl-wrap" style="margin-bottom:10px">${matTable(lam.plies.find(p => p.angle === a && (p.tag || "A") === tg).Qbar, u.modulus[0], `θ = ${fmtA0(a)}${mats.size > 1 ? `, ${tg}` : ""} (${u.modulus[1]})`)}</div>`).join("")}</div>
      </div>
      <h3>Equivalent hygrothermal resultants at ΔT = ${fmt(dT() * u.dtemp[0], 4)} ${u.dtemp[1]}${state.dC ? `, ΔC = ${fmt(state.dC * 100, 3)}%` : ""}</h3>
      <div class="tbl-wrap"><table><thead><tr><th class="l"></th><th>x</th><th>y</th><th>xy</th></tr></thead><tbody>
        <tr><td class="l">Nᵀ⁺ᴴ (${u.force[1]})</td>${res.residual.NT.map(v => `<td>${fmt(v * u.force[0])}</td>`).join("")}</tr>
        <tr><td class="l">Mᵀ⁺ᴴ (${u.moment[1]})</td>${res.residual.MT.map(v => `<td>${fmt(v * u.moment[0])}</td>`).join("")}</tr></tbody></table></div>`;
    // polar
    const W = widthOf($("#polar", el), 0, 420), H = Math.min(420, Math.max(320, W * 0.82)), cx = W / 2, cy = H / 2 + 10, rad = Math.min(W, H) / 2 - 46, E = [], G = [];
    for (let i = 0; i <= 72; i++) { const ph = i * 5, r = LL.engineeringConstants(LL.rotated(lam, ph)); E.push([ph, r.Ex * u.modulus[0]]); G.push([ph, r.Gxy * u.modulus[0]]); }
    const vmax = Math.max(...E.map(p => p[1]), ...G.map(p => p[1])), tk = ticks(0, vmax, 4), R = v => v / tk.hi * rad;
    const P = (ph, v) => [cx + R(v) * Math.cos(ph * Math.PI / 180), cy - R(v) * Math.sin(ph * Math.PI / 180)];
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Directional stiffness"><text class="title" x="0" y="16">Stiffness vs. load direction φ [${u.modulus[1]}]</text>`;
    tk.ticks.slice(1).forEach(v => { const a = 112.5 * Math.PI / 180; s += `<circle cx="${cx}" cy="${cy}" r="${R(v)}" fill="none" stroke="var(--rule-2)"/><text x="${cx + R(v) * Math.cos(a)}" y="${cy - R(v) * Math.sin(a) - 3}" text-anchor="middle">${axisFmt(v, tk.step)}</text>`; });
    for (let a = 0; a < 360; a += 45) { const [x, y] = P(a, tk.hi); s += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="var(--rule-2)"/><text x="${cx + (x - cx) * 1.09}" y="${cy + (y - cy) * 1.09 + 4}" text-anchor="middle">${a}°</text>`; }
    s += `<polyline points="${E.map(p => P(...p).join(",")).join(" ")}" fill="none" stroke="${S1}" style="stroke-width:var(--plot-w)"/>`;
    s += `<polyline points="${G.map(p => P(...p).join(",")).join(" ")}" fill="none" stroke="${S2}" style="stroke-width:var(--plot-w)" stroke-dasharray="5 4"/>`;
    s += `<circle class="hl" r="5" fill="none" stroke="${INK}" stroke-width="2" style="display:none"/></svg>`;
    const hover = [];
    E.forEach((p, i) => { if (i % 2) return; const [x, y] = P(...p); hover.push({ x, y, html: `φ = ${p[0]}°<br>E = ${fmt(p[1], 4)} ${u.modulus[1]}<br><span class="muted">G = ${fmt(G[i][1], 4)}</span>` }); });
    G.forEach((p, i) => { if (i % 2) return; const [x, y] = P(...p); hover.push({ x, y, html: `φ = ${p[0]}°<br>G = ${fmt(p[1], 4)} ${u.modulus[1]}<br><span class="muted">E = ${fmt(E[i][1], 4)}</span>` }); });
    mount($("#polar", el), { svg: s, hover, W, H, mode: "nearest" });
  }

  // ---- criteria
  function tabCriteria(el) {
    const u = U();
    if (!res.comparison) { el.innerHTML = `<div class="empty">Add a mechanical load to compare failure criteria.</div>`; return; }
    const cmp = res.comparison, keys = LL.CRITERIA;
    const rows = keys.map(k => { const v = cmp[k];
      return `<tr class="${k === state.criterion ? "crit" : ""}"><td class="l">${LL.CRITERION_NAMES[k]}${k === state.criterion ? " (selected)" : ""}</td><td><b>${fmt(v.R, 4)}</b></td><td class="${v.R - 1 < 0 ? "ms-neg" : "ms-pos"}">${isFinite(v.R) ? fmt(v.R - 1, 3) : "∞"}</td><td class="l">${isFinite(v.R) ? esc(loadString(v.R)) : "—"}</td><td class="l">${plyList(v.plies)} (${angleSet(v.angles)})</td><td class="l">${v.plies.length ? plyModeLabel(v.plies[0] - 1, v.mode) : "—"}</td></tr>`; }).join("");
    // R map
    const all = {}; keys.forEach(k => (all[k] = LL.firstPlyFailure(lam, res.load, k, state.f12, 0).plies));
    const n = lam.plies.length, gmin = Math.min(...keys.map(k => cmp[k].R));
    const shade = R => { if (!isFinite(R)) return "transparent"; const t = Math.max(0, Math.min(1, gmin / R)); return `color-mix(in srgb, var(--plot-1) ${[6, 16, 30, 46, 64, 82][Math.min(5, Math.floor(t * 5.999))]}%, var(--sheet))`; };
    const map = lam.plies.map((p, i) => `<tr><td class="l">${plyGlyph(p)}${i + 1}</td><td>${fmtA0(p.angle)}</td>${keys.map(k => { const q = all[k][i]; const t = isFinite(q.R) ? gmin / q.R : 0; return `<td style="background:${shade(q.R)};color:${t > 0.66 ? "#fff" : INK}" title="${plyModeLabel(i, q.mode)}">${fmt(q.R, 3)} <small style="opacity:.75">${q.mode}</small></td>`; }).join("")}</tr>`).join("");
    el.innerHTML = `<p class="lede">First-ply failure under each criterion for the same load path. They agree when one stress dominates and differ when stresses interact (Tsai–Hill and Tsai–Wu) or when Poisson-induced transverse strain matters (maximum strain).</p>
      <div class="tbl-wrap"><table><thead><tr><th class="l">Criterion</th><th>R (FPF)</th><th>MS</th><th class="l">Load at first-ply failure</th><th class="l">Critical</th><th class="l">Mode</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="grid2" style="margin-top:14px"><div class="sheet"><div id="crit-bars"></div></div><div><p class="lede">R is the factor on the applied load at first-ply failure; MS = R − 1. The selected criterion (darker bar) drives the progressive failure sequence and the stack view. A spread between criteria is a sign that interaction terms matter for this load case, so check which one your course or customer specifies.</p></div></div>
      <h3>Strength ratio of every ply under every criterion</h3><p class="lede">Darker cells fail sooner. Mode codes: FT fiber tension, FC fiber compression, MT matrix tension, MC matrix compression, S in-plane shear (for fabric plies FT/FC are warp and MT/MC are fill).</p>
      <div class="tbl-wrap"><table><thead><tr><th class="l">Ply</th><th>θ</th>${keys.map(k => `<th>${LL.CRITERION_NAMES[k]}</th>`).join("")}</tr></thead><tbody>${map}</tbody></table></div>`;
    // bar chart
    const W = widthOf($("#crit-bars", el), 0, 460), rowH = 34, H = keys.length * rowH + 50, l = 120, r = 50, vmax = Math.max(1.15, ...keys.map(k => isFinite(cmp[k].R) ? cmp[k].R : 0)) * 1.08;
    const tk = ticks(0, vmax, 4), X = sc(0, tk.hi, l, W - r);
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="First-ply failure load factor by criterion"><text class="title" x="0" y="16">First-ply failure load factor R</text>`;
    tk.ticks.forEach(v => { s += `<line x1="${X(v)}" x2="${X(v)}" y1="26" y2="${H - 22}" stroke="var(--rule-2)"/><text x="${X(v)}" y="${H - 6}" text-anchor="middle">${axisFmt(v, tk.step)}</text>`; });
    const hover = [];
    keys.forEach((k, i) => { const y = 30 + i * rowH, R = cmp[k].R, w = isFinite(R) ? X(R) - l : X(tk.hi) - l;
      s += `<text x="${l - 8}" y="${y + 16}" text-anchor="end" style="fill:${INK}">${LL.CRITERION_NAMES[k]}</text>`;
      s += `<path d="M${l},${y + 5} h${Math.max(w - 4, 0)} a4,4 0 0 1 4,4 v12 a4,4 0 0 1 -4,4 h-${Math.max(w - 4, 0)} z" fill="${S1}" fill-opacity="${k === state.criterion ? 1 : 0.35}"/>`;
      s += `<text x="${l + w + 6}" y="${y + 18}">${fmt(R, 3)}</text>`;
      hover.push({ x: l + w, y: y + 15, html: `<b>${LL.CRITERION_NAMES[k]}</b><br>R = ${fmt(R, 4)}<br>${cmp[k].plies.length ? plyModeLabel(cmp[k].plies[0] - 1, cmp[k].mode) : ""}` }); });
    s += `<line x1="${X(1)}" x2="${X(1)}" y1="26" y2="${H - 22}" stroke="${INK}" stroke-dasharray="4 3"/><text x="${X(1) + 4}" y="34" style="fill:${INK}">applied</text>`;
    s += `<circle class="hl" r="5" fill="none" stroke="${INK}" stroke-width="2" style="display:none"/></svg>`;
    mount($("#crit-bars", el), { svg: s, hover, W, H, mode: "nearest" });
  }

  // ---- envelope
  const PLANES = { xy: [0, 1, "Nx", "Ny"], xs: [0, 2, "Nx", "Nxy"], ys: [1, 2, "Ny", "Nxy"] };
  function tabEnvelope(el) {
    const u = U(), pl = PLANES[state.envPlane], hasRes = dT() !== 0 || state.dC !== 0;
    el.innerHTML = `<div class="toolbar"><div class="seg" id="env-seg">${Object.entries(PLANES).map(([k, v]) => `<button data-v="${k}" aria-pressed="${k === state.envPlane}">${v[2]}–${v[3]}</button>`).join("")}</div>
      <span class="hint" style="margin:0">Each direction is its own proportional load path; other resultants are zero. Criterion: ${LL.CRITERION_NAMES[state.criterion]}.</span></div>
      <div class="grid2"><div class="sheet"><div id="env-chart"><div class="computing">Computing 72 load paths…</div></div><div id="env-legend"></div></div>
      <div><p class="lede">The inner curve is first-ply failure; the outer curve is ultimate failure from the full progressive analysis. The space between them is the reserve after the first ply cracks. ${hasRes ? "The dashed curve ignores the residual stress, which shows how much the cure stress shrinks or shifts the first-ply envelope." : ""}</p><div id="env-table"></div></div></div>`;
    $$("#env-seg button", el).forEach(b => b.addEventListener("click", () => { state.envPlane = b.dataset.v; tabEnvelope(el); }));
    const key = [state.layup, JSON.stringify(state.mats.map(r => [r.tag, r.key, r.edits, r.custom])), state.criterion, state.degradation, state.f12, dT(), state.dC, state.envPlane].join("|");
    const draw = data => {
      const f = u.force[0], series = [], hover = [];
      const close = pts => pts.concat([pts[0]]).map(p => [p[0] * f, p[1] * f]);
      series.push({ name: "Ultimate", color: S2, pts: close(data.ult) });
      series.push({ name: "First-ply failure", color: S1, pts: close(data.fpf) });
      if (data.nores) series.push({ name: "FPF, no residual stress", color: S3, dash: "6 4", pts: close(data.nores) });
      series.forEach(se => se.pts.forEach((p, i) => { if (i % 3 === 0 && isFinite(p[0])) hover.push({ x: p[0], y: p[1], html: `<b>${se.name}</b><br>${pl[2]} = ${fmt(p[0], 4)}, ${pl[3]} = ${fmt(p[1], 4)} ${u.force[1]}` }); }));
      const ap = [state.N.concat(state.M)[pl[0]] * f, state.N.concat(state.M)[pl[1]] * f];
      const others = state.N.concat(state.M).filter((v, i) => i !== pl[0] && i !== pl[1] && v !== 0).length;
      const markers = (ap[0] || ap[1]) ? [{ x: ap[0], y: ap[1], color: INK, label: others ? "applied (projected)" : "applied" }] : [];
      series.push({ name: "applied", color: "transparent", pts: [], markers });
      const cw = widthOf($("#env-chart", el), 0, 520);
      const ch = xyChart({ series, equal: true, xlabel: `${pl[2]} [${u.force[1]}]`, ylabel: `${pl[3]} [${u.force[1]}]`, hover, w: cw, h: Math.min(560, Math.round(cw * 0.92)), extraX: [0, ap[0]], extraY: [0, ap[1]] });
      mount($("#env-chart", el), ch);
      $("#env-legend", el).innerHTML = legend([{ name: "First-ply failure", color: S1 }, { name: "Ultimate (progressive)", color: S2 }].concat(data.nores ? [{ name: "FPF without residual stress", color: S3, kind: "dash" }] : []).concat([{ name: "Applied load", color: INK, kind: "dot" }]));
      const dirs = [0, 9, 18, 27, 36, 45, 54, 63].map(i => [i * 5, data.fpf[i], data.ult[i]]);
      $("#env-table", el).innerHTML = `<div class="tbl-wrap"><table><thead><tr><th class="l">Direction</th><th>FPF ${pl[2]}</th><th>FPF ${pl[3]}</th><th>Ultimate ${pl[2]}</th><th>Ultimate ${pl[3]}</th></tr></thead><tbody>${dirs.map(d => `<tr><td class="l">${d[0]}°</td><td>${fmt(d[1][0] * f)}</td><td>${fmt(d[1][1] * f)}</td><td>${fmt(d[2][0] * f)}</td><td>${fmt(d[2][1] * f)}</td></tr>`).join("")}</tbody></table></div><p class="footnote">Values in ${u.force[1]}. Directions are measured in the ${pl[2]}–${pl[3]} plane from the +${pl[2]} axis.</p>`;
    };
    if (envCache[key]) { draw(envCache[key]); return; }
    setTimeout(() => {
      const st = { criterion: state.criterion, degradation: state.degradation, f12: state.f12 }, ax = [pl[0], pl[1]];
      const data = { fpf: LL.failureEnvelope(lam, st, dT(), state.dC, 72, false, ax), ult: LL.failureEnvelope(lam, st, dT(), state.dC, 72, true, ax) };
      if (hasRes) data.nores = LL.failureEnvelope(lam, st, 0, 0, 72, false, ax);
      envCache[key] = data;
      if (activeTab === "envelope") draw(data);
    }, 30);
  }

  // ---- interlaminar
  function tabInterlaminar(el) {
    const u = U(), m = { S: Math.min(...[...usedMaterials().values()].map(q => q.S)) }, ilss = state.ilss != null ? state.ilss : m.S;
    el.innerHTML = `<h3>Interlaminar shear from transverse shear resultants</h3>
      <p class="lede">From equilibrium (Interlaminar Stresses notes): τxz(z) = −Qx Σ [XBᵢ (zᵢ − zᵢ₋₁) + ½ XDᵢ (zᵢ² − zᵢ₋₁²)], with XB and XD built from Q̄ and the coupling and bending blocks of the inverted ABD. For an isotropic plate this gives the familiar 1.5 Q/t at the mid-plane.</p>
      <div class="toolbar"><div class="fields" style="grid-template-columns:repeat(3,140px)">
        ${fieldHTML("ils-qx", "Qx", roundIn(state.Qx * u.force[0]), u.force[1])}${fieldHTML("ils-qy", "Qy", roundIn(state.Qy * u.force[0]), u.force[1])}${fieldHTML("ils-s", "Interlaminar strength", roundIn(ilss * u.stress[0]), u.stress[1])}</div></div>
      <div class="grid2"><div class="sheet"><div id="ils-chart"></div>${legend([{ name: "τxz", color: S1 }, { name: "τyz", color: S2, kind: "dash" }, { name: "± interlaminar strength", color: RED, kind: "dash" }])}</div><div class="tbl-wrap" id="ils-table"></div></div>
      <p class="footnote">Interlaminar strength defaults to the lowest S₁₂ of the plies (transverse isotropy: S₁₃ ≈ S₁₂). Replace it with short-beam shear data if you have it.</p>
      <h3>Free-edge interlaminar normal stress tendency</h3>
      <p class="lede">At a free edge the CLT stress σ${state.feEdge === "x" ? "y" : "x"} must drop to zero. The stress carried by the plies above each interface then has a moment that a σz couple in the edge boundary layer must react (Pagano–Pipes argument). A <b>tensile</b> σz at the edge drives delamination, and the stacking sequence decides the sign. This uses the applied load plus residual stress.</p>
      <div class="toolbar"><div class="seg" id="fe-seg"><button data-v="x" aria-pressed="${state.feEdge === "x"}">Free edges along x (y = ±b)</button><button data-v="y" aria-pressed="${state.feEdge === "y"}">Free edges along y (x = ±a)</button></div></div>
      <div class="sheet"><div id="fe-chart"></div></div>
      <p class="footnote">This is the sign and relative size of the edge moment per interface, not a σz magnitude. The real σz is singular at the edge and decays over roughly one laminate thickness.</p>`;
    const onIn = e => {
      state.Qx = (parseFloat($("#ils-qx").value) || 0) / u.force[0];
      state.Qy = (parseFloat($("#ils-qy").value) || 0) / u.force[0];
      if (e && e.target && e.target.id === "ils-s") {
        const sv = parseFloat($("#ils-s").value);
        state.ilss = isFinite(sv) && sv > 0 ? sv / u.stress[0] : null;
      }
      drawILS();
    };
    ["#ils-qx", "#ils-qy", "#ils-s"].forEach(id => $(id, el).addEventListener("input", onIn));
    $$("#fe-seg button", el).forEach(b => b.addEventListener("click", () => { state.feEdge = b.dataset.v; tabInterlaminar(el); }));
    function drawILS() {
      const S = (state.ilss != null ? state.ilss : m.S) * u.stress[0];
      const pts = LL.interlaminarShear(lam, state.Qx, state.Qy, 10);
      const sx = pts.map(p => [p.txz * u.stress[0], p.z * u.length[0]]), sy = pts.map(p => [p.tyz * u.stress[0], p.z * u.length[0]]);
      const hover = pts.filter(p => p.interface).map(p => ({ x: p.txz * u.stress[0], y: p.z * u.length[0], html: `${p.k === 0 ? "Top surface" : p.k === lam.plies.length ? "Bottom surface" : `Interface ${p.k}/${p.k + 1}`}<br>τxz = ${fmt(p.txz * u.stress[0], 4)}, τyz = ${fmt(p.tyz * u.stress[0], 4)} ${u.stress[1]}` }));
      const zl = lam.z.map(z => z * u.length[0]);
      const any = state.Qx || state.Qy;
      const tpk = Math.max(...pts.map(p => Math.max(Math.abs(p.txz), Math.abs(p.tyz)))) * u.stress[0];
      const showS = any && S < 3 * tpk;
      mount($("#ils-chart", el), xyChart({ title: "Transverse shear stress through the thickness", flipY: true, ymin: zl[0], ymax: zl[zl.length - 1],
        series: [{ name: "τxz", color: S1, pts: sx }, { name: "τyz", color: S2, dash: "6 4", pts: sy }],
        vlines: showS ? [{ x: S, color: RED, dash: "5 4", label: "strength" }, { x: -S, color: RED, dash: "5 4" }] : [],
        extraX: showS ? [S * 1.05, -S * 1.05] : any ? [0] : [-1, 1], xlabel: `[${u.stress[1]}]${any && !showS ? `   interlaminar strength ${fmt(S, 3)} ${u.stress[1]} is off-scale` : ""}`, ylabel: `z [${u.length[1]}]`, hover, hoverMode: "y", w: widthOf($("#ils-chart", el), 0, 480), h: 380 }));
      const ifr = pts.filter(p => p.interface && p.k > 0 && p.k < lam.plies.length);
      const tmax = Math.max(...pts.map(p => Math.hypot(p.txz, p.tyz)));
      $("#ils-table", el).innerHTML = ifr.length
        ? `<table><thead><tr><th class="l">Interface</th><th class="l">Plies</th><th>τxz</th><th>τyz</th><th>Strength ratio</th></tr></thead><tbody>${ifr.map(p => {
          const t = Math.hypot(p.txz, p.tyz), r = t > 0 ? (S / u.stress[0]) / t : Infinity;
          return `<tr class="${t >= tmax * 0.999 && t > 0 ? "crit" : ""}"><td class="l">${p.k}/${p.k + 1}</td><td class="l">${fmtA0(lam.plies[p.k - 1].angle)} / ${fmtA0(lam.plies[p.k].angle)}</td><td>${fmt(p.txz * u.stress[0])}</td><td>${fmt(p.tyz * u.stress[0])}</td><td>${fmt(r, 3)}</td></tr>`; }).join("")}</tbody></table>`
        : `<p class="hint" style="padding:10px 12px;margin:0">A single-ply laminate has no interlaminar interfaces.</p>`;
    }
    drawILS();
    // free edge bars
    if (lam.plies.length < 2) {
      $("#fe-chart", el).innerHTML = `<p class="hint" style="margin:6px 0">A single-ply laminate has no interlaminar interfaces.</p>`;
      return;
    }
    const comp = state.feEdge === "x" ? 1 : 0, fe = LL.freeEdgeIndicator(lam, res.applied, comp);
    const W = widthOf($("#fe-chart", el), 0, 640), rowH = Math.max(16, Math.min(26, 360 / Math.max(fe.length, 1))), H = fe.length * rowH + 56, l = 150, r = 40, mid = (l + W - r) / 2;
    const mmax = Math.max(...fe.map(f => Math.abs(f.M)), 1e-300);
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Free-edge sigma z tendency per interface"><text class="title" x="0" y="16">Edge moment per interface (relative)</text>`;
    s += `<text x="${mid - 8}" y="36" text-anchor="end">compressive σz</text><text x="${mid + 8}" y="36">tensile σz (delamination-prone)</text><line x1="${mid}" x2="${mid}" y1="42" y2="${H - 8}" stroke="var(--ink-3)"/>`;
    const hover = [];
    if (!lastGood.hasMech && !dT() && !state.dC) s += `<text x="${mid}" y="${H / 2 + 10}" text-anchor="middle">Add a load or temperature change to see edge stresses.</text>`;
    else fe.forEach((f, i) => {
      const y = 46 + i * rowH, w = (Math.abs(f.M) / mmax) * (W - r - l) / 2, ten = f.M > 0, x = ten ? mid : mid - w;
      if (Math.abs(f.M) / mmax < 1e-9) return;
      s += `<text x="${l - 8}" y="${y + rowH / 2 + 4}" text-anchor="end" style="fill:${INK}">${f.upper}/${f.lower}  ${fmtA0(lam.plies[f.upper - 1].angle)}/${fmtA0(lam.plies[f.lower - 1].angle)}</text>`;
      s += `<rect x="${x}" y="${y + 3}" width="${Math.max(w, 1)}" height="${rowH - 6}" fill="${ten ? RED : "var(--ink-3)"}"/>`;
      hover.push({ x: ten ? mid + w : mid - w, y: y + rowH / 2, html: `Interface ${f.upper}/${f.lower} (${fmtA0(lam.plies[f.upper - 1].angle)}/${fmtA0(lam.plies[f.lower - 1].angle)})<br>${ten ? "Tensile" : "Compressive"} σz tendency, ${fmt(100 * Math.abs(f.M) / mmax, 3)}% of the largest` });
    });
    s += `<circle class="hl" r="5" fill="none" stroke="${INK}" stroke-width="2" style="display:none"/></svg>`;
    mount($("#fe-chart", el), { svg: s, hover, W, H, mode: "nearest" });
  }

  // ---- design checks
  const ICON = {
    pass: `<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="7.5" fill="none" stroke="var(--good-ink)" stroke-width="1.3"/><path d="M5.2 9.4 L8 12 L12.8 6.6" stroke="var(--good-ink)" stroke-width="1.6" fill="none"/></svg>`,
    warn: `<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M9 1.8 L16.8 15.6 H1.2 Z" fill="none" stroke="var(--warn-ink)" stroke-width="1.3"/><path d="M9 6.5 V10.8" stroke="var(--warn-ink)" stroke-width="1.6"/><circle cx="9" cy="13" r="1" fill="var(--warn-ink)"/></svg>`,
    fail: `<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="7.5" fill="none" stroke="var(--critical)" stroke-width="1.3"/><path d="M6.2 6.2 L11.8 11.8 M11.8 6.2 L6.2 11.8" stroke="var(--critical)" stroke-width="1.6"/></svg>`,
    info: `<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="7.5" fill="none" stroke="var(--ink-3)" stroke-width="1.3"/><path d="M9 8 V13" stroke="var(--ink-2)" stroke-width="1.6"/><circle cx="9" cy="5.3" r="1" fill="var(--ink-2)"/></svg>`,
  };
  const STLABEL = { pass: "Pass", warn: "Check", fail: "Fails", info: "Note" };
  function tabDesign(el) {
    const d = res.design, f = d.family;
    const mono = settings.plyColor !== "angle";
    const hatchBg = a => a === 90 ? "radial-gradient(circle, var(--ink-2) 1px, transparent 1.4px) 0 0 / 6px 6px" : `repeating-linear-gradient(${180 - a}deg, var(--ink-3) 0 1px, transparent 1px 6px)`;
    const segs = [["0°", f.p0, 0], ["±45°", f.p45, 45], ["90°", f.p90, 90], ["Other", f.pOther, 30]].filter(x => x[1] > 0)
      .map(([n, v, a]) => [n, v, mono ? hatchBg(a) : (a === 30 ? "var(--pX)" : famColor(a))]);
    el.innerHTML = `<p class="lede">Guidelines drawn from your course notes (Macromechanics, Interlaminar Stresses, Global Laminate Design and Joints) plus common industry practice. They flag things to think about; they are not pass/fail certification rules.</p>
      <h3>Ply family</h3><div class="famibar${mono ? " mono" : ""}" role="img" aria-label="Ply percentages">${segs.map(sg => `<div style="flex:${sg[1]};background:${sg[2]}" title="${sg[0]}: ${sg[1].toFixed(1)}%">${sg[1] >= 8 ? `<span style="${mono ? "background:var(--sheet);padding:0 4px" : ""}">${sg[0]} ${sg[1].toFixed(0)}%</span>` : ""}</div>`).join("")}</div>
      <p class="hint">${segs.map(sg => `${sg[0]} ${sg[1].toFixed(1)}%`).join(", ")}</p>
      <h3>Guideline checks</h3><div class="checks">${d.checks.map(c => `<div class="check-row"><div>${ICON[c.status]}</div><div><div class="t">${esc(c.title)} <span class="st st-${c.status}">${STLABEL[c.status]}</span></div><div class="d">${esc(c.detail)}</div></div><div class="src">${esc(c.source)}</div></div>`).join("")}</div>
      <h3>Bolted joints: what each failure mode is asking for</h3>
      <div class="tbl-wrap"><table><thead><tr><th class="l">Joint failure</th><th class="l">What the laminate lacks</th><th class="l">Usual fix</th></tr></thead><tbody>
        <tr><td class="l">Shear-out</td><td class="l">Shear capability</td><td class="l">More ±45° plies; edge distance e/D of 4–5</td></tr>
        <tr><td class="l">Net-section tension</td><td class="l">Tension capability</td><td class="l">More 0° plies</td></tr>
        <tr><td class="l">Cleavage / splitting</td><td class="l">Transverse capability</td><td class="l">More 90° or ±45° plies</td></tr>
        <tr><td class="l">Bearing</td><td class="l">Compressive capability</td><td class="l">More 0° plies, larger fastener or thicker laminate</td></tr></tbody></table></div>
      <p class="footnote">Source: Joints notes ("a good start: 40% 0°, 50% ±45°, 10% 90°, e/D = 4–5").</p>`;
  }


  // ------------------------------------------------------------------ tools tab
  // Inputs live in toolState (internal SI units) so re-rendering after sidebar edits keeps them.
  const toolState = {
    micro: { E1f: 40 * 6894.757, E2f: null, G12f: 8 * 6894.757, nu12f: 0.35, Em: 0.5 * 6894.757, Gm: 0.2 * 6894.757, num: 0.3, Vf: 55, spread: 5 },
    qbar: { tag: "A", angles: "0, 45, -45, 90, 22.5, -22.5", errors: "1.5, 3, 4.5" },
    order: { term: "D66", maximize: true, result: null, error: "" },
    light: { angles: { 0: true, 45: true, 90: true, 30: false, 60: false, 22.5: false, 15: false }, balanced: true, odd: true, rule10: true,
             R: 1, maxPlies: 16, result: null, error: "", running: false, progress: "" },
    // AE design project defaults: 8 in OD x 36 in, T = 275,000 in-lb, P = 65,000 lb, V = 8,000 lb (stored in N, mm)
    tube: { OD: 8 * 25.4, L: 36 * 25.4, T: 275000 * 4.4482216152605 * 25.4, P: 65000 * 4.4482216152605, V: 8000 * 4.4482216152605, x: 0, n: 36,
            result: null, error: "", light: null, lightErr: "", running: false, progress: "" },
    // ply drops on the unrolled tube: extents by ply number (mm, degrees); geometry and loads come from tube
    pmap: { ext: {}, mirror: true, caseKey: "combined", color: "R", target: 1.5, nx: 37, n: 72, sel: null, pm: null, results: {}, key: "", done: false,
            run: 0, progress: "", error: "" },
    // CAD part: mesh as read (file units) plus the view and load settings; loads default to the design project
    cad: { raw: null, name: "", format: "", unitsKnown: false, fileUnits: null, axis: "auto", root: "start", mode: "auto", stations: "0, 0.25, 0.5, 0.75, 1",
           P: 65000 * 4.4482216152605, T: 275000 * 4.4482216152605 * 25.4, Fdown: 8000 * 4.4482216152605, Fside: 0, sel: 0, busy: "", error: "", demo: "",
           result: null, cacheKey: "", sections: null },
    // shell FE model: the deck (file text, or a sample built from the current laminate) and the last result
    fem: { text: "", name: "", sample: "", dTmode: "residual", fileTemp: "auto", color: "R", deform: true, sel: null, sid: null, view: null,
           result: null, key: "", pending: "", running: false, error: "", runError: "", seconds: 0 },
  };
  let toolsUnits = null;
  const numList = t => String(t).split(/[\s,;]+/).filter(Boolean).map(Number).filter(x => isFinite(x));
  function tabTools(el, force) {
    if (el.dataset.built !== "1" || toolsUnits !== state.units) { buildTools(el); toolsUnits = state.units; }
    renderMicro(); renderQbar(); renderOrder(); renderLight(); renderTube(); renderPm(); renderFem(); renderCad();
  }
  function buildTools(el) {
    const u = U(), mu = u.modulus, ms = toolState.micro;
    const mf = (k, lab, unit, v, opt) => `<div class="field"><label for="tm-${k}">${lab}${unit ? ` <span class="unit">${unit}</span>` : ""}</label><input id="tm-${k}" data-k="${k}" type="number" step="any" value="${v == null ? "" : +(+v).toPrecision(6)}"${opt ? ' placeholder="optional"' : ""}></div>`;
    const tagOpts = state.mats.map(r => `<option value="${r.tag}"${r.tag === toolState.qbar.tag ? " selected" : ""}>${r.tag}: ${esc(matOf(r).name)}</option>`).join("");
    const L = toolState.light;
    el.innerHTML = `<p class="lede">Calculators for the lamina and layup questions the main analysis doesn't answer directly. They use the units selected at the top of the page.</p>
      <div class="tool" id="tool-tube"><h3>Thin-walled tube under torsion, axial load and a tip load</h3>
        <p class="hint">Cantilevered circular tube (the AE design project). The current laminate is the wall, ply 1 on the outside; laminate x is the tube axis and y the hoop direction. Running loads from thin-wall beam theory are checked at every station around the circumference at the chosen distance from the root, with the sidebar criterion and temperatures. Buckling uses the design project's hand method: orthotropic Donnell axial buckling, NASA SP-8007 knockdowns and its moderate-length torsion formula, combined as R<sub>c</sub> + R<sub>s</sub>² = 1. Check the knockdowns against your class's method. The root line shows the edge shear a rigid clamp puts into the wall and the interlaminar shear it drives.</p>
        <div class="fields three" id="tt-fields">${[["OD", "Outer diameter", u.length], ["L", "Length, root to tip", u.length], ["T", "Torque T", u.Du], ["P", "Axial load P (tension +)", u.Bu],
          ["V", "Tip load V (downward +)", u.Bu], ["x", "Station from root", u.length]].map(([k, lab, uu]) => `<div class="field"><label for="tt-${k}">${lab} <span class="unit">${uu[1]}</span></label><input id="tt-${k}" data-k="${k}" type="number" step="any" value="${+(toolState.tube[k] * uu[0]).toPrecision(7)}"></div>`).join("")}
          <div class="field"><label for="tt-n">Stations around</label><input id="tt-n" type="number" min="4" max="360" step="1" value="${toolState.tube.n}"></div></div>
        <div class="row-actions"><button class="btn" id="tt-f06">Download tube .f06</button><button class="btn" id="tt-light">Find lightest tube wall</button><span class="tool-progress" id="tt-progress" aria-live="polite"></span></div>
        <div id="tt-out"></div><div id="tt-light-out"></div></div>
      ${pmToolHTML(u)}
      ${femToolHTML()}
      ${cadToolHTML(u)}
      <div class="tool" id="tool-micro"><h3>Micromechanics: lamina stiffness from fiber and matrix</h3>
        <div class="tool-in">
          <fieldset><legend>Fiber</legend><div class="fields two">${mf("E1f", "E₁f", mu[1], ms.E1f * mu[0])}${mf("E2f", "E₂f", mu[1], ms.E2f == null ? null : ms.E2f * mu[0], true)}${mf("G12f", "G₁₂f", mu[1], ms.G12f * mu[0])}${mf("nu12f", "ν₁₂f", "", ms.nu12f)}</div></fieldset>
          <fieldset><legend>Matrix</legend><div class="fields two">${mf("Em", "Em", mu[1], ms.Em * mu[0])}${mf("Gm", "Gm", mu[1], ms.Gm == null ? null : ms.Gm * mu[0], true)}${mf("num", "νm", "", ms.num)}</div></fieldset>
          <fieldset><legend>Fiber volume</legend><div class="fields two">${mf("Vf", "Vf", "%", ms.Vf)}${mf("spread", "± spread", "%", ms.spread)}</div></fieldset>
        </div>
        <p class="hint">Leave E₂f blank for an isotropic fiber (E₂f = E₁f) and Gm blank to use Em / 2(1 + νm).</p>
        <div id="tm-out"></div></div>
      <div class="tool" id="tool-qbar"><h3>[Q] and [Q̄] at any angle, with orientation errors</h3>
        <div class="fields three">
          <div class="field"><label for="tq-tag">Material</label><select id="tq-tag">${tagOpts}</select></div>
          <div class="field"><label for="tq-angles">Angles <span class="unit">deg</span></label><input id="tq-angles" value="${esc(toolState.qbar.angles)}"></div>
          <div class="field"><label for="tq-errors">Orientation errors ± <span class="unit">deg</span></label><input id="tq-errors" value="${esc(toolState.qbar.errors)}" placeholder="optional"></div>
        </div>
        <div id="tq-out"></div></div>
      <div class="tool" id="tool-order"><h3>Stacking order for a bending stiffness</h3>
        <p class="hint">Tries every distinct order of the current laminate's plies (only the half-stack when it is symmetric, so it stays symmetric) and ranks them.</p>
        <div class="fields three">
          <div class="field"><label for="to-term">Stiffness term</label><select id="to-term">${["D11", "D22", "D12", "D66", "D16", "D26"].map(t => `<option${t === toolState.order.term ? " selected" : ""}>${t}</option>`).join("")}<option value="bend_twist"${toolState.order.term === "bend_twist" ? " selected" : ""}>|D16| + |D26|</option></select></div>
          <div class="field"><label for="to-goal">Goal</label><select id="to-goal"><option value="max"${toolState.order.maximize ? " selected" : ""}>Largest</option><option value="min"${toolState.order.maximize ? "" : " selected"}>Smallest</option></select></div>
          <div class="field field-btn"><button class="btn primary" id="to-run">Search orders</button></div>
        </div>
        <div id="to-out"></div></div>
      <div class="tool" id="tool-light"><h3>Lightest layup for the current loads</h3>
        <p class="hint">Finds the fewest plies of material A that carry the loads, temperatures and criterion set in the sidebar with first-ply failure R at or above the target. Every candidate layup is checked; none are guessed.</p>
        <div class="tool-in">
          <fieldset><legend>Angles</legend><div class="checks-row">${[0, 45, 90, 30, 60, 22.5, 15].map(a => `<label class="check"><input type="checkbox" data-ang="${a}"${L.angles[a] ? " checked" : ""}> ${a === 0 || a === 90 ? a : "±" + a}°</label>`).join("")}</div></fieldset>
          <fieldset><legend>Rules</legend><div class="checks-row">
            <label class="check"><input type="checkbox" id="tl-bal"${L.balanced ? " checked" : ""}> Balanced (±θ in pairs)</label>
            <label class="check"><input type="checkbox" id="tl-odd"${L.odd ? " checked" : ""}> Allow a 0° or 90° mid-plane ply</label>
            <label class="check"><input type="checkbox" id="tl-r10"${L.rule10 ? " checked" : ""}> 10% rule</label></div></fieldset>
          <fieldset><legend>Target</legend><div class="fields two">
            <div class="field"><label for="tl-R">Required R</label><input id="tl-R" type="number" step="0.1" min="0.1" value="${L.R}"></div>
            <div class="field"><label for="tl-max">Most plies</label><input id="tl-max" type="number" step="1" min="2" max="60" value="${L.maxPlies}"></div></div></fieldset>
        </div>
        <div class="row-actions"><button class="btn primary" id="tl-run">Find lightest layup</button><span class="tool-progress" id="tl-progress" aria-live="polite"></span></div>
        <div id="tl-out"></div></div>`;
    el.dataset.built = "1";
    // wiring
    $$("#tool-micro input", el).forEach(i => i.addEventListener("input", () => {
      const k = i.dataset.k, v = i.value.trim() === "" ? null : parseFloat(i.value);
      if (["E1f", "E2f", "G12f", "Em", "Gm"].includes(k)) toolState.micro[k] = v == null ? null : v / U().modulus[0];
      else toolState.micro[k] = v;
      renderMicro();
    }));
    $("#tq-tag", el).addEventListener("change", e => { toolState.qbar.tag = e.target.value; renderQbar(); });
    $("#tq-angles", el).addEventListener("input", e => { toolState.qbar.angles = e.target.value; renderQbar(); });
    $("#tq-errors", el).addEventListener("input", e => { toolState.qbar.errors = e.target.value; renderQbar(); });
    $("#to-term", el).addEventListener("change", e => { toolState.order.term = e.target.value; toolState.order.result = null; renderOrder(); });
    $("#to-goal", el).addEventListener("change", e => { toolState.order.maximize = e.target.value === "max"; toolState.order.result = null; renderOrder(); });
    $("#to-run", el).addEventListener("click", runOrder);
    $$("[data-ang]", el).forEach(c => c.addEventListener("change", () => { L.angles[c.dataset.ang] = c.checked; }));
    $("#tl-bal", el).addEventListener("change", e => (L.balanced = e.target.checked));
    $("#tl-odd", el).addEventListener("change", e => (L.odd = e.target.checked));
    $("#tl-r10", el).addEventListener("change", e => (L.rule10 = e.target.checked));
    $("#tl-R", el).addEventListener("input", e => (L.R = parseFloat(e.target.value) || 1));
    $("#tl-max", el).addEventListener("input", e => (L.maxPlies = Math.max(2, Math.min(60, parseInt(e.target.value, 10) || 16))));
    $("#tl-run", el).addEventListener("click", runLight);
    const tuF = { OD: () => U().length[0], L: () => U().length[0], x: () => U().length[0], T: () => U().Du[0], P: () => U().Bu[0], V: () => U().Bu[0] };
    $$("#tt-fields input[data-k]", el).forEach(i => i.addEventListener("input", () => { const v = parseFloat(i.value); if (isFinite(v)) { toolState.tube[i.dataset.k] = v / tuF[i.dataset.k](); toolState.tube.light = null; renderTube(); schedulePm(250); if (toolState.fem.sample === "tube") renderFem(); } }));
    $("#tt-n", el).addEventListener("input", e => { const v = parseInt(e.target.value, 10); if (v >= 4 && v <= 360) { toolState.tube.n = v; renderTube(); } });
    $("#tt-f06", el).addEventListener("click", exportTubeF06);
    $("#tt-light", el).addEventListener("click", runTubeLight);
    wirePm(el);
    wireCad(el);
    wireFem(el);
    el.addEventListener("click", e => { const b = e.target.closest("[data-use]"); if (b) { setLayup(b.dataset.use); toast(`Layup set to ${b.dataset.use}`); } });
  }
  function renderMicro() {
    const out = $("#tm-out"); if (!out) return;
    const m = toolState.micro, u = U();
    try {
      if (![m.E1f, m.G12f, m.nu12f, m.Em, m.num, m.Vf].every(v => v != null && isFinite(v))) throw new Error("Fill in the fiber and matrix properties and Vf.");
      const vfs = m.spread ? [m.Vf - m.spread, m.Vf, m.Vf + m.spread] : [m.Vf];
      if (vfs.some(v => v < 0 || v > 100)) throw new Error("Vf and the spread must stay between 0 and 100%.");
      const rows = vfs.map(v => LL.propertyEstimates({ E1f: m.E1f, E2f: m.E2f, G12f: m.G12f, nu12f: m.nu12f, Em: m.Em, Gm: m.Gm, num: m.num, Vf: v / 100 }));
      const names = [["E1_rom", "E₁", "rule of mixtures", true], ["nu12_rom", "ν₁₂", "rule of mixtures", false], ["E2_irom", "E₂", "inverse rule of mixtures", true],
                     ["E2_ht", "E₂", "Halpin–Tsai, ξ = 2", true], ["G12_irom", "G₁₂", "inverse rule of mixtures", true], ["G12_ht", "G₁₂", "Halpin–Tsai, ξ = 1", true]];
      const mid = rows[Math.floor(rows.length / 2)];
      const cell = (r, k, isMod) => (isMod ? fmt(r[k] * u.modulus[0], 5) : fmt(r[k], 4));
      const pct = (r, k) => { const d = 100 * (r[k] / mid[k] - 1); return `<span class="delta-v">${d >= 0 ? "+" : "−"}${Math.abs(d).toFixed(2)}%</span>`; };
      out.innerHTML = `<div class="tbl-wrap"><table><thead><tr><th class="l">Property</th><th class="l">Model</th>${rows.map(r => `<th>Vf = ${+(r.Vf * 100).toFixed(2)}%</th>`).join("")}</tr></thead><tbody>
        ${names.map(([k, sym, model, isMod]) => `<tr><td class="l">${sym}${isMod ? ` <span class="unit">${u.modulus[1]}</span>` : ""}</td><td class="l">${model}</td>${rows.map(r => `<td>${cell(r, k, isMod)}${rows.length === 3 && r !== mid ? " " + pct(r, k) : ""}</td>`).join("")}</tr>`).join("")}
        </tbody></table></div>
        <p class="hint">E₂/Em = ${fmt(mid.E2_irom / m.Em, 4)} (inverse rule) and ${fmt(mid.E2_ht / m.Em, 4)} (Halpin–Tsai); G₁₂/Gm = ${fmt(mid.G12_irom / mid.Gm, 4)} and ${fmt(mid.G12_ht / mid.Gm, 4)}. Both stay above 1 whenever the fiber is stiffer than the matrix.</p>
        <div class="row-actions"><button class="btn" id="tm-make">Make material from Vf = ${+(mid.Vf * 100).toFixed(2)}% (Halpin–Tsai E₂, G₁₂)</button></div>`;
      $("#tm-make").onclick = () => {
        const tag = TAGS.find(t => !rowOf(t)); if (!tag) { toast("All four material slots are in use. Remove one first."); return; }
        const base = matOf(state.mats[0]), name = `Micromechanics estimate, Vf = ${+(mid.Vf * 100).toFixed(2)}%`;
        const rec = LL.materialToRecord(Object.assign({}, base, { E1: mid.E1_rom, E2: mid.E2_ht, G12: mid.G12_ht, nu12: mid.nu12_rom, name, key: name, Vf: mid.Vf,
          e1t: null, e1c: null, e2t: null, e2c: null, g12u: null, source: "Crago's CLA micromechanics tool (rule of mixtures E1 and nu12, Halpin-Tsai E2 and G12)",
          note: `Strengths, CTE, CME and thickness copied from ${base.name}; check them before use.` }), "SI");
        state.mats.push({ tag, key: name, edits: null, custom: rec }); state.active = tag; renderMatRows(); schedule(0);
        toast(`Material ${tag} added. Its strengths come from material A; open Edit properties to change them.`);
      };
    } catch (e) { out.innerHTML = `<p class="error-text">${esc(e.message)}</p>`; }
  }
  function qbarFor(m, a) { const p = LL.makePly(a, m, m.t_ply); return { Q: p.Qbar, a: p.axy }; }
  function renderQbar() {
    const out = $("#tq-out"); if (!out) return;
    const row = rowOf(toolState.qbar.tag) || state.mats[0], m = matOf(row), u = U(), f = u.modulus[0];
    const angles = numList(toolState.qbar.angles), errs = numList(toolState.qbar.errors).filter(e => e > 0);
    if (!angles.length) { out.innerHTML = `<p class="error-text">Type one or more angles, separated by commas or spaces.</p>`; return; }
    const mat3 = Q => `<table class="matrix"><tbody>${Q.map(r => `<tr>${r.map(v => `<td>${fmt(v * f, 5)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
    const terms = [["Q̄₁₁", 0, 0], ["Q̄₂₂", 1, 1], ["Q̄₁₂", 0, 1], ["Q̄₆₆", 2, 2], ["Q̄₁₆", 0, 2], ["Q̄₂₆", 1, 2]];
    let html = `<div class="qbar-grid"><div><h4>[Q] <span class="unit">${u.modulus[1]}</span></h4>${mat3(LL.makePly(0, m, m.t_ply).Q)}</div>` +
      angles.map(a => { const q = qbarFor(m, a); return `<div><h4>[Q̄] at ${fmtA0(a)} <span class="unit">${u.modulus[1]}</span></h4>${mat3(q.Q)}
        <p class="hint">αx, αy, αxy = ${fmt(q.a[0] * u.cte[0])}, ${fmt(q.a[1] * u.cte[0])}, ${fmt(q.a[2] * u.cte[0])} ${u.cte[1]}</p></div>`; }).join("") + `</div>`;
    if (errs.length) {
      html += `<h4>Orientation errors</h4><p class="hint">Change from the nominal angle. Q̄₁₆ and Q̄₂₆ are shown as absolute changes because they are zero at 0° and 90°.</p>` + angles.map(a => {
        const q0 = qbarFor(m, a).Q;
        const rowsH = errs.flatMap(e => [a - e, a + e]).sort((x, y) => x - y).map(b => { const q = qbarFor(m, b).Q;
          return `<tr><td class="l">${fmtA0(+b.toFixed(6))}</td>${terms.map(([, i, j]) => { const d = q[i][j] - q0[i][j], rel = Math.abs(q0[i][j]) > 1e-9 * Math.abs(q0[0][0]);
            return `<td>${fmt(q[i][j] * f, 5)} <span class="delta-v">${rel ? (d >= 0 ? "+" : "−") + Math.abs(100 * d / q0[i][j]).toFixed(2) + "%" : (d >= 0 ? "+" : "−") + fmt(Math.abs(d) * f, 3)}</span></td>`; }).join("")}</tr>`; }).join("");
        return `<div class="tbl-wrap"><table><thead><tr><th class="l">Nominal ${fmtA0(a)}</th>${terms.map(t => `<th>${t[0]} <span class="unit">${u.modulus[1]}</span></th>`).join("")}</tr></thead><tbody>${rowsH}</tbody></table></div>`;
      }).join("");
    }
    out.innerHTML = html;
  }
  function runOrder() {
    const o = toolState.order; o.error = ""; o.result = null;
    if (!lam) { o.error = "Enter a valid stacking sequence first."; renderOrder(); return; }
    try { o.result = LL.stackingOrderSearch(lam, o.term, o.maximize); o.result.layup = state.layup; } catch (e) { o.error = e.message; }
    renderOrder();
  }
  function renderOrder() {
    const out = $("#to-out"); if (!out) return;
    const o = toolState.order, r = o.result, u = U(), f = u.Du[0], lab = o.term === "bend_twist" ? "|D16| + |D26|" : o.term;
    if (o.error) { out.innerHTML = `<p class="error-text">${esc(o.error)}</p>`; return; }
    if (!r) { out.innerHTML = ""; return; }
    const stale = r.layup !== state.layup ? `<p class="hint">These results are for ${esc(r.layup)}. Search again for the current layup.</p>` : "";
    out.innerHTML = `${stale}<p>${r.nOrders.toLocaleString()} distinct orders searched (${r.symmetric ? "half-stack, kept symmetric" : "full stack"}). ${r.nTies > 1 ? `${r.nTies} orders share the ${o.maximize ? "largest" : "smallest"} value.` : ""}</p>
      <div class="tbl-wrap"><table><thead><tr><th class="l">Rank</th><th class="l">Stacking sequence</th><th>${lab} <span class="unit">${u.Du[1]}</span></th><th>vs current</th><th></th></tr></thead><tbody>
      ${r.best.map((c, i) => `<tr><td class="l">${i + 1}</td><td class="l"><b>${esc(c.notation)}</b></td><td>${fmt(c.value * f, 5)}</td><td>${r.current ? (c.value / r.current >= 1 ? "+" : "−") + Math.abs(100 * (c.value / r.current - 1)).toFixed(1) + "%" : "—"}</td><td><button class="mini-btn" data-use="${esc(c.notation)}">Use</button></td></tr>`).join("")}
      <tr class="muted"><td class="l">Current</td><td class="l">${esc(LL.compactNotation(lam.plies.map(p => [p.angle, p.tag])))}</td><td>${fmt(r.current * f, 5)}</td><td></td><td></td></tr>
      <tr class="muted"><td class="l">Opposite extreme</td><td class="l">${esc(r.worst.notation)}</td><td>${fmt(r.worst.value * f, 5)}</td><td></td><td></td></tr>
      </tbody></table></div>`;
  }
  let lightJob = null;
  function runLight() {
    const L = toolState.light;
    if (L.running) { lightJob = null; L.running = false; L.progress = "Stopped."; renderLight(); return; }
    L.error = ""; L.result = null;
    const angles = Object.keys(L.angles).filter(a => L.angles[a]).map(Number);
    if (!angles.length) { L.error = "Pick at least one angle."; renderLight(); return; }
    if (!state.N.concat(state.M).some(x => x !== 0)) { L.error = "Set at least one load in the sidebar first."; renderLight(); return; }
    const mat = matOf(state.mats[0]), load = { N: state.N.slice(), M: state.M.slice(), dT: dT(), dC: state.dC };
    let it;
    try { it = LL.lightestLayupSteps(mat, load, { criterion: state.criterion, f12: state.f12 },
      { angles, balanced: L.balanced, allowOdd: L.odd, minFamily: L.rule10 ? 10 : 0, requiredR: L.R, maxPlies: L.maxPlies }); }
    catch (e) { L.error = e.message; renderLight(); return; }
    L.running = true; L.progress = "Searching…"; L.context = { criterion: state.criterion, mat: mat.name, R: L.R, rule10: L.rule10 };
    const job = {}; lightJob = job; renderLight();
    const step = () => {
      if (lightJob !== job) return;
      const t0 = performance.now();
      try {
        for (;;) {
          const r = it.next();
          if (r.done) { L.result = r.value; L.running = false; L.progress = ""; lightJob = null; renderLight(); return; }
          L.progress = `Searching ${r.value.n} plies… ${r.value.evaluated.toLocaleString()} layups checked`;
          if (performance.now() - t0 > 40) break;
        }
      } catch (e) { L.error = e.message; L.running = false; lightJob = null; renderLight(); return; }
      const pg = $("#tl-progress"); if (pg) pg.textContent = L.progress;
      setTimeout(step, 0);
    };
    setTimeout(step, 0);
  }
  function renderLight() {
    const out = $("#tl-out"), L = toolState.light; if (!out) return;
    const btn = $("#tl-run"); if (btn) btn.textContent = L.running ? "Stop" : "Find lightest layup";
    const pg = $("#tl-progress"); if (pg) pg.textContent = L.progress || "";
    if (L.error) { out.innerHTML = `<p class="error-text">${esc(L.error)}</p>`; return; }
    const r = L.result; if (!r) { out.innerHTML = ""; return; }
    const crit = LL.CRITERION_NAMES[L.context.criterion] || L.context.criterion;
    const best = Object.entries(r.bestByCount).map(([n, c]) => [+n, c]).sort((x, y) => x[0] - y[0]);
    const note = r.inPlane ? `<p class="hint">There are no moments, so the stacking order cannot change R; one order of each ply mix is shown. Reorder it freely (±45 outside is usual practice).</p>` : "";
    let head;
    if (r.nPlies) head = `<p><b>${r.nPlies} plies</b> is the fewest that reach R ≥ ${L.context.R} under ${esc(crit)} with ${esc(L.context.mat)} (${r.evaluated.toLocaleString()} layups checked).</p>`;
    else if (r.incomplete) head = `<p class="error-text">Stopped after ${r.evaluated.toLocaleString()} layups. Every layup up to ${r.searchedTo} plies was checked and none reached R ≥ ${L.context.R}. Use fewer angles or turn off "Allow a mid-plane ply" to search further.</p>`;
    else head = `<p class="error-text">No layup up to ${toolState.light.maxPlies} plies reaches R ≥ ${L.context.R} (${r.evaluated.toLocaleString()} checked).${best.length && best[best.length - 1][1].R < 0.9 * L.context.R && best.length > 2 && best[best.length - 1][1].R <= best[best.length - 3][1].R * 1.02 ? " R stops improving as plies are added, which usually means residual thermal stress governs; check the cure and service temperatures." : ""}</p>`;
    const fabA = LL.isFabric(matOf(state.mats[0]));
    out.innerHTML = head + note + (r.passing.length ? `<div class="tbl-wrap"><table><thead><tr><th class="l">Stacking sequence</th><th>R</th><th class="l">Mode</th><th class="l">Critical plies</th><th class="l">Family 0/±45/90</th><th></th></tr></thead><tbody>
      ${r.passing.map(c => `<tr><td class="l"><b>${esc(c.notation)}</b></td><td>${fmtR(c.R)}</td><td class="l">${esc(LL.modeLabel(c.mode, fabA))}</td><td class="l">${c.critical.join(", ")}</td><td class="l">${[c.family.p0, c.family.p45, c.family.p90].map(v => Math.round(v)).join("/")}</td><td><button class="mini-btn" data-use="${esc(c.notation)}">Use</button></td></tr>`).join("")}
      </tbody></table></div>` : "") +
      (best.length ? `<p class="hint">Best R at each ply count: ${best.map(([n, c]) => `${n}: ${fmtR(c.R)}`).join(", ")}.</p>` : "");
  }

  // ------------------------------------------------------------------ export
  function download(name, text, type) { saveFile(name, text, type); }
  const slug = () => state.layup.replace(/[^\w±.+-]+/g, "_").replace(/±/g, "pm").slice(0, 40) || "laminate";
  function exportJSON() {
    const r = res, clean = v => (typeof v === "number" && !isFinite(v) ? null : v);
    const out = { tool: VERSION + " (browser)", units: "MPa, mm, N/mm, N*mm/mm, degC", layup: state.layup, angles: lam.plies.map(p => p.angle),
      ply_materials: lam.plies.map(p => p.tag || "A"), materials: Object.fromEntries([...usedMaterials().entries()].map(([t, m]) => [t, LL.materialToRecord(m, "SI")])),
      load: { N: state.N, M: state.M, dT: dT(), dC: state.dC }, criterion: state.criterion, degradation: state.degradation,
      classification: r.cls, constants: r.constants, thermal: r.thermal, A: lam.A, B: lam.B, D: lam.D,
      plies: r.applied.plies.map((p, k) => ({ ply: k + 1, angle: p.angle, material: lam.plies[k].tag || "A", z: p.z, stress_12: p.stress_12, strain_12: p.strain_12, stress_xy: p.stress_xy, R: r.plyStrengths[k].R, mode: r.plyStrengths[k].mode })),
      comparison: r.comparison, progressive: r.progressive && { fpf: r.progressive.fpf, ultimate: r.progressive.ultimate, reason: r.progressive.reason,
        events: r.progressive.events.map(e => ({ step: e.step, R: e.R, plies: e.plies, modes: e.modes, detail: e.detail, trigger: e.trigger, coupling: e.coupling, interfaces: e.interfaces })) },
      design: r.design };
    download(`crago-cla_${slug()}.json`, JSON.stringify(out, (k, v) => clean(v), 2), "application/json");
  }

  // ---- workbook and MATLAB exports: one consistent unit set, so the matrices compose without conversion
  // (A = Σ Q̄ t, {ε⁰; κ} = [abd]{N; M}, ...). SI: N, mm, MPa, °C.  US: lbf, in, psi, °F.
  const LBF_ = 4.4482216152605, IN_ = 25.4;     // exact definitions: 1 lbf in N, 1 in in mm (psi = lbf/in², all factors derived from these)
  const XU = {
    SI: { name: "SI: N, mm, MPa, degC (strains in mm/mm)", stress: [1, "MPa"], len: [1, "mm"], Nr: [1, "N/mm"], Mr: [1, "N*mm/mm"], B: [1, "N"], D: [1, "N*mm"],
          a: [1, "mm/N"], b: [1, "1/N"], d: [1, "1/(N*mm)"], curv: [1, "1/mm"], dT: [1, "degC"], cte: [1, "1/degC"], strain: "mm/mm", temp: c => c, tunit: "degC", dens: [1, "g/cm^3"] },
    US: { name: "US: lbf, in, psi, degF (strains in in/in)", stress: [IN_ * IN_ / LBF_, "psi"], len: [1 / IN_, "in"], Nr: [IN_ / LBF_, "lbf/in"], Mr: [1 / LBF_, "in*lbf/in"],
          B: [1 / LBF_, "lbf"], D: [1 / (LBF_ * IN_), "lbf*in"], a: [LBF_ / IN_, "in/lbf"], b: [LBF_, "1/lbf"], d: [LBF_ * IN_, "1/(lbf*in)"],
          curv: [25.4, "1/in"], dT: [9 / 5, "degF"], cte: [5 / 9, "1/degF"], strain: "in/in", temp: c => c * 9 / 5 + 32, tunit: "degF", dens: [1 / 27.679905, "lb/in^3"] },
  };
  const VERSION = "Crago's CLA v0.10";
  function resultsModel() {
    const x = XU[state.units], r = res, mats = usedMaterials(), fam = LL.laminateFamily(lam.plies.map(p => p.angle), lam.plies.map(p => LL.isFabric(p.mat)));
    const sc = (M, f) => M.map(row => row.map(v => v * f));
    const ABDu = lam.ABD.map((row, i) => row.map((v, j) => v * (i < 3 && j < 3 ? x.Nr[0] : i >= 3 && j >= 3 ? x.D[0] : x.B[0])));
    const abdu = lam.abd.map((row, i) => row.map((v, j) => v * (i < 3 && j < 3 ? x.a[0] : i >= 3 && j >= 3 ? x.d[0] : x.b[0])));
    return { x, r, mats, fam, sc, ABDu, abdu, short: LL.compactNotation(lam.plies.map(p => [p.angle, p.tag])) };
  }
  function exportWorkbook() {
    const { x, r, mats, fam, sc, ABDu, abdu, short } = resultsModel(), u = x;
    const H = v => ({ v, style: "head" }), T = v => ({ v, style: "title" }), N = v => ({ v, style: "note" }), Bd = v => ({ v, style: "bold" });
    const c = r.constants, th = r.thermal, ap = r.applied, rs = r.residual, pr = r.progressive, fpf = r.comparison ? r.comparison[state.criterion] : null;
    const fpfFab = fpf && fpf.plies.length ? LL.isFabric(plyMat(fpf.plies[0] - 1)) : false;
    const now = new Date();
    const block = (title, M, unit, startRow) => [[Bd(`${title} (${unit})`)], ...M.map(row => [null, ...row])];
    // Summary
    const summary = [[T("Crago's CLA: laminate analysis results")], [N(`${VERSION}, exported ${now.toLocaleString()}`)], [N(`Units: ${x.name}. Every sheet uses this one set, so the matrices can be multiplied together directly.`)], [],
      [H("Input"), H("Value")],
      ["Stacking sequence (as typed)", state.layup], ["Expanded, ply 1 on top", lam.plies.map(p => LL.fmtAngle(p.angle) + (p.tag && p.tag !== "A" ? "@" + p.tag : "")).join("/")],
      ["Shorthand", short], ["Plies", lam.plies.length], [`Thickness (${u.len[1]})`, lam.h * u.len[0]],
      ["Family 0 / ±45 / 90 / other (%)", `${fam.p0.toFixed(2)} / ${fam.p45.toFixed(2)} / ${fam.p90.toFixed(2)} / ${fam.pOther.toFixed(2)}`],
      ...[...mats.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([t, m]) => [`Material ${t}`, m.name]),
      ...["Nx", "Ny", "Nxy"].map((k, i) => [`${k} (${u.Nr[1]})`, state.N[i] * u.Nr[0]]), ...["Mx", "My", "Mxy"].map((k, i) => [`${k} (${u.Mr[1]})`, state.M[i] * u.Mr[0]]),
      [`Stress-free (cure) temperature (${u.tunit})`, u.temp(state.Tcure)], [`Service temperature (${u.tunit})`, u.temp(state.Tservice)], [`Delta T (${u.dT[1]})`, dT() * u.dT[0]],
      ["Moisture change (mass fraction)", state.dC], ["Failure criterion", LL.CRITERION_NAMES[state.criterion]], ["Failed-ply stiffness factor", state.degradation], [],
      [H("Result"), H("Value")], ["Laminate type", r.cls.family],
      ["First-ply failure load factor R (applied load x R)", fpf ? fpf.R : null], ["Margin of safety R - 1", fpf && isFinite(fpf.R) ? fpf.R - 1 : null],
      ["First-ply failure: plies", fpf ? fpf.plies.join(", ") : ""], ["First-ply failure: mode", fpf ? LL.modeLabel(fpf.mode, fpfFab) : ""], ["First-ply failure: surface", fpf ? fpf.location : ""],
      ["Ultimate (last-ply) load factor", pr ? pr.ultimate : null],
      [`Ex (${u.stress[1]})`, c.Ex * u.stress[0]], [`Ey (${u.stress[1]})`, c.Ey * u.stress[0]], [`Gxy (${u.stress[1]})`, c.Gxy * u.stress[0]], ["nu_xy", c.nuxy], ["nu_yx", c.nuyx],
      [`alpha_x (${u.cte[1]})`, th.alpha_x * u.cte[0]], [`alpha_y (${u.cte[1]})`, th.alpha_y * u.cte[0]], [`alpha_xy (${u.cte[1]})`, th.alpha_xy * u.cte[0]], [],
      [H("Sheet"), H("Contents")], ["Plies", "Angle, material, thickness, z of top / mid / bottom of each ply"], ["Materials", "Lamina properties of each material used"],
      ["Q and Qbar", "[Q] of each material, [Qbar] and in-plane CTE of each ply"], ["ABD", "[A], [B], [D], the 6x6 [ABD] and its inverse [abd] (named ranges A_matrix, B_matrix, D_matrix, ABD, abd)"],
      ["Constants", "In-plane and flexural engineering constants, thermal expansion, thermal and applied force/moment resultants"],
      ["Response", "Mid-plane strains and curvatures; stresses and strains at top, mid and bottom of every ply (total, and residual alone)"],
      ["Failure", "Strength ratio per ply for the selected criterion; first-ply failure by every criterion"], ["Progressive", "Each failure event: load factor, plies, mode, stiffness and [A], [B], [D] after the event"]];
    // Plies
    const plies = [[T("Plies")], [N("Ply 1 is on top; z is measured from the mid-plane, positive downward (course convention).")], [],
      [H("Ply"), H("Angle (deg)"), H("Material"), H("Form"), H(`t (${u.len[1]})`), H(`z top (${u.len[1]})`), H(`z mid (${u.len[1]})`), H(`z bottom (${u.len[1]})`)],
      ...lam.plies.map((p, k) => [k + 1, p.angle, p.tag || "A", LL.isFabric(p.mat) ? "fabric" : "UD tape", p.t * u.len[0], lam.z[k] * u.len[0], (lam.z[k] + lam.z[k + 1]) / 2 * u.len[0], lam.z[k + 1] * u.len[0]])];
    // Materials
    const mlist = [...mats.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
    const mrowsDef = [["Name", m => m.name], ["Form", m => (LL.isFabric(m) ? "woven fabric (1 = warp, 2 = fill)" : "unidirectional tape")],
      [`E1 (${u.stress[1]})`, m => m.E1 * u.stress[0]], [`E2 (${u.stress[1]})`, m => m.E2 * u.stress[0]], [`G12 (${u.stress[1]})`, m => m.G12 * u.stress[0]], ["nu12", m => m.nu12],
      [`Xt (${u.stress[1]})`, m => m.Xt * u.stress[0]], [`Xc (${u.stress[1]})`, m => m.Xc * u.stress[0]], [`Yt (${u.stress[1]})`, m => m.Yt * u.stress[0]], [`Yc (${u.stress[1]})`, m => m.Yc * u.stress[0]], [`S12 (${u.stress[1]})`, m => m.S * u.stress[0]],
      ...["e1t", "e1c", "e2t", "e2c", "g12u"].map(k => [`${k} strain allowable (${u.strain})`, m => (m[k] == null ? LL.strainAllowables(m)[k] : m[k])]),
      [`alpha1 (${u.cte[1]})`, m => m.alpha1 * u.cte[0]], [`alpha2 (${u.cte[1]})`, m => m.alpha2 * u.cte[0]], ["beta1 (strain per mass fraction)", m => m.beta1], ["beta2", m => m.beta2],
      [`Ply thickness (${u.len[1]})`, m => m.t_ply * u.len[0]], [`Density (${u.dens[1]})`, m => (m.density ? m.density * u.dens[0] : null)], ["Source", m => m.source || ""]];
    const matsSheet = [[T("Materials")], [N("Strain allowables shown as strength / modulus when the material does not list its own.")], [],
      [H("Property"), ...mlist.map(([t]) => H(`Material ${t}`))], ...mrowsDef.map(([lab, f]) => [lab, ...mlist.map(([, m]) => f(m))])];
    // Q and Qbar
    const qs = [[T("[Q] and [Qbar]")], [N(`Stiffness in ${u.stress[1]}. Qbar rows/columns are x, y, xy (engineering shear strain).`)], []];
    mlist.forEach(([t, m]) => { qs.push(...block(`[Q] material ${t}`, sc(LL.makePly(0, m, m.t_ply).Q, u.stress[0]), u.stress[1]), []); });
    qs.push([H("Ply"), H("Angle (deg)"), H("Material"), H("Qbar11"), H("Qbar12"), H("Qbar16"), H("Qbar22"), H("Qbar26"), H("Qbar66"), H(`alpha_x (${u.cte[1]})`), H("alpha_y"), H("alpha_xy")]);
    lam.plies.forEach((p, k) => { const Q = p.Qbar, f = u.stress[0]; qs.push([k + 1, p.angle, p.tag || "A", Q[0][0] * f, Q[0][1] * f, Q[0][2] * f, Q[1][1] * f, Q[1][2] * f, Q[2][2] * f, ...p.axy.map(v => v * u.cte[0])]); });
    qs.push([]); lam.plies.forEach((p, k) => qs.push(...block(`[Qbar] ply ${k + 1} at ${LL.fmtAngle(p.angle)} deg`, sc(p.Qbar, u.stress[0]), u.stress[1]), []));
    // ABD (fixed layout so the defined names point at the right cells)
    const abd = [[T("Laminate stiffness")], [N("{N; M} = [ABD] {eps0; kappa}  and  {eps0; kappa} = [abd] {N; M}. Rows and columns are x, y, xy.")], [],
      [Bd(`[A] (${u.Nr[1]})`)], ...sc(lam.A, u.Nr[0]).map(row => [null, ...row]), [],
      [Bd(`[B] (${u.B[1]})`)], ...sc(lam.B, u.B[0]).map(row => [null, ...row]), [],
      [Bd(`[D] (${u.D[1]})`)], ...sc(lam.D, u.D[0]).map(row => [null, ...row]), [],
      [Bd(`[ABD] 6x6 (A block ${u.Nr[1]}, B blocks ${u.B[1]}, D block ${u.D[1]})`)], ...ABDu.map(row => [null, ...row]), [],
      [Bd(`[abd] = [ABD]^-1 (a block ${u.a[1]}, b blocks ${u.b[1]}, d block ${u.d[1]})`)], ...abdu.map(row => [null, ...row])];
    const names = [{ name: "A_matrix", sheet: "ABD", ref: "$B$5:$D$7" }, { name: "B_matrix", sheet: "ABD", ref: "$B$10:$D$12" },
      { name: "D_matrix", sheet: "ABD", ref: "$B$15:$D$17" }, { name: "ABD", sheet: "ABD", ref: "$B$20:$G$25" }, { name: "abd", sheet: "ABD", ref: "$B$28:$G$33" }];
    // Constants
    const cons = [[T("Engineering constants and thermal response")], [N("In-plane constants from [A]^-1 and flexural constants from [D]^-1, as in the course notes.")], [],
      [H("Quantity"), H("Value"), H("Unit")],
      ["Ex", c.Ex * u.stress[0], u.stress[1]], ["Ey", c.Ey * u.stress[0], u.stress[1]], ["Gxy", c.Gxy * u.stress[0], u.stress[1]], ["nu_xy", c.nuxy, ""], ["nu_yx", c.nuyx, ""],
      ["eta_xy,x (shear-extension)", c.eta_xs, ""], ["eta_xy,y", c.eta_ys, ""], ["Ex flexural", c.Exf * u.stress[0], u.stress[1]], ["Ey flexural", c.Eyf * u.stress[0], u.stress[1]],
      ["Gxy flexural", c.Gxyf * u.stress[0], u.stress[1]], ["nu_xy flexural", c.nuxyf, ""],
      ["alpha_x", th.alpha_x * u.cte[0], u.cte[1]], ["alpha_y", th.alpha_y * u.cte[0], u.cte[1]], ["alpha_xy", th.alpha_xy * u.cte[0], u.cte[1]],
      ["Free thermal curvature kappa_x per degree", th.kappa_x * u.curv[0] / u.dT[0], `${u.curv[1]} per ${u.dT[1]}`], ["kappa_y per degree", th.kappa_y * u.curv[0] / u.dT[0], ""], ["kappa_xy per degree", th.kappa_xy * u.curv[0] / u.dT[0], ""], [],
      [H("Thermal resultants at this Delta T"), H("x"), H("y"), H("xy")], [`N_T (${u.Nr[1]})`, ...ap.NT.map(v => v * u.Nr[0])], [`M_T (${u.Mr[1]})`, ...ap.MT.map(v => v * u.Mr[0])]];
    // Response
    const resp = [[T("Laminate response")], [N("Applied = mechanical loads plus residual (thermal and moisture) effects at R = 1. Residual = Delta T and moisture alone. Ply stresses use mechanical strains.")], [],
      [H(""), H("x"), H("y"), H("xy")],
      [`Mid-plane strain eps0, applied (${u.strain})`, ...ap.eps0], [`Curvature kappa, applied (${u.curv[1]})`, ...ap.kappa.map(v => v * u.curv[0])],
      [`Mid-plane strain eps0, residual only (${u.strain})`, ...rs.eps0], [`Curvature kappa, residual only (${u.curv[1]})`, ...rs.kappa.map(v => v * u.curv[0])], []];
    const respHead = [H("Ply"), H("Angle"), H("Material"), H("Surface"), H(`z (${u.len[1]})`), H(`sigma_x (${u.stress[1]})`), H("sigma_y"), H("tau_xy"), H(`sigma_1 (${u.stress[1]})`), H("sigma_2"), H("tau_12"),
      H(`eps_x total (${u.strain})`), H("eps_y total"), H("gamma_xy total"), H(`eps_1 mech (${u.strain})`), H("eps_2 mech"), H("gamma_12 mech")];
    const plyRows = R => R.plies.flatMap((p, k) => [0, 1, 2].map(q => [k + 1, p.angle, lam.plies[k].tag || "A", ["top", "mid", "bottom"][q], p.z[q] * u.len[0],
      ...p.stress_xy[q].map(v => v * u.stress[0]), ...p.stress_12[q].map(v => v * u.stress[0]), ...p.strain_xy[q], ...p.strain_12[q]]));
    resp.push([Bd("Applied (mechanical + residual)")], respHead, ...plyRows(ap), [], [Bd("Residual only (Delta T and moisture)")], respHead, ...plyRows(rs));
    // Failure
    const fail = [[T("Failure")], [N(r.hasMech ? `R scales the mechanical loads with residual stress held fixed; failure at load x R. Criterion: ${LL.CRITERION_NAMES[state.criterion]}.` : `No mechanical load entered; showing failure index under hygrothermal residual stress alone. Criterion: ${LL.CRITERION_NAMES[state.criterion]}.`)], [],
      [H("Ply"), H("Angle"), H("Material"), H("R"), H("Margin R - 1"), H("Mode"), H("Surface"), H("Failure index at applied load")],
      ...(r.hasMech
        ? r.plyStrengths.map((p, k) => [p.ply, p.angle, lam.plies[k].tag || "A", p.R, isFinite(p.R) ? p.R - 1 : null, LL.modeLabel(p.mode, LL.isFabric(lam.plies[k].mat)), p.location, p.fi])
        : r.applied.plies.map((p, k) => {
            const m = lam.plies[k].mat, noDis = new Set();
            let bj = 0, bfi = -1;
            [0, 1, 2].forEach(q => { const fi = LL.failureIndex(state.criterion, p.stress_12[q], p.strain_12[q], m, noDis, state.f12, 0); if (fi > bfi) { bfi = fi; bj = q; } });
            const md = bfi >= 1 ? LL.modeLabel(LL.governingMode(state.criterion, p.stress_12[bj], p.strain_12[bj], m, noDis, state.f12, 0), LL.isFabric(m)) : "";
            return [k + 1, p.angle, lam.plies[k].tag || "A", bfi >= 1 ? 0 : null, bfi >= 1 ? -1 : null, md, ["top", "mid", "bottom"][bj], bfi];
          })), [],
      [H("Criterion"), H("First-ply R"), H("Plies"), H("Mode"), H("Surface")],
      ...(r.comparison ? LL.CRITERIA.map(k => { const q = r.comparison[k]; const fab = q.plies.length ? LL.isFabric(lam.plies[q.plies[0] - 1].mat) : false; return [LL.CRITERION_NAMES[k], q.R, q.plies.join(", "), LL.modeLabel(q.mode, fab), q.location]; }) : [[N("No mechanical load, so criterion comparison by R does not apply.")]])];
    // Progressive
    const prog = [[T("Progressive failure")]];
    if (pr) {
      prog.push([N(`Ply-discount analysis, ${LL.CRITERION_NAMES[pr.criterion]}. Stiffness columns are after each event. Ultimate R = ${isFinite(pr.ultimate) ? pr.ultimate : "none (no collapse)"}; ${pr.reason || ""}`)], [],
        [H("Event"), H("R"), H("Plies"), H("Mode"), H("Trigger"), H(`Ex after (${u.stress[1]})`), H("Ey after"), H("Gxy after"), H("nu_xy after"), H("Ex before"), H("Ey before"), H("Gxy before"), H("nu_xy before")],
        ...pr.events.map(e => [e.step, e.R, e.plies.join(", "), e.detail || e.mode, e.trigger, e.after.Ex * u.stress[0], e.after.Ey * u.stress[0], e.after.Gxy * u.stress[0], e.after.nuxy,
          e.before.Ex * u.stress[0], e.before.Ey * u.stress[0], e.before.Gxy * u.stress[0], e.before.nuxy]), []);
      pr.events.forEach(e => { if (!e.A) return;
        prog.push([Bd(`After event ${e.step} (R = ${+e.R.toPrecision(6)}): [A] ${u.Nr[1]}, [B] ${u.B[1]}, [D] ${u.D[1]}`)],
          ...[0, 1, 2].map(i => [null, ...e.A[i].map(v => v * u.Nr[0]), null, ...e.B[i].map(v => v * u.B[0]), null, ...e.D[i].map(v => v * u.D[0])]), []); });
    } else prog.push([N("No mechanical load, so no progressive analysis.")]);
    const wide = [34, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16];
    const bytes = LLXLSX.workbook([
      { name: "Summary", rows: summary, widths: [48, 40] }, { name: "Plies", rows: plies, widths: [8, 12, 10, 10, 14, 14, 14, 14] },
      { name: "Materials", rows: matsSheet, widths: [34, 30, 30, 30, 30] }, { name: "Q and Qbar", rows: qs, widths: [28, 14, 10, 16, 16, 16, 16, 16, 16, 16, 16, 16] },
      { name: "ABD", rows: abd, widths: [44, 18, 18, 18, 18, 18, 18] }, { name: "Constants", rows: cons, widths: [40, 18, 18, 18] },
      { name: "Response", rows: resp, widths: wide }, { name: "Failure", rows: fail, widths: [22, 12, 12, 14, 14, 26, 10, 16] },
      { name: "Progressive", rows: prog, widths: [14, 14, 14, 30, 24, 16, 16, 16, 16, 16, 16, 16, 16] }], names, { title: `Crago's CLA ${state.layup}`, creator: VERSION });
    downloadBytes(`crago-cla_${slug()}.xlsx`, bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  }
  function exportMatlab() {
    const { x, r, mats, fam, sc, ABDu, abdu, short } = resultsModel(), u = x;
    const num = v => (v === null || v === undefined ? "NaN" : !isFinite(v) ? (Number.isNaN(v) ? "NaN" : v > 0 ? "Inf" : "-Inf") : String(v));
    const mat = M => "[" + M.map(row => row.map(num).join(" ")).join("; ") + "]";
    const vec = v => "[" + v.map(num).join(" ") + "]";
    const str = t => "'" + String(t).replace(/'/g, "''").replace(/[^\x20-\x7E]/g, ch => ({ "±": "+/-", "∓": "-/+", "°": "deg", "₂": "_2" }[ch] || "?")) + "'";
    const c = r.constants, th = r.thermal, ap = r.applied, pr = r.progressive, fpf = r.comparison[state.criterion];
    const L = [`% Crago's CLA results for ${state.layup.replace(/[^\x20-\x7E]/g, "?")}`, `% ${VERSION}, exported ${new Date().toISOString()}`,
      `% Units: ${x.name}. One consistent set, so e.g. cls.A == sum(Qbar*t) and [eps0; kappa] = cls.abd*[N; M].`, `% Run this file (or load it with run('...')) to create the struct cls.`, "",
      "cls = struct();", `cls.units = ${str(x.name)};`, `cls.layup = ${str(state.layup)};`, `cls.shorthand = ${str(short)};`,
      `cls.angles = ${vec(lam.plies.map(p => p.angle))};   % deg, ply 1 on top`, `cls.material_tag = ${str(lam.plies.map(p => p.tag || "A").join(""))};`,
      `cls.t = ${vec(lam.plies.map(p => p.t * u.len[0]))};   % ${u.len[1]}`, `cls.z = ${vec(lam.z.map(v => v * u.len[0]))};   % ${u.len[1]}, ply interfaces from top (z positive down)`,
      `cls.h = ${num(lam.h * u.len[0])};`, `cls.family = ${vec([fam.p0, fam.p45, fam.p90, fam.pOther])};   % percent 0, +/-45, 90, other`, "",
      `cls.A = ${mat(sc(lam.A, u.Nr[0]))};   % ${u.Nr[1]}`, `cls.B = ${mat(sc(lam.B, u.B[0]))};   % ${u.B[1]}`, `cls.D = ${mat(sc(lam.D, u.D[0]))};   % ${u.D[1]}`,
      `cls.ABD = ${mat(ABDu)};`, `cls.abd = ${mat(abdu)};   % inverse of ABD`, "",
      `cls.Qbar = zeros(3,3,${lam.plies.length});   % ${u.stress[1]}`, ...lam.plies.map((p, k) => `cls.Qbar(:,:,${k + 1}) = ${mat(sc(p.Qbar, u.stress[0]))};`),
      `cls.alpha_xy_ply = ${mat(lam.plies.map(p => p.axy.map(v => v * u.cte[0])))};   % ${u.cte[1]}, one row per ply`, "",
      ...[...mats.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).flatMap(([t, m]) => [`cls.material.${t}.name = ${str(m.name)};`,
        `cls.material.${t}.Q = ${mat(sc(LL.makePly(0, m, m.t_ply).Q, u.stress[0]))};   % ${u.stress[1]}`,
        `cls.material.${t}.E1 = ${num(m.E1 * u.stress[0])}; cls.material.${t}.E2 = ${num(m.E2 * u.stress[0])}; cls.material.${t}.G12 = ${num(m.G12 * u.stress[0])}; cls.material.${t}.nu12 = ${num(m.nu12)};`,
        `cls.material.${t}.strength = ${vec([m.Xt, m.Xc, m.Yt, m.Yc, m.S].map(v => v * u.stress[0]))};   % Xt Xc Yt Yc S12, ${u.stress[1]}`,
        `cls.material.${t}.alpha12 = ${vec([m.alpha1, m.alpha2].map(v => v * u.cte[0]))};   % ${u.cte[1]}`]), "",
      `cls.constants = struct('Ex', ${num(c.Ex * u.stress[0])}, 'Ey', ${num(c.Ey * u.stress[0])}, 'Gxy', ${num(c.Gxy * u.stress[0])}, 'nuxy', ${num(c.nuxy)}, 'nuyx', ${num(c.nuyx)}, ...`,
      `    'Exf', ${num(c.Exf * u.stress[0])}, 'Eyf', ${num(c.Eyf * u.stress[0])}, 'Gxyf', ${num(c.Gxyf * u.stress[0])}, 'nuxyf', ${num(c.nuxyf)});`,
      `cls.alpha = ${vec([th.alpha_x, th.alpha_y, th.alpha_xy].map(v => v * u.cte[0]))};   % ${u.cte[1]}`, "",
      `cls.load.N = ${vec(state.N.map(v => v * u.Nr[0]))};   % ${u.Nr[1]}`, `cls.load.M = ${vec(state.M.map(v => v * u.Mr[0]))};   % ${u.Mr[1]}`,
      `cls.load.dT = ${num(dT() * u.dT[0])};   % ${u.dT[1]}`, `cls.load.dC = ${num(state.dC)};`,
      `cls.NT = ${vec(ap.NT.map(v => v * u.Nr[0]))}; cls.MT = ${vec(ap.MT.map(v => v * u.Mr[0]))};`,
      `cls.eps0 = ${vec(ap.eps0)};   % applied incl. residual`, `cls.kappa = ${vec(ap.kappa.map(v => v * u.curv[0]))};   % ${u.curv[1]}`, "",
      `% ply results: (ply, surface 1=top 2=mid 3=bottom, component)`,
      `cls.stress_xy = zeros(${lam.plies.length},3,3); cls.stress_12 = cls.stress_xy; cls.strain_xy = cls.stress_xy; cls.strain_12 = cls.stress_xy;`,
      ...ap.plies.flatMap((p, k) => [0, 1, 2].map(q => `cls.stress_xy(${k + 1},${q + 1},:) = ${vec(p.stress_xy[q].map(v => v * u.stress[0]))}; cls.stress_12(${k + 1},${q + 1},:) = ${vec(p.stress_12[q].map(v => v * u.stress[0]))}; cls.strain_xy(${k + 1},${q + 1},:) = ${vec(p.strain_xy[q])}; cls.strain_12(${k + 1},${q + 1},:) = ${vec(p.strain_12[q])};`)), "",
      `cls.failure.criterion = ${str(state.criterion)};`, `cls.failure.R_ply = ${vec(r.plyStrengths.map(p => p.R))};`,
      `cls.failure.fpf_R = ${num(fpf ? fpf.R : NaN)};`, `cls.failure.ultimate_R = ${num(pr ? pr.ultimate : NaN)};`];
    if (pr) pr.events.forEach((e, i) => L.push(`cls.events(${i + 1}).R = ${num(e.R)}; cls.events(${i + 1}).plies = ${vec(e.plies)}; cls.events(${i + 1}).mode = ${str(e.mode)};`,
      `cls.events(${i + 1}).A = ${mat(sc(e.A, u.Nr[0]))}; cls.events(${i + 1}).B = ${mat(sc(e.B, u.B[0]))}; cls.events(${i + 1}).D = ${mat(sc(e.D, u.D[0]))};`));
    download(`crago_cla_${slug().replace(/[^\w]/g, "_")}.m`, L.join("\n") + "\n", "text/plain");
  }

  // ------------------------------------------------------------------ shell FE model from a NASTRAN / PATRAN bulk data file
  // The solve runs in a background worker built from this page's own engine.js and fem.js, so a big model does not
  // freeze the page; if the browser refuses the worker, it runs on the page instead.
  const FE_SAMPLES = [["", "None"], ["tube", "Design-project tube, current laminate"], ["plate", "Plate under pressure, current laminate"], ["roof", "Scordelis–Lo roof (benchmark)"]];
  function femToolHTML() {
    const f = toolState.fem, u = U();
    const sel = (id, opts, v, lab) => `<div class="field"><label for="${id}">${lab}</label><select id="${id}">${opts.map(([k, t]) => `<option value="${k}"${k === v ? " selected" : ""}>${t}</option>`).join("")}</select></div>`;
    return `<div class="tool" id="tool-fem"><h3>Shell model from PATRAN or NASTRAN: a finite element check</h3>
        <p class="hint">Open a NASTRAN bulk data file (.bdf, .dat or .nas, as PATRAN, Femap, HyperMesh or Simcenter write it) meshed with CQUAD4 and CTRIA3 shells. The app solves it with its own laminated shell elements (linear static, like SOL 101) and checks every ply of every element with the sidebar criterion. It reads PCOMP, PSHELL, MAT8 and MAT1 properties; FORCE, MOMENT, PLOAD4 (including angled pressure), PLOAD, GRAV and LOAD combinations; SPC, SPC1 and SPCD supports; RBE2 and RBE3; TEMP and TEMPD; coordinate systems; and every subcase. Results are in the file's own units. Cards it does not use are listed and skipped. The file stays on your computer.</p>
        <p class="hint">Temperatures: as the cure residual, each ply carries the residual stress of its free laminate, as elsewhere in the app (the part was cured, then mounted). As a load, the change acts like a NASTRAN TEMPD and the supports resist it. The file's own TEMP and TEMPD loads always apply. Use the file's temperature units.</p>
        <div class="fields three">
          <div class="field"><label for="tf-file">Model file <span class="unit">.bdf .dat .nas</span></label><input id="tf-file" type="file" accept=".bdf,.dat,.nas,.bulk,.blk,.txt"></div>
          ${sel("tf-sample", FE_SAMPLES, f.sample, "Sample model")}
          ${sel("tf-dt", [["residual", `Sidebar ΔT ${fmt(dT() * u.dtemp[0], 4)} ${u.dtemp[1]} as the cure residual`], ["load", `Sidebar ΔT ${fmt(dT() * u.dtemp[0], 4)} ${u.dtemp[1]} as a load on every element`], ["file", "Only the file's TEMP and TEMPD cards"]], f.dTmode, "Temperatures")}
          ${!f.sample && f.text ? sel("tf-ftemp", [["auto", `Same as top bar (${u.tempUnit})`], ["C", "SI file (°C)"], ["F", "US file (°F)"]], f.fileTemp || "auto", "File temperature units") : ""}
        </div>
        <div class="row-actions"><button class="btn" id="tf-f06">Download .f06</button><button class="btn" id="tf-bdf">Download the .bdf</button><span class="tool-progress" id="tf-progress" aria-live="polite"></span></div>
        <div id="tf-out"></div></div>`;
  }
  function wireFem(el) {
    const f = toolState.fem;
    $("#tf-file", el).addEventListener("change", async e => {
      const file = e.target.files && e.target.files[0]; if (!file) return;
      try { Object.assign(f, { text: await file.text(), name: file.name, sample: "", sel: null, sid: null, view: null, error: "" }); }
      catch (err) { f.error = "Could not read the file: " + err.message; }
      const s = $("#tf-sample"); if (s) s.value = "";
      const tools = $("#panel-tools"); if (tools) tools.dataset.built = "";
      tabTools(tools);
    });
    $("#tf-sample", el).addEventListener("change", e => { Object.assign(f, { sample: e.target.value, text: "", name: "", sel: null, sid: null, view: null, error: "" }); const tools = $("#panel-tools"); if (tools) tools.dataset.built = ""; tabTools(tools); });
    $("#tf-dt", el).addEventListener("change", e => { f.dTmode = e.target.value; renderFem(); });
    const ft = $("#tf-ftemp", el); if (ft) ft.addEventListener("change", e => { f.fileTemp = e.target.value; renderFem(); });
    $("#tf-f06", el).addEventListener("click", femF06);
    $("#tf-bdf", el).addEventListener("click", () => { const t = femText(); if (!t) { toast("Load a model or pick a sample first"); return; } download(femFileName(".bdf"), t, "text/plain"); });
    const out = $("#tf-out", el);
    out.addEventListener("change", e => {
      if (e.target.id === "tf-sid") { f.sid = +e.target.value; f.sel = null; drawFemOut(); }
    });
    out.addEventListener("click", e => {
      const b = e.target.closest("[data-fe]"); if (b) { const [k, v] = b.dataset.fe.split(":"); if (k === "color") f.color = v; if (k === "deform") f.deform = v === "on"; if (k === "reset") f.view = null; drawFemOut(); return; }
      const r = e.target.closest("[data-eid]"); if (r) { f.sel = +r.dataset.eid; drawFemOut(); }
    });
    out.addEventListener("keydown", e => { const r = e.target.closest("[data-eid]"); if (r && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); f.sel = +r.dataset.eid; drawFemOut(); } });
  }
  const femFileName = ext => (toolState.fem.name ? toolState.fem.name.replace(/\.[^.]+$/, "") : "crago_cla_" + (toolState.fem.sample || "model")).replace(/[^\w.-]+/g, "_") + ext;
  // the deck to solve: the loaded file, or a sample built from the current laminate in the page's units
  function femText() {
    const f = toolState.fem; if (f.text) return f.text; if (!f.sample) return "";
    const us = state.units === "US", units = us ? "US" : "SI", L = us ? 1 / 25.4 : 1, F = us ? 1 / 4.4482216152605 : 1;
    if (f.sample === "roof") return LLFEM.scordelisLoBdf(12);
    if (!lam) throw new Error("Enter a valid stacking sequence first: the sample model uses the current laminate.");
    const plies = lam.plies.map(p => ({ angle: p.angle, mat: p.mat, t: p.t }));
    if (f.sample === "tube") {
      const t = toolState.tube;
      return LLFEM.tubeBdf({ plies, units, OD: t.OD * L, L: t.L * L, T: t.T * F * L, P: t.P * F, V: t.V * F, angled: [t.V * F, 0, 0.6, -0.8], nCirc: 36, nLen: 24 });
    }
    return LLFEM.plateBdf({ plies, units, a: us ? 12 : 300, b: us ? 8 : 200, nx: 18, ny: 12, bc: "ss", pressure: us ? -10 : -0.07,
      title: "Simply supported laminated plate", label: `Uniform pressure, ${us ? "10 psi" : "0.07 MPa"} downward (-z)` });
  }
  let femWorkerObj = null, femJobId = 0, femFull = null;
  // runs inside the worker (its source is copied into the worker script)
  function femWorkerMain() {
    let last = null;
    self.onmessage = e => {
      const d = e.data;
      try {
        if (d.cmd === "solve") {
          last = LLFEM.solve(LLFEM.readBdf(d.text), Object.assign({}, d.opts, { onProgress: (stage, x) => self.postMessage({ id: d.id, stage, x }) }));
          self.postMessage({ id: d.id, result: LLFEM.pack(last) });
        } else if (d.cmd === "f06") self.postMessage({ id: d.id, text: LLFEM.f06(last, d.opts) });
      } catch (err) { self.postMessage({ id: d.id, error: String((err && err.message) || err) }); }
    };
  }
  function femWorker() {
    if (femWorkerObj !== null) return femWorkerObj;
    try {
      const src = ["src-engine", "src-fem"].map(id => document.getElementById(id).textContent).join("\n;\n") + `\n;(${femWorkerMain.toString()})();`;
      femWorkerObj = new Worker(URL.createObjectURL(new Blob([src], { type: "text/javascript" })));
    } catch (e) { femWorkerObj = false; }
    return femWorkerObj;
  }
  // one request at a time: a new solve stops the one still running
  function femCall(msg, onProgress) {
    const id = ++femJobId;
    if (msg.cmd === "solve" && femWorkerObj && toolState.fem.running) { femWorkerObj.terminate(); femWorkerObj = null; }
    return new Promise((resolve, reject) => {
      const onPage = () => setTimeout(() => {
        try {
          if (msg.cmd === "solve") { femFull = LLFEM.solve(LLFEM.readBdf(msg.text), msg.opts); resolve({ id, result: LLFEM.pack(femFull) }); }
          else resolve({ id, text: LLFEM.f06(femFull, msg.opts) });
        } catch (e) { reject(e); }
      }, 30);
      const w = femWorker(); if (!w) { onPage(); return; }
      w.onmessage = e => { const d = e.data; if (d.id !== id) return; if (d.stage) onProgress && onProgress(d.stage, d.x); else if (d.error) reject(new Error(d.error)); else resolve(d); };
      w.onerror = ev => { ev.preventDefault(); w.terminate(); femWorkerObj = false; onPage(); };
      w.postMessage(Object.assign({ id }, msg));
    });
  }
  function femProgress(msg) { const p = $("#tf-progress"); if (p) p.textContent = msg || ""; }
  function renderFem() {
    const out = $("#tf-out"), f = toolState.fem; if (!out) return;
    let text;
    try { text = femText(); } catch (e) { out.innerHTML = `<p class="error-text">${esc(e.message)}</p>`; return; }
    if (f.error) { out.innerHTML = `<p class="error-text">${esc(f.error)}</p>`; return; }
    if (!text) { out.innerHTML = `<p class="hint">No model loaded. Open a .bdf file, or pick a sample to see how it works. The tube and plate samples are built from the current laminate, temperatures and tube loads, in the units chosen at the top of the page.</p>`; return; }
    const useF = f.sample || !f.fileTemp || f.fileTemp === "auto" ? state.units === "US" : f.fileTemp === "F";
    const dTu = +(dT() * (useF ? 9 / 5 : 1)).toPrecision(9);
    const opts = { criterion: state.criterion, f12: state.f12, dT: f.dTmode === "load" ? dTu : 0, residualDT: f.dTmode === "residual" ? dTu : 0 };
    const key = [text.length, hashText(text), opts.criterion, opts.f12, opts.dT, opts.residualDT].join("|");
    if (key === f.key && f.result) { drawFemOut(); return; }
    if (key === f.pending) return;
    f.pending = key; f.running = true; f.runError = "";
    if (!f.result) out.innerHTML = `<p class="hint">Solving…</p>`;
    femProgress("Reading the model…");
    const t0 = performance.now();
    femCall({ cmd: "solve", text, opts }, (stage, x) => femProgress(`${stage}${x > 0 && x < 1 ? ` ${Math.round(100 * x)}%` : ""}…`)).then(d => {
      if (f.pending !== key) return;
      Object.assign(f, { result: d.result, key, pending: "", running: false, seconds: (performance.now() - t0) / 1000, solvedText: text });
      if (!d.result.subcases.some(s => s.sid === f.sid)) f.sid = d.result.subcases.length ? d.result.subcases[0].sid : null;
      femProgress(""); drawFemOut();
    }, e => {
      if (f.pending !== key) return;
      Object.assign(f, { result: null, key, pending: "", running: false, runError: e.message });
      femProgress(""); drawFemOut();
    });
  }
  function hashText(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
  async function femF06() {
    const f = toolState.fem; if (!f.result) { toast("Load a model or pick a sample first"); return; }
    if (f.running) { toast("Wait for the analysis to finish"); return; }
    femProgress("Writing the .f06…");
    try {
      const d = await femCall({ cmd: "f06", opts: { version: VERSION.replace("Crago's CLA ", "CRAGO'S CLA "), units: f.sample ? (state.units === "US" ? "in, lbf, psi, °F" : "mm, N, MPa, °C") : "" } });
      download(femFileName(".f06"), d.text, "text/plain");
    } catch (e) { toast(e.message); }
    femProgress("");
  }
  // ---- results: summary, 3D view, element and ply tables
  function femSub() { const f = toolState.fem, r = f.result; return r ? r.subcases.find(s => s.sid === f.sid) || r.subcases[0] : null; }
  const femMargin = R => (isFinite(R) ? (R - 1 >= 0 ? "+" : "−") + Math.abs(R - 1).toFixed(3) : "∞");
  const femPlyName = pl => `${pl.ply} (${fmtA(pl.angle)})`;
  function drawFemOut() {
    const out = $("#tf-out"), f = toolState.fem; if (!out) return;
    if (f.runError) { out.innerHTML = `<p class="error-text">${esc(f.runError)}</p>`; return; }
    const r = f.result; if (!r) return;
    const sc = femSub(); if (!sc) { out.innerHTML = `<p class="error-text">The file has no subcases to solve.</p>`; return; }
    const els = r.elements, res = sc.results, idx = new Map(els.map((e, i) => [e.eid, i]));
    if (f.sel !== null && !idx.has(f.sel)) f.sel = null;
    const ci = sc.critical !== null ? idx.get(sc.critical) : -1, cr = ci >= 0 ? res[ci] : null, ce = ci >= 0 ? els[ci] : null;
    const secOf = pid => r.sections.find(s => s.pid === pid);
    const ign = Object.entries(r.ignored);
    const eq = sc.applied.map((v, i) => v + sc.reactionSum[i]), aMax = Math.max(...sc.applied.map(Math.abs), ...sc.reactionSum.map(Math.abs), 1e-30);
    const eqOK = Math.max(...eq.map(Math.abs)) <= 1e-6 * aMax;
    const nd = r.gids.length, dmax = (() => { let m = 0, g = 0; for (let i = 0; i < nd; i++) { const d = Math.hypot(sc.disp[6 * i], sc.disp[6 * i + 1], sc.disp[6 * i + 2]); if (d > m) { m = d; g = i; } } return [m, g]; })();
    const crit = cr ? `<p class="fe-crit"><b>Lowest R = ${fmtR(cr.R)}</b> (margin ${femMargin(cr.R)}) in ${ce.kind === "QUAD4" ? "CQUAD4" : "CTRIA3"} ${ce.eid}, ply ${femPlyName(cr.plies[cr.ply - 1] || { ply: cr.ply, angle: 0 })} at its ${esc(cr.location)} face: ${esc(cr.mode === "Yield" ? "von Mises yield" : LL.modeLabel(cr.mode, false))}.
        ${cr.R < 1 ? `<span class="warn-text">First-ply failure is predicted below the applied loads.</span>` : ""}</p>` : `<p class="fe-crit">No ply fails under any multiple of this subcase's mechanical loads${res.some(e => e.note) ? " (some properties have no strengths)" : ""}.</p>`;
    const subSel = r.subcases.length > 1 ? `<div class="field"><label for="tf-sid">Subcase</label><select id="tf-sid">${r.subcases.map(s => `<option value="${s.sid}"${s.sid === sc.sid ? " selected" : ""}>${s.sid}${s.label ? ": " + esc(s.label) : ""}</option>`).join("")}</select></div>` : "";
    const ranked = res.map((e, i) => [e, i]).filter(([e]) => isFinite(e.R)).sort((a, b) => a[0].R - b[0].R).slice(0, 12);
    if (f.sel === null && ce) f.sel = ce.eid;
    const si = f.sel !== null ? idx.get(f.sel) : -1, se = si >= 0 ? els[si] : null, sr = si >= 0 ? res[si] : null;
    const F8 = ["Nx", "Ny", "Nxy", "Mx", "My", "Mxy", "Qx", "Qy"];
    const plyTable = se ? `<h4>${se.kind === "QUAD4" ? "CQUAD4" : "CTRIA3"} ${se.eid}: ${secOf(se.pid).kind} ${se.pid}${sr.dT ? `, ΔT ${fmt(sr.dT, 4)}` : ""}, material axis at ${fmt(se.phi, 4)}° to the element x axis</h4>
        <div class="tbl-wrap"><table><thead><tr>${F8.map(k => `<th>${k}</th>`).join("")}</tr></thead><tbody><tr>${sr.forces.map(v => `<td>${fmt(v, 4)}</td>`).join("")}</tr></tbody></table></div>
        <div class="tbl-wrap fe-plies"><table><thead><tr><th>Ply</th><th>Angle</th><th>σ₁</th><th>σ₂</th><th>τ₁₂</th><th>R</th><th class="l">Face</th><th class="l">Mode</th></tr></thead><tbody>
        ${sr.plies.map(p => `<tr class="${p.ply === sr.ply && isFinite(sr.R) ? "crit" : ""}"><td>${secOf(se.pid).kind === "PSHELL" ? esc(p.loc) : p.ply}</td><td>${secOf(se.pid).kind === "PSHELL" ? "–" : fmtA(p.angle)}</td>${p.s.map(v => `<td>${fmt(v, 4)}</td>`).join("")}
          <td>${isFinite(p.R) ? `<b>${fmtR(p.R)}</b>` : "∞"}</td><td class="l">${esc(p.loc || "")}</td><td class="l">${esc(p.mode === "Yield" ? "Yield" : p.mode ? LL.modeLabel(p.mode, false) : "")}</td></tr>`).join("")}
        </tbody></table></div><p class="hint">Stresses at the ply's mid-thickness in fiber axes (1 along the fiber), total of mechanical and thermal. R is checked at the ply's top and bottom faces; face is in the element's normal direction (ply 1 is on the bottom).</p>` : "";
    out.innerHTML = `<p class="fe-sum">${esc(r.summary)}${r.title ? ` · ${esc(r.title)}` : ""}. ${r.dofs.toLocaleString()} degrees of freedom, solved in ${f.seconds < 10 ? f.seconds.toFixed(1) : Math.round(f.seconds)} s with ${esc(LL.CRITERION_NAMES[r.criterion])}.</p>
      ${ign.length ? `<p class="hint">Skipped cards: ${ign.map(([k, v]) => `${esc(k)} (${v})`).join(", ")}.</p>` : ""}
      ${r.warnings.concat(sc.notes).map(w => `<p class="warn-text">${esc(w)}</p>`).join("")}
      ${crit}
      <div class="fields three fe-bar">${subSel}
        <div class="field"><span class="flabel">Color by</span><div class="seg small" role="group" aria-label="Color the elements by"><button data-fe="color:R" aria-pressed="${f.color === "R"}">Strength ratio R</button><button data-fe="color:disp" aria-pressed="${f.color === "disp"}">Displacement</button></div></div>
        <div class="field"><span class="flabel">Shape</span><div class="seg small" role="group" aria-label="Deformed shape"><button data-fe="deform:off" aria-pressed="${!f.deform}">Undeformed</button><button data-fe="deform:on" aria-pressed="${f.deform}">Deformed</button></div></div>
      </div>
      <div class="fe-views">
        <figure class="cad-fig fe-fig"><canvas id="tf-canvas" aria-label="3D view of the shell model, colored by ${f.color === "R" ? "strength ratio" : "displacement"}. Drag to turn it, scroll to zoom, click an element to see its plies." role="img"></canvas>
          <figcaption id="tf-legend"></figcaption></figure>
        <div class="fe-side">
          <table class="kv"><tbody>
            <tr><td class="l">Largest displacement</td><td>${fmt(dmax[0], 4)} at grid ${r.gids[dmax[1]]}</td></tr>
            <tr><td class="l">Applied load, resultant at the origin</td><td>F (${sc.applied.slice(0, 3).map(v => fmt(v, 4)).join(", ")})<br>M (${sc.applied.slice(3).map(v => fmt(v, 4)).join(", ")})</td></tr>
            <tr><td class="l">Reactions</td><td>F (${sc.reactionSum.slice(0, 3).map(v => fmt(v, 4)).join(", ")})<br>M (${sc.reactionSum.slice(3).map(v => fmt(v, 4)).join(", ")})</td></tr>
            <tr><td class="l">Equilibrium</td><td>${eqOK ? "Loads and reactions balance" : `<span class="warn-text">Out of balance by ${eq.map(v => fmt(v, 3)).join(", ")}</span>`}</td></tr>
            <tr><td class="l">Temperatures</td><td>${sc.thermal && f.dTmode === "residual" && state.Tservice !== state.Tcure ? "File loads and the cure residual" : sc.thermal ? "Temperature loads" : f.dTmode === "residual" && state.Tservice !== state.Tcure ? "Cure residual" : "None"}${sc.thermal || (f.dTmode === "residual" && state.Tservice !== state.Tcure) ? ", held fixed in R" : ""}</td></tr>
          </tbody></table>
          <h4>Lowest strength ratios</h4>
          <div class="tbl-wrap"><table class="fe-rank"><thead><tr><th class="l">Element</th><th>R</th><th>Margin</th><th>Ply</th><th class="l">Face</th><th class="l">Mode</th></tr></thead><tbody>
          ${ranked.map(([e, i]) => `<tr data-eid="${els[i].eid}" tabindex="0" class="${els[i].eid === f.sel ? "sel" : ""}" aria-selected="${els[i].eid === f.sel}" title="Show this element's plies"><td class="l">${els[i].eid}</td><td><b>${fmtR(e.R)}</b></td><td>${femMargin(e.R)}</td><td>${e.plies[e.ply - 1] && secOf(els[i].pid).kind === "PCOMP" ? femPlyName(e.plies[e.ply - 1]) : esc(e.location)}</td><td class="l">${esc(e.location)}</td><td class="l">${esc(e.mode === "Yield" ? "Yield" : LL.modeLabel(e.mode, false))}</td></tr>`).join("") || `<tr><td class="l" colspan="6">No strengths in the model</td></tr>`}
          </tbody></table></div>
        </div>
      </div>
      ${plyTable}`;
    drawFem();
  }
  // ---- 3D view on a canvas: orthographic, painter's order, drag to turn, wheel to zoom, click to pick
  const hexRGB = h => { h = h.trim(); if (h[0] === "#" && h.length === 4) h = "#" + [...h.slice(1)].map(c => c + c).join(""); const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const mixRGB = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  function femProject(f, r) {
    const v = f.view || (f.view = { yaw: -0.65, pitch: 0.42, zoom: 1, pan: [0, 0] });
    const cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), cp = Math.cos(v.pitch), sp = Math.sin(v.pitch);
    // centre and size from the undeformed grids that carry elements
    if (!r._box) { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < r.gids.length; i++) if (r.used[i]) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], r.xyz[3 * i + k]); hi[k] = Math.max(hi[k], r.xyz[3 * i + k]); }
      r._box = { c: lo.map((l, k) => (l + hi[k]) / 2), size: Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1 }; }
    return (x, y, z) => { const X = x - r._box.c[0], Y = y - r._box.c[1], Z = z - r._box.c[2];
      const x1 = X * cy - Y * sy, y1 = X * sy + Y * cy; return [x1, Z * cp + y1 * sp, y1 * cp - Z * sp]; };   // screen right, screen up, depth (away)
  }
  function drawFem() {
    const f = toolState.fem, r = f.result, sc = femSub(), cv = $("#tf-canvas"); if (!cv || !r || !sc) return;
    const css = getComputedStyle(document.documentElement), col = k => hexRGB(css.getPropertyValue(k) || "#888");
    const sheet = col("--sheet"), accent = col("--accent"), critical = col("--critical"), ink = col("--ink"), ink3 = col("--ink-3");
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth || 600, H = Math.round(Math.min(460, Math.max(300, W * 0.62)));
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.height = H + "px";
    const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const P = femProject(f, r), n = r.gids.length, d = sc.disp;
    let dmax = 0; for (let i = 0; i < n; i++) if (r.used[i]) dmax = Math.max(dmax, Math.hypot(d[6 * i], d[6 * i + 1], d[6 * i + 2]));
    const amp = f.deform && dmax > 0 ? 0.08 * r._box.size / dmax : 0;
    const pts = new Float64Array(3 * n);
    for (let i = 0; i < n; i++) { const q = P(r.xyz[3 * i] + amp * d[6 * i], r.xyz[3 * i + 1] + amp * d[6 * i + 1], r.xyz[3 * i + 2] + amp * d[6 * i + 2]); pts[3 * i] = q[0]; pts[3 * i + 1] = q[1]; pts[3 * i + 2] = q[2]; }
    // fit the undeformed model, then apply zoom and pan
    const v = f.view;
    if (!v.fit) {     // fit the undeformed model as first seen; turning it keeps the scale so it does not pump
      let mx = 1e-30, my = 1e-30;
      for (let i = 0; i < n; i++) if (r.used[i]) { const q = P(r.xyz[3 * i], r.xyz[3 * i + 1], r.xyz[3 * i + 2]); mx = Math.max(mx, Math.abs(q[0])); my = Math.max(my, Math.abs(q[1])); }
      v.fit = Math.min(W * 0.44 / mx, (H - 40) * 0.42 / my);
    }
    const fitS = v.fit * v.zoom, ox = W / 2 + v.pan[0], oy = (H - 20) / 2 + v.pan[1];
    const sx = i => ox + pts[3 * i] * fitS, sy = i => oy - pts[3 * i + 1] * fitS;
    // values and color ramp: darker = lower R (closer to failure) or larger displacement; R < 1 in the critical color
    const els = r.elements, res = sc.results, val = new Float64Array(els.length);
    let lo = Infinity, hi = -Infinity;
    els.forEach((e, k) => {
      let x;
      if (f.color === "R") x = res[k].R; else { x = 0; for (const i of e.nodes) x += Math.hypot(d[6 * i], d[6 * i + 1], d[6 * i + 2]); x /= e.nodes.length; }
      val[k] = x; if (isFinite(x)) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
    });
    const tOf = x => (!isFinite(x) ? 0 : hi - lo < 1e-12 * Math.max(1, Math.abs(hi)) ? 1 : f.color === "R" ? (hi - x) / (hi - lo) : (x - lo) / (hi - lo));
    const order = els.map((e, k) => { let z = 0; for (const i of e.nodes) z += pts[3 * i + 2]; return [z / e.nodes.length, k]; }).sort((a, b) => b[0] - a[0]);
    const edges = els.length <= 4000;
    g.lineJoin = "round";
    for (const [, k] of order) {
      const e = els[k], nn = e.nodes;
      // light: facing the viewer reads lighter, so the shape stays legible whatever the color
      const a0 = nn[0], a1 = nn[1], a2 = nn[2], a3 = nn[nn.length - 1];
      const ux = pts[3 * a2] - pts[3 * a0], uy = pts[3 * a2 + 1] - pts[3 * a0 + 1], uz = pts[3 * a2 + 2] - pts[3 * a0 + 2];
      const wx = pts[3 * a3] - pts[3 * a1], wy = pts[3 * a3 + 1] - pts[3 * a1 + 1], wz = pts[3 * a3 + 2] - pts[3 * a1 + 2];
      const nz = ux * wy - uy * wx, nl = Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, nz) || 1, lit = 0.78 + 0.22 * Math.abs(nz) / nl;
      const failed = f.color === "R" && val[k] < 1;
      let c = failed ? critical : mixRGB(sheet, accent, 0.12 + 0.88 * tOf(val[k]));
      c = mixRGB([0, 0, 0], c, lit);
      g.beginPath(); g.moveTo(sx(nn[0]), sy(nn[0])); for (let j = 1; j < nn.length; j++) g.lineTo(sx(nn[j]), sy(nn[j])); g.closePath();
      g.fillStyle = `rgb(${c})`; g.fill();
      if (edges) { g.strokeStyle = `rgba(${ink},0.16)`; g.lineWidth = 0.6; g.stroke(); }
    }
    // rigid elements as spokes, supports as small squares
    g.strokeStyle = `rgba(${ink3},0.7)`; g.lineWidth = 0.8; g.setLineDash([3, 3]);
    for (const rb of r.rigid) { const step = Math.max(1, Math.floor(rb.nodes.length / 24)); for (let j = 0; j < rb.nodes.length; j += step) { g.beginPath(); g.moveTo(sx(rb.ref), sy(rb.ref)); g.lineTo(sx(rb.nodes[j]), sy(rb.nodes[j])); g.stroke(); } }
    g.setLineDash([]);
    g.fillStyle = `rgb(${ink3})`;
    const fx = sc.fixed, fstep = Math.max(1, Math.floor(fx.length / 400));
    for (let j = 0; j < fx.length; j += fstep) { const i = fx[j]; if (r.used[i]) g.fillRect(sx(i) - 2, sy(i) - 2, 4, 4); }
    // selected and critical elements
    const outline = (k, colr, w) => { const nn = els[k].nodes; g.beginPath(); g.moveTo(sx(nn[0]), sy(nn[0])); for (let j = 1; j < nn.length; j++) g.lineTo(sx(nn[j]), sy(nn[j])); g.closePath(); g.strokeStyle = colr; g.lineWidth = w; g.stroke(); };
    const idx = new Map(els.map((e, k) => [e.eid, k]));
    if (f.sel !== null && idx.has(f.sel)) outline(idx.get(f.sel), `rgb(${ink})`, 2.2);
    if (sc.critical !== null) {
      const k = idx.get(sc.critical), nn = els[k].nodes; let cx = 0, cyy = 0; for (const i of nn) { cx += sx(i); cyy += sy(i); } cx /= nn.length; cyy /= nn.length;
      g.beginPath(); g.arc(cx, cyy, 9, 0, 2 * Math.PI); g.strokeStyle = `rgb(${res[k].R < 1 ? critical : ink})`; g.lineWidth = 1.6; g.stroke();
      g.font = `600 12px ${css.getPropertyValue("--sans")}`; g.fillStyle = `rgb(${ink})`; g.textAlign = cx > W - 120 ? "right" : "left";
      g.fillText(`R = ${fmtR(res[k].R)}, element ${sc.critical}`, cx + (cx > W - 120 ? -14 : 14), cyy - 10);
    }
    // axis triad
    const T = femProject(f, r), tx = 34, ty = H - 30;
    g.font = `11px ${css.getPropertyValue("--sans")}`; g.lineWidth = 1.2; g.textAlign = "center";
    const b0 = T(r._box.c[0], r._box.c[1], r._box.c[2]);
    [["x", [1, 0, 0]], ["y", [0, 1, 0]], ["z", [0, 0, 1]]].forEach(([lab, a]) => {
      const q = T(r._box.c[0] + a[0], r._box.c[1] + a[1], r._box.c[2] + a[2]), ex = q[0] - b0[0], ey = q[1] - b0[1];
      g.strokeStyle = g.fillStyle = `rgb(${ink3})`;
      g.beginPath(); g.moveTo(tx, ty); g.lineTo(tx + 18 * ex, ty - 18 * ey); g.stroke(); g.fillText(lab, tx + 25 * ex, ty - 25 * ey + 4);
    });
    // legend
    const lg = $("#tf-legend");
    if (lg) {
      const ramp = [0, 0.25, 0.5, 0.75, 1].map(t => `rgb(${mixRGB(sheet, accent, 0.12 + 0.88 * t)}) ${t * 100}%`).join(", ");
      const what = f.color === "R" ? "Strength ratio R" : "Displacement magnitude";
      const ends = isFinite(lo) ? (f.color === "R" ? [fmtR(hi), fmtR(lo)] : [fmt(lo, 3), fmt(hi, 3)]) : ["–", "–"];
      lg.innerHTML = `<span class="fe-leg"><span>${what}</span><span class="fe-leg-end">${ends[0]}</span><span class="fe-ramp" style="background:linear-gradient(90deg, ${ramp})"></span><span class="fe-leg-end">${ends[1]}</span>
        ${f.color === "R" && lo < 1 ? `<span class="fe-sw" style="background:rgb(${critical})"></span><span>R below 1</span>` : ""}</span>
        <span class="fe-tip">${f.deform ? `Deformed shape, displacements × ${fmt(amp, 3)}. ` : ""}Drag to turn, scroll to zoom, shift-drag to pan, click an element for its plies. <button class="link-btn" data-fe="reset">Reset view</button></span>`;
    }
    f._pick = { els, pts, sx, sy, order };
    if (!cv._wired) wireFemCanvas(cv);
  }
  function wireFemCanvas(cv) {
    cv._wired = true; let drag = null;
    cv.addEventListener("pointerdown", e => { cv.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY, moved: false, pan: e.shiftKey || e.button === 1 }; });
    cv.addEventListener("pointermove", e => {
      if (!drag) return; const f = toolState.fem, v = f.view, dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true; if (!drag.moved) return;
      if (drag.pan) { v.pan[0] += dx; v.pan[1] += dy; } else { v.yaw -= dx * 0.008; v.pitch = Math.max(-1.55, Math.min(1.55, v.pitch + dy * 0.008)); }
      drag.x = e.clientX; drag.y = e.clientY; requestAnimationFrame(drawFem);
    });
    cv.addEventListener("pointerup", e => {
      const was = drag; drag = null; if (!was || was.moved) return;
      const f = toolState.fem, p = f._pick; if (!p) return;
      const rc = cv.getBoundingClientRect(), x = e.clientX - rc.left, y = e.clientY - rc.top;
      for (let o = p.order.length - 1; o >= 0; o--) {        // front-most first
        const nn = p.els[p.order[o][1]].nodes; let inside = false;
        for (let a = 0, b = nn.length - 1; a < nn.length; b = a++) {
          const xa = p.sx(nn[a]), ya = p.sy(nn[a]), xb = p.sx(nn[b]), yb = p.sy(nn[b]);
          if ((ya > y) !== (yb > y) && x < xa + (xb - xa) * (y - ya) / (yb - ya)) inside = !inside;
        }
        if (inside) { f.sel = p.els[p.order[o][1]].eid; drawFemOut(); return; }
      }
    });
    cv.addEventListener("wheel", e => { e.preventDefault(); const v = toolState.fem.view; v.zoom = Math.max(0.2, Math.min(40, v.zoom * Math.exp(-e.deltaY * 0.0015))); requestAnimationFrame(drawFem); }, { passive: false });
  }
  // ------------------------------------------------------------------ CAD part: STL / STEP / IGES -> sections -> wall check
  const CAD_UNITS = { mm: [1, "mm"], cm: [10, "cm"], m: [1000, "m"], in: [25.4, "in"], ft: [304.8, "ft"] };
  const cadLoadF = { P: () => U().Bu[0], T: () => U().Du[0], Fdown: () => U().Bu[0], Fside: () => U().Bu[0] };
  function cadToolHTML(u) {
    const c = toolState.cad; if (!c.fileUnits) c.fileUnits = state.units === "US" ? "in" : "mm";
    const sel = (id, opts, v, lab) => `<div class="field"><label for="${id}">${lab}</label><select id="${id}">${opts.map(([k, t]) => `<option value="${k}"${k === v ? " selected" : ""}>${t}</option>`).join("")}</select></div>`;
    return `<div class="tool" id="tool-cad"><h3>CAD part: cross-sections and a wall check</h3>
        <p class="hint">Load a part from NX, SolidWorks, CATIA, Creo or another CAD program, saved as STL, STEP or IGES. The part is cut into cross-sections along its longest axis. For each section, thin-wall beam theory for a single closed cell gives the running loads all the way round the wall, and the current laminate is checked at every point with the sidebar criterion and temperatures. The part is a cantilever: fixed at the root end, with the loads below applied at the tip. Ply 1 is the outer surface. STL files carry no units, so pick the units the part was exported in; STEP and IGES carry their own. Those two need OpenCascade, about 8 MB, downloaded from the internet the first time.</p>
        <div class="fields three">
          <div class="field"><label for="tc-file">Part file <span class="unit">.stl .step .stp .iges .igs</span></label><input id="tc-file" type="file" accept=".stl,.step,.stp,.iges,.igs,.brep"></div>
          ${sel("tc-demo", [["", "None"], ["tube", "Design-project tube, 8 in OD × 36 in"], ["box", "Box spar, 6 × 3 in × 48 in"]], c.demo, "Sample part")}
          ${sel("tc-units", Object.keys(CAD_UNITS).map(k => [k, k]), c.fileUnits, "STL units")}
          ${sel("tc-axis", [["auto", "Longest direction"], ["x", "CAD X"], ["y", "CAD Y"], ["z", "CAD Z"]], c.axis, "Beam axis")}
          ${sel("tc-root", [["start", "Low end of the axis"], ["end", "High end of the axis"]], c.root, "Root (fixed end)")}
          ${sel("tc-mode", [["auto", "Automatic"], ["solid", "Solid wall: outer and inner faces"], ["surface", "Surface: one loop is the mid-line"]], c.mode, "Wall from the CAD")}
        </div>
        <div class="fields three" id="tc-loads">
          <div class="field"><label for="tc-stations">Stations <span class="unit">0 = root, 1 = tip</span></label><input id="tc-stations" value="${esc(c.stations)}"></div>
          ${[["P", "Axial load P (tension +)", u.Bu], ["T", "Torque T about the axis", u.Du], ["Fdown", "Tip load down", u.Bu], ["Fside", "Tip load sideways (+u)", u.Bu]].map(([k, lab, uu]) =>
            `<div class="field"><label for="tc-${k}">${lab} <span class="unit">${uu[1]}</span></label><input id="tc-${k}" data-k="${k}" type="number" step="any" value="${+(c[k] * uu[0]).toPrecision(7)}"></div>`).join("")}
        </div>
        <div class="row-actions"><button class="btn" id="tc-f06">Download section .f06</button><button class="btn" id="tc-stl">Download part as STL</button><span class="tool-progress" id="tc-progress" aria-live="polite"></span></div>
        <div id="tc-out"></div></div>`;
  }
  function wireCad(el) {
    const c = toolState.cad;
    $("#tc-file", el).addEventListener("change", e => { const f = e.target.files && e.target.files[0]; if (f) loadCadFile(f); });
    $("#tc-demo", el).addEventListener("change", e => { c.demo = e.target.value; if (c.demo) loadCadDemo(c.demo); });
    $("#tc-units", el).addEventListener("change", e => { c.fileUnits = e.target.value; c.cacheKey = ""; renderCad(); });
    $("#tc-axis", el).addEventListener("change", e => { c.axis = e.target.value; c.cacheKey = ""; c.sel = 0; renderCad(); });
    $("#tc-root", el).addEventListener("change", e => { c.root = e.target.value; c.cacheKey = ""; renderCad(); });
    $("#tc-mode", el).addEventListener("change", e => { c.mode = e.target.value; c.cacheKey = ""; renderCad(); });
    let tmr = null; const later = () => { clearTimeout(tmr); tmr = setTimeout(renderCad, 200); };
    $("#tc-stations", el).addEventListener("input", e => { c.stations = e.target.value; c.cacheKey = ""; later(); });
    $$("#tc-loads input[data-k]", el).forEach(i => i.addEventListener("input", () => { const v = parseFloat(i.value); if (isFinite(v)) { c[i.dataset.k] = v / cadLoadF[i.dataset.k](); later(); } }));
    $("#tc-f06", el).addEventListener("click", exportCadF06);
    $("#tc-stl", el).addEventListener("click", () => {
      const m = cadMesh(); if (!m) { toast("Load a part first"); return; }
      downloadBytes(`${(c.name || "part").replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "_")}_mm.stl`, LLCAD.writeSTL(m, (c.name || "part") + " (mm)"), "model/stl");
      toast("STL written in millimetres");
    });
    $("#tc-out", el).addEventListener("click", e => { const r = e.target.closest("[data-stn]"); if (r) { c.sel = +r.dataset.stn; renderCad(); } });
    $("#tc-out", el).addEventListener("keydown", e => { const r = e.target.closest("[data-stn]"); if (r && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); c.sel = +r.dataset.stn; renderCad(); } });
  }
  function cadProgress(msg) { const p = $("#tc-progress"); if (p) p.textContent = msg || ""; }
  async function loadCadFile(file) {
    const c = toolState.cad;
    if (!LLCAD.cadFormat(file.name)) { c.error = "Use an STL, STEP (.step, .stp) or IGES (.iges, .igs) file."; renderCad(); return; }
    c.busy = LLCAD.cadFormat(file.name) === "stl" ? "Reading the STL…" : "Loading OpenCascade and reading the file…"; cadProgress(c.busy);
    try {
      const mesh = await LLCAD.readCAD(file.name, await file.arrayBuffer());
      Object.assign(c, { raw: mesh, name: file.name, format: mesh.format, unitsKnown: mesh.unitsKnown, demo: "", sel: 0, error: "", cacheKey: "" });
      const d = $("#tc-demo"); if (d) d.value = "";
    } catch (e) { c.error = e.message; }
    c.busy = ""; cadProgress(""); renderCad();
  }
  function loadCadDemo(kind) {
    const c = toolState.cad, IN = 25.4, h = lam ? lam.h : 0.1872 * IN;
    const mesh = kind === "tube" ? LLCAD.tubeMesh(8 * IN, h, 36 * IN, 360) : LLCAD.boxMesh(6 * IN, 3 * IN, h, 48 * IN, 48);
    Object.assign(c, { raw: mesh, name: kind === "tube" ? "Sample: design-project tube" : "Sample: box spar", format: "sample", unitsKnown: true, sel: 0, error: "", cacheKey: "" });
    renderCad();
  }
  function cadMesh() {
    const c = toolState.cad; if (!c.raw) return null;
    const f = c.unitsKnown ? 1 : CAD_UNITS[c.fileUnits][0];
    if (c.meshKey !== c.raw.name + c.raw.vertices.length + "|" + f || !c.mesh) { c.mesh = f === 1 ? c.raw : LLCAD.scaleMesh(c.raw, f); c.meshKey = c.raw.name + c.raw.vertices.length + "|" + f; }
    return c.mesh;
  }
  function cadFrame(mesh) {
    const a = toolState.cad.axis;
    return a === "auto" ? LLCAD.principalAxis(mesh) : LLCAD.axisFrame(mesh, a === "x" ? [1, 0, 0] : a === "y" ? [0, 1, 0] : [0, 0, 1]);
  }
  function renderCad() {
    const out = $("#tc-out"), c = toolState.cad; if (!out) return;
    if (c.error && !c.raw) { out.innerHTML = `<p class="error-text">${esc(c.error)}</p>`; return; }
    if (!c.raw) { out.innerHTML = `<p class="hint">No part loaded. Choose a file, or pick a sample part to see how it works.</p>`; return; }
    if (!lam) { out.innerHTML = `<p class="error-text">Enter a valid stacking sequence first: it is the wall laminate.</p>`; return; }
    const u = U(), L1 = u.length, nf = u.force, mesh = cadMesh();
    const fr = numList(c.stations).filter(f => f >= 0 && f <= 1);
    if (!fr.length) { out.innerHTML = `<p class="error-text">List at least one station between 0 (root) and 1 (tip).</p>`; return; }
    let r;
    try {
      const key = [c.meshKey, c.axis, c.root, c.mode, fr.join(",")].join("|");
      if (c.cacheKey !== key || !c.sections) {
        const fm = cadFrame(mesh);
        c.sections = LLCAD.sectionsAlong(mesh, fr, c.mode, 180, { axis: fm.axis, origin: fm.origin, length: fm.length, rootAtEnd: c.root === "end" });
        c.cacheKey = key;
      }
      r = LLCAD.checkPart(mesh, lam, { P: c.P, T: c.T, Fu: c.Fside, Fw: -c.Fdown }, { sections: c.sections, settings: { criterion: state.criterion, f12: state.f12 }, dT: dT(), dC: state.dC, every: 2 });
      c.result = r; c.error = "";
    } catch (e) { out.innerHTML = `<p class="error-text">${esc(e.message)}</p>`; c.result = null; return; }
    if (c.sel >= r.stations.length) c.sel = 0;
    const b = LLCAD.boundsOf(mesh.vertices), ax = r.axis.map(v => (Math.abs(v) < 5e-10 ? 0 : v));
    const crit = r.critical, cs = crit ? r.stations[crit.station] : null, ck = cs ? cs.check : null;
    const thick = r.stations.filter(s => s.cadThickness).map(s => s.cadThickness.median), tMed = thick.length ? thick.sort((a, b2) => a - b2)[thick.length >> 1] : null;
    const tWarn = tMed && Math.abs(tMed - lam.h) > 0.05 * lam.h;
    const allR = r.stations.filter(s => s.check).map(s => s.check.R[s.check.critical]);
    const critFab = crit && crit.plies.length ? LL.isFabric(plyMat(crit.plies[0] - 1)) : false;
    const head = crit ? `<p><b>Lowest R = ${fmtR(crit.R)}</b> (margin ${isFinite(crit.R) ? (crit.R - 1 >= 0 ? "+" : "−") + Math.abs(crit.R - 1).toFixed(3) : "∞"}) at the station ${fmt(cs.x * L1[0], 4)} ${L1[1]} from the root,
        at (u, w) = (${ck.points[ck.critical].map(v => fmt((Math.abs(v) < 1e-4 * r.length ? 0 : v) * L1[0], 4)).join(", ")}) ${L1[1]} from the section centroid: ${esc(LL.modeLabel(crit.mode, critFab))} in ${plyList(crit.plies)}${crit.R < 1 ? ". This wall fails before the full load" : ""}.
        Nx = ${fmt(ck.Nx[ck.critical] * nf[0], 5)}, Nxy = ${fmt(ck.Nxy[ck.critical] * nf[0], 5)} ${nf[1]} there.</p>` : `<p>Enter a load to check the wall.</p>`;
    const missing = r.stations.filter(s => !s.wall).map(s => `${+s.fraction.toFixed(3)}${s.openChains ? ` (${s.openChains} open edge chains: the mesh is not closed)` : s.error ? ` (${esc(s.error)})` : ""}`);
    const wallWarns = [...new Set(r.stations.filter(s => s.wall && s.wall.warning).map(s => s.wall.warning))];
    out.innerHTML = head + `<p class="hint">${esc(c.name)}${c.format !== "sample" ? ` (${c.format})` : ""}: ${mesh.vertices.length.toLocaleString()} vertices, ${mesh.triangles.length.toLocaleString()} triangles, ${fmt(b.size[0] * L1[0], 4)} × ${fmt(b.size[1] * L1[0], 4)} × ${fmt(b.size[2] * L1[0], 4)} ${L1[1]}${c.unitsKnown || c.format === "sample" ? "" : ` (file coordinates read as ${c.fileUnits})`}.
        Beam axis (${ax.map(v => +v.toFixed(4)).join(", ")}) in CAD coordinates, ${fmt(r.length * L1[0], 5)} ${L1[1]} long, root at the ${c.root === "end" ? "high" : "low"} end. Section axes: w is CAD ${Math.abs(r.axis[2]) < 0.9 ? "+Z" : "+Y"} (up), u = w × axis.
        Cuts at the root and tip faces are moved 0.1% of the length inside the part.</p>
      ${tWarn ? `<p class="warn-text">The CAD wall is ${fmt(tMed * L1[0], 4)} ${L1[1]} thick (median), the laminate ${fmt(lam.h * L1[0], 4)} ${L1[1]}. The check uses the CAD mid-line with the laminate thickness.</p>` : ""}
      ${wallWarns.map(w => `<p class="warn-text">${esc(w)}</p>`).join("")}
      ${missing.length ? `<p class="warn-text">No closed section at station ${missing.join(", ")}.</p>` : ""}
      <div class="tbl-wrap"><table><thead><tr><th class="l">Station</th><th>x from root <span class="unit">${L1[1]}</span></th><th class="l">Wall</th><th>CAD t <span class="unit">${L1[1]}</span></th>
        <th>Enclosed area <span class="unit">${L1[1]}²</span></th><th>Iuu / Iww <span class="unit">${L1[1]}⁴</span></th><th>J <span class="unit">${L1[1]}⁴</span></th><th>Lowest R</th><th class="l">Failure there</th></tr></thead><tbody>
        ${r.stations.map((s, i) => { const k = s.check, L4 = L1[0] ** 4, sc = s.section;
          return `<tr data-stn="${i}" tabindex="0" class="${crit && i === crit.station ? "crit " : ""}${i === c.sel ? "sel" : ""}" aria-selected="${i === c.sel}" title="Show this section">
            <td class="l">${i + 1}</td><td>${fmt(s.x * L1[0], 4)}</td><td class="l">${s.wall ? `${s.wall.mode}, ${s.loops.length} loop${s.loops.length === 1 ? "" : "s"}` : "none"}</td>
            <td>${s.cadThickness ? fmt(s.cadThickness.median * L1[0], 4) : "–"}</td><td>${sc ? fmt(sc.enclosed * L1[0] ** 2, 5) : "–"}</td>
            <td>${sc ? fmt(sc.Iuu * L4, 4) + " / " + fmt(sc.Iww * L4, 4) : "–"}</td><td>${sc ? fmt(sc.J * L4, 4) : "–"}</td>
            <td>${k ? `<b>${fmtR(k.R[k.critical])}</b>` : "–"}</td><td class="l">${k ? esc(LL.modeLabel(k.mode, k.plies.length ? LL.isFabric(plyMat(k.plies[0] - 1)) : false)) + ", " + plyList(k.plies) : ""}</td></tr>`; }).join("")}
      </tbody></table></div>
      <div class="grid2 cad-views"><figure class="cad-fig">${cadSectionSVG(r, c.sel, L1, nf)}</figure><figure class="cad-fig">${cadPartSVG(r, L1, allR)}</figure></div>`;
  }
  // shade from R: darker = lower R (closer to failure), one hue; lo and hi are the range across the part
  const cadShade = (R, lo, hi) => (!isFinite(R) ? 0.15 : hi - lo < 1e-9 ? 1 : 0.2 + 0.8 * Math.min(1, Math.max(0, (hi - R) / (hi - lo))));
  function cadSectionSVG(r, i, L1, nf) {
    const s = r.stations[i]; if (!s || !s.section) return `<p class="hint">No closed section at station ${i + 1}.</p>`;
    const sec = s.section, cen = sec.centroid, k = s.check, W = 380, pad = 46, foot = 34;
    const loops = [s.wall.outer, s.wall.inner].filter(Boolean).map(L => L.map(p => [p[0] - cen[0], p[1] - cen[1]]));
    const all = loops.length ? loops.flat() : sec.points;
    const xs = all.map(p => p[0]), ys = all.map(p => p[1]), sx = Math.max(...xs) - Math.min(...xs) || 1, sy = Math.max(...ys) - Math.min(...ys) || 1;
    const sc = Math.min((W - 2 * pad) / sx, 250 / sy), H = Math.round(sy * sc + 2 * pad + foot), mx = (Math.max(...xs) + Math.min(...xs)) / 2, my = (Math.max(...ys) + Math.min(...ys)) / 2;
    const X = p => W / 2 + (p[0] - mx) * sc, Y = p => (H - foot) / 2 - (p[1] - my) * sc, P = p => `${X(p).toFixed(1)},${Y(p).toFixed(1)}`;
    const wallPath = loops.length === 2 ? `<path d="M${loops[0].map(P).join("L")}Z M${loops[1].map(P).join("L")}Z" fill="var(--rule-2)" fill-rule="evenodd" stroke="var(--ink-3)" stroke-width="0.8"/>`
      : `<path d="M${sec.points.map(P).join("L")}Z" fill="none" stroke="var(--rule)" stroke-width="${Math.max(3, lam.h * sc)}"/>`;
    let marks = "", label = "", lo = 0, hi = 1;
    if (k) {
      const fin = k.R.filter(isFinite); lo = fin.length ? Math.min(...fin) : 0; hi = fin.length ? Math.max(...fin) : 1;
      const n = k.points.length;
      for (let j = 0; j < n; j++) {
        const a = k.points[j], bb = k.points[(j + 1) % n], o = cadShade(k.R[j], lo, hi);
        marks += `<path d="M${P(a)}L${P(bb)}" stroke="var(--accent)" stroke-opacity="${o.toFixed(3)}" stroke-width="5" stroke-linecap="butt"><title>s = ${fmt(k.s[j] * L1[0], 4)} ${L1[1]}: Nx ${fmt(k.Nx[j] * nf[0], 5)}, Nxy ${fmt(k.Nxy[j] * nf[0], 5)} ${nf[1]}, R ${fmtR(k.R[j])}</title></path>`;
      }
      const q = k.points[k.critical], d = Math.hypot(q[0], q[1]) || 1, lx = X(q) + 14 * q[0] / d, ly = Y(q) - 14 * q[1] / d, Rc = k.R[k.critical];
      marks += `<circle cx="${X(q).toFixed(1)}" cy="${Y(q).toFixed(1)}" r="7" fill="none" stroke="${Rc < 1 ? "var(--critical)" : "var(--ink)"}" stroke-width="1.6"/>`;
      label = `<text x="${Math.min(W - 6, Math.max(6, lx)).toFixed(1)}" y="${Math.min(H - foot - 4, Math.max(14, ly + 4)).toFixed(1)}" text-anchor="${q[0] >= 0 ? "start" : "end"}" class="cad-lab b">R = ${fmtR(Rc)}</text>`;
    }
    const o = [W / 2 - mx * sc, (H - foot) / 2 + my * sc], al = 26;
    const axes = `<g class="cad-axes"><path d="M${o[0]},${o[1]}h${al}M${o[0]},${o[1]}v${-al}" stroke="var(--ink-3)" stroke-width="1" marker-end="url(#cad-arr)"/>
      <text x="${o[0] + al + 4}" y="${o[1] + 4}" class="cad-lab">u</text><text x="${o[0] - 3}" y="${o[1] - al - 5}" class="cad-lab">w</text></g>`;
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Cross-section at station ${i + 1}, shaded by strength ratio">
      <defs><marker id="cad-arr" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0L6,3L0,6Z" fill="var(--ink-3)"/></marker></defs>
      ${wallPath}${marks}${axes}${label}
      <text x="${W / 2}" y="${H - 22}" text-anchor="middle" class="cad-lab b">Station ${i + 1}, ${fmt(s.x * L1[0], 4)} ${L1[1]} from the root, seen from the tip</text>
      <text x="${W / 2}" y="${H - 7}" text-anchor="middle" class="cad-lab">${k ? `Darker = lower R (${fmtR(lo)} to ${fmtR(hi)}). Hover the wall for loads.` : "No load applied"}</text></svg>`;
  }
  function cadPartSVG(r, L1, allR) {
    const W = 420, yaw = 28 * Math.PI / 180, pitch = 22 * Math.PI / 180, rings = [];
    const proj = (x, a, b) => { const x1 = x * Math.cos(yaw) - a * Math.sin(yaw), a1 = x * Math.sin(yaw) + a * Math.cos(yaw); return [x1, b * Math.cos(pitch) + a1 * Math.sin(pitch)]; };
    r.stations.forEach((s, i) => { if (!s.wall) return; const loop = s.wall.outer || s.wall.midline; rings.push({ i, x: s.x, pts: loop.map(p => proj(s.x, p[0], p[1])), raw: loop, R: s.check ? s.check.R[s.check.critical] : Infinity }); });
    if (!rings.length) return "";
    const axisPts = [proj(0, 0, 0), proj(r.length, 0, 0)], all = rings.flatMap(g => g.pts).concat(axisPts);
    const xs = all.map(p => p[0]), ys = all.map(p => p[1]), pad = 34, sy = Math.max(...ys) - Math.min(...ys) || 1, sc = Math.min((W - 2 * pad) / (Math.max(...xs) - Math.min(...xs) || 1), 250 / sy);
    const H = Math.round(sy * sc + 2 * pad + 40);
    const X = p => pad + (p[0] - Math.min(...xs)) * sc, Y = p => pad + (Math.max(...ys) - p[1]) * sc, P = p => `${X(p).toFixed(1)},${Y(p).toFixed(1)}`;
    const fin = allR.filter(isFinite), lo = fin.length ? Math.min(...fin) : 0, hi = fin.length ? Math.max(...fin) : 1;
    // four lines along the part through each ring's extreme points (top, bottom, sides) outline the shape
    const ext = [p => p[1], p => -p[1], p => p[0], p => -p[0]].map(f => rings.map(g => { let best = 0; g.raw.forEach((q, j) => { if (f(q) > f(g.raw[best])) best = j; }); return g.pts[best]; }));
    const minR = Math.min(...rings.map(g => g.R));
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Part view: sections along the beam axis, shaded by their lowest strength ratio">
      <path d="M${P(axisPts[0])}L${P(axisPts[1])}" stroke="var(--ink-3)" stroke-dasharray="4 4" fill="none"/>
      ${ext.map(line => `<path d="M${line.map(P).join("L")}" stroke="var(--ink-3)" stroke-width="0.8" fill="none"/>`).join("")}
      ${rings.map(g => `<path d="M${g.pts.map(P).join("L")}Z" fill="none" stroke="var(--accent)" stroke-opacity="${cadShade(g.R, lo, hi).toFixed(3)}" stroke-width="${g.i === toolState.cad.sel ? 3.2 : 2}"><title>Station ${g.i + 1}, ${fmt(g.x * L1[0], 4)} ${L1[1]} from the root: lowest R ${fmtR(g.R)}</title></path>`).join("")}
      ${rings.map(g => { const top = g.pts.reduce((a, p) => (p[1] > a[1] ? p : a), g.pts[0]); return `<text x="${X(top).toFixed(1)}" y="${(Y(top) - 7).toFixed(1)}" text-anchor="middle" class="cad-lab${g.R === minR ? " b" : ""}">${fmtR(g.R)}</text>`; }).join("")}
      ${[[rings[0], "root"], [rings[rings.length - 1], "tip"]].filter(([g]) => g).map(([g, t]) => { const bot = g.pts.reduce((a, p) => (p[1] < a[1] ? p : a), g.pts[0]);
        return `<text x="${X(bot).toFixed(1)}" y="${(Y(bot) + 15).toFixed(1)}" text-anchor="middle" class="cad-lab">${rings.length === 1 ? "station" : t === "root" ? `root end, ${fmt(g.x * L1[0], 3)} ${L1[1]}` : `${fmt(g.x * L1[0], 4)} ${L1[1]}`}</text>`; }).join("")}
      <text x="${W / 2}" y="${H - 7}" text-anchor="middle" class="cad-lab">Lowest R at each station; darker = lower. Click a table row to see its section.</text></svg>`;
  }
  function exportCadF06() {
    const c = toolState.cad; if (!lam) return; renderCad();
    const r = c.result; if (!r) { toast("Load a part first"); return; }
    const s = r.stations[c.sel]; if (!s || !s.check) { toast("The selected station has no closed section or no load"); return; }
    const { x, mats } = resultsModel(), base = f06Base(x, mats), k = s.check;
    const elements = k.points.map((q, i) => {
      const load = { N: [k.Nx[i], 0, k.Nxy[i]], M: [0, 0, 0], dT: dT(), dC: state.dC };
      const applied = LL.solve(lam, load.N, load.M, load.dT, load.dC), ps = LL.plyStrengths(lam, load, state.criterion, null, state.f12, 0);
      return { eid: 1001 + i, label: `s = ${+(k.s[i] * x.len[0]).toPrecision(6)} ${x.len[1]} along the mid-line, (u, w) = (${+(q[0] * x.len[0]).toPrecision(5)}, ${+(q[1] * x.len[0]).toPrecision(5)})`,
               F: [k.Nx[i] * x.Nr[0], 0, k.Nxy[i] * x.Nr[0]], M: [0, 0, 0], Q: [0, 0], plies: f06Plies(applied, ps, x) };
    });
    const sec = s.section, L4 = x.len[0] ** 4, Rc = k.R[k.critical];
    const model = Object.assign(base, { title: "CRAGO'S CLA CAD SECTION", version: VERSION.replace("Crago's CLA ", "CRAGO'S CLA "),
      subtitle: `${(c.name || "PART").toUpperCase().slice(0, 60)}; P ${+(c.P * x.B[0]).toPrecision(6)} ${x.B[1]}, T ${+(c.T * x.D[0]).toPrecision(6)} ${x.D[1]}, TIP DOWN ${+(c.Fdown * x.B[0]).toPrecision(6)}, SIDE ${+(c.Fside * x.B[0]).toPrecision(6)} ${x.B[1]}`,
      label: `STATION ${c.sel + 1}: X = ${+(s.x * x.len[0]).toPrecision(6)} ${x.len[1]} FROM ROOT, ${elements.length} ELEMENTS AROUND THE MID-LINE`, units: x.name,
      notes: f06Notes(x).concat([`Ply 1 is the outer surface; laminate x = beam axis, y = along the mid-line (s counter-clockwise seen from the tip)`,
        `Section: perimeter ${+(sec.perimeter * x.len[0]).toPrecision(6)} ${x.len[1]}, enclosed area ${+(sec.enclosed * x.len[0] ** 2).toPrecision(6)}, Iuu ${+(sec.Iuu * L4).toPrecision(6)}, Iww ${+(sec.Iww * L4).toPrecision(6)}, Iuw ${+((Math.abs(sec.Iuw) < 1e-9 * Math.sqrt(sec.Iuu * sec.Iww) ? 0 : sec.Iuw) * L4).toPrecision(4)}, J ${+(sec.J * L4).toPrecision(6)} (${x.len[1]} units)`,
        `Beam axis (${r.axis.map(v => +v.toFixed(5)).join(", ")}) in CAD coordinates, length ${+(r.length * x.len[0]).toPrecision(6)} ${x.len[1]}; cantilever fixed at the root`,
        `Critical element ${1001 + k.critical}: strength ratio ${+Rc.toPrecision(6)}, margin ${isFinite(Rc) ? (Rc - 1).toFixed(4) : "inf"}, ${LL.modeLabel(k.mode, k.plies.length ? LL.isFabric(plyMat(k.plies[0] - 1)) : false)}`,
        "Running loads from single-cell closed-section thin-wall theory; shell buckling not included"]),
      subcase: { id: 1, elements } });
    download(`crago_cla_section_${c.sel + 1}_${slug().replace(/[^\w]/g, "_")}.f06`, LLF06.write(model), "text/plain");
    toast("Section .f06 written");
  }

  function tubeInputs() { const t = toolState.tube; return { geom: { OD: t.OD, L: t.L }, loads: { T: t.T, P: t.P, V: t.V }, x: t.x, n: t.n }; }
  function renderTube() {
    const out = $("#tt-out"), t = toolState.tube; if (!out) return;
    if (!lam) { out.innerHTML = `<p class="error-text">Enter a valid stacking sequence first.</p>`; return; }
    let r;
    try { const ti = tubeInputs(); r = LL.checkTube(lam, ti.geom, ti.loads, { criterion: state.criterion, f12: state.f12 }, ti.x, ti.n, dT(), state.dC); t.result = r; t.error = ""; }
    catch (e) { out.innerHTML = `<p class="error-text">${esc(e.message)}</p>`; t.result = null; return; }
    const u = U(), c = r.critical, nf = u.force, L1 = u.length, b = r.buckling, cl = r.clamp;
    const step = Math.max(1, Math.round(t.n / 12)), rows = r.stations.filter((s, i) => i % step === 0 || i === r.criticalIndex);
    const cFab = c.plies.length ? LL.isFabric(plyMat(c.plies[0] - 1)) : false;
    out.innerHTML = `<p><b>Critical station: θ = ${+c.theta.toFixed(2)}° from the top</b> at ${fmt(t.x * L1[0], 4)} ${L1[1]} from the root. Nx = ${fmt(c.Nx * nf[0], 5)}, Nxy = ${fmt(c.Nxy * nf[0], 5)} ${nf[1]}.
        ${c.mode ? `First-ply failure R = <b>${fmtR(c.R)}</b> (margin ${isFinite(c.R) ? (c.R - 1 >= 0 ? "+" : "−") + Math.abs(c.R - 1).toFixed(3) : "∞"}), ${esc(LL.modeLabel(c.mode, cFab))} in ${plyList(c.plies)}${c.R < 1 ? ", so this wall fails before the full load" : ""}` : "No ply fails under any multiple of these loads"}.
        Buckling load factor λ = <b>${fmtR(r.buckling.loadFactor)}</b> with the largest shear (the side), ${fmtR(r.buckling.loadFactorBottom)} with the torsion-only shear at the compression side${r.buckling.loadFactor < 1 ? ", so the wall buckles before the full load" : ""}.</p>
      <div class="grid2"><div class="tbl-wrap"><table class="kv"><tbody>
        <tr><td class="l">Mid-surface radius / wall thickness</td><td>${fmt(r.radius * L1[0], 5)} / ${fmt(r.h * L1[0], 4)} ${L1[1]}</td></tr>
        <tr><td class="l">Bending moment at this station</td><td>${fmt(r.moment * u.Du[0], 5)} ${u.Du[1]}</td></tr>
        <tr><td class="l">EA / EI / GJ</td><td>${fmt(r.EA * u.Bu[0], 4)} ${u.Bu[1]} / ${fmt(r.EI * u.Du[0] * L1[0], 4)} / ${fmt(r.GJ * u.Du[0] * L1[0], 4)} ${u.Bu[1]}·${L1[1]}²</td></tr>
        <tr><td class="l">Tip deflection (bending + shear)</td><td>${fmt(r.tipDeflection * L1[0], 4)} ${L1[1]} (bending alone ${fmt(r.tipDeflectionBending * L1[0], 4)})</td></tr>
        <tr><td class="l">Tip twist / axial stretch</td><td>${fmt(r.tipTwistDeg, 4)}° / ${fmt(r.stretch * L1[0], 4)} ${L1[1]}</td></tr>
      </tbody></table></div>
      <div class="tbl-wrap"><table><thead><tr><th class="l">θ</th><th>Nx <span class="unit">${nf[1]}</span></th><th>Nxy <span class="unit">${nf[1]}</span></th><th>R</th></tr></thead><tbody>
        ${rows.map(s => `<tr${s === c ? ' class="crit"' : ""}><td class="l">${+s.theta.toFixed(2)}°</td><td>${fmt(s.Nx * nf[0], 5)}</td><td>${fmt(s.Nxy * nf[0], 5)}</td><td>${fmtR(s.R)}</td></tr>`).join("")}
      </tbody></table></div></div>
      <h4>Buckling and the root edge</h4>
      <div class="tbl-wrap"><table class="kv"><tbody>
        <tr><td class="l">Axial buckling N<sub>cr</sub> (classical)</td><td class="l">${fmt(b.Ncr * nf[0], 5)} ${nf[1]}: ${b.m} half-waves of ${fmt(b.halfWave * L1[0], 3)} ${L1[1]}, ${b.n === 0 ? "axisymmetric" : b.n + " waves around"}; γ bending ${fmt(b.gammaBending, 3)}, axial ${fmt(b.gammaAxial, 3)}</td></tr>
        <tr><td class="l">Torsional buckling T<sub>cr</sub> (classical)</td><td class="l">${fmt(b.Tcr * u.Du[0], 5)} ${u.Du[1]}; × γ ${b.gammaTorsion} gives N<sub>xy,cr</sub> = ${fmt(b.NxyCr * nf[0], 5)} ${nf[1]} (Batdorf Z ${Math.round(b.Z).toLocaleString()})</td></tr>
        <tr><td class="l">Buckling demand ratios</td><td class="l">R<sub>c</sub> = ${fmt(b.Rc, 4)} (compression ${fmt(b.NcNet * nf[0], 5)} ${nf[1]}); R<sub>s</sub> = ${fmt(b.RsSide, 4)} side, ${fmt(b.RsBottom, 4)} torsion only</td></tr>
        <tr><td class="l">Root edge (rigid clamp)</td><td class="l">Q<sub>x</sub>(0) = ${fmt(cl.Qx0 * nf[0], 4)} ${nf[1]}, dying out over ${fmt(cl.decayLength * L1[0], 3)} ${L1[1]}; peak τ<sub>xz</sub> = ${fmt(cl.tauMax * u.stress[0], 3)} ${u.stress[1]} (${fmt(cl.tauFactor, 3)} Q<sub>x</sub>/h), R = ${fmtR(cl.R)} against S₁₃ = S₁₂ in ply ${cl.ply}</td></tr>
      </tbody></table></div>`;
    renderTubeLight();
  }
  let tubeJob = null;
  function runTubeLight() {
    const t = toolState.tube, L = toolState.light;
    if (t.running) { tubeJob = null; t.running = false; t.progress = "Stopped."; renderTubeLight(); return; }
    const angles = Object.keys(L.angles).filter(a => L.angles[a]).map(Number);
    if (!angles.length) { t.lightErr = "Pick at least one angle in the lightest-layup section."; renderTubeLight(); return; }
    const ti = tubeInputs(), mat = matOf(state.mats[0]), env = [dT(), state.dC], nS = Math.min(ti.n, 24);
    let it;
    try { it = LL.lightestLayupSteps(mat, h => LL.tubeStationLoads(ti.geom, ti.loads, h, ti.x, nS, env[0], env[1]), { criterion: state.criterion, f12: state.f12 },
      { angles, balanced: L.balanced, allowOdd: L.odd, minFamily: L.rule10 ? 10 : 0, requiredR: L.R, maxPlies: Math.max(L.maxPlies, 60) }); }
    catch (e) { t.lightErr = e.message; renderTubeLight(); return; }
    t.lightErr = ""; t.light = null; t.running = true; t.progress = "Searching…"; t.lightCtx = { R: L.R, rule10: L.rule10, nS };
    const job = {}; tubeJob = job; renderTubeLight();
    const step = () => {
      if (tubeJob !== job) return;
      const t0 = performance.now();
      try { for (;;) { const r = it.next();
          if (r.done) { t.light = r.value; t.running = false; t.progress = ""; tubeJob = null; renderTubeLight(); return; }
          t.progress = `Searching ${r.value.n} plies… ${r.value.evaluated.toLocaleString()} layups checked`;
          if (performance.now() - t0 > 40) break; } }
      catch (e) { t.lightErr = e.message; t.running = false; tubeJob = null; renderTubeLight(); return; }
      const pg = $("#tt-progress"); if (pg) pg.textContent = t.progress;
      setTimeout(step, 0);
    };
    setTimeout(step, 0);
  }
  // ------------------------------------------------------------------ ply drops on the flattened tube (engine: plyMap*)
  const PM_CASES = [["torsion", "1. Torsion alone", [1, 0, 0]], ["axial", "2. Axial load alone", [0, 1, 0]], ["bending", "3. Bending (tip load) alone", [0, 0, 1]],
                    ["combined", "4. Combined", [1, 1, 1]], ["reversed", "4r. Combined, torque reversed", [-1, 1, 1]]];
  function pmSymmetric() {
    if (!lam) return false; const n = lam.plies.length;
    return lam.plies.every((p, k) => p.angle === lam.plies[n - 1 - k].angle && p.mat === lam.plies[n - 1 - k].mat);
  }
  function pmEditable() { const n = lam ? lam.plies.length : 0, m = toolState.pmap.mirror && pmSymmetric(); return { n, mirror: m, count: m ? Math.ceil(n / 2) : n }; }
  function pmBuild() {
    const P = toolState.pmap, n = lam.plies.length;
    for (const k of Object.keys(P.ext)) if (+k > n) delete P.ext[k];
    return LL.plyMap(lam, tubeInputs().geom, lam.plies.map((_, k) => P.ext[k + 1] || null));
  }
  function pmSetExt(k, e) {
    const P = toolState.pmap, { n, mirror } = pmEditable();
    const full = !e || (e.x0 <= 0 && (e.x1 == null || e.x1 >= toolState.tube.L) && e.th1 - e.th0 >= 360 - 1e-9);
    const v = full ? null : Object.assign({ x0: 0, x1: null, th0: 0, th1: 360 }, e);
    for (const q of mirror ? [k, n + 1 - k] : [k]) { if (v) P.ext[q] = Object.assign({}, v); else delete P.ext[q]; }
    P.key = ""; schedulePm();
  }
  function pmLoads(c) { const t = toolState.tube, f = PM_CASES.find(x => x[0] === c)[2]; return { T: f[0] * t.T, P: f[1] * t.P, V: f[2] * t.V }; }
  function pmKey() {
    return JSON.stringify([lam && lam.notation, state.mats, tubeInputs(), state.criterion, state.f12, dT(), state.dC, toolState.pmap.ext, toolState.pmap.nx, toolState.pmap.n]);
  }
  function schedulePm(ms = 120) { clearTimeout(schedulePm.t); schedulePm.t = setTimeout(runPm, ms); }
  // the shown case first, then the others for the summary; one case per tick so the page stays responsive
  function runPm() {
    const P = toolState.pmap; if (!$("#pm-out")) return;
    if (!lam) { $("#pm-out").innerHTML = `<p class="error-text">Enter a valid stacking sequence first.</p>`; return; }
    const key = pmKey(); if (key === P.key && P.done) { renderPm(); return; }
    P.key = key; P.results = {}; P.done = false; P.error = "";
    let pm; try { pm = pmBuild(); } catch (e) { P.error = e.message; renderPm(); return; }
    P.pm = pm;
    const order = [P.caseKey].concat(PM_CASES.map(c => c[0]).filter(c => c !== P.caseKey));
    const st = { criterion: state.criterion, f12: state.f12 }, run = ++P.run;
    const step = i => {
      if (run !== P.run) return;
      if (i >= order.length) { P.done = true; renderPm(); return; }
      const c = order[i], ld = pmLoads(c);
      P.progress = `Computing ${PM_CASES.find(x => x[0] === c)[1].replace(/^\S+ /, "").toLowerCase()} (${i + 1} of ${order.length})…`;
      const pr = $("#pm-progress"); if (pr) pr.textContent = P.progress;
      setTimeout(() => {
        if (run !== P.run) return;
        try {
          if (ld.T === 0 && ld.P === 0 && ld.V === 0) P.results[c] = null;
          else P.results[c] = { map: LL.plyMapStrength(pm, ld, st, dT(), state.dC, P.nx, P.n), stiff: LL.plyMapStiffness(pm, ld, P.n), buck: LL.plyMapBuckling(pm, ld, P.n) };
        } catch (e) { P.error = e.message; P.results[c] = null; }
        if (i === 0 || i === order.length - 1) renderPm();
        step(i + 1);
      }, 0);
    };
    step(0);
  }
  function pmToolHTML(u) {
    const P = toolState.pmap;
    const sel = (id, opts, v, lab) => `<div class="field"><label for="${id}">${lab}</label><select id="${id}">${opts.map(([k, t]) => `<option value="${k}"${k === v ? " selected" : ""}>${t}</option>`).join("")}</select></div>`;
    return `<div class="tool" id="tool-pmap"><h3>Ply drops on the flattened tube</h3>
      <p class="hint">The tube above, unrolled: the length runs left to right from the clamped root, and the circumference runs down from the top (0°) through the side (90°) and the bottom (180°). Every ply of the sidebar laminate covers the whole tube until you give it a smaller patch: pick a ply in the table, then drag on the map to draw where it goes, or type the numbers. With a symmetric laminate each ply and its mirror move together. The map colors each point by the strength ratio of the plies present there, under the running loads of the case shown; a thinner patch of wall carries less of the bending load than its stiffer neighbours (modulus-weighted section) and the torsion shear flow is the same everywhere. Buckling at each station uses the weakest local wall as if it ran the whole length, which is conservative. The tube's geometry and loads come from the tool above; the criterion and temperatures from the sidebar.</p>
      <div class="fields three">
        ${sel("pm-case", PM_CASES.map(c => [c[0], c[1]]), P.caseKey, "Load case shown")}
        ${sel("pm-color", [["R", "Strength ratio R"], ["plies", "Plies present"]], P.color, "Color by")}
        <div class="field"><label for="pm-target">Design target R</label><input id="pm-target" type="number" min="0.1" step="0.05" value="${P.target}"></div>
        <div class="field"><label for="pm-nx">Stations along the length</label><input id="pm-nx" type="number" min="5" max="145" step="1" value="${P.nx}"></div>
        <div class="field"><label for="pm-n">Points around</label><input id="pm-n" type="number" min="12" max="180" step="12" value="${P.n}"></div>
      </div>
      <div class="row-actions"><label class="check"><input type="checkbox" id="pm-mirror"${P.mirror ? " checked" : ""}> Move each ply with its mirror (symmetric drops)</label><button class="btn" id="pm-save">Save ply map (.json)</button><button class="btn" id="pm-open-btn">Open ply map</button><input type="file" id="pm-open" accept=".json" hidden>
        <button class="btn" id="pm-svg-layup">Layup diagram (.svg)</button><button class="btn" id="pm-svg-map">Strength map (.svg)</button><button class="btn" id="pm-csv">Drop table (.csv)</button>
        <button class="btn" id="pm-clear">Clear all drops</button><span class="tool-progress" id="pm-progress" aria-live="polite"></span></div>
      <div class="pm-grid"><figure class="pm-fig"><div id="pm-map"></div><figcaption id="pm-legend"></figcaption></figure>
        <div class="tbl-wrap pm-plies" id="pm-plies"></div></div>
      <div id="pm-out"></div></div>`;
  }
  function wirePm(el) {
    const P = toolState.pmap;
    P.tableHTML = "";
    $("#pm-case", el).addEventListener("change", e => { P.caseKey = e.target.value; P.key = ""; schedulePm(0); });
    $("#pm-color", el).addEventListener("change", e => { P.color = e.target.value; renderPm(); });
    $("#pm-target", el).addEventListener("input", e => { const v = parseFloat(e.target.value); if (v > 0) { P.target = v; renderPm(); } });
    $("#pm-nx", el).addEventListener("change", e => { const v = parseInt(e.target.value, 10); if (v >= 5 && v <= 145) { P.nx = v; schedulePm(); } });
    $("#pm-n", el).addEventListener("change", e => { const v = parseInt(e.target.value, 10); if (v >= 12 && v <= 180) { P.n = v; schedulePm(); } });
    $("#pm-mirror", el).addEventListener("change", e => { P.mirror = e.target.checked; renderPm(); });
    $("#pm-clear", el).addEventListener("click", () => { P.ext = {}; P.sel = null; P.key = ""; schedulePm(0); });
    $("#pm-save", el).addEventListener("click", savePmJSON);
    $("#pm-open", el).addEventListener("change", openPmJSON);
    $("#pm-open-btn", el).addEventListener("click", () => $("#pm-open", el).click());
    $("#pm-svg-layup", el).addEventListener("click", () => { if (P.pm) download("ply-layup-diagram.svg", pmLayupSVG(P.pm, true), "image/svg+xml"); });
    $("#pm-svg-map", el).addEventListener("click", () => { const r = P.results[P.caseKey]; if (P.pm && r) download(`strength-map-${P.caseKey}.svg`, pmMapSVG(P.pm, r.map, { standalone: true }), "image/svg+xml"); });
    $("#pm-csv", el).addEventListener("click", () => { if (P.pm) download("ply-drop-table.csv", pmDropCSV(P.pm), "text/csv"); });
    el.addEventListener("click", e => {
      const b = e.target.closest("[data-pm]"); if (!b) return;
      const [act, k] = b.dataset.pm.split(":"), q = +k;
      if (act === "draw") { P.sel = P.sel === q ? null : q; renderPm(); }
      else if (act === "full") { pmSetExt(q, null); }
      else if (act === "flip") { const e0 = P.ext[q]; if (e0) pmSetExt(q, Object.assign({}, e0, { th0: e0.th1 % 360, th1: e0.th0 === 0 && e0.th1 === 360 ? 360 : e0.th0 })); }
    });
    el.addEventListener("change", e => {
      const i = e.target.closest("[data-pme]"); if (!i) return;
      const [k, f] = i.dataset.pme.split(":"), q = +k, uL = U().length[0], v = parseFloat(i.value);
      const cur = Object.assign({ x0: 0, x1: null, th0: 0, th1: 360 }, P.ext[q] || {});
      if (!isFinite(v)) { if (f === "x1") cur.x1 = null; else return; }
      else if (f === "x0" || f === "x1") cur[f] = Math.min(Math.max(v / uL, 0), toolState.tube.L);
      else cur[f] = f === "th1" && v === 360 ? 360 : ((v % 360) + 360) % 360;
      if (cur.th0 === cur.th1) cur.th1 = cur.th0 + 360;
      pmSetExt(q, cur);
    });
  }
  // map geometry shared by the view, the drawing and the exports
  function pmFrame(W, H) { const ml = 64, mr = 12, mt = 12, mb = 38; return { W, H, ml, mr, mt, mb, pw: W - ml - mr, ph: H - mt - mb }; }
  function pmColors() {
    const css = getComputedStyle(document.documentElement), col = k => hexRGB(css.getPropertyValue(k) || "#888");
    return { sheet: col("--sheet"), accent: col("--accent"), critical: col("--critical"), ink: col("--ink"), ink3: col("--ink-3"), rule: col("--rule-2") };
  }
  function pmMapSVG(pm, res, opt = {}) {
    const P = toolState.pmap, u = U(), uL = u.length, L = pm.geom.L, F = pmFrame(opt.W || 760, opt.H || 400), C = opt.colors || pmColors();
    const X = x => F.ml + x / L * F.pw, Y = t => F.mt + t / 360 * F.ph, n = res.theta.length, d = 360 / n, xs = res.xs;
    const rgb = c => `rgb(${c.join(",")})`;
    let lo = Infinity, hi = -Infinity, nlo = Infinity, nhi = -Infinity;
    res.points.forEach(p => { if (isFinite(p.R)) { lo = Math.min(lo, p.R); hi = Math.max(hi, p.R); } nlo = Math.min(nlo, p.nPlies); nhi = Math.max(nhi, p.nPlies); });
    const cap = Math.min(hi, Math.max(lo * 1.75, P.target * 1.2));      // saturate well above the lowest R so the critical band reads
    const tOf = p => P.color === "plies" ? (nhi > nlo ? (nhi - p.nPlies) / (nhi - nlo) : 0.5) : (!isFinite(p.R) ? 0 : cap - lo < 1e-12 ? 1 : Math.min(1, Math.max(0, (cap - p.R) / (cap - lo))));
    const parts = [];
    if (opt.standalone) parts.push(`<rect x="0" y="0" width="${F.W}" height="${F.H}" fill="#ffffff"/>`);
    xs.forEach((x, i) => {
      const a = i === 0 ? 0 : (xs[i - 1] + x) / 2, b = i === xs.length - 1 ? L : (x + xs[i + 1]) / 2;
      if (b - a <= 1e-9 * L) return;
      for (let j = 0; j < n; j++) {
        const p = res.points[i * n + j], c = P.color === "R" && p.R < 1 ? C.critical : mixRGB(C.sheet, C.accent, 0.12 + 0.88 * tOf(p));
        const spans = j === 0 ? [[0, d / 2], [360 - d / 2, 360]] : [[p.theta - d / 2, p.theta + d / 2]];
        for (const [t0, t1] of spans) parts.push(`<rect x="${X(a).toFixed(2)}" y="${Y(t0).toFixed(2)}" width="${(X(b) - X(a) + 0.4).toFixed(2)}" height="${(Y(t1) - Y(t0) + 0.4).toFixed(2)}" fill="${rgb(c)}"${P.color === "R" && p.R >= 1 && p.R < P.target ? ` class="pm-below"` : ""}/>`);
      }
    });
    // below-target hatch, drawn over the cells it applies to
    parts.push(`<defs><pattern id="pm-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="${rgb(C.ink)}" stroke-opacity="0.35" stroke-width="1.2"/></pattern></defs>`);
    if (P.color === "R") xs.forEach((x, i) => {
      const a = i === 0 ? 0 : (xs[i - 1] + x) / 2, b = i === xs.length - 1 ? L : (x + xs[i + 1]) / 2; if (b - a <= 1e-9 * L) return;
      for (let j = 0; j < n; j++) { const p = res.points[i * n + j]; if (!(p.R >= 1 && p.R < P.target)) continue;
        const spans = j === 0 ? [[0, d / 2], [360 - d / 2, 360]] : [[p.theta - d / 2, p.theta + d / 2]];
        for (const [t0, t1] of spans) parts.push(`<rect x="${X(a).toFixed(2)}" y="${Y(t0).toFixed(2)}" width="${(X(b) - X(a)).toFixed(2)}" height="${(Y(t1) - Y(t0)).toFixed(2)}" fill="url(#pm-hatch)"/>`); }
    });
    // axes
    parts.push(`<rect x="${F.ml}" y="${F.mt}" width="${F.pw}" height="${F.ph}" fill="none" stroke="${rgb(C.ink)}" stroke-width="1"/>`);
    [[0, "Top 0°"], [90, "Side 90°"], [180, "Bottom 180°"], [270, "Side 270°"], [360, "Top 360°"]].forEach(([t, lab]) => {
      parts.push(`<line x1="${F.ml - 4}" x2="${F.ml + F.pw}" y1="${Y(t)}" y2="${Y(t)}" stroke="${rgb(C.ink3)}" stroke-opacity="${t % 360 ? 0.5 : 0}" stroke-dasharray="2 3"/>`);
      parts.push(`<text x="${F.ml - 6}" y="${Y(t) + 4}" text-anchor="end" font-size="11" fill="${rgb(C.ink3)}">${lab}</text>`);
    });
    const step = L * uL[0] > 30 ? 6 : L * uL[0] > 12 ? 3 : 1, nt = Math.floor(L * uL[0] / step + 1e-9);
    for (let i = 0; i <= nt; i++) { const x = i * step / uL[0];
      parts.push(`<line x1="${X(x)}" x2="${X(x)}" y1="${F.mt + F.ph}" y2="${F.mt + F.ph + 4}" stroke="${rgb(C.ink)}"/><text x="${X(x)}" y="${F.mt + F.ph + 16}" text-anchor="middle" font-size="11" fill="${rgb(C.ink3)}">${+(i * step).toFixed(3)}</text>`); }
    parts.push(`<text x="${F.ml}" y="${F.H - 4}" font-size="11" fill="${rgb(C.ink3)}">Root (clamped)</text><text x="${F.ml + F.pw / 2}" y="${F.H - 4}" text-anchor="middle" font-size="11" fill="${rgb(C.ink3)}">x from the root, ${uL[1]}</text><text x="${F.ml + F.pw}" y="${F.H - 4}" text-anchor="end" font-size="11" fill="${rgb(C.ink3)}">Tip</text>`);
    // ply patches
    pmPatches(pm).forEach(g => g.rects.forEach(([x0, x1, t0, t1], ri) => {
      const s = P.sel !== null && g.plies.includes(P.sel);
      parts.push(`<rect x="${X(x0)}" y="${Y(t0)}" width="${X(x1) - X(x0)}" height="${Y(t1) - Y(t0)}" fill="none" stroke="${rgb(s ? C.accent : C.ink)}" stroke-width="${s ? 2.6 : 1.3}"${s ? "" : ' stroke-dasharray="5 3"'}/>`);
      if (ri === 0) parts.push(`<text x="${X(x0) + 4}" y="${Y(t0) + 13}" font-size="11" font-weight="600" fill="${rgb(C.ink)}">${g.label}</text>`);
    }));
    // critical point
    const k = res.critical;
    if (k && isFinite(k.R)) parts.push(`<circle cx="${X(k.x)}" cy="${Y(k.theta)}" r="7" fill="none" stroke="${rgb(k.R < 1 ? C.critical : C.ink)}" stroke-width="2"/><text x="${X(k.x) + (X(k.x) > F.ml + F.pw - 140 ? -10 : 10)}" y="${Y(k.theta) - 9}" text-anchor="${X(k.x) > F.ml + F.pw - 140 ? "end" : "start"}" font-size="12" font-weight="600" fill="${rgb(C.ink)}">R = ${fmtR(k.R)}</text>`);
    if (!opt.standalone) parts.push(`<rect id="pm-draft" x="0" y="0" width="0" height="0" fill="${rgb(C.accent)}" fill-opacity="0.18" stroke="${rgb(C.accent)}" stroke-width="1.5" style="display:none"/>`);
    const title = opt.standalone ? `<title>${esc(PM_CASES.find(c => c[0] === P.caseKey)[1])}: strength ratio on the unrolled tube</title>` : "";
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${F.W} ${F.H}" width="${opt.standalone ? F.W : "100%"}"${opt.standalone ? ` height="${F.H}"` : ""} font-family="sans-serif" role="img" aria-label="Unrolled tube colored by ${P.color === "R" ? "strength ratio" : "plies present"}">${title}${parts.join("")}</svg>`;
  }
  // patches of plies that do not cover the whole tube, grouped with their mirrors: { plies, label, rects: [[x0, x1, t0, t1]] }
  function pmPatches(pm) {
    const L = pm.geom.L, n = pm.lam.plies.length, groups = new Map();
    pm.extents.forEach((e, k) => {
      const x1 = e.x1 == null ? L : Math.min(e.x1, L), full = e.x0 <= 0 && x1 >= L && e.th1 - e.th0 >= 360 - 1e-9; if (full) return;
      const key = JSON.stringify([e.x0, x1, e.th0, e.th1]); if (!groups.has(key)) groups.set(key, { plies: [], e, x1 });
      groups.get(key).plies.push(k + 1);
    });
    return [...groups.values()].map(g => {
      const { e, x1 } = g, md = v => ((v % 360) + 360) % 360, a = md(e.th0), b = e.th1 - e.th0 >= 360 - 1e-9 ? a + 360 : md(e.th1);
      const rects = e.th1 - e.th0 >= 360 - 1e-9 ? [[e.x0, x1, 0, 360]] : a < b ? [[e.x0, x1, a, b]] : [[e.x0, x1, a, 360], [e.x0, x1, 0, b]];
      const ang = g.plies.map(k => LL.fmtAngle(pm.lam.plies[k - 1].angle) + "°" + (pm.lam.plies[k - 1].tag && pm.lam.plies[k - 1].tag !== "A" ? "@" + pm.lam.plies[k - 1].tag : ""));
      return { plies: g.plies, rects, label: `${g.plies.join("/")} (${[...new Set(ang)].join(", ")})`, n: g.plies.length };
    });
  }
  function renderPm() {
    const P = toolState.pmap, out = $("#pm-out"); if (!out) return;
    const u = U(), uL = u.length;
    if (!lam) { out.innerHTML = `<p class="error-text">Enter a valid stacking sequence first.</p>`; $("#pm-map").innerHTML = ""; $("#pm-plies").innerHTML = ""; return; }
    if (P.key !== pmKey()) { schedulePm(0); }
    const pm = P.pm, res = P.results[P.caseKey];
    // ply table
    const { n, mirror, count } = pmEditable();
    const num = (k, f, v) => `<input class="pm-num" data-pme="${k}:${f}" type="number" step="any" value="${v}" aria-label="ply ${k} ${f}">`;
    const tableHTML = `<table class="data"><thead><tr><th>Ply</th><th>Angle</th><th>x from</th><th>x to</th><th>θ from</th><th>θ to</th><th>Covers</th><th></th></tr></thead><tbody>${
      Array.from({ length: count }, (_, i) => i + 1).map(k => {
        const p = lam.plies[k - 1], e = Object.assign({ x0: 0, x1: null, th0: 0, th1: 360 }, P.ext[k] || {}), x1 = e.x1 == null ? toolState.tube.L : e.x1;
        const ph = (Math.max(x1 - e.x0, 0) / toolState.tube.L) * (LL.plyArc(e) / 360);
        const fullPly = !P.ext[k];
        return `<tr class="${P.sel === k ? "sel" : ""}${fullPly ? "" : " pm-dropped"}"><td class="l">${k}${mirror && n + 1 - k !== k ? `<span class="unit"> / ${n + 1 - k}</span>` : ""}</td><td>${esc(LL.fmtAngle(p.angle))}${p.tag && p.tag !== "A" ? `<span class="unit">@${p.tag}</span>` : ""}</td>
          <td>${num(k, "x0", +(e.x0 * uL[0]).toPrecision(5))}</td><td>${num(k, "x1", +(x1 * uL[0]).toPrecision(5))}</td><td>${num(k, "th0", +e.th0.toFixed(2))}</td><td>${num(k, "th1", +e.th1.toFixed(2))}</td>
          <td>${fullPly ? "all" : Math.round(100 * Math.min(1, ph)) + " %"}</td>
          <td class="pm-acts"><button class="link-btn" data-pm="draw:${k}" aria-pressed="${P.sel === k}">${P.sel === k ? "Drawing…" : "Draw"}</button>${fullPly ? "" : ` <button class="link-btn" data-pm="flip:${k}" title="Cover the rest of the circumference instead">Other arc</button> <button class="link-btn" data-pm="full:${k}">Full</button>`}</td></tr>`;
      }).join("")}</tbody></table>`;
    // rebuild the table only when its contents change, and keep the cursor where it was (a recompute must not eat an edit)
    const tb = $("#pm-plies");
    if (tb && tableHTML !== P.tableHTML) {
      const a = document.activeElement, keep = a && tb.contains(a) && a.dataset ? a.dataset.pme || a.dataset.pm : null;
      tb.innerHTML = tableHTML; P.tableHTML = tableHTML;
      if (keep) { const q = tb.querySelector(`[data-pme="${keep}"],[data-pm="${keep}"]`); if (q) q.focus(); }
    }
    // map
    const mapEl = $("#pm-map");
    if (P.error) { mapEl.innerHTML = `<p class="error-text">${esc(P.error)}</p>`; }
    else if (pm && res && res.map) { mapEl.innerHTML = pmMapSVG(pm, res.map, { W: Math.max(560, Math.min(900, mapEl.clientWidth || 760)) }); wirePmDraw(mapEl.querySelector("svg"), pm); }
    else if (!res && P.results[P.caseKey] === null) mapEl.innerHTML = `<p class="hint">This case has no load: set it in the tube tool above.</p>`;
    else mapEl.innerHTML = `<div class="computing">${esc(P.progress || "Computing…")}</div>`;
    const C = pmColors(), ramp = [0, 0.5, 1].map(t => `rgb(${mixRGB(C.sheet, C.accent, 0.12 + 0.88 * t)}) ${t * 100}%`).join(", ");
    $("#pm-legend").innerHTML = `<span class="fe-leg"><span>${P.color === "R" ? "Strength ratio R" : "Plies present"}</span><span class="fe-leg-end">${P.color === "R" ? "high" : "most"}</span><span class="fe-ramp" style="background:linear-gradient(90deg, ${ramp})"></span><span class="fe-leg-end">${P.color === "R" ? "low" : "fewest"}</span>${P.color === "R" ? `<span class="fe-sw" style="background:rgb(${C.critical})"></span><span>R below 1</span><span class="fe-sw pm-sw-hatch"></span><span>below the target ${P.target}</span>` : ""}</span>
      <span class="fe-tip">${P.sel ? `Drawing ply ${P.sel}${mirror ? ` and ${n + 1 - P.sel}` : ""}: drag a rectangle on the map. Snaps to ${fmt(toolState.tube.L / 72 * uL[0], 3)} ${uL[1]} and ${360 / P.n}°.` : "Choose Draw next to a ply, then drag on the map to place it. Dashed outlines are the dropped plies."}</span>`;
    const pr = $("#pm-progress"); if (pr) pr.textContent = P.done ? "" : P.progress;
    // summary
    if (!pm) { out.innerHTML = ""; return; }
    const w = LL.plyMapWeight(pm), wFull = LL.plyMapWeight(LL.plyMap(lam, pm.geom, null)), lb = u.length[1] === "in";
    const wtxt = g => lb ? `${fmt(g / 453.59237, 4)} lb` : `${fmt(g / 1000, 4)} kg`;
    const rows = PM_CASES.map(([c, lab]) => { const r = P.results[c];
      if (r === undefined) return `<tr><td class="l">${lab}</td><td colspan="5"><span class="computing">…</span></td></tr>`;
      if (r === null) return `<tr><td class="l">${lab}</td><td colspan="5">no load</td></tr>`;
      const k = r.map.critical, b = r.buck;
      return `<tr${c === P.caseKey ? ' class="sel"' : ""}><td class="l">${lab}</td><td><b>${fmtR(k.R)}</b>${k.R < P.target ? ` <span class="badge warn">below ${P.target}</span>` : ""}</td><td>x = ${fmt(k.x * uL[0], 4)} ${uL[1]}, θ = ${+k.theta.toFixed(1)}°, ${k.nPlies} plies</td>
        <td>${esc(LL.modeLabel(k.mode, k.plies.length > 0 && k.plies.every(q => LL.isFabric(lam.plies[q - 1].mat))))} in ${plyList(k.plies)}</td><td>${fmtR(b.smeared)} / ${fmtR(b.loadFactor)}${b.smeared < 1.5 ? ` <span class="badge warn">below 1.5</span>` : ""}</td>
        <td>${fmt(r.stiff.tipDeflection * uL[0], 4)} ${uL[1]}, ${fmt(r.stiff.tipTwistDeg, 4)}°</td></tr>`; }).join("");
    const drops = LL.plyMapDropTable(pm).filter(r => !r.full), regs = LL.plyMapRegions(pm, P.n, 73);
    out.innerHTML = `<p>Weight <b>${wtxt(w)}</b>, against ${wtxt(wFull)} with every ply full (${w < wFull ? `${fmt(100 * (1 - w / wFull), 3)} % lighter` : "no saving"}). ${drops.length ? `${drops.length} of ${lam.plies.length} plies are dropped somewhere; the wall has ${regs.length} different laminates.` : "No ply is dropped yet."}</p>
      <div class="tbl-wrap"><table class="data"><thead><tr><th>Load case</th><th>Lowest R</th><th>Where</th><th>Mode</th><th title="Both with the largest shear (the side). Averaged: the wall's stiffness averaged around the tube at each station (design value). Weakest wall: the thinnest local wall as if it covered the whole tube (lower bound).">Buckling λ (averaged / weakest wall)</th><th>Tip deflection, twist</th></tr></thead><tbody>${rows}</tbody></table></div>
      ${drops.length ? `<h4>Drop table</h4><div class="tbl-wrap"><table class="data"><thead><tr><th>Ply</th><th>Angle</th><th>Material</th><th>x from (${uL[1]})</th><th>x to (${uL[1]})</th><th>θ from</th><th>θ to</th></tr></thead><tbody>${
        drops.map(r => `<tr><td class="l">${r.ply}</td><td>${esc(LL.fmtAngle(r.angle))}</td><td>${r.tag}</td><td>${fmt(r.x0 * uL[0], 4)}</td><td>${fmt(r.x1 * uL[0], 4)}</td><td>${+r.th0.toFixed(1)}°</td><td>${+r.th1.toFixed(1)}°</td></tr>`).join("")}</tbody></table></div>
      <h4>Regions</h4><div class="tbl-wrap"><table class="data"><thead><tr><th>Plies</th><th>Thickness (${uL[1]})</th><th>Share of the surface</th><th>Along the length (${uL[1]})</th></tr></thead><tbody>${
        regs.map(g => `<tr><td class="l">${g.n}</td><td>${fmt(g.h * uL[0], 4)}</td><td>${fmt(100 * g.fraction, 3)} %</td><td>${fmt(g.xRange[0] * uL[0], 4)} to ${fmt(g.xRange[1] * uL[0], 4)}</td></tr>`).join("")}</tbody></table></div>` : ""}`;
  }
  function wirePmDraw(svg, pm) {
    const P = toolState.pmap; if (!svg) return;
    const vb = svg.viewBox.baseVal, F = pmFrame(vb.width, vb.height), L = pm.geom.L, sx = L / 72, st = 360 / P.n;
    const toData = e => { const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) * vb.width / r.width, y = (e.clientY - r.top) * vb.height / r.height;
      return [Math.min(Math.max((x - F.ml) / F.pw, 0), 1) * L, Math.min(Math.max((y - F.mt) / F.ph, 0), 1) * 360]; };
    let start = null; const draft = svg.querySelector("#pm-draft");
    svg.style.cursor = P.sel ? "crosshair" : "default";
    svg.addEventListener("pointerdown", e => { if (!P.sel) return; svg.setPointerCapture(e.pointerId); start = toData(e); });
    svg.addEventListener("pointermove", e => { if (!start) return; const q = toData(e);
      const X = x => F.ml + x / L * F.pw, Y = t => F.mt + t / 360 * F.ph;
      draft.style.display = ""; draft.setAttribute("x", X(Math.min(start[0], q[0]))); draft.setAttribute("y", Y(Math.min(start[1], q[1])));
      draft.setAttribute("width", Math.abs(X(q[0]) - X(start[0]))); draft.setAttribute("height", Math.abs(Y(q[1]) - Y(start[1]))); });
    svg.addEventListener("pointerup", e => { if (!start) return; const q = toData(e), s0 = start; start = null; draft.style.display = "none";
      let x0 = Math.round(Math.min(s0[0], q[0]) / sx) * sx, x1 = Math.round(Math.max(s0[0], q[0]) / sx) * sx;
      let t0 = Math.round(Math.min(s0[1], q[1]) / st) * st, t1 = Math.round(Math.max(s0[1], q[1]) / st) * st;
      if (x1 - x0 < sx / 2 || t1 - t0 < st / 2) return;
      if (x1 >= L - 1e-9 * L) x1 = null; if (t0 <= 0 && t1 >= 360) { t0 = 0; t1 = 360; }
      pmSetExt(P.sel, { x0, x1, th0: t0, th1: t1 }); });
  }
  function pmSpec() {
    const P = toolState.pmap, u = U(), uL = u.length[0], { n, mirror } = pmEditable(), t = toolState.tube;
    const matKey = r => (r.custom ? r.custom.name : r.key);
    const plies = [];
    Object.keys(P.ext).map(Number).sort((a, b) => a - b).forEach(k => { if (mirror && k > n + 1 - k) return; const e = P.ext[k];
      plies.push({ ply: k, x0: +(e.x0 * uL).toPrecision(10), x1: e.x1 == null ? null : +(e.x1 * uL).toPrecision(10), th0: e.th0, th1: e.th1 }); });
    const others = {}; state.mats.filter(r => r.tag !== "A").forEach(r => { others[r.tag] = matKey(r); });
    return { name: "Ply map from Crago's CLA", units: u.length[1] === "in" ? "US" : "SI", layup: state.layup, material: matKey(state.mats.find(r => r.tag === "A") || state.mats[0]),
             materials: others, OD: +(t.OD * uL).toPrecision(10), L: +(t.L * uL).toPrecision(10),
             loads: { T: +(t.T * u.Du[0]).toPrecision(10), P: +(t.P * u.Bu[0]).toPrecision(10), V: +(t.V * u.Bu[0]).toPrecision(10) },
             dT: +(dT() * u.dtemp[0]).toPrecision(8), criterion: state.criterion, mirror, plies };
  }
  function savePmJSON() { download("ply-map.json", JSON.stringify(pmSpec(), null, 2), "application/json"); }
  async function openPmJSON(e) {
    const file = e.target.files && e.target.files[0]; e.target.value = ""; if (!file) return;
    try {
      const s = JSON.parse(await file.text()), f = (s.units || "SI").toUpperCase() === "US" ? 25.4 : 1, P = toolState.pmap;
      if (s.layup && s.layup !== state.layup) setLayup(s.layup);
      P.ext = {}; P.mirror = s.mirror !== false;
      const nPl = lam ? lam.plies.length : 0;
      for (const r of s.plies || []) { const ex = { x0: (r.x0 || 0) * f, x1: r.x1 == null ? null : r.x1 * f, th0: r.th0 == null ? 0 : r.th0, th1: r.th1 == null ? 360 : r.th1 };
        P.ext[r.ply] = ex; if (P.mirror && nPl) P.ext[nPl + 1 - r.ply] = Object.assign({}, ex); }
      if (s.OD) toolState.tube.OD = s.OD * f; if (s.L) toolState.tube.L = s.L * f;
      P.key = ""; toast(`Opened ${file.name}`); buildTools($("#panel-tools")); tabTools($("#panel-tools"));
    } catch (err) { toast("Could not read the ply map: " + err.message); }
  }
  function pmDropCSV(pm) {
    const u = U(), uL = u.length, areas = LL.plyMapAreas(pm);
    const head = `ply,angle_deg,material,x_from_${uL[1]},x_to_${uL[1]},theta_from_deg,theta_to_deg,full,area_${uL[1]}2`;
    return [head].concat(LL.plyMapDropTable(pm).map((r, i) => [r.ply, r.angle, r.tag, +(r.x0 * uL[0]).toPrecision(8), +(r.x1 * uL[0]).toPrecision(8), r.th0, r.th1, r.full ? "yes" : "no", +(areas[i] * uL[0] * uL[0]).toPrecision(8)].join(","))).join("\n") + "\n";
  }
  // layup diagram for the report: every dropped ply drawn on the unrolled tube with its number, angle and edges,
  // the full plies listed, and the stacking of each region
  function pmLayupSVG(pm, standalone) {
    const u = U(), uL = u.length, L = pm.geom.L, W = 900, F = pmFrame(W, 420), X = x => F.ml + x / L * F.pw, Y = t => F.mt + 40 + t / 360 * F.ph;
    const ink = "#1b1f24", mute = "#5b6470", parts = [`<rect x="0" y="0" width="${W}" height="100%" fill="#ffffff"/>`];
    parts.push(`<text x="${F.ml}" y="24" font-size="15" font-weight="600" fill="${ink}">Ply layup on the unrolled tube: ${esc(pm.lam.notation)}</text>`);
    parts.push(`<rect x="${X(0)}" y="${Y(0)}" width="${F.pw}" height="${F.ph}" fill="#f4f6f8" stroke="${ink}"/>`);
    [[0, "Top 0°"], [90, "Side 90°"], [180, "Bottom 180°"], [270, "Side 270°"], [360, "Top 360°"]].forEach(([t, lab]) => parts.push(`<text x="${F.ml - 6}" y="${Y(t) + 4}" text-anchor="end" font-size="11" fill="${mute}">${lab}</text><line x1="${X(0)}" x2="${X(L)}" y1="${Y(t)}" y2="${Y(t)}" stroke="${mute}" stroke-opacity="0.35" stroke-dasharray="2 3"/>`));
    const pats = pmPatches(pm), dash = ["", "6 3", "2 3", "8 3 2 3", "12 4"];
    const xsb = new Set();
    pats.forEach((g, i) => g.rects.forEach(([x0, x1, t0, t1], ri) => {
      xsb.add(x0); xsb.add(x1);
      parts.push(`<rect x="${X(x0)}" y="${Y(t0)}" width="${X(x1) - X(x0)}" height="${Y(t1) - Y(t0)}" fill="none" stroke="${ink}" stroke-width="1.4" stroke-dasharray="${dash[i % dash.length]}"/>`);
      if (ri === 0) parts.push(`<text x="${X(x0) + 4}" y="${Y(t0) + 13 + 12 * (i % 3)}" font-size="11" font-weight="600" fill="${ink}">${esc(g.label)}</text>`);
    }));
    [...xsb].filter(x => x > 0 && x < L).sort((a, b) => a - b).forEach(x => parts.push(`<line x1="${X(x)}" x2="${X(x)}" y1="${Y(360) + 4}" y2="${Y(360) + 14}" stroke="${ink}"/><text x="${X(x)}" y="${Y(360) + 26}" text-anchor="middle" font-size="10" fill="${ink}">${+(x * uL[0]).toPrecision(4)}</text>`));
    parts.push(`<text x="${X(0)}" y="${Y(360) + 26}" font-size="10" fill="${mute}">Root</text><text x="${X(L)}" y="${Y(360) + 26}" text-anchor="end" font-size="10" fill="${mute}">Tip, x = ${+(L * uL[0]).toPrecision(4)} ${uL[1]}</text>`);
    // region stacks
    const regs = LL.plyMapRegions(pm, 72, 73);
    let y = Y(360) + 52;
    parts.push(`<text x="${F.ml}" y="${y}" font-size="13" font-weight="600" fill="${ink}">Regions (plies from the outer surface)</text>`); y += 18;
    regs.forEach(g => { const lamR = LL.plyMapLocal(pm, pm.lam.plies.map((_, k) => g.plies.includes(k + 1)));
      parts.push(`<text x="${F.ml}" y="${y}" font-size="11" fill="${ink}">${g.n} plies, ${+(g.h * uL[0]).toPrecision(4)} ${uL[1]}, ${+(100 * g.fraction).toPrecision(3)} % of the surface: ${esc(LL.compactNotation(lamR.plies.map(p => [p.angle, p.tag])))}</text>`); y += 16; });
    y += 6;
    const full = pm.extents.map((e, k) => k + 1).filter(k => !pats.some(g => g.plies.includes(k)));
    parts.push(`<text x="${F.ml}" y="${y}" font-size="11" fill="${mute}">Full plies (whole tube): ${full.length ? full.join(" ") : "none"}</text>`); y += 20;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${y}" width="${W}" height="${y}" font-family="sans-serif">${parts.join("")}</svg>`;
  }
  function renderTubeLight() {
    const out = $("#tt-light-out"), t = toolState.tube; if (!out) return;
    const b = $("#tt-light"); if (b) b.textContent = t.running ? "Stop" : "Find lightest tube wall";
    const pg = $("#tt-progress"); if (pg) pg.textContent = t.progress || "";
    if (t.lightErr) { out.innerHTML = `<p class="error-text">${esc(t.lightErr)}</p>`; return; }
    const r = t.light; if (!r) { out.innerHTML = ""; return; }
    const u = U();
    out.innerHTML = (r.nPlies ? `<p><b>${r.nPlies} plies</b> (${fmt(r.nPlies * matOf(state.mats[0]).t_ply * u.length[0], 4)} ${u.length[1]}) is the thinnest wall of material A that reaches R ≥ ${t.lightCtx.R} at all ${t.lightCtx.nS} stations around the tube, using the angles and rules set in the lightest-layup section below (${r.evaluated.toLocaleString()} layups checked). The loads have no moments, so ply order does not change R; one order of each ply mix is shown.</p>`
      : `<p class="error-text">No wall up to ${Math.max(toolState.light.maxPlies, 60)} plies reaches R ≥ ${t.lightCtx.R}. If the best R stops rising as plies are added, residual thermal stress governs; check the cure and service temperatures and the criterion.</p>`) +
      (r.passing.length ? `<div class="tbl-wrap"><table><thead><tr><th class="l">Stacking sequence</th><th>R</th><th class="l">Mode</th><th class="l">Family 0/±45/90</th><th></th></tr></thead><tbody>
        ${r.passing.map(c => `<tr><td class="l"><b>${esc(c.notation)}</b></td><td>${fmtR(c.R)}</td><td class="l">${esc(LL.modeLabel(c.mode, LL.isFabric(matOf(state.mats[0]))))}</td><td class="l">${[c.family.p0, c.family.p45, c.family.p90].map(v => Math.round(v)).join("/")}</td><td><button class="mini-btn" data-use="${esc(c.notation)}">Use</button></td></tr>`).join("")}</tbody></table></div>` : "");
  }

  // ---- NASTRAN/PATRAN-style .f06
  const FT = { max_stress: "STRESS", max_strain: "STRAIN", tsai_hill: "HILL", tsai_wu: "TSAI", hashin: "HASHIN" };
  function f06Base(x, mats) {
    const mlist = [...mats.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)), mid = {}; mlist.forEach(([tg], i) => (mid[tg] = i + 1));
    const st = x.stress[0];
    return { mid, materials: mlist.map(([tg, m]) => ({ mid: mid[tg], name: `${tg}: ${m.name}`, E1: m.E1 * st, E2: m.E2 * st, nu12: m.nu12, G12: m.G12 * st,
        rho: null, a1: m.alpha1 * x.cte[0], a2: m.alpha2 * x.cte[0], tref: x.temp(state.Tcure), Xt: m.Xt * st, Xc: m.Xc * st, Yt: m.Yt * st, Yc: m.Yc * st, S: m.S * st })),
      pcomp: { pid: 1, z0: -lam.h / 2 * x.len[0], ft: FT[state.criterion] || state.criterion.toUpperCase(),
        plies: lam.plies.map(p => ({ mid: mid[p.tag || "A"], t: p.t * x.len[0], theta: p.angle })) },
      equivalent: { h: lam.h * x.len[0], A: lam.A.map(r => r.map(v => v * x.Nr[0])), B: lam.B.map(r => r.map(v => v * x.B[0])), D: lam.D.map(r => r.map(v => v * x.D[0])) } };
  }
  function f06Plies(applied, strengths, x) {
    return applied.plies.map((p, k) => ({ ply: k + 1, s: p.stress_12[1].map(v => v * x.stress[0]), e: p.strain_12[1].slice(),
      fi: strengths[k].fi, R: strengths[k].R, mode: LL.modeLabel(strengths[k].mode, LL.isFabric(lam.plies[k].mat)), location: strengths[k].location }));
  }
  function f06Notes(x) {
    return [`Laminate ${state.layup.replace(/±/g, "+-").replace(/∓/g, "-+")} (${lam.plies.length} plies), ply 1 at Z0 = -T/2; element normal = course +z`,
      "Classical laminate theory results written in MSC Nastran .f06 layout; each element is one laminate load point, not a finite element",
      `Failure theory ${LL.CRITERION_NAMES[state.criterion]}; residual stress from delta T = ${+(dT() * x.dT[0]).toPrecision(6)} ${x.dT[1]} (stress-free ${+x.temp(state.Tcure).toFixed(2)}, service ${+x.temp(state.Tservice).toFixed(2)} ${x.tunit})`,
      "Ply stresses and strains are at each ply mid-plane in material axes (1 = fiber/warp); strains are mechanical; failure index is the largest over the ply"];
  }
  function exportF06() {
    const { x, r, mats } = resultsModel(), base = f06Base(x, mats);
    const pr = r.progressive;
    const model = Object.assign(base, { title: "CRAGO'S CLA COMPOSITE LAYER ANALYSIS", version: VERSION.replace("Crago's CLA ", "CRAGO'S CLA "), subtitle: "LAMINATE " + state.layup.replace(/±/g, "+-").replace(/∓/g, "-+"),
      label: "SINGLE LAMINATE LOAD POINT", units: x.name, notes: f06Notes(x),
      subcase: { id: 1, elements: [{ eid: 1, label: "", F: state.N.map(v => v * x.Nr[0]), M: state.M.map(v => v * x.Mr[0]), Q: [0, 0], plies: f06Plies(r.applied, r.plyStrengths, x) }] },
      events: pr ? pr.events.map(e => ({ step: e.step, R: e.R, plies: e.plies, mode: e.detail || e.mode, trigger: e.trigger, Ex: e.after.Ex * x.stress[0], Ey: e.after.Ey * x.stress[0], Gxy: e.after.Gxy * x.stress[0] })) : [] });
    download(`crago_cla_${slug().replace(/[^\w]/g, "_")}.f06`, LLF06.write(model), "text/plain");
  }
  function exportTubeF06() {
    const t = toolState.tube; if (!lam) return; renderTube(); if (!t.result) return;
    const { x, mats } = resultsModel(), base = f06Base(x, mats), r = t.result, st = { criterion: state.criterion, f12: state.f12 };
    const elements = r.stations.map((s, i) => {
      const load = { N: [s.Nx, 0, s.Nxy], M: [0, 0, 0], dT: dT(), dC: state.dC };
      const applied = LL.solve(lam, load.N, load.M, load.dT, load.dC), ps = LL.plyStrengths(lam, load, state.criterion, null, state.f12, 0);
      return { eid: 1001 + i, label: `theta = ${+s.theta.toFixed(3)} deg from the top, x = ${+(t.x * x.len[0]).toPrecision(6)} ${x.len[1]} from the root`,
               F: [s.Nx * x.Nr[0], 0, s.Nxy * x.Nr[0]], M: [0, 0, 0], Q: [0, 0], plies: f06Plies(applied, ps, x) };
    });
    const c = r.critical;
    const model = Object.assign(base, { title: "CRAGO'S CLA THIN-WALLED TUBE", version: VERSION.replace("Crago's CLA ", "CRAGO'S CLA "),
      subtitle: `TUBE OD ${+(t.OD * x.len[0]).toPrecision(6)} L ${+(t.L * x.len[0]).toPrecision(6)} ${x.len[1]}; T ${+(t.T * x.D[0]).toPrecision(6)} ${x.D[1]}, P ${+(t.P * x.B[0]).toPrecision(6)} ${x.B[1]}, V ${+(t.V * x.B[0]).toPrecision(6)} ${x.B[1]}`,
      label: `STATION X = ${+(t.x * x.len[0]).toPrecision(6)} ${x.len[1]} FROM ROOT, ${r.stations.length} ELEMENTS AROUND THE CIRCUMFERENCE`, units: x.name,
      notes: f06Notes(x).concat([`Ply 1 is the outer surface; laminate x = tube axis, y = hoop; theta measured from the top (tension side for a downward tip load)`,
        `Mid-surface radius ${+(r.radius * x.len[0]).toPrecision(7)} ${x.len[1]}; bending moment at station ${+(r.moment * x.D[0]).toPrecision(7)} ${x.D[1]}`,
        `EA ${+(r.EA * x.B[0]).toPrecision(6)} ${x.B[1]}; EI ${+(r.EI * x.D[0] * x.len[0]).toPrecision(6)} and GJ ${+(r.GJ * x.D[0] * x.len[0]).toPrecision(6)} ${x.B[1]}*${x.len[1]}^2`,
        `Tip deflection ${+(r.tipDeflection * x.len[0]).toPrecision(5)} ${x.len[1]} (bending ${+(r.tipDeflectionBending * x.len[0]).toPrecision(5)}); tip twist ${+r.tipTwistDeg.toPrecision(5)} deg`,
        `Critical element ${1001 + r.criticalIndex} (theta ${+c.theta.toFixed(3)} deg): strength ratio ${+c.R.toPrecision(6)}, margin ${isFinite(c.R) ? (c.R - 1).toFixed(4) : "inf"}, ${LL.modeLabel(c.mode, c.plies.length ? LL.isFabric(plyMat(c.plies[0] - 1)) : false)}`,
        `Buckling (Donnell axial, NASA SP-8007 knockdowns and torsion formula, Rc + Rs^2 = 1): load factor ${+r.buckling.loadFactor.toPrecision(4)} with the side shear, ${+r.buckling.loadFactorBottom.toPrecision(4)} with torsion-only shear`,
        `Rigid-clamp root edge: Qx(0) ${+(r.clamp.Qx0 * x.Nr[0]).toPrecision(4)}, peak interlaminar shear ${+(r.clamp.tauMax * x.stress[0]).toPrecision(4)} in ply ${r.clamp.ply}, R ${+r.clamp.R.toPrecision(4)} against S13 = S12`,
        "Running loads from thin-wall beam theory"]),
      subcase: { id: 1, elements } });
    download(`crago_cla_tube_${slug().replace(/[^\w]/g, "_")}.f06`, LLF06.write(model), "text/plain");
    toast("Tube .f06 written");
  }
  function downloadBytes(name, bytes, type) { saveFile(name, bytes, type); }
  // ------------------------------------------------------------------ desktop app, installing, about
  // The desktop app (Tauri, src-tauri/) runs this same page in the system web view and exposes window.__TAURI__.
  // Its web view does not do browser downloads or open new windows, so files go through a native save dialog
  // and web links open in the default browser.
  const REPO_URL = "https://github.com/joscrago/Composite-Project", WEB_URL = "https://joscrago.github.io/Composite-Project/";
  const isDesktop = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
  const TAURI = () => window.__TAURI__ || null;
  async function saveFile(name, data, type) {
    const T = TAURI();
    if (isDesktop && T && T.dialog && T.fs) {
      try {
        const ext = (name.match(/\.([A-Za-z0-9]+)$/) || [])[1];
        const path = await T.dialog.save({ defaultPath: name, filters: ext ? [{ name: ext.toUpperCase() + " file", extensions: [ext] }] : [] });
        if (!path) return;
        if (typeof data === "string") await T.fs.writeTextFile(path, data);
        else await T.fs.writeFile(path, data instanceof Uint8Array ? data : new Uint8Array(data.buffer || data));
        toast("Saved " + String(path).split(/[\\/]/).pop());
      } catch (e) { toast("Could not save the file: " + ((e && e.message) || e)); }
      return;
    }
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function openExternal(url) {
    const T = TAURI();
    if (isDesktop && T && T.opener) { T.opener.openUrl(url).catch(() => toast("Could not open " + url)); return; }
    window.open(url, "_blank", "noopener");
  }
  let installPrompt = null;
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); installPrompt = e; });
  window.addEventListener("appinstalled", () => { installPrompt = null; toast("Installed. Open Crago's CLA from your apps."); });
  // the GitHub Pages copy links a web app manifest; there the service worker keeps the app working offline
  function registerServiceWorker() {
    if (isDesktop || !("serviceWorker" in navigator) || !/^https?:$/.test(location.protocol) || !document.querySelector('link[rel="manifest"]')) return;
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  function openAbout() {
    const d = $("#about-dialog"), standalone = window.matchMedia && matchMedia("(display-mode: standalone)").matches;
    $("#about-ver").textContent = `${VERSION.replace("Crago's CLA ", "Version ")}${isDesktop ? ", desktop app" : standalone ? ", installed web app" : ""}`;
    $("#about-tauri").hidden = !isDesktop;
    const box = $("#about-install");
    if (isDesktop) box.innerHTML = `<p>You are using the desktop app. New versions are posted on the <a href="${REPO_URL}/releases" target="_blank" rel="noopener">Releases</a> page.</p>`;
    else if (standalone) box.innerHTML = `<p>Installed as an app on this device. It updates itself when it is online.</p>`;
    else box.innerHTML = `${installPrompt ? `<p><button type="button" class="btn primary" id="about-install-btn">Install Crago’s CLA as an app</button></p>` : ""}
      <p>${/^https?:$/.test(location.protocol) ? "Install this page as an app so it opens in its own window and works offline: in Chrome or Edge use Install in the address bar, in Safari on a Mac use File › Add to Dock, and on an iPhone or iPad use Share › Add to Home Screen." : `This copy is a single file opened from disk. The web version is at <a href="${WEB_URL}" target="_blank" rel="noopener">${WEB_URL.replace("https://", "")}</a>.`}
      A desktop app for Windows, macOS and Linux is on the <a href="${REPO_URL}/releases" target="_blank" rel="noopener">Releases</a> page.</p>`;
    const ib = $("#about-install-btn");
    if (ib) ib.addEventListener("click", async () => { const p = installPrompt; installPrompt = null; if (!p) return; p.prompt(); await p.userChoice.catch(() => null); openAbout(); });
    if (!d.open) { if (d.showModal) d.showModal(); else d.setAttribute("open", ""); }
  }
  function exportCSV() {
    const u = U(), rows = [["ply", "angle_deg", "material", "point", `z_${u.length[1]}`, `sx_${u.stress[1]}`, `sy`, `txy`, `s1_${u.stress[1]}`, "s2", "t12", "e1_ue", "e2_ue", "g12_ue", "R", "mode"]];
    res.applied.plies.forEach((p, k) => [0, 1, 2].forEach(q => {
      const hasR = res.hasMech || res.plyStrengths[k].R === 0;
      rows.push([k + 1, p.angle, lam.plies[k].tag || "A", ["top", "mid", "bottom"][q], p.z[q] * u.length[0],
        ...p.stress_xy[q].map(v => v * u.stress[0]), ...p.stress_12[q].map(v => v * u.stress[0]), ...p.strain_12[q].map(v => v * 1e6),
        hasR ? res.plyStrengths[k].R : "", hasR ? res.plyStrengths[k].mode : ""]);
    }));
    download(`crago-cla_${slug()}_plies.csv`, rows.map(r => r.map(v => (typeof v === "number" ? (isFinite(v) ? +v.toPrecision(8) : "inf") : v)).join(",")).join("\n"), "text/csv");
  }
  function printAll() {
    const prev = activeTab;
    ["sequence", "stresses", "properties", "criteria", "envelope", "interlaminar", "design"].forEach(t => renderTab(t, true));
    renderTab(prev, true); $$(".panel").forEach(p => (p.dataset.printShow = "1"));
    setTimeout(() => window.print(), 400);
  }
  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.style.display = "block"; clearTimeout(toast.t); toast.t = setTimeout(() => (t.style.display = "none"), 2200); }

  // ------------------------------------------------------------------ play
  let playing = null;
  function play() {
    const pr = res.progressive; if (!pr) return;
    if (playing) { cancelAnimationFrame(playing); playing = null; $("#play span").textContent = "Replay failure sequence"; return; }
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const end = isFinite(pr.ultimate) ? pr.ultimate : scrubMax, dur = 4200, t0 = performance.now();
    selectedEvent = null;
    if (reduce) { scrubR = end; renderHero(); updateSequenceCursor(); return; }
    $("#play span").textContent = "Stop";
    const stepF = now => {
      const t = Math.min(1, (now - t0) / dur);
      scrubR = end * (t < 1 ? 1 - Math.pow(1 - t, 1.6) : 1);
      renderHero(); markCurrentEvent();
      if (t < 1) playing = requestAnimationFrame(stepF);
      else { playing = null; $("#play span").textContent = "Replay failure sequence"; updateSequenceCursor(); }
    };
    playing = requestAnimationFrame(stepF);
  }

  // ------------------------------------------------------------------ settings dialog
  const SET_UI = [
    ["Appearance", [
      ["theme", "Theme", [["light", "Light"], ["dark", "Dark"]]],
      ["sheet", "Drawing sheet", [["white", "White"], ["blueprint", "Blueprint"]]],
      ["density", "Density", [["comfortable", "Comfortable"], ["compact", "Compact"]]],
      ["text", "Text size", [["s", "Small"], ["m", "Medium"], ["l", "Large"]]],
      ["splash", "Startup screen", [["on", "Shown"], ["off", "Off"]]]]],
    ["Numbers", [
      ["sig", "Significant figures", [["auto", "Auto"], ["3", "3"], ["4", "4"], ["5", "5"], ["6", "6"]]],
      ["notation", "Notation", [["auto", "Auto"], ["fixed", "Fixed"], ["sci", "Scientific"], ["eng", "Engineering"]]],
      ["flash", "Changed values", [["on", "Highlighted"], ["off", "Not highlighted"]]]]],
    ["Plots and drawings", [
      ["plyColor", "Ply colors", [["hatch", "Hatching only"], ["angle", "By fiber angle"], ["material", "By material"]]],
      ["palette", "Chart lines", [["color", "Color"], ["mono", "Black, dashed"]]],
      ["lw", "Line weight", [["fine", "Fine"], ["medium", "Medium"], ["heavy", "Heavy"]]],
      ["grid", "Chart grid", [["on", "On"], ["off", "Off"]]],
      ["view", "Ply drawing", [["section", "Section"], ["iso", "Isometric"]]]]],
    ["Layout", [
      ["sidebar", "Input panel", [["on", "Shown"], ["off", "Hidden"]]],
      ["side", "Input panel side", [["left", "Left"], ["right", "Right"]]],
      ["strip", "Properties strip", [["on", "Shown"], ["off", "Hidden"]]],
      ["titleblock", "Title block", [["on", "Shown"], ["off", "Hidden"]]]]],
  ];
  function openSettings() { renderSettings(); const d = $("#settings-dialog"); if (d.showModal) d.showModal(); else d.setAttribute("open", ""); }
  function renderSettings() {
    const segH = (k, opts) => `<div class="seg" data-set="${k}">${opts.map(([v, t]) => `<button type="button" data-v="${v}" aria-pressed="${String(settings[k]) === v}">${t}</button>`).join("")}</div>`;
    const sample = [1234.5678, 0.0123456, 7.55e6, -2.1133e-7];
    $("#set-body").innerHTML = SET_UI.map(([title, rows]) => `<div class="md-group"><h3>${title}</h3><div class="set-grid">${rows.map(([k, lab, opts]) =>
      `<span class="lbl">${lab}</span>${segH(k, opts)}`).join("")}${title === "Numbers" ? `<span class="lbl">Example</span><span class="set-preview">${sample.map(v => fmt(v)).join(", ")}</span>` : ""}${title === "Layout" ? `<label for="set-width">Input panel width</label><span><input type="range" class="set-range" id="set-width" min="240" max="560" step="4" value="${settings.sidebarW}"> <span class="set-preview">${settings.sidebarW} px, or drag the panel edge</span></span>` : ""}</div></div>`).join("") +
      `<div class="md-group"><h3>Material colors</h3><p>Used for the ply drawings and the material tags when ply colors are set to "By material".</p><div class="set-mats">${TAGS.map(t => `<label><span class="tagb" style="--mat:var(--m${t})">${t}</span><input type="color" class="mat-color" data-setcolor="${t}" value="${settings.matColors[t]}"></label>`).join("")}<button type="button" class="link-btn" id="set-mat-reset">Reset colors</button></div></div>`;
  }
  function onSettingsInput(e) {
    const b = e.target.closest(".seg[data-set] button");
    if (b && e.type === "click") { const k = b.closest(".seg").dataset.set; settings[k] = b.dataset.v; saveSettings(); settingsChanged(k !== "side" && k !== "sidebar" && k !== "strip" && k !== "titleblock" && k !== "theme" && k !== "sheet" && k !== "density" && k !== "text"); renderSettings(); return; }
    if (e.target.id === "set-width" && e.type === "input") { settings.sidebarW = +e.target.value; saveSettings(); applySettings(); e.target.nextElementSibling.textContent = `${settings.sidebarW} px, or drag the panel edge`; return; }
    if (e.target.matches("[data-setcolor]") && e.type === "input") { settings.matColors[e.target.dataset.setcolor] = e.target.value; saveSettings(); settingsChanged(true); return; }
    if (e.target.id === "set-mat-reset" && e.type === "click") { settings.matColors = Object.assign({}, MAT_DEFAULT_COLORS); saveSettings(); settingsChanged(true); renderSettings(); }
  }
  // re-render whatever shows numbers or colours; pure CSS settings (theme, density, layout) only need applySettings
  function settingsChanged(rerender) {
    applySettings();
    if (!rerender || !res) return;
    buildSidebar(); renderMatRows(); run();
    const tools = $("#panel-tools"); if (tools) tools.dataset.built = "";
  }
  function wireResizer() {
    const rz = $("#resizer"); if (!rz) return;
    let x0 = 0, w0 = 0;
    const move = e => { const dx = e.clientX - x0; settings.sidebarW = Math.round(Math.min(560, Math.max(240, w0 + (settings.side === "right" ? -dx : dx)))); applySettings(); };
    const up = () => { rz.classList.remove("drag"); document.removeEventListener("pointermove", move); document.removeEventListener("pointerup", up); saveSettings(); if (res) renderTab(activeTab, true); };
    rz.addEventListener("pointerdown", e => { e.preventDefault(); x0 = e.clientX; w0 = settings.sidebarW; rz.classList.add("drag"); document.addEventListener("pointermove", move); document.addEventListener("pointerup", up); });
    rz.addEventListener("keydown", e => { const d = e.key === "ArrowLeft" ? -16 : e.key === "ArrowRight" ? 16 : 0; if (!d) return; e.preventDefault();
      settings.sidebarW = Math.min(560, Math.max(240, settings.sidebarW + (settings.side === "right" ? -d : d))); applySettings(); saveSettings(); });
  }

  // ------------------------------------------------------------------ wiring
  function wire() {
    $("#layup").addEventListener("input", e => { state.layup = e.target.value; syncSymBox(); schedule(160); });
    $("#ply-chips").addEventListener("click", e => { const b = e.target.closest("[data-add]"); if (b) addPly(b.dataset.add); });
    $("#undo-ply").addEventListener("click", removePly);
    $("#clear-plies").addEventListener("click", () => setLayup(""));
    $("#sym").addEventListener("change", e => toggleSym(e.target.checked));
    $("#mat-rows").addEventListener("change", onMatRowsChange);
    $("#mat-rows").addEventListener("input", e => {
      if (e.target.matches(".mat-t")) onMatRowsChange(e);
      if (e.target.matches(".mat-color")) { settings.matColors[e.target.dataset.color] = e.target.value; saveSettings(); applySettings(); if (res) { renderHero(); } }
    });
    $("#mat-rows").addEventListener("click", e => {
      const ed = e.target.closest("[data-edit]"); if (ed) openEditor(ed.dataset.edit);
      const rm = e.target.closest("[data-rm]"); if (rm) removeMaterial(rm.dataset.rm);
    });
    $("#add-mat").addEventListener("click", addMaterial);
    $("#import-mat").addEventListener("click", () => $("#import-file").click());
    $("#import-file").addEventListener("change", e => importFiles(e.target.files));
    $("#export-my").addEventListener("click", exportMy);
    $("#md-apply").addEventListener("click", applyEditor);
    $("#md-cancel").addEventListener("click", closeEditor);
    $("#md-save").addEventListener("click", saveEditorToMy);
    $("#md-export").addEventListener("click", exportEditor);
    $("#md-delete").addEventListener("click", deleteFromMy);
    $("#md-reset").addEventListener("click", resetEditor);
    $("#md-formel").addEventListener("submit", e => { e.preventDefault(); applyEditor(); });
    $(".sidebar").addEventListener("input", e => { if (e.target.matches("#layup") || e.target.closest("#mat-rows")) return; if (e.target.matches("input[type=number], select")) { readInputs(e.target); schedule(); } });
    $(".sidebar").addEventListener("change", e => { if (e.target.closest("#mat-rows") || e.target.matches(".mat-color")) return; if (e.target.matches("select")) { readInputs(e.target); schedule(0); } });
    $("#units").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; readInputs(); state.units = b.dataset.u; renderInputs(); if (res) { run(); } });
    $("#example").addEventListener("change", e => { const i = e.target.value; if (i === "") return;
      state = Object.assign(JSON.parse(JSON.stringify(DEFAULTS)), { units: state.units }, JSON.parse(JSON.stringify(EXAMPLES[i].s)));
      state.active = "A";
      renderInputs(); run(); e.target.value = ""; toast(`Loaded: ${EXAMPLES[i].name}`); });
    $("#scrubber").addEventListener("input", e => { scrubR = scrubMax * e.target.value / 1000; selectedEvent = null; renderHero(); markCurrentEvent(); clearTimeout(wire.t); wire.t = setTimeout(updateSequenceCursor, 120); });
    $("#to-applied").addEventListener("click", () => { scrubR = 1; selectedEvent = null; renderHero(); updateSequenceCursor(); });
    $("#play").addEventListener("click", play);
    const pickEvent = e => { const b = e.target.closest("tr[data-step]"); if (!b || !res.progressive) return false; selectEvent(res.progressive.events[+b.dataset.step - 1]); return true; };
    $("#mini-events").addEventListener("click", pickEvent);
    $("#mini-events").addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && pickEvent(e)) e.preventDefault(); });
    $("#view-seg").addEventListener("click", e => { const b = e.target.closest("button[data-v]"); if (!b) return; settings.view = b.dataset.v; saveSettings(); renderHero(); });
    $("#settings-btn").addEventListener("click", openSettings);
    $("#about-btn").addEventListener("click", openAbout);
    $("#set-about").addEventListener("click", () => { $("#settings-dialog").close(); openAbout(); });
    // web links leave the desktop app for the default browser
    document.addEventListener("click", e => {
      const l = e.target.closest && e.target.closest('a[href^="http"]');
      if (l && isDesktop) { e.preventDefault(); openExternal(l.href); }
    });
    $("#set-close").addEventListener("click", () => $("#settings-dialog").close());
    $("#set-reset").addEventListener("click", () => { settings = JSON.parse(JSON.stringify(SET_DEFAULTS)); saveSettings(); settingsChanged(true); renderSettings(); });
    $("#set-form").addEventListener("submit", e => e.preventDefault());
    $("#set-body").addEventListener("click", onSettingsInput);
    $("#set-body").addEventListener("input", onSettingsInput);
    $(".sidebar").addEventListener("click", e => {
      const b = e.target.closest(".grp-toggle"); if (!b) return;
      const g = b.closest(".group").dataset.group, i = settings.collapsed.indexOf(g);
      if (i >= 0) settings.collapsed.splice(i, 1); else settings.collapsed.push(g);
      saveSettings(); applySettings();
    });
    wireResizer();
    $$(".tab").forEach(b => b.addEventListener("click", () => renderTab(b.dataset.tab)));
    $(".tabs").addEventListener("keydown", e => { if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return; const tabs = $$(".tab"), i = tabs.findIndex(t => t.dataset.tab === activeTab);
      const j = (i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length; renderTab(tabs[j].dataset.tab); tabs[j].focus(); });
    $("#copy-link").addEventListener("click", async () => { const url = (isDesktop ? WEB_URL : location.href.split("#")[0]) + "#s=" + encodeState();
      try { await navigator.clipboard.writeText(url); toast("Link copied. It reopens this exact analysis."); } catch (e) { history.replaceState(null, "", url); toast("Link is in the address bar"); } });
    const menu = $("#export-menu");
    $("#export-btn").addEventListener("click", e => { e.stopPropagation(); const o = !menu.classList.contains("open"); menu.classList.toggle("open", o); $("#export-btn").setAttribute("aria-expanded", String(o)); });
    document.addEventListener("click", () => menu.classList.remove("open"));
    $$("[data-export]").forEach(b => b.addEventListener("click", () => { menu.classList.remove("open"); if (!res) return;
      ({ xlsx: exportWorkbook, matlab: exportMatlab, f06: exportF06, json: exportJSON, csv: exportCSV, print: printAll })[b.dataset.export](); }));
    window.addEventListener("keydown", e => { if (e.key === "Escape") menu.classList.remove("open"); });
  }

  // ------------------------------------------------------------------ startup screen
  // index.html shows #splash before the scripts parse (unless it is turned off or a test driver is running).
  // While it is up, init runs in stages with a frame between them, so the status line is honest; it then
  // fades once the first analysis is on screen, after at least the 1.7 s draw-in on the first visit of a
  // browser session. A click or any key skips it.
  const splash = document.getElementById("splash");
  const splashOn = () => splash && !splash.hidden;
  const splashStatus = t => { const el = document.getElementById("splash-status"); if (el) el.textContent = t; };
  function hideSplash() {
    if (!splashOn()) return;
    let first = true;
    try { first = !sessionStorage.getItem("cragocla.splash"); sessionStorage.setItem("cragocla.splash", "1"); } catch (e) { /* storage blocked */ }
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const wait = Math.max(0, (first && !reduce ? 1700 : 0) - performance.now());
    let done = false;
    const go = () => {
      if (done) return; done = true; clearTimeout(timer);
      splash.removeEventListener("click", go); window.removeEventListener("keydown", go, true);
      splash.classList.add("out"); setTimeout(() => { splash.hidden = true; }, reduce ? 0 : 380);
    };
    const timer = setTimeout(go, wait);
    splash.addEventListener("click", go); window.addEventListener("keydown", go, true);
  }

  // ------------------------------------------------------------------ changed values: flash what a new calculation changed
  // Every result the page shows (table cells, the key figures, the readout, tool results, the layup summary) is
  // remembered by a stable key with the "edit epoch" it was last confirmed in. An edit (typing in an input, a select,
  // a sidebar button) starts a new epoch; when the page settles afterwards, each value whose text differs from what was
  // shown before that edit gets a short wash and a "Previous: …" tooltip. Values first seen after a tab switch are
  // compared with what that tab showed the last time it was open, so switching tabs after an edit shows what changed
  // there too. Display-only actions (units, number format, the load-path scrubber, the replay, picking an event) start
  // no epoch, so they never flash. Settles that come before an edit's results are on screen (the app touches the page as
  // you type and re-analyses a moment later; the FE tool keeps the old results up while its solver runs) must not
  // confirm old values as current, so an unchanged value keeps its old epoch until the closing pass, which runs 700 ms
  // after the last edit and waits while a tool reports progress.
  const changed = { base: new Map(), epoch: 0, timer: null, forced: null, live: null, since: 0 };
  const CHANGED_SEL = ["main td", "main .kf-value", "main .kf-sub", "#readout", "#readout-load", "#narrative b", "main .ev-r",
    "main .ev-title b", "main p > b", "main li > b", "main dd", "#layup-status b", "#dt-readout"].join(",");
  const QUIET_INPUTS = "#scrubber, #example, dialog *, .seg *";
  const normText = el => el.textContent.replace(/\s+/g, " ").trim();
  function changedKey(el, cache) {
    const anchor = el.parentElement ? el.parentElement.closest("[id]") : null, aid = el.id || (anchor ? anchor.id : "page");
    if (el.classList.contains("kf-value") || el.classList.contains("kf-sub")) {
      const lab = el.parentElement && el.parentElement.querySelector(".kf-label");
      return `${aid}|kf|${lab ? normText(lab) : "?"}|${el.classList.contains("kf-value") ? "value" : "sub"}`;
    }
    const cell = el.closest("td");
    if (cell) {
      const tr = cell.parentElement, table = cell.closest("table");
      if (!cache.rows.has(tr)) {   // label every row of this table once: first-cell text, repeats told apart by order
        const seen = new Map();
        for (const r of table.rows) { const f = r.cells[0] ? normText(r.cells[0]) : "", c = seen.get(f) || 0; seen.set(f, c + 1); cache.rows.set(r, `${f}#${c}`); }
        const scope = anchor || document.body;
        cache.tables.set(table, [...scope.querySelectorAll("table")].indexOf(table));
      }
      return `${aid}|t${cache.tables.get(table)}|${cache.rows.get(tr)}|c${cell.cellIndex}${cell === el ? "" : "|" + el.tagName}`;
    }
    if (el.id) return el.id;
    const same = anchor ? [...anchor.querySelectorAll(el.tagName)] : [];
    return `${aid}|${el.tagName}|${same.indexOf(el)}`;
  }
  function changedSettle(closing) {
    changed.timer = null;
    const on = settings.flash !== "off", ep = changed.epoch, cache = { rows: new Map(), tables: new Map() };
    let n = 0;
    document.querySelectorAll(CHANGED_SEL).forEach(el => {
      if (el.closest(".tooltip, svg, thead")) return;
      if (el.tagName !== "TD" && el.parentElement && el.parentElement.closest("td")) return;   // the cell itself is tracked
      const k = changedKey(el, cache), t = normText(el), prev = changed.base.get(k);
      if (el.dataset.claWas && el.dataset.claWas !== String(ep)) { el.removeAttribute("title"); delete el.dataset.claWas; }
      if (prev && prev.t === t && !closing) return;   // unchanged so far: keep the epoch it was confirmed in
      if (on && prev && prev.e < ep && prev.t !== t && t) {
        flashEl(el);
        if (!el.hasAttribute("title") || el.dataset.claWas) { el.title = `Previous: ${prev.t}`; el.dataset.claWas = String(ep); }
        n++;
      }
      changed.base.set(k, { t, e: ep });
    });
    if (n && changed.live) changed.live.textContent = `${n} ${n === 1 ? "value" : "values"} changed`;
  }
  function flashEl(el) {   // start the CSS fade (styles.css, .cla-changed) and drop the class when it is over
    if (el.classList.contains("cla-changed")) { el.classList.remove("cla-changed"); void el.offsetWidth; }   // restart (rare)
    el.classList.add("cla-changed");
    clearTimeout(el._claT); el._claT = setTimeout(() => el.classList.remove("cla-changed"), 2700);
  }
  function changedSoon(ms = 60) { clearTimeout(changed.timer); changed.timer = setTimeout(changedSettle, ms); }
  function changedClose() {   // confirm everything on screen as current, once no tool is still working on the edit
    const busy = document.querySelector(".tool-progress:not(:empty), .computing");
    if (busy && performance.now() - changed.since < 30000) { changed.forced = setTimeout(changedClose, 400); return; }
    changedSettle(true);
  }
  function changedEdit() {
    changed.epoch++; changed.since = performance.now();
    clearTimeout(changed.forced);   // an edit that changes nothing on screen still closes its epoch
    changed.forced = setTimeout(changedClose, 700);
  }
  function watchChanges() {
    changed.live = document.createElement("div");
    changed.live.className = "sr-only"; changed.live.setAttribute("aria-live", "polite");
    document.body.appendChild(changed.live);
    const onEdit = e => {
      const t = e.target;
      if (!t || !t.closest || t.closest(QUIET_INPUTS)) return;
      if (t.matches("input, select, textarea")) changedEdit();
    };
    document.addEventListener("input", onEdit, true);
    document.addEventListener("change", onEdit, true);
    document.addEventListener("click", e => {   // ply buttons, remove/clear, material changes: every sidebar button edits the model
      const b = e.target.closest && e.target.closest("button");
      if (b && (b.closest("aside.sidebar") || b.id === "md-apply") && !b.closest(".grp-toggle, .seg")) changedEdit();
    }, true);
    new MutationObserver(recs => {
      if (recs.some(r => { const n = r.target.nodeType === 1 ? r.target : r.target.parentElement; return n && !n.closest(".tooltip") && n !== changed.live; })) changedSoon();
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  function init() {
    const h = /#s=([\w-]+)/.exec(location.hash);
    if (h) { const s = upgradeState(decodeState(h[1])); if (s) state = Object.assign(JSON.parse(JSON.stringify(DEFAULTS)), s); }
    if (!rowOf(state.active)) state.active = "A";
    const ver = document.getElementById("splash-ver"); if (ver) ver.textContent = VERSION.replace("Crago's CLA ", "");
    registerServiceWorker();
    const steps = [
      ["Loading material library", () => { applySettings(); buildSidebar(); }],
      ["Setting up the inputs", () => { renderInputs(); wire(); watchChanges(); }],
      ["Running the analysis", () => run()],
    ];
    if (!splashOn()) { steps.forEach(([, f]) => f()); return; }
    const next = i => {
      if (i === steps.length) { splashStatus("Ready"); hideSplash(); return; }
      splashStatus(steps[i][0]);
      requestAnimationFrame(() => setTimeout(() => { steps[i][1](); next(i + 1); }, 0));
    };
    next(0);
  }
  window.CragoCLAApp = window.CragoCLSApp = window.LayupLabApp = { get state() { return state; }, get res() { return res; }, setScrub(R) { scrubR = R; renderHero(); updateSequenceCursor(); }, renderTab };
  init();
})();
