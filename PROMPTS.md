# AI development log

This log documents how LayupLab is built with an AI coding assistant (Claude): what was asked, what came back, and how it was verified. For a resume or interview, this file shows the prompting skill, not just the final code. Keep one entry per working session.

---

## Session 1 (2026-11-30): Core engine v0.1

**Prompt (verbatim):**
> Context: we need to work together to develop a project for my resume to show off my ability to prompt AI such as Claude. Since I have been working on Composite structures a lot recently, lets focus on developing a software that can analyze a given composite layup using the work and notes we've been using with other AE 709 and AE 510 projects. To start, I would like a base level analysis of all of the necessary analysis tools we would need to solve for, I want to at least have the ability to solve for a given 0, 90, +-45, +-22.5, +-60, and +-30 degrees plies using the standard Ply layup format. I would like for it to show me the failure mode and the corresponding secondary effect (cascade failure), including thermal expansion, material properties.

**What made the prompt work:** a clear domain (composite layups), a concrete minimum scope (named ply angles and standard notation), and named outputs (failure mode, cascade, thermal, properties).

**What was missing (to improve next time):** the course conventions (AE 709 notes weren't attached), the target language/platform, preferred units, and which failure criterion the course uses. The assistant assumed Python, Jones/Kaw conventions, SI with a US option, and Hashin as default with all five criteria available.

**Delivered:** parser → CLT → hygrothermal → five criteria → strength ratio with residual stress → progressive ply discount with cascade detection → HTML/JSON reports → CLI → 92 tests.

**Verification performed:**
- Q and Q̄(60°) checked against Kaw Examples 2.6/2.7 (exact match)
- Closed-form checks for off-axis modulus, uniaxial strengths, off-axis Tsai–Hill, and Tsai–Wu with residual stress
- Equilibrium (∫σ dz = N, ∫σz dz = M) and self-equilibrating residual stress for 5 layups
- Physical sanity: quasi-isotropic invariance; negative CTE of ±30 carbon; νxy ≈ 1.4 for ±22.5/±30; cross-ply ultimate = Xt × t₀

**Issues caught during review:**
1. Unicode subscripts (`0₂`) were parsed as the angle "02". Fixed and covered by a test.
2. A Tsai–Wu test expectation was wrong, not the code. The interactive criterion correctly penalizes the Poisson-induced σ₂ (≈19 MPa) in the 0° plies, so the ultimate load is lower than max stress predicts. The test now asserts this behavior.
3. Floating-point noise (σ₂ = −1e-15 under pure shear) flipped Hashin between MT and MC labels. Fixed with a relative zero tolerance.
4. Report: the post-collapse strain hid the load–strain curve, and event labels overlapped. Fixed after rendering and looking at the output.

---

## Session 2 (2026-11-30): Course notes and browser interface (v0.2)

**Prompt (verbatim), with six lecture files attached (failure, macromechanics, environmental effects, interlaminar stresses, global laminate design, joints):**
> heres some of the current notes, can you make me a downloadable file so i can look at the user interface. I would like this to be a presentable user interface that is pleseant to use

**What made the prompt work:** attaching the actual course notes gave the assistant the source of truth for conventions instead of a guess, and "downloadable file" plus "pleasant to use" set the deliverable and the quality bar.

**What was missing (to improve next time):** where the interface will be used (laptop only, or shared as a portfolio link?) and which views matter most. The assistant chose a single offline HTML file, so it opens anywhere and can be hosted on GitHub Pages later.

**How the notes changed the code:**
- The scanned PDFs were OCR'd. The macromechanics figure confirmed the existing convention (layer 1 on top, z positive down, z₀ = −t/2).
- Laminate Ex, Ey, Gxy, νxy now come from [A]⁻¹ (B treated as zero), as in the notes. Previously they came from the full ABD inverse, which differs only for unsymmetric laminates.
- Added the course's laminate taxonomy (classical orthotropic, pseudo-orthotropic, unsymmetrical cross-/angle-ply, general).
- Implemented the interlaminar-shear derivation from the notes (τxz from Qx via XB/XD terms) and verified it against the notes' isotropic exercise (1.5 Q/t).
- Added a free-edge σz indicator (the notes stress that stacking sequence controls its sign), checked against the classic [90/0]s vs [0/90]s result.
- Design checks draw on the joints notes (40/50/10 starting laminate, failure mode → missing ply direction) and the laminate-design notes (ply blocking, ply drops).

**Delivered:** `ui/layuplab.html`. It is a 350 KB single file with an embedded OFL font, a JavaScript port of the engine and the full interface.

**Verification performed:**
- The JavaScript engine was cross-validated against Python: 3,781 checks across 10 cases (ABD, constants, ply stresses, every criterion's FPF, every progressive event, interlaminar and free-edge values). 0 failures.
- Headless-browser click-through: 7 examples × 7 tabs, replay animation, ply chips, symmetric toggle, invalid input, zero load, SI↔US round trip, material edits, JSON/CSV export, link round trip, and mobile width. Zero console errors.
- Screenshots of every view were reviewed and layout issues fixed (stack legibility, chart text scaling, label collisions, print layout from 28 to 8 pages).

**Issues caught during review:**
1. **Real bug found by the interaction test:** the "Failed-ply stiffness" dropdown stored `1e-6`, but JavaScript writes the number back as `0.000001`. The select went blank, the degradation factor became NaN, and the progressive analysis silently stopped after one event. Fixed the option values and added a guard in the engine.
2. ±45 pairs were flagged as "90° jumps". The guideline is meant for 0/90-type mismatches, so ±θ pairs are now excluded.
3. A design check said "Pass" while also recommending changes. Its status now follows its advice.

---

## Session template

**Goal:**
**Prompt:**
**Context given (files, notes, constraints):**
**Output:**
**How I verified it:**
**What I changed or pushed back on:**
**Lesson for next prompt:**
