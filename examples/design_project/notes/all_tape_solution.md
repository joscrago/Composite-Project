> **Exported from the design doc on 2026-12-08.** First pass (2026-12-05): an all-tape 36-ply wall. **Superseded** by the mixed tape/cloth wall (`mixed_tape_cloth_solution.md`) and then by the tailored designs with ply drops (`../README.md`). Kept for its method steps, the all-tape results and the lessons (cure-residual matrix cracking, buckling-limited drops).

# Composite Tube Design Project: Full Solution with Crago's CLA

Dec 5, 2026 · @Joshua

**Update, 6 December 2026.** The design sheet gives both AS4/3501-6 tape and cloth, and a mixed tape/cloth wall is now the recommended design: 30 plies, 9.75 lb, no ply failure below 1.57 times the loads with cure residual stress included, and a buckling factor of 1.73. The full solution is in the next tab: Mixed tape and cloth solution. This tab stays as the all-tape baseline.

## The answer, and how to read this document

The 36-ply wall works, with conditions. At the critical point, the top of the root, the 90° plies crack in matrix tension first: at 1.22 times the design loads by Hashin, or 1.02 by max strain, with cure residual stress left out. The fibers hold until 2.07 (max strain) to 3.10 (Hashin) times the loads, with or without residual stress. Counted with residual stress, matrix cracking is predicted at 0.14 to 0.34 times the loads, and no practical thickness prevents it, so the design has to treat it as accepted microcracking. Torsional buckling is the tightest check: 1.43 times the loads in the candidate stacking order and 1.51 after re-stacking the same plies. The recommendation is therefore the re-stacked \[±45/90/0/±45/90/0/±45/0₂/±45/0₄\]s, full length with no ply drops. The tip moves 0.39 in and twists 3.05°, and the shell FE model confirms the beam results to within 3 % away from the root.

**How each step is laid out.** The result comes first in a sentence or two. Then **Variables** defines every symbol; **Proof** derives the equations from first principles or states the method used; **Numbers** works them with values from earlier steps (every hand value matches the software to three or four digits); and **In the software** says where the app shows it and gives the command-line equivalent.

**Map.** Steps 1–4 build the laminate; Steps 5–6 turn the tip loads into running loads on the wall; Steps 7–10 take the critical point from strains to first-ply and last-ply failure; Step 11 covers stiffness and deflection; Step 12 checks it all with the shell FE model; Step 13 is the buckling hand check; Steps 14–15 set the criterion, the margins and the final layup; Step 16 adds interlaminar stresses and the root joint from the Interlaminar Stresses and Joints notes. The walkthrough then repeats the whole solution click by click, and the summary lists what to hand in and what is still open.

**Conventions.** US units: lb, in, psi (ksi, Msi), °F, µε. θ is measured from the top of the tube, counter-clockwise looking at the tip. Ply 1 is the outer surface. Tension is positive. ΔT is service minus stress-free temperature, −280 °F.

## Problem statement and given data

A cantilever tube of AS4/3501-6 carbon/epoxy tape, 8 in outside diameter and 36 in long, is clamped at the root and loaded at the free tip by a torque, an axial tension and a downward transverse force. The task is to choose a laminate, show it carries the loads, and report stiffness, deflection and the governing failure mode. The candidate laminate is \[(0/±45/90)₂/(0/±45)₂/0₄\]s.

| Symbol | Meaning | Value | Units |
| --- | --- | --- | --- |
| OD | outside diameter | 8.0 | in |
| L | length, root (x = 0) to tip (x = L) | 36.0 | in |
| T | tip torque | 275,000 | in·lb |
| P | tip axial force (tension positive) | 65,000 | lb |
| V | tip transverse force (downward) | 8,000 | lb |
| T\_cure | stress-free (cure) temperature | 350 | °F |
| T\_service | service temperature | 70 | °F |
| ΔT | T\_service − T\_cure | −280 | °F |
| t\_ply | cured ply thickness | 0.0052 | in |
| n | plies in the candidate laminate | 36 | – |
| h | wall thickness, n · t\_ply | 0.1872 | in |
| θ | position around the circumference, measured from the top, counter-clockwise looking at the tip | 0–360 | deg |

Sign conventions used throughout:

- x runs along the tube axis from the root, y is the hoop direction, z is through the wall.
- Ply angles are measured from the tube axis.
- With V downward at the tip, the root bending moment puts the top of the tube (θ = 0°) in tension and the bottom (θ = 180°) in compression.
- A strength ratio R is the factor on the applied mechanical loads at which the first ply fails. R > 1 means the loads are carried; R − 1 is the margin before any factor of safety.

## What the software does for this project

Crago's CLA answers every step of this project except buckling. The table maps each design question to the feature that answers it, where it is in the app, the equivalent command line, and the step below that works it by hand.

| Design question | Feature | In the app | Command line | Step |
| --- | --- | --- | --- | --- |
| What are the ply properties and \[Q\]? | Material library, Q and Q̄ | Sidebar › Materials; Properties tab | crago-cla qbar | 1, 3 |
| What does the stacking sequence expand to? | Notation parser, guideline checks | Stacking sequence box; Design checks tab | crago-cla parse | 2 |
| What are \[A\], \[B\], \[D\] and the laminate moduli? | Classical laminate theory | Properties tab | crago-cla analyze | 4 |
| What are the running loads around the tube? | Tube check | Tools › Thin-walled tube | crago-cla tube | 5, 6 |
| What stress does each ply carry? | Ply stresses and strains | Ply stresses tab | crago-cla analyze | 7 |
| How much does the cure cool-down matter? | Residual stress from ΔT | Sidebar › Environment (Cure, Service) | --dT -280 | 8 |
| Which ply fails first, and at what load? | Five failure criteria, strength ratio R | Criteria tab; Tools › Thin-walled tube | -c hashin (or another criterion) | 9 |
| What happens after the first ply fails? | Progressive (ply-discount) failure | Failure sequence tab | crago-cla analyze | 10 |
| How far does the tip move and twist? | EI, GJ, tip deflection and twist | Tools › Thin-walled tube | crago-cla tube | 11 |
| Does beam theory hold at the clamped root? | Laminated shell finite elements | Tools › Shell model from PATRAN or NASTRAN (tube sample) | crago-cla fem | 12 |
| Will the wall buckle? | Not in the software | Hand calculation (MATLAB script in the walkthrough) | – | 13 |
| How thin can each region be? | Lightest-layup search at each station | Tools › Thin-walled tube › Find lightest tube wall | crago-cla tube --lightest --x | 15 |
| Is interlaminar shear or free-edge σz a problem, and how should the root be joined? | Interlaminar shear from Qx, Qy; free-edge indicator; bolted-joint guidance | Interlaminar tab; Design checks tab | Python API only | 16 |
| What goes in the report? | Excel workbook, PDF print, .f06, CSV, MATLAB | Export menu | --html, --json, --f06 | all |

Limits to know before relying on the numbers:

- **Buckling** is not computed. Step 13 does it by hand.
- **Ply drops** (the stress concentration where a ply ends) are not modelled. Step 15 sizes each region, but the transitions between regions follow design rules, not analysis.
- **The root fixture** is modelled as a perfect clamp in the finite element check. A real fitting is softer, so the clamp peak in Step 12 is an upper bound on the local effect.
- **Interlaminar stresses** are estimated only at the free edge (Interlaminar tab). A closed tube has no free edge, so they do not govern here.

## Step 1: Lamina properties and the reduced stiffness \[Q\]

One AS4/3501-6 ply has Q₁₁ = 18.873 Msi along the fibers and only Q₂₂ = 1.918 Msi across them, a 10:1 ratio that drives every later result. The properties come from the course design-project sheet (room temperature, dry).

| Symbol | Meaning | Value |
| --- | --- | --- |
| E₁ | modulus along the fibers | 18.7 Msi |
| E₂ | modulus across the fibers | 1.9 Msi |
| G₁₂ | in-plane shear modulus | 0.85 Msi |
| ν₁₂ | major Poisson's ratio | 0.30 |
| X\_t, X\_c | fiber tension, compression strength | 274.0, 279.6 ksi |
| Y\_t, Y\_c | transverse tension, compression strength | 9.5, 38.9 ksi |
| S | in-plane shear strength | 19.55 ksi |
| ε₁t, ε₁c | fiber strain allowables | 9,800, 11,300 µε |
| ε₂t, ε₂c | transverse strain allowables | 4,530, 11,300 µε |
| γ₁₂u | shear strain allowable | 23,000 µε |
| α₁, α₂ | thermal expansion along, across the fibers | 0.4×10⁻⁶, 15×10⁻⁶ /°F |
| t\_ply | ply thickness | 0.0052 in |

**Variables.** Subscript 1 is the fiber direction and 2 is transverse to it, in the plane of the ply. A ply in plane stress has three stresses (σ₁, σ₂, τ₁₂) and three strains (ε₁, ε₂, γ₁₂).

**Proof.** Hooke's law for an orthotropic ply in plane stress is written first as compliance, strain from stress:

```latex
\begin{Bmatrix}\varepsilon_1\\ \varepsilon_2\\ \gamma_{12}\end{Bmatrix}=
\begin{bmatrix}1/E_1 & -\nu_{12}/E_1 & 0\\ -\nu_{12}/E_1 & 1/E_2 & 0\\ 0 & 0 & 1/G_{12}\end{bmatrix}
\begin{Bmatrix}\sigma_1\\ \sigma_2\\ \tau_{12}\end{Bmatrix}
```

The compliance matrix is symmetric, so ν₁₂/E₁ = ν₂₁/E₂ (reciprocity). Inverting the 2×2 normal block (determinant (1 − ν₁₂ν₂₁)/(E₁E₂)) gives the reduced stiffness \[Q\]:

```latex
Q_{11}=\frac{E_1}{1-\nu_{12}\nu_{21}},\quad Q_{22}=\frac{E_2}{1-\nu_{12}\nu_{21}},\quad Q_{12}=\frac{\nu_{12}E_2}{1-\nu_{12}\nu_{21}},\quad Q_{66}=G_{12}
```

**Numbers.**

```latex
\nu_{21}=\nu_{12}\frac{E_2}{E_1}=0.30\times\frac{1.9}{18.7}=0.03048,\qquad 1-\nu_{12}\nu_{21}=0.990856
```

```latex
[Q]=\begin{bmatrix}18.873 & 0.5753 & 0\\ 0.5753 & 1.9175 & 0\\ 0 & 0 & 0.850\end{bmatrix}\ \text{Msi}
```

Check: Q₁₂ = ν₁₂ · Q₂₂ = 0.30 × 1.9175 = 0.5753 Msi.

The fiber strain allowable ε₁t = 9,800 µε is lower than X\_t/E₁ = 274/18.7 = 14,650 µε, so the maximum-strain criterion is the most conservative of the five in fiber tension.

**In the software.** Set the toolbar units to US, then sidebar › Materials › AS4/3501-6 tape (AE project); Edit material shows every property, and the Properties tab lists \[Q\]. Command line: `crago-cla qbar -m "AS4/3501-6 tape (AE project)" --angles 0,45,-45,90 --units US` prints the same matrix.

## Step 2: Laminate definition

&#91;(0/±45/90)₂/(0/±45)₂/0₄\]s is 36 plies, 0.1872 in thick, with a 0/±45/90 family split of 44.4 / 44.4 / 11.1 %. It is symmetric and balanced, which Step 4 uses to show B = 0 and A₁₆ = A₂₆ = 0.

**Variables.** n = number of plies, t\_ply = ply thickness, h = n · t\_ply, z = distance from the mid-plane (positive downward, ply 1 at z = −h/2), z\_k = the lower face of ply k.

**Proof of the expansion.** Subscripts repeat the group in front of them; the trailing s mirrors the whole half about the mid-plane.

```latex
\underbrace{(0/\pm45/90)_2}_{2\times4=8}+\underbrace{(0/\pm45)_2}_{2\times3=6}+\underbrace{0_4}_{4}=18\ \text{plies per half},\qquad n=2\times18=36
```

```latex
h=n\,t_{ply}=36\times0.0052=0.1872\ \text{in},\qquad z_k=-\frac{h}{2}+k\,t_{ply}
```

The full sequence, ply 1 first (ply 1 is the outer surface of the tube):

&#91;0/45/−45/90/0/45/−45/90/0/45/−45/0/45/−45/0/0/0/0 | 0/0/0/0/−45/45/0/−45/45/0/90/−45/45/0/90/−45/45/0\]

**Family check.** 0° plies: 16 of 36 = 44.4 %. ±45° plies: 8 at +45 and 8 at −45, 16 of 36 = 44.4 %. 90° plies: 4 of 36 = 11.1 %. Every family is at least 10 %, so the laminate meets the 10 % rule; equal +45 and −45 counts make it balanced.

The top half, with each ply's faces and the cubic term that Step 4 sums for \[D\] (the bottom half mirrors it):

| Ply | Angle | z top (in) | z bottom (in) | (z\_k³ − z\_k−1³)/3 (10⁻⁶ in³) |
| --- | --- | --- | --- | --- |
| 1 | 0° | −0.0936 | −0.0884 | 43.073 |
| 2 | +45° | −0.0884 | −0.0832 | 38.292 |
| 3 | −45° | −0.0832 | −0.0780 | 33.793 |
| 4 | 90° | −0.0780 | −0.0728 | 29.575 |
| 5 | 0° | −0.0728 | −0.0676 | 25.638 |
| 6 | +45° | −0.0676 | −0.0624 | 21.982 |
| 7 | −45° | −0.0624 | −0.0572 | 18.607 |
| 8 | 90° | −0.0572 | −0.0520 | 15.514 |
| 9 | 0° | −0.0520 | −0.0468 | 12.702 |
| 10 | +45° | −0.0468 | −0.0416 | 10.171 |
| 11 | −45° | −0.0416 | −0.0364 | 7.921 |
| 12 | 0° | −0.0364 | −0.0312 | 5.952 |
| 13 | +45° | −0.0312 | −0.0260 | 4.265 |
| 14 | −45° | −0.0260 | −0.0208 | 2.859 |
| 15 | 0° | −0.0208 | −0.0156 | 1.734 |
| 16 | 0° | −0.0156 | −0.0104 | 0.891 |
| 17 | 0° | −0.0104 | −0.0052 | 0.328 |
| 18 | 0° | −0.0052 | 0.0000 | 0.047 |

Check: the cubic terms of the half sum to 273.34 × 10⁻⁶ in³, equal to h³/24 = 0.1872³/24 = 273.34 × 10⁻⁶ in³.

The 90° plies (4, 8, 29, 33) sit close to the surfaces. They are the plies that fail first in Step 9.

**In the software.** Type the notation in the sidebar's Stacking sequence box; the drawing shows the stack, and the Design checks tab gives the ply family split and the guideline checks (10 % rule, balance, symmetry). Command line: `crago-cla parse "[(0/±45/90)_2/(0/±45)_2/0_4]s"` prints the 36-ply expansion and the family split, 44.4 / 44.4 / 11.1 %.

## Step 3: Transformed stiffness \[Q̄\] for each ply angle

Rotating a ply to ±45° drops its axial stiffness from 18.87 to 6.34 Msi but adds shear stiffness (Q̄₆₆ = 4.91 Msi against 0.85 Msi) and a shear-extension coupling term Q̄₁₆ = ±4.24 Msi. The +45 and −45 coupling terms are equal and opposite, which is why balanced pairs cancel in \[A\].

**Variables.** θ = ply angle from the tube axis; m = cos θ, n = sin θ; \[T\] = the stress transformation from laminate axes (x, y) to ply axes (1, 2).

**Proof.** Stresses and strains transform as second-order tensors. With engineering shear strain, σ₁₂ = \[T\]σ\_xy and ε₁₂ = \[R\]\[T\]\[R\]⁻¹ε\_xy, where \[R\] = diag(1, 1, 2). Substituting into σ₁₂ = \[Q\]ε₁₂ gives σ\_xy = \[T\]⁻¹\[Q\]\[R\]\[T\]\[R\]⁻¹ε\_xy = \[Q̄\]ε\_xy:

```latex
[T]=\begin{bmatrix}m^2 & n^2 & 2mn\\ n^2 & m^2 & -2mn\\ -mn & mn & m^2-n^2\end{bmatrix},\qquad [\bar Q]=[T]^{-1}[Q][R][T][R]^{-1}
```

Multiplied out, term by term:

```latex
\begin{aligned}
\bar Q_{11}&=Q_{11}m^4+2(Q_{12}+2Q_{66})m^2n^2+Q_{22}n^4\\
\bar Q_{22}&=Q_{11}n^4+2(Q_{12}+2Q_{66})m^2n^2+Q_{22}m^4\\
\bar Q_{12}&=(Q_{11}+Q_{22}-4Q_{66})m^2n^2+Q_{12}(m^4+n^4)\\
\bar Q_{66}&=(Q_{11}+Q_{22}-2Q_{12}-2Q_{66})m^2n^2+Q_{66}(m^4+n^4)\\
\bar Q_{16}&=(Q_{11}-Q_{12}-2Q_{66})m^3n+(Q_{12}-Q_{22}+2Q_{66})mn^3\\
\bar Q_{26}&=(Q_{11}-Q_{12}-2Q_{66})mn^3+(Q_{12}-Q_{22}+2Q_{66})m^3n
\end{aligned}
```

**Worked numbers at θ = 45°.** m = n = 1/√2, so m⁴ = n⁴ = m²n² = m³n = mn³ = 1/4.

```latex
\begin{aligned}
\bar Q_{11}&=\tfrac14\,[18.873+2(0.5753+1.700)+1.9175]=6.335\ \text{Msi}\\
\bar Q_{12}&=\tfrac14\,(18.873+1.9175-3.400)+\tfrac12(0.5753)=4.635\ \text{Msi}\\
\bar Q_{66}&=\tfrac14\,(18.873+1.9175-1.1506-1.700)+\tfrac12(0.850)=4.910\ \text{Msi}\\
\bar Q_{16}&=\tfrac14\,[(18.873-0.5753-1.700)+(0.5753-1.9175+1.700)]=4.239\ \text{Msi}
\end{aligned}
```

At −45° n changes sign, so only Q̄₁₆ and Q̄₂₆ change sign. At 90° m = 0 and n = 1, so Q̄₁₁ and Q̄₂₂ swap.

| Angle | Q̄₁₁ (Msi) | Q̄₂₂ (Msi) | Q̄₁₂ (Msi) | Q̄₆₆ (Msi) | Q̄₁₆ (Msi) | Q̄₂₆ (Msi) |
| --- | --- | --- | --- | --- | --- | --- |
| 0° | 18.873 | 1.918 | 0.575 | 0.850 | 0 | 0 |
| +45° | 6.335 | 6.335 | 4.635 | 4.910 | +4.239 | +4.239 |
| −45° | 6.335 | 6.335 | 4.635 | 4.910 | −4.239 | −4.239 |
| 90° | 1.918 | 18.873 | 0.575 | 0.850 | 0 | 0 |

**In the software.** The Properties tab shows \[Q̄\] for every ply. Tools › \[Q\] and \[Q̄\] at any angle does the same for any angle and adds orientation errors. Command line: `crago-cla qbar -m "AS4/3501-6 tape (AE project)" --angles 0,45,-45,90 --units US`; add `--errors 1.5,3` to see how much a ±1.5° or ±3° layup error moves them.

## Step 4: \[A\], \[B\], \[D\] and the laminate moduli

The wall's membrane stiffness is A₁₁ = 2.137 × 10⁶ lb/in axially and A₂₂ = 1.079 × 10⁶ lb/in in the hoop direction, giving E\_x = 10.43 Msi, E\_y = 5.27 Msi and G\_xy = 2.65 Msi. \[B\] is zero because the laminate is symmetric, so in-plane running loads produce no bending of the wall.

**Variables.** \[A\] = in-plane stiffness (lb/in), \[B\] = coupling stiffness (lb), \[D\] = bending stiffness (lb·in), N = running force (lb/in), M = running moment (in·lb/in), ε⁰ = mid-plane strain, κ = curvature, \[a\] = \[A\]⁻¹.

**Proof.** Integrating ply stresses σ = \[Q̄\](ε⁰ + zκ) through the thickness gives the laminate constitutive law:

```latex
\begin{Bmatrix}N\\M\end{Bmatrix}=\begin{bmatrix}A & B\\ B & D\end{bmatrix}\begin{Bmatrix}\varepsilon^0\\ \kappa\end{Bmatrix},\qquad
A_{ij}=\sum_k\bar Q_{ij}^{(k)}t_k,\quad B_{ij}=\tfrac12\sum_k\bar Q_{ij}^{(k)}(z_k^2-z_{k-1}^2),\quad D_{ij}=\tfrac13\sum_k\bar Q_{ij}^{(k)}(z_k^3-z_{k-1}^3)
```

*Why \[B\] = 0.* In a symmetric laminate each ply at +z has a twin with the same \[Q̄\] at −z. Their terms z\_k² − z\_k−1² are equal and opposite, so every pair cancels in B. The software returns B = 0 to machine precision.

*Why A₁₆ = A₂₆ = 0.* \[A\] ignores position, and the 8 plies at +45° and 8 at −45° have equal and opposite Q̄₁₆ and Q̄₂₆.

**\[A\] numbers.** Every ply has the same thickness, so \[A\] is t\_ply times the count-weighted sum of \[Q̄\]: 16 at 0°, 8 at +45°, 8 at −45° and 4 at 90°.

```latex
\begin{aligned}
A_{11}&=0.0052\,(16\times18.873+16\times6.335+4\times1.9175)\times10^6=2.137\times10^6\ \text{lb/in}\\
A_{22}&=0.0052\,(16\times1.9175+16\times6.335+4\times18.873)\times10^6=1.079\times10^6\ \text{lb/in}\\
A_{12}&=0.0052\,(16\times0.5753+16\times4.635+4\times0.5753)\times10^6=0.4455\times10^6\ \text{lb/in}\\
A_{66}&=0.0052\,(16\times0.850+16\times4.910+4\times0.850)\times10^6=0.4969\times10^6\ \text{lb/in}
\end{aligned}
```

**\[D\] numbers.** Sum the cubic terms from Step 2 by angle for the top half (0°: 90.365, ±45°: 137.89, 90°: 45.089, all × 10⁻⁶ in³), then double for the mirrored half:

```latex
D_{11}=2\,(18.873\times90.365+6.335\times137.89+1.9175\times45.089)=5{,}331\ \text{lb·in}
```

D₁₆ is not zero: the +45° plies of the top half sit slightly farther out (cubic terms 74.71) than the −45° plies (63.18), so D₁₆ = 2 × 4.239 × (74.71 − 63.18) = 97.7 lb·in. It matters only for bending of the wall itself (Step 13).

```latex
[A]=\begin{bmatrix}2.1372 & 0.4455 & 0\\ 0.4455 & 1.0792 & 0\\ 0 & 0 & 0.4969\end{bmatrix}\times10^6\ \tfrac{\text{lb}}{\text{in}},\qquad
[D]=\begin{bmatrix}5{,}331 & 1{,}434 & 97.7\\ 1{,}434 & 3{,}796 & 97.7\\ 97.7 & 97.7 & 1{,}584\end{bmatrix}\ \text{lb·in}
```

**Laminate moduli.** With B = 0 and A₁₆ = 0, ε⁰ = \[a\]N and the inverse is explicit:

```latex
a_{11}=\frac{A_{22}}{A_{11}A_{22}-A_{12}^2}=\frac{1.0792\times10^6}{2.1079\times10^{12}}=5.120\times10^{-7}\ \tfrac{\text{in}}{\text{lb}},\quad
a_{22}=\frac{A_{11}}{A_{11}A_{22}-A_{12}^2}=1.0139\times10^{-6},\quad
a_{12}=\frac{-A_{12}}{A_{11}A_{22}-A_{12}^2}=-2.113\times10^{-7},\quad a_{66}=\frac1{A_{66}}=2.012\times10^{-6}
```

```latex
E_x=\frac1{h\,a_{11}}=10.43\ \text{Msi},\quad E_y=\frac1{h\,a_{22}}=5.27\ \text{Msi},\quad G_{xy}=\frac1{h\,a_{66}}=2.65\ \text{Msi},\quad \nu_{xy}=-\frac{a_{12}}{a_{11}}=0.413
```

Thermal expansion of the laminate: α\_x = 0.98 × 10⁻⁶ /°F and α\_y = 3.88 × 10⁻⁶ /°F.

**In the software.** The Properties tab shows \[A\], \[B\], \[D\], their inverse and the laminate moduli and CTEs. Export › Results workbook (Excel) writes them to the ABD and Constants sheets. Command line: `crago-cla analyze "[(0/±45/90)_2/(0/±45)_2/0_4]s" -m "AS4/3501-6 tape (AE project)" --units US`.

## Step 5: Tube section properties

The wall's mid-surface radius is R = 3.9064 in, giving R/h = 20.9, so thin-wall formulas apply; they differ from the exact thick-ring values by 0.06 %.

**Variables.** R = mid-surface radius, h = wall thickness, A = wall area, I = second moment of area about a diameter, J = polar moment, A\_m = area enclosed by the mid-line, q = shear flow (lb/in).

**Proof.** Put a wall element of length R dθ and thickness h at angle θ, at height y = R cos θ above the neutral axis:

```latex
R=\frac{OD-h}{2},\qquad A=\int_0^{2\pi}hR\,d\theta=2\pi Rh,\qquad
I=\int_0^{2\pi}(R\cos\theta)^2\,hR\,d\theta=\pi R^3h,\qquad J=\int_0^{2\pi}R^2\,hR\,d\theta=2\pi R^3h
```

For torsion of a closed thin-walled section (Bredt–Batho), equilibrium of moments about the axis gives a constant shear flow q = T/(2A\_m), with A\_m = πR².

**Numbers.**

```latex
\begin{aligned}
R&=\frac{8.0-0.1872}{2}=3.9064\ \text{in},\qquad R/h=20.9\\
A&=2\pi(3.9064)(0.1872)=4.5948\ \text{in}^2\\
I&=\pi(3.9064)^3(0.1872)=35.058\ \text{in}^4\quad(\text{exact ring: }\tfrac{\pi}{4}(4.0^4-3.8128^4)=35.078)\\
J&=2\pi(3.9064)^3(0.1872)=70.116\ \text{in}^4\\
A_m&=\pi(3.9064)^2=47.941\ \text{in}^2
\end{aligned}
```

All the running-load formulas in Step 6 use the mid-surface radius R, not the outside radius, because a running load is force per unit length of mid-line.

**In the software.** Tools › Thin-walled tube: enter OD = 8 in and L = 36 in; the results table reports the mid-surface radius and wall thickness. Command line: `crago-cla tube "[(0/±45/90)_2/(0/±45)_2/0_4]s" -m "AS4/3501-6 tape (AE project)" --OD 8 --L 36 --T 275000 --P 65000 --V 8000 --units US`.

## Step 6: Root running loads Nx(θ) and Nxy(θ)

At the root, the top of the tube (θ = 0°) carries the largest axial running load: Nx = 8,656 lb/in in tension, with Nxy = 2,868 lb/in of shear. The side at θ = 90° carries the largest shear, 3,520 lb/in, and the bottom carries the largest compression, −3,359 lb/in. The tube is checked as a flat laminate under (Nx, 0, Nxy) at each point around the circumference.

**Variables.** x = distance from the root, L = 36 in; θ = angle from the top, counter-clockwise looking at the tip; M(x) = bending moment; y = R cos θ = height above the neutral axis; Nx, Nxy = axial and shear running loads (lb/in); q = shear flow; Q(θ) = first moment of the arc from the top to θ.

**Proof.** A free body from station x to the tip gives the moment. The downward tip load puts the top in tension:

```latex
M(x)=V\,(L-x),\qquad M(0)=8000\times36=288{,}000\ \text{in\,lb}
```

Axial running load: the beam stress σx = P/A + My/I times the wall thickness h, with A = 2πRh and I = πR³h from Step 5:

```latex
N_x(\theta)=\sigma_x h=\frac{Ph}{2\pi Rh}+\frac{M\,R\cos\theta\,h}{\pi R^3h}=\frac{P}{2\pi R}+\frac{M\cos\theta}{\pi R^2}
```

Shear running load: torsion gives a constant Bredt–Batho shear flow; the transverse load gives q = VQ/I with Q measured from the top:

```latex
q_T=\frac{T}{2A_m}=\frac{T}{2\pi R^2},\qquad Q(\theta)=\int_0^{\theta}(R\cos\phi)(hR\,d\phi)=R^2h\sin\theta,\qquad q_V=\frac{VR^2h\sin\theta}{\pi R^3h}=\frac{V\sin\theta}{\pi R}
```

```latex
N_{xy}(\theta)=\frac{T}{2\pi R^2}+\frac{V\sin\theta}{\pi R},\qquad N_y=0\ \ (\text{no internal pressure})
```

Check that the running loads add back up to the applied loads:

```latex
\int_0^{2\pi}N_xR\,d\theta=P,\qquad \int_0^{2\pi}N_x(R\cos\theta)R\,d\theta=\frac{M}{\pi R^2}\,\pi R^2=M,\qquad \int_0^{2\pi}q_V\sin\theta\,R\,d\theta=\frac{V}{\pi R}\,\pi R=V,\qquad \int_0^{2\pi}q_T\,R^2\,d\theta=T
```

**Numbers.** The four terms at the root:

```latex
\begin{aligned}
\frac{P}{2\pi R}&=\frac{65{,}000}{2\pi(3.9064)}=2{,}648.2\ \text{lb/in} &\qquad \frac{M}{\pi R^2}&=\frac{288{,}000}{47.941}=6{,}007.4\ \text{lb/in}\\
\frac{T}{2\pi R^2}&=\frac{275{,}000}{2(47.941)}=2{,}868.1\ \text{lb/in} &\qquad \frac{V}{\pi R}&=\frac{8{,}000}{\pi(3.9064)}=651.9\ \text{lb/in}
\end{aligned}
```

| θ | Point | Nx (lb/in) | Nxy (lb/in) | What it drives |
| --- | --- | --- | --- | --- |
| 0° | Top | 2,648.2 + 6,007.4 = 8,655.7 | 2,868.1 | Peak tension: matrix tension in the 90° plies (Steps 7–9) |
| 90° | Side | 2,648.2 | 2,868.1 + 651.9 = 3,520.0 | Peak shear: torsion and transverse shear add |
| 180° | Bottom | 2,648.2 − 6,007.4 = −3,359.2 | 2,868.1 | Peak compression: buckling (Step 13) |
| 270° | Side | 2,648.2 | 2,868.1 − 651.9 = 2,216.3 | Shear terms subtract |

Only the bending term changes along the length: it falls linearly to zero at the tip, where Nx = 2,648.2 lb/in all round. Torsion and axial load are constant, so the wall cannot be thinned much toward the tip (Step 15).

**In the software.** Tools › Thin-walled tube with T, P and V entered, Station from root = 0 and 72 stations around. The result names the critical station (θ, Nx, Nxy, R and the failing plies), and the table lists Nx, Nxy and R every 30° plus the critical station. Change the station to see another x. Command line: `crago-cla tube "[(0/±45/90)_2/(0/±45)_2/0_4]s" -m "AS4/3501-6 tape (AE project)" --OD 8 --L 36 --T 275000 --P 65000 --V 8000 --x 0 --stations 72 --units US`.

## Step 7: Mid-plane strains and ply stresses at the top of the root

Under the top-point loads the wall stretches 4,431 µε axially, contracts 1,829 µε in the hoop direction and shears 5,772 µε. Turned into fiber axes, the 90° plies see σ₂ = 7.445 ksi of transverse tension, 78 % of Yₜ = 9.5 ksi, while the 0° fibers are at only 30 % of Xₜ. The matrix, not the fibers, is the weak link.

**Variables.** ε⁰ = (εx, εy, γxy) mid-plane strains; κ = wall curvatures; \[a\] = \[A\]⁻¹ from Step 4; m = cos θ, n = sin θ for ply angle θ; (ε₁, ε₂, γ₁₂) and (σ₁, σ₂, τ₁₂) = ply strains and stresses in fiber axes; \[Q\] = on-axis ply stiffness from Step 1.

**Proof.** With \[B\] = 0 and no wall moments (the beam loads reach the wall as running loads only), the laminate law of Step 4 uncouples:

```latex
\varepsilon^0=[a]\,N,\qquad \kappa=[d]\,M=0\quad\Rightarrow\quad \varepsilon(z)=\varepsilon^0\ \text{for every ply}
```

So plies of the same angle carry the same stress, and top, middle and bottom of a ply agree. Because A₁₆ = A₂₆ = 0, shear and extension uncouple: εx and εy come from Nx only, γxy from Nxy only. Strains turn into fiber axes with the tensor rule (engineering shear):

```latex
\begin{aligned}
\varepsilon_1&=m^2\varepsilon_x+n^2\varepsilon_y+mn\,\gamma_{xy}\\
\varepsilon_2&=n^2\varepsilon_x+m^2\varepsilon_y-mn\,\gamma_{xy}\\
\gamma_{12}&=-2mn\,\varepsilon_x+2mn\,\varepsilon_y+(m^2-n^2)\,\gamma_{xy}
\end{aligned}
\qquad
\begin{Bmatrix}\sigma_1\\\sigma_2\\\tau_{12}\end{Bmatrix}=\begin{bmatrix}Q_{11}&Q_{12}&0\\Q_{12}&Q_{22}&0\\0&0&Q_{66}\end{bmatrix}\begin{Bmatrix}\varepsilon_1\\\varepsilon_2\\\gamma_{12}\end{Bmatrix}
```

**Numbers: mid-plane strains** at θ = 0° with Nx = 8,655.7 and Nxy = 2,868.1 lb/in, using a₁₁ = 5.1196, a₁₂ = −2.1133, a₆₆ = 20.1246 (all × 10⁻⁷ in/lb):

```latex
\begin{aligned}
\varepsilon_x&=a_{11}N_x=(5.1196\times10^{-7})(8{,}655.7)=4{,}431.4\ \mu\varepsilon\\
\varepsilon_y&=a_{12}N_x=(-2.1133\times10^{-7})(8{,}655.7)=-1{,}829.2\ \mu\varepsilon\\
\gamma_{xy}&=a_{66}N_{xy}=(20.1246\times10^{-7})(2{,}868.1)=5{,}772.0\ \mu\varepsilon
\end{aligned}
```

The hoop contraction is the laminate Poisson effect, ν\_xy = −a₁₂/a₁₁ = 0.413. It puts the 90° fibers in compression.

**Worked rotation, 90° ply** (m = 0, n = 1): ε₁ = εy = −1,829.2 µε, ε₂ = εx = 4,431.4 µε, γ₁₂ = −γxy = −5,772.0 µε. Then, with Q from Step 1 (Msi):

```latex
\begin{aligned}
\sigma_1&=18.873(-1{,}829.2)+0.575(4{,}431.4)=-31{,}973\ \text{psi}\\
\sigma_2&=0.575(-1{,}829.2)+1.918(4{,}431.4)=7{,}445\ \text{psi}\\
\tau_{12}&=0.850(-5{,}772.0)=-4{,}906\ \text{psi}
\end{aligned}
```

**Worked rotation, +45° ply** (m = n = 1/√2): ε₁ = (εx + εy)/2 + γxy/2 = 1,301.1 + 2,886.0 = 4,187.1 µε; ε₂ = 1,301.1 − 2,886.0 = −1,584.9 µε; γ₁₂ = −(εx − εy) = −6,260.6 µε. At −45° the sign of mn flips, so ε₁ and ε₂ swap and γ₁₂ changes sign.

| Ply angle | ε₁ (µε) | ε₂ (µε) | γ₁₂ (µε) | σ₁ (ksi) | σ₂ (ksi) | τ₁₂ (ksi) | σ₂/Yₜ or σ₁/Xₜ |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0° | 4,431.4 | −1,829.2 | 5,772.0 | 82.579 | −0.958 | 4.906 | σ₁/Xₜ = 0.30 |
| +45° | 4,187.1 | −1,584.9 | −6,260.6 | 78.109 | −0.631 | −5.321 | σ₁/Xₜ = 0.29 |
| −45° | −1,584.9 | 4,187.1 | 6,260.6 | −27.503 | 7.117 | 5.321 | σ₂/Yₜ = 0.75 |
| 90° | −1,829.2 | 4,431.4 | −5,772.0 | −31.973 | 7.445 | −4.906 | σ₂/Yₜ = 0.78 |

The −45° plies sit close behind the 90° plies because the torque turns their transverse direction toward the axial tension. That is why they crack right after the 90° plies in Step 10.

**In the software.** Sidebar › Applied loads: Nx = 8655.7 and Nxy = 2868.1 lbf/in. Sidebar › Environment: set Service equal to Cure (ΔT = 0) to see the load alone. The Ply stresses tab lists each ply's strains and stresses in laminate and fiber axes at its top, middle and bottom and plots them through the thickness. Export › Results workbook (Excel) writes them to the Response sheet, and Export › Ply stresses (CSV) gives the same table. Command line: `crago-cla analyze "[(0/±45/90)_2/(0/±45)_2/0_4]s" -m "AS4/3501-6 tape (AE project)" --Nx 8655.7 --Nxy 2868.1 --units US`.

## Step 8: Cure residual stresses

Cooling from the 350 °F cure to 70 °F leaves every ply with 5.9 to 7.0 ksi of transverse tension before any load is applied. In the 90° plies it is σ₂ = 6.965 ksi, 73 % of Yₜ, which is why first-ply failure drops so sharply once residual stress is counted (Step 9).

**Variables.** ΔT = service minus stress-free temperature = 70 − 350 = −280 °F; α₁ = 0.40 × 10⁻⁶ /°F and α₂ = 15.0 × 10⁻⁶ /°F = ply CTEs in fiber axes; α\_xy,k = ply k's CTEs turned to laminate axes; N^T = thermal running load; ε⁰\_T = the laminate's free thermal strain; ε\_mech = strain that produces stress = total strain minus free thermal strain.

**Proof.** Each ply wants to shrink by α\_k ΔT, but the plies are bonded and must share one mid-plane strain ε⁰\_T. With no external load the running load is zero:

```latex
N=\int_{-h/2}^{h/2}[\bar Q]_k\left(\varepsilon^0_T-\alpha_{xy,k}\Delta T\right)dz=0
\quad\Rightarrow\quad
\varepsilon^0_T=[a]\,N^T,\qquad N^T=\Delta T\sum_k[\bar Q]_k\,\alpha_{xy,k}\,t_k
```

The residual stress in ply k is its stiffness times the strain it is forced to take beyond its free shrinkage. In fiber axes:

```latex
\varepsilon_{\text{mech},12}=[T_\varepsilon]\,\varepsilon^0_T-\alpha_{12}\,\Delta T,\qquad \sigma_{12}^{\,r}=[Q]\,\varepsilon_{\text{mech},12}
```

&#91;B\] = 0, so a symmetric laminate does not warp, and the moments stay zero.

**Numbers: laminate free strain.** The software sums N^T and multiplies by \[a\]:

```latex
\varepsilon^0_T=\begin{Bmatrix}-274.9\\-1{,}087.2\\0\end{Bmatrix}\mu\varepsilon
=\begin{Bmatrix}\alpha_x\\\alpha_y\\0\end{Bmatrix}\Delta T,\qquad \alpha_x=0.98\times10^{-6}/^\circ\text{F},\ \ \alpha_y=3.88\times10^{-6}/^\circ\text{F}
```

These match the laminate CTEs reported in Step 4. The 0° fibers hold the axial shrinkage down to under a tenth of the matrix-dominated α₂ ΔT = −4,200 µε.

**Worked ply, 90°** (fiber along the hoop, so ε₁ ← εy and ε₂ ← εx):

```latex
\begin{aligned}
\varepsilon_1^{\text{mech}}&=-1{,}087.2-(0.40)(-280)=-975.2\ \mu\varepsilon,\qquad
\varepsilon_2^{\text{mech}}=-274.9-(15.0)(-280)=3{,}925.1\ \mu\varepsilon\\
\sigma_1^r&=18.873(-975.2)+0.575(3{,}925.1)=-16{,}148\ \text{psi}\\
\sigma_2^r&=0.575(-975.2)+1.918(3{,}925.1)=6{,}968\ \text{psi}\quad(\text{software, unrounded }Q:\ 6{,}965)
\end{aligned}
```

| Ply angle | ε₁ mech (µε) | ε₂ mech (µε) | γ₁₂ (µε) | σ₁ʳ (ksi) | σ₂ʳ (ksi) | τ₁₂ʳ (ksi) | σ₂ʳ/Yₜ |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0° | −162.9 | 3,112.8 | 0 | −1.284 | 5.875 | 0 | 0.62 |
| +45° | −569.1 | 3,518.9 | −812.3 | −8.716 | 6.420 | −0.690 | 0.68 |
| −45° | −569.1 | 3,518.9 | 812.3 | −8.716 | 6.420 | 0.690 | 0.68 |
| 90° | −975.2 | 3,925.1 | 0 | −16.147 | 6.965 | 0 | 0.73 |

**Check: the residual stresses balance.** Turned back to laminate axes, σxʳ is −1,284 psi in the 0° plies, −458 psi in the ±45° plies and +6,965 psi in the 90° plies. With 16, 16 and 4 plies of equal thickness:

```latex
\sum_k\sigma_{x,k}^r\,t_k\propto16(-1{,}284)+16(-458)+4(6{,}965)=-12\approx0\ \text{psi (rounding)}
```

The same sum for σyʳ (+5,875, −1,838 and −16,147 psi) gives +4 ≈ 0. Residual stresses are self-equilibrating, as the proof requires.

**How much to trust it.** This is the elastic CLT estimate with the full cure-to-room ΔT. Real residual stresses are usually smaller: the stress-free temperature often sits below the cure temperature, the resin relaxes, and absorbed moisture swells the matrix (β₂), which offsets part of the thermal shrinkage. The software can add moisture with ΔC. Whether to count residual stress in the design check is the decision in Step 14.

**In the software.** Sidebar › Environment: Cure (stress-free) = 350 °F and Service = 70 °F give ΔT = −280 °F; Moisture uptake ΔC adds swelling. With the applied loads cleared, the Ply stresses tab shows the residual state alone. The Properties tab lists the equivalent hygrothermal resultants and the laminate CTEs. Tools › Thin-walled tube uses the same temperatures. Command line: `crago-cla analyze "[(0/±45/90)_2/(0/±45)_2/0_4]s" -m "AS4/3501-6 tape (AE project)" --dT -280 --units US`; add `--dC 0.005` for 0.5 % moisture.

## Step 9: Failure criteria and the strength ratio R

All five criteria agree: the 90° plies (4, 8, 29, 33) at the top of the root fail first, in matrix tension. Without residual stress, R runs from 1.02 (max strain) to 1.28 (max stress). With the cure residual stress of Step 8, every criterion drops to 0.34 or below. The laminate passes first-ply failure only if residual stress is left out; Step 14 makes that call.

**Variables.** σʳ = residual ply stress (Step 8); σᵐ = ply stress from the applied loads at load factor 1 (Step 7); R = strength ratio, the factor on the applied loads that brings the criterion to 1 with σʳ held fixed; strengths Xt = 274, Xc = 279.6, Yt = 9.5, Yc = 38.9, S = 19.55 ksi; strain allowables e1t = 9,800, e2t = 4,530, γ12u = 23,000 µε; Fᵢ, Fᵢⱼ = Tsai–Wu coefficients.

**Proof: what R means.** The stress at load factor R is the residual state plus R times the load state:

```latex
\sigma(R)=\sigma^r+R\,\sigma^m,\qquad R=\min\{R\ge0:\ f(\sigma^r+R\sigma^m)=1\}
```

For max stress and max strain each component gives its own ratio, using the tension allowable when σᵢᵐ > 0 and the compression allowable when σᵢᵐ < 0; R is the smallest:

```latex
R_i=\frac{F_i-\sigma_i^r}{\sigma_i^m},\qquad R=\min_i R_i
```

The other three criteria are quadratic, f(σ) = F·σ + σᵀ𝔽σ. Substituting σʳ + Rσᵐ gives a quadratic in R:

```latex
aR^2+bR+c=0,\qquad a=\sigma^{m\,T}\mathbb F\,\sigma^m,\quad b=F\cdot\sigma^m+2\,\sigma^{r\,T}\mathbb F\,\sigma^m,\quad c=f(\sigma^r)-1
```

If the residual state alone is safe, f(σʳ) < 1, so c < 0. With a > 0 the two roots multiply to c/a < 0, so exactly one root is positive:

```latex
R=\frac{-b+\sqrt{b^2-4ac}}{2a},\qquad \text{no residual and no linear term (Tsai–Hill, Hashin):}\ \ R=\frac{1}{\sqrt a}
```

The software finds the same R numerically: it steps along σʳ + Rσᵐ and refines the first crossing of f = 1. That also handles a path on which a stress changes sign and the criterion switches branch. Where no sign changes, as here, it equals the closed-form root.

**Worked numbers, 90° ply at the top.** From Steps 7 and 8, in ksi: σᵐ = (−31.973, 7.445, −4.906) and σʳ = (−16.147, 6.965, 0).

1. **Max stress.** σ₂ governs. With no residual, R = 9.5 / 7.445 = 1.276. With residual, R = (9.5 − 6.965) / 7.445 = 0.340. The other components are far off: fiber compression gives (−279.6 + 16.147)/(−31.973) = 8.24 and shear 19.55/4.906 = 3.98.
2. **Max strain.** ε₂ᵐ = 4,431.4 µε and ε₂ʳ = 3,925.1 µε, so R = 4,530 / 4,431.4 = 1.022, or (4,530 − 3,925.1) / 4,431.4 = 0.137 with residual. It is lower than max stress for two reasons. The project's e2t = 0.00453 is below Yt/E₂ = 9.5/1.90 = 0.00500. And the compressed 90° fibers add Poisson strain: ε₂ = −ν₁₂σ₁/E₁ + σ₂/E₂ = 513 + 3,918 = 4,431 µε.
3. **Tsai–Hill.** σ₁ < 0 picks X = Xc; σ₂ > 0 picks Y = Yt:

```latex
a=\Big(\tfrac{31.973}{279.6}\Big)^2+\tfrac{(31.973)(7.445)}{279.6^2}+\Big(\tfrac{7.445}{9.5}\Big)^2+\Big(\tfrac{4.906}{19.55}\Big)^2=0.01308+0.00305+0.61417+0.06297=0.69326
```

```latex
R_{\text{no res}}=1/\sqrt{0.69326}=1.2010;\qquad b=1.1668,\ c=-0.4576\ \Rightarrow\ R=\frac{-1.1668+\sqrt{1.1668^2+4(0.69326)(0.4576)}}{2(0.69326)}=0.3282
```

4. **Tsai–Wu** with F12\* = −0.5. Coefficients (1/ksi and 1/ksi²): F1 = 1/Xt − 1/Xc = 7.310 × 10⁻⁵, F2 = 1/Yt − 1/Yc = 7.956 × 10⁻², F11 = 1/(XtXc) = 1.305 × 10⁻⁵, F22 = 1/(YtYc) = 2.706 × 10⁻³, F66 = 1/S² = 2.616 × 10⁻³, F12 = −0.5√(F11F22) = −9.397 × 10⁻⁵.

```latex
a=F_{11}\sigma_1^2+F_{22}\sigma_2^2+F_{66}\tau_{12}^2+2F_{12}\sigma_1\sigma_2=0.01334+0.14999+0.06298+0.04474=0.27105
```

```latex
b=F_1\sigma_1+F_2\sigma_2=-0.00234+0.59229=0.58996,\ c=-1\ \Rightarrow\ R=\frac{-0.58996+\sqrt{0.58996^2+4(0.27105)}}{2(0.27105)}=1.1194
```

With residual, b = 0.94854 and c = −0.29120, so R = 0.2840. The large F2 term counts transverse tension heavily because Yc/Yt = 4.1. Around the tube the Tsai–Wu minimum sits at θ = 5° (R = 1.1193), the same to three digits.

5. **Hashin, matrix tension** (σ₂ ≥ 0): f = (σ₂/Yt)² + (τ₁₂/S)².

```latex
a=\Big(\tfrac{7.445}{9.5}\Big)^2+\Big(\tfrac{4.906}{19.55}\Big)^2=0.67713,\quad b=\tfrac{2(6.965)(7.445)}{9.5^2}=1.14913,\quad c=\Big(\tfrac{6.965}{9.5}\Big)^2-1=-0.46248
```

```latex
R_{\text{no res}}=1/\sqrt{0.67713}=1.2152,\qquad R=\frac{-1.14913+\sqrt{1.14913^2+4(0.67713)(0.46248)}}{2(0.67713)}=0.3360
```

Every hand value matches the software to four digits.

| Criterion | R, no residual | R, with residual | Governing plies | Mode | Point |
| --- | --- | --- | --- | --- | --- |
| Max stress | 1.276 | 0.340 | 90°: 4, 8, 29, 33 | Matrix tension | Top, θ = 0° |
| Max strain | 1.022 | 0.137 | 90°: 4, 8, 29, 33 | Matrix tension | Top, θ = 0° |
| Tsai–Hill | 1.201 | 0.328 | 90°: 4, 8, 29, 33 | Matrix tension | Top, θ = 0° |
| Tsai–Wu | 1.119 | 0.284 | 90°: 4, 8, 29, 33 | Matrix tension | θ = 5° / 0° |
| Hashin | 1.215 | 0.336 | 90°: 4, 8, 29, 33 | Matrix tension | Top, θ = 0° |

&#91;embedded content: Computed with Crago's CLA, Tools › Tube, Hashin, x = 0, 24 stations · ΔT = 0 and −280 °F\]

Residual stress cuts R by a factor of 3.6 at the top and 2.9 at the bottom. Without it, every point clears R = 1. With it, R is below 1 from about θ = 245° through the top to θ = 160°, about three quarters of the circumference. Max strain is flatter near the top (1.022 at 0°, 1.031 at 30°) because the −45° plies run close behind the 90° plies there.

**In the software.** Sidebar › Failure analysis › Failure criterion picks the criterion, with Tsai–Wu f₁₂\* beside it (default −0.5). The Criteria tab gives R for every ply under all five criteria side by side, shaded by how soon each fails, and the Envelope tab draws the failure envelope. Tools › Thin-walled tube applies the sidebar criterion all round the tube. Command line, one criterion at a time: `crago-cla tube "[(0/±45/90)_2/(0/±45)_2/0_4]s" -m "AS4/3501-6 tape (AE project)" --OD 8 --L 36 --T 275000 --P 65000 --V 8000 -c max_strain --dT -280 --units US`. The criteria are `max_stress`, `max_strain`, `tsai_hill`, `tsai_wu` and `hashin`.

## Step 10: Progressive failure to last-ply failure

First-ply failure is matrix cracking, not collapse. After the 90° and −45° plies crack, the wall keeps 94 % of its axial stiffness and carries load until the 0° fibers break: at R = 3.10 by Hashin and 2.07 by max strain. Residual stress barely moves these ultimate values (2.95 and 2.07), because it acts on the matrix, not the fibers.

**Variables.** λ = load factor on the applied loads (N = λN₀, with residual stress held fixed); degradation factor d = 10⁻⁶; FPF = first-ply failure load factor; LPF = last-ply (ultimate) load factor; Ex, Gxy = laminate moduli after each event.

**Proof: the ply-discount method.** Raise λ until the weakest surviving ply reaches its criterion, then:

1. Discount the failed ply. A matrix mode (MT, MC, S) multiplies E₂, G₁₂ and ν₁₂ by d: the fibers still carry axial load. A fiber mode (FT, FC) also multiplies E₁ by d: the ply carries almost nothing. The CTEs stay, so residual stress redistributes with the lost stiffness.
2. Rebuild \[A\], solve again at the same λ, and recompute R for every surviving ply.
3. If a survivor now has R ≤ λ, it fails at the same load (a cascade); otherwise raise λ to the next lowest R.
4. Stop when every ply has fiber failure, or when the compliance along the load path grows more than 100×, meaning under 1 % of the stiffness is left. That λ is the LPF.

The method assumes each crack spreads through the whole ply and that the laminate stays a laminate (no delamination). It is the standard first estimate of ultimate strength.

**Event sequence at the top of the root** (Nx = 8,655.7, Nxy = 2,868.1 lb/in):

| Event | Plies | Hashin, no residual | Hashin, residual | Max strain, no residual | Max strain, residual | Stiffness after (Msi) |
| --- | --- | --- | --- | --- | --- | --- |
| 90° matrix cracking | 4, 8, 29, 33 | 1.215 | 0.336 | 1.022 | 0.137 | Ex 10.43 → 10.27, Gxy 2.65 → 2.56 |
| −45° matrix cracking | 3, 7, 11, 14, 23, 26, 30, 34 | 1.216 | 0.391 | 1.045 | 0.224 | Ex → 9.83, Gxy → 2.51 |
| +45° matrix cracking (shear) | 2, 6, 10, 13, 24, 27, 31, 35 | with 0° failure | 2.878 | with 0° failure | with 0° failure | Ex → 9.38 |
| 0° fiber tension, collapse | 16 plies | 3.102 | 2.953 | 2.068 | 2.072 | Ex → 0 |
| **LPF (ultimate)** |  | **3.10** | **2.95** | **2.07** | **2.07** |  |

The −45° plies follow almost at once. Intact, their Hashin R is 1.2546 ((7.117/9.5)² + (5.321/19.55)² = 0.6353); once the 90° plies stop carrying transverse load, the extra strain drops it to 1.2156.

**Hand check of the ultimate load.** With the 90° and −45° plies cracked, the software gives Ex = 9.828 Msi and, per unit load, ε⁰ = (4,738.8, −1,936.7, 6,217.9) µε. In the 0° plies:

```latex
\sigma_1=Q_{11}\varepsilon_1+Q_{12}\varepsilon_2=18.873(4{,}738.8)+0.575(-1{,}936.7)=88{,}322\ \text{psi}
```

```latex
R_{FT}^{\text{Hashin}}=\frac{X_t}{\sigma_1}=\frac{274}{88.32}=3.102,\qquad R_{FT}^{\text{max strain}}=\frac{e_{1t}}{\varepsilon_1}=\frac{9{,}800}{4{,}738.8}=2.068
```

Both match the table. The gap between the criteria comes from the allowables: e1t = 9,800 µε is below Xt/E₁ = 274/18.7 = 14,650 µε in the project data, so max strain predicts fiber failure a third sooner.

**Why residual stress hardly matters at ultimate.** Once the matrix-dominated plies have cracked, the residual fiber stress left in the 0° plies is only +1.5 ksi (0.6 % of Xt) and the residual fiber strain −17 µε. Fiber failure is set by the applied load. Under Hashin the residual case ends a little lower (2.95) because the +45° plies crack first at 2.878 and push more load into the 0° fibers.

**What it means for the design.** FPF here is the onset of matrix cracking: the tube loses 6 % of its axial and 6 % of its shear stiffness and keeps carrying load. Cracks still matter. They open leak paths, let moisture in, grow under fatigue and can start delamination, which this method does not model. That is why many design criteria tie limit load to FPF and ultimate load to fiber failure (Step 14).

**In the software.** With the loads in the sidebar, the Failure sequence tab lists every event (load factor, plies, mode, trigger, stiffness before and after), draws the load–strain curve and states the end state. Sidebar › Failure analysis › Failed-ply stiffness sets d (Total discount = 10⁻⁶). Export › Results workbook (Excel) writes the Progressive sheet. Command line: `crago-cla analyze "[(0/±45/90)_2/(0/±45)_2/0_4]s" -m "AS4/3501-6 tape (AE project)" --Nx 8655.7 --Nxy 2868.1 -c hashin --units US`, with `--dT -280` for the residual case and `--degradation` to change d.

## Step 11: Beam stiffness, tip deflection and tip twist

The tube tip moves 0.387 in down, twists 3.05° and stretches 0.049 in. Shear deformation supplies 12 % of the deflection, against about 8 % for a metal tube of the same shape, because the laminate's G/E is only 0.25.

**Variables.** EA, EI, GJ = axial, bending and torsional stiffness; GAₛ = shear stiffness with shear area Aₛ; Ex = 1/(a₁₁h) and Gxy = 1/(a₆₆h) from Step 4; δ = tip deflection; φ = tip twist; Δ = tip stretch; U = strain energy.

**Proof: section stiffness.** The wall carries no hoop load (Ny = 0), so its axial modulus is the membrane value Ex = 1/(a₁₁h), with the hoop direction free to contract. Weighting each wall element by Ex:

```latex
EA=\oint E_x h\,ds=E_xA,\qquad EI=\oint E_x y^2 h\,ds=E_xI,\qquad GJ=\frac{4A_m^2}{\oint ds/(G_{xy}h)}=G_{xy}\,2\pi R^3h=G_{xy}J
```

Shear area from the energy of the transverse-shear flow of Step 6, q\_V = V sin θ/(πR):

```latex
U_s=\oint\frac{q_V^2}{2G_{xy}h}\,R\,d\theta=\frac{V^2}{\pi^2R^2}\cdot\frac{\pi R}{2G_{xy}h}=\frac{V^2}{2G_{xy}(\pi Rh)}\equiv\frac{V^2}{2G_{xy}A_s}\quad\Rightarrow\quad A_s=\pi Rh=\frac{A}{2}
```

**Proof: tip displacements.** Castigliano on the cantilever, with M = V(L − x) from Step 6:

```latex
\delta=\int_0^L\frac{M}{EI}\frac{\partial M}{\partial V}dx+\int_0^L\frac{V}{GA_s}\frac{\partial V}{\partial V}dx=\frac{VL^3}{3EI}+\frac{VL}{GA_s},\qquad \varphi=\frac{TL}{GJ},\qquad \Delta=\frac{PL}{EA}
```

**Numbers.** Ex = 10.434 Msi and Gxy = 2.6544 Msi (Step 4), with A, I and J from Step 5:

```latex
\begin{aligned}
EA&=(10.434\times10^6)(4.5948)=4.794\times10^7\ \text{lb}\\
EI&=(10.434\times10^6)(35.058)=3.658\times10^8\ \text{lb\,in}^2\\
GJ&=(2.6544\times10^6)(70.116)=1.861\times10^8\ \text{lb\,in}^2\\
GA_s&=(2.6544\times10^6)(4.5948/2)=6.098\times10^6\ \text{lb}
\end{aligned}
```

```latex
\begin{aligned}
\delta_b&=\frac{(8{,}000)(36)^3}{3(3.658\times10^8)}=0.3401\ \text{in},\qquad \delta_s=\frac{(8{,}000)(36)}{6.098\times10^6}=0.0472\ \text{in},\qquad \delta=0.3873\ \text{in}\\
\varphi&=\frac{(275{,}000)(36)}{1.861\times10^8}=0.05319\ \text{rad}=3.048^\circ,\qquad \Delta=\frac{(65{,}000)(36)}{4.794\times10^7}=0.0488\ \text{in}
\end{aligned}
```

Shear share: 0.0472/0.3873 = 12 %. For an isotropic tube G/E = 1/(2(1 + ν)) = 0.385; here Gxy/Ex = 0.254, so the shear term is about 1.5 times larger relative to bending. The tip slope is VL²/(2EI) = 0.0142 rad = 0.81°.

The shell model of Step 12 gives 0.3871 in, 3.073° and 0.0487 in on the 36 × 24 mesh, within 0.8 % of these. If the class sets a deflection or twist limit, compare it here.

**In the software.** Tools › Thin-walled tube: the results table lists EA, EI and GJ, the tip deflection (bending plus shear, with bending alone beside it, so the shear part is the difference), the tip twist and the stretch. The command line prints the same values (Step 6 command).

## Step 12: Finite element check with the shell model

The laminated shell model confirms the beam results away from the root: tip displacements within 0.8 % and R within 3 %. It also shows what beam theory cannot: a boundary layer at the clamp, where R falls to 0.95 on the finest mesh. That peak comes from the idealized rigid clamp, so it belongs to the design of the root fitting, not the laminate.

**Variables.** n\_circ × n\_len = elements around × along; R\_FE = lowest element R; Mx, My, Mxy = wall bending and twisting moments (lb·in/in); κ = wall curvatures; φ′ = T/GJ = rate of twist; w = radial displacement (outward positive); β = boundary-layer wave number.

**Model.** CQUAD4 laminated shells (MITC4) on the mid-surface, R = 3.9064 in, with one PCOMP of the 36 plies on MAT8 AS4/3501-6. The root ring is clamped (SPC 123456). The tip ring is tied by an RBE2 to a centre grid that carries P, the downward V and the torque T.

| Mesh | Elements | Nodes | Root R (element centroid) | Tip deflection (in) | Tip twist (°) | Stretch (in) |
| --- | --- | --- | --- | --- | --- | --- |
| Beam theory | — | — | 1.231 at x = 0.75 in | 0.3873 | 3.048 | 0.04881 |
| 36 × 24 | 864 | 901 | 1.033 at x = 0.75 in | 0.3871 | 3.073 | 0.04868 |
| 48 × 36 | 1,728 | 1,777 | 0.985 at x = 0.50 in | 0.3864 | 3.061 | 0.04867 |
| 72 × 48 | 3,456 | 3,529 | 0.954 at x = 0.375 in | 0.3857 | 3.053 | 0.04866 |

All values are Hashin without residual stress. With the cure residual (36 × 24) the root R is 0.299, against 0.336 from beam theory.

**Away from the root.** At x = 17.25 in the FE R sits 2.5 % below beam theory at every point, and both pick the −45° plies:

| θ | FE R | Beam R | Difference |
| --- | --- | --- | --- |
| 5° | 1.457 | 1.496 | −2.6 % |
| 15° | 1.434 | 1.472 | −2.6 % |
| 85° | 1.568 | 1.607 | −2.5 % |
| 95° | 1.629 | 1.671 | −2.5 % |

**Proof of the 2.5 %.** At θ = 5° the FE membrane forces are Nx = 5,776.0 and Nxy = 2,937.8 lb/in, against 5,765.2 and 2,924.9 from Step 6: 0.2 % and 0.4 % high, because a 36-sided ring encloses 0.5 % less area, so the Bredt shear flow rises by 0.5 %. The FE also carries small wall moments, Mx = −2.17, My = −0.17 and Mxy = −3.63 lb·in/in. Feeding the FE resultants back into CLT settles it:

```latex
R(N_{FE})=1.491,\qquad R(N_{FE},M_{FE})=1.457=R_{FE}
```

The twisting moment comes from a twisting curvature of the wall, κ\_xy = −2.28 × 10⁻³ /in, about 1.5 times the rate of twist φ′ = 275,000/(1.861 × 10⁸) = 1.48 × 10⁻³ rad/in. Shell theory keeps this twist of the wall surface as each section rotates; thin-wall beam theory keeps only membrane forces. The −45° ply 3 sits about 0.08 in from the mid-plane, so it gets κ\_xy z = 182 µε of extra shear strain on top of γxy = 5,912 µε, about 3 %. The effect is of order h/R = 4.8 %, so beam theory is slightly unconservative for thick-ish walls in torsion.

**Proof: the clamp boundary layer.** Far from the root the wall contracts radially by w∞ = εy R = (−1,829 µε)(3.9064) = −0.00715 in at the top. The clamp holds w = dw/dx = 0. Treating the wall as an axial strip on the elastic foundation of its hoop stiffness:

```latex
\beta^4=\frac{1}{4R^2D_{11}a_{22}}\ \Rightarrow\ \beta=1.320\ \text{in}^{-1},\quad \frac{\pi}{\beta}=2.38\ \text{in};\qquad w(x)=w_\infty\left[1-e^{-\beta x}(\cos\beta x+\sin\beta x)\right]
```

```latex
M_x(0)=2\beta^2D_{11}|w_\infty|=2(1.741)(5{,}331)(0.00715)=133\ \text{lb\,in/in},\qquad \kappa_x\approx\frac{M_x}{D_{11}}=0.025\ \text{in}^{-1}\ \Rightarrow\ \pm2{,}300\ \mu\varepsilon\ \text{at the surfaces}
```

That bending strain is half the membrane strain of 4,431 µε, and it loads the outer plies. The clamp also blocks the hoop contraction (εy → 0 at x = 0), which raises σ₂ in the 90° plies by about 4 %. Both effects die out within about 2.4 in. The mesh study agrees: R at the first ring keeps falling as its centroid moves toward the clamp (0.75 → 0.50 → 0.375 in), as expected when a steep but finite peak is sampled closer to its edge. The tip results converge (0.3871 → 0.3857 in, 3.073 → 3.053°).

**What to do with it.** A real root is a bonded sleeve or a bolted fitting, not a rigid clamp, and its stiffness sets the peak. The usual practice is to check the laminate with beam theory (or with FE results at least one decay length, about 2.5 in, from the root) and to design the root joint separately, often with a local pad-up of ±45° and 90° plies over the first few inches. Step 14 carries this as an open item.

**In the software.** Tools › Shell model from PATRAN or NASTRAN: pick Sample model › Design-project tube, current laminate (36 × 24 mesh), or open your own .bdf from PATRAN. Set Temperatures to the sidebar ΔT as the cure residual for the residual case. The tool solves in the background with the sidebar criterion, colours R on the mesh, lists the lowest-R elements with ply, face and mode, and offers Download .f06 and Download the .bdf. For the mesh study use the command line: `crago-cla fem tube.bdf --write-tube --n-circ 36 --n-len 24` writes the model and `crago-cla fem tube.bdf -c hashin --units "lbf, in, psi" --f06 tube.f06` solves it (add `--dT -280` for residual stress). Repeat with `--n-circ 48 --n-len 36` and `--n-circ 72 --n-len 48`.

## Step 13: Buckling check (hand method, not in the software)

Buckling is driven mostly by torsion. With NASA SP-8007 knockdown factors, the tube buckles at 1.43 times the design loads when the full side shear of 3,520 lb/in is treated as torsion, or 1.72 times with the torque's 2,868 lb/in alone. Bending compression uses only 11 % of its capacity because the axial tension offsets it. If the class requires a factor of safety of 1.5 on buckling, the conservative reading falls 5 % short, so this step needs the class method before hand-in.

**Variables.** N\_cr = classical axial buckling running load; N\_xy,cr, T\_cr = torsional buckling running load and torque; γ\_c, γ\_b, γ\_t = knockdown factors for axial compression, bending and torsion; R\_c, R\_s = demand/capacity ratios in compression and shear; λ = load factor at buckling; Z = Batdorf length parameter; m = axial half-waves, n = circumferential waves; Dᵢⱼ, aᵢⱼ from Step 4.

**Proof: axial compression, orthotropic Donnell shell.** With B = 0 and A₁₆ = A₂₆ = 0, a buckle w = sin(mπx/L) cos(nθ) gives, with α = mπ/L and β = n/R:

```latex
N_{cr}\,\alpha^2=\underbrace{D_{11}\alpha^4+2(D_{12}+2D_{66})\alpha^2\beta^2+D_{22}\beta^4}_{\text{wall bending}}+\underbrace{\frac{\alpha^4/R^2}{a_{22}\alpha^4+(2a_{12}+a_{66})\alpha^2\beta^2+a_{11}\beta^4}}_{\text{hoop membrane}}
```

Minimizing over m and n gives N\_cr = 37,149 lb/in at m = 21 (half-wave 1.71 in) and n = 0, the axisymmetric ring mode. For n = 0 the minimum has a closed form, which checks the search:

```latex
N_{cr}=\frac{2}{R}\sqrt{\frac{D_{11}}{a_{22}}}=\frac{2}{3.9064}\sqrt{\frac{5{,}330.8}{10.1387\times10^{-7}}}=37{,}124\ \text{lb/in},\qquad \text{half-wave}=\pi\left(D_{11}a_{22}R^2\right)^{1/4}=1.68\ \text{in}
```

**Proof: torsion, moderate-length orthotropic cylinder (SP-8007).**

```latex
T_{cr}=21.75\,D_{22}^{5/8}\left(\frac{1}{a_{11}}\right)^{3/8}\frac{R^{5/4}}{L^{1/2}},\qquad N_{xy,cr}=\frac{T_{cr}}{2\pi R^2}
```

It applies when 100 < Z < 78(R/h)²(1 − ν²). Here Z = L²√(1 − ν²)/(Rh) = 1,691, inside the range (upper limit 30,900). Check: for an isotropic wall (D = Eh³/\[12(1 − ν²)\], 1/a₁₁ = Eh, ν = 0.3) the formula reduces to τ\_cr = 0.777 E (h/R)^{5/4} (R/L)^{1/2}, within 4 % of the isotropic SP-8007 coefficient 0.747.

**Proof: knockdowns and interaction.** SP-8007 knocks the classical values down for imperfections. For an orthotropic wall it uses an equivalent thickness:

```latex
t_{eq}=\left(\frac{D_{11}D_{22}}{A_{11}A_{22}}\right)^{1/4},\quad \phi=\frac{1}{29.8}\sqrt{\frac{R}{t_{eq}}},\quad \gamma_c=1-0.901(1-e^{-\phi}),\quad \gamma_b=1-0.731(1-e^{-\phi}),\quad \gamma_t=0.67
```

Combined compression and torsion use the interaction R\_c + R\_s² = 1. Scaling all loads by λ:

```latex
\lambda R_c+\lambda^2R_s^2=1\quad\Rightarrow\quad \lambda=\frac{-R_c+\sqrt{R_c^2+4R_s^2}}{2R_s^2}
```

**Numbers.**

```latex
\begin{aligned}
t_{eq}&=0.0544\ \text{in},\quad \phi=\tfrac{1}{29.8}\sqrt{3.9064/0.0544}=0.284,\quad \gamma_c=0.777,\quad \gamma_b=0.819\\
T_{cr}&=21.75\,(3{,}795.5)^{5/8}(1.953\times10^6)^{3/8}\,\frac{(3.9064)^{5/4}}{36^{1/2}}=785{,}400\ \text{in\,lb},\qquad N_{xy,cr}=\frac{785{,}400}{2(47.941)}=8{,}192\ \text{lb/in}\\
\gamma_tN_{xy,cr}&=0.67(8{,}192)=5{,}488\ \text{lb/in},\qquad \gamma_bN_{cr}=0.819(37{,}149)=30{,}425\ \text{lb/in}
\end{aligned}
```

The compression comes from bending, so the bending knockdown applies to the bottom of the root, Nx = −3,359 lb/in (Step 6).

| Case | R\_c | R\_s | R\_c + R\_s² | λ at buckling |
| --- | --- | --- | --- | --- |
| Classical, no knockdown, shear 3,520 lb/in | 0.090 | 0.430 | 0.275 | 2.10 |
| Knocked down, shear 3,520 lb/in (side, torsion + transverse shear) | 0.110 | 0.641 | 0.522 | 1.43 |
| Knocked down, shear 2,868 lb/in (torque only) | 0.110 | 0.523 | 0.384 | 1.72 |

Worked λ for the middle row: (−0.110 + √(0.110² + 4 × 0.641²))/(2 × 0.641²) = (−0.110 + 1.287)/0.822 = 1.43.

**Reading it.** Torsional buckling is a mode around the whole circumference, so using the peak side shear (torsion plus transverse shear) as if it acted everywhere is conservative; the torque-only row is the usual textbook reading. Both clear 1.0, so the tube does not buckle at the design loads. Against a 1.5 factor of safety the conservative row is short by 5 % and the torque-only row passes. The tension P helps: without it the bottom would see −6,007 lb/in.

**Limits of this check.** It ignores the small bending–twist terms D₁₆ = D₂₆ = 97.7 lb·in (1.8 % of D₁₁), which lower torsional buckling slightly for one direction of torque. It treats the root as simply supported, which is conservative, and uses the intact laminate: after matrix cracking (Step 10) D₂₂ falls a little and so does T\_cr. Use the class's buckling method if it differs; the inputs it will need (Dᵢⱼ, aᵢⱼ, R, L, h) are all in Step 4.

**In the software.** Buckling is not in Crago's CLA yet; the tube tool says so. Take Dᵢⱼ and aᵢⱼ from the Properties tab, the ABD sheet of the Results workbook, or Export › MATLAB / Octave script (struct `cls`), and do this step in MATLAB or a spreadsheet. Adding the Donnell search and the SP-8007 torsion check to the tube tool would be a natural next feature.

## Step 14: Design criterion, factor of safety and margins

Whether the 36-ply laminate passes depends on the criterion, not on the analysis. Read as limit loads with a 1.5 factor on ultimate, it passes first-ply failure at limit load (residual stress left out) and last-ply failure at ultimate with a wide margin. In its current order it falls 5 % short on conservative buckling, which re-stacking the same plies fixes (Step 15). It cannot pass any check that counts cure residual stress at first-ply failure, and no practical thickness fixes that.

**Variables.** Limit load = the given loads (assumed the largest expected in service); FS = factor of safety, 1.5 for ultimate load; R = strength ratio or buckling load factor from Steps 9, 10 and 13; MS = margin of safety.

**Proof: margin of safety.** A check passes when R is at least the required factor (1.0 at limit, FS at ultimate):

```latex
MS=\frac{R}{R_{\text{req}}}-1\ \ge 0
```

**Margins for the 36-ply root laminate.**

| Check | Basis | R | Required | MS |
| --- | --- | --- | --- | --- |
| First-ply failure at limit | Hashin, no residual | 1.215 | 1.0 | +0.22 |
| First-ply failure at limit | Max strain, no residual | 1.022 | 1.0 | +0.02 |
| First-ply failure at ultimate | Hashin, no residual | 1.215 | 1.5 | −0.19 |
| First-ply failure at limit | Hashin, with residual | 0.336 | 1.0 | −0.66 |
| First-ply failure at limit | Max strain, with residual | 0.137 | 1.0 | −0.86 |
| Last-ply failure at ultimate | Hashin, with residual | 2.953 | 1.5 | +0.97 |
| Last-ply failure at ultimate | Max strain, with residual | 2.072 | 1.5 | +0.38 |
| Buckling at ultimate | SP-8007, side shear 3,520 lb/in | 1.43 | 1.5 | −0.05 |
| Buckling at ultimate | SP-8007, torque shear 2,868 lb/in | 1.72 | 1.5 | +0.15 |
| Root peak (rigid clamp) | FE 72 × 48, Hashin, no residual | 0.954 | 1.0 | −0.05, joint design |

Worked example, max strain at ultimate: MS = 2.072/1.5 − 1 = +0.38.

**Proof: thickness cannot fix the residual-stress check.** The running loads barely depend on the wall thickness (only through the mid-surface radius), so adding k times as many plies in the same proportions divides σᵐ by k, while σʳ stays the same (it depends only on the ply mix and ΔT). In the Hashin quadratic of Step 9 that replaces a by a/k² and b by b/k, and the root becomes R(k) = k·R(1):

```latex
\frac{a}{k^2}R^2+\frac{b}{k}R+c=0\ \Rightarrow\ R(k)=k\,R(1)\quad\Rightarrow\quad k_{\text{Hashin}}=\frac{1}{0.336}=2.98\ (107\ \text{plies}),\qquad k_{\text{max strain}}=\frac{1}{0.137}=7.3\ (263\ \text{plies})
```

The ratio is the same for a linear criterion (max strain), so either way the wall would need three to seven times its weight just to delay microcracking.

**The residual-stress decision.** The elastic estimate predicts matrix microcracking in the 90° and −45° plies at about a third of limit load, perhaps during cool-down. Three things argue for not making that the sizing criterion. Cracks barely change the ultimate strength (Step 10: 2.95 against 3.10). The full-ΔT elastic estimate overstates the residual stress (Step 8). And a thin ply embedded between plies of other angles is stronger in transverse tension than the unidirectional coupon that gave Yt (the in-situ strength effect, often reported as 1.5 to 2 times for thin plies). Against it: cracks matter for fatigue, moisture and anything that must seal. A defensible position for a structural tube is to state that microcracking is predicted when residual stress is counted, show it does not threaten ultimate strength, and size on the criteria below.

**Recommended criterion** (check it against the class's own):

1. Limit load: no first-ply failure, residual stress left out (R ≥ 1.0). The 36-ply wall passes: Hashin +0.22, max strain +0.02.
2. Ultimate load, FS = 1.5: no last-ply (fiber) failure, residual stress included. Passes: max strain +0.38, Hashin +0.97.
3. Buckling: λ ≥ 1.5. The candidate order passes with torque-only shear (+0.15) and falls short with side shear (−0.05). Re-stacking the same 36 plies as \[±45/90/0/±45/90/0/±45/0₂/±45/0₄\]s gives λ = 1.51 and 1.81 with no change to any strength result (Step 15).
4. Root: design the attachment with a local pad-up rather than thickening the whole tube for a rigid-clamp peak.

If the class instead requires no first-ply failure at ultimate (FPF ≥ 1.5 without residual), the root needs 45 plies by Hashin or 54 by max strain (Step 15).

## Step 15: Sizing along the length and the ply-drop decision

Strength alone would let the wall drop from 36 to 32 plies past x = 12 in and to 29 past x = 24 in, saving about 10 % of the 9.6 lb tube. Torsion does not fall off along the length, though, and torsional buckling already sets the wall: a 32-ply section buckles at λ = 1.12. The recommendation is to keep 36 plies full length and re-stack them, which lifts buckling to λ = 1.51 with no added weight.

**Variables.** x = station from the root; n = ply count; R(x) = lowest first-ply strength ratio around the tube at station x; λ = buckling load factor (Step 13); W = tube weight = ρ A L, with ρ = 0.0578 lb/in³.

**Running loads by station.** From Step 6, only the bending term changes: Nx,top(x) = 2,648.2 + 8,000(36 − x)/47.941 lb/in, while Nxy = 2,868.1 lb/in (3,520.0 at the side) everywhere.

| x (in) | M (in·lb) | Nx top (lb/in) | 36-ply R, Hashin | 36-ply R, max strain | Governing plies |
| --- | --- | --- | --- | --- | --- |
| 0 | 288,000 | 8,656 | 1.215 | 1.022 | 90°, top |
| 6 | 240,000 | 7,654 | 1.307 | 1.058 | −45° |
| 12 | 192,000 | 6,653 | 1.385 | 1.085 | −45° |
| 18 | 144,000 | 5,652 | 1.467 | 1.110 | −45° |
| 24 | 96,000 | 4,651 | 1.547 | 1.131 | −45° |
| 30 | 48,000 | 3,649 | 1.612 | 1.145 | −45° |
| 36 | 0 | 2,648 | 1.638 | 1.150 | −45° |

Past the first few inches the −45° plies govern, because the torque that loads them stays constant while the bending that loads the 90° plies dies away. R rises only 35 % (Hashin) and 13 % (max strain) from root to tip: the torsion floor is high.

**Proof: ply order does not matter for strength here.** The wall sees running loads only (Step 7), so ε⁰ = \[a\]N and κ = 0. \[A\] = Σ Q̄ₖ tₖ does not depend on where a ply sits, so every ply of a given angle has the same stress in any order. First-ply and last-ply R depend only on the ply counts. The software's lightest-layup search uses this: it searches counts (keeping balance, symmetry and the 10 % rule) and shows one order for each.

**Minimum plies by station** (lightest-layup search, angles 0/±45/90, 10 % rule, no residual):

| Required first-ply R | Criterion | x = 0 | x = 12 | x = 24 | x = 30 |
| --- | --- | --- | --- | --- | --- |
| 1.0 | Hashin | 29 | 27 | 23 | 20 |
| 1.0 | Max strain | 36 | 32 | 29 | 27 |
| 1.5 | Hashin | 45 | 39 | 33 | 31 |
| 1.5 | Max strain | 54 | 49 | 43 | 39 |

The 36-ply candidate is exactly the max-strain minimum at the root. For x = 12 the search returns \[(0/±45/90)₂/(0/±45)₂/0₂\]s, the root laminate with four core 0° plies removed, so a strength-only drop plan is clean: 36 plies for 0–12 in, 32 for 12–24 in, about 29 for 24–36 in. Its weight:

```latex
W_{36}=\rho AL=0.0578(4.5948)(36)=9.56\ \text{lb},\qquad \frac{W_{\text{drop}}}{W_{36}}\approx\frac{36(12)+32(12)+29(12)}{36(36)}=\frac{1{,}164}{1{,}296}=0.898\ \Rightarrow\ \text{saves}\approx0.97\ \text{lb}
```

**Why the drops are rejected: buckling.** The torque is the same at every station, so each thinner section must carry the full torsional buckling demand. With Step 13's method applied to each laminate as if it ran the whole length:

| Laminate | First-ply R, max strain | Last-ply R, max strain + residual | γ\_t T\_cr (in·lb) | λ, side shear | λ, torque only |
| --- | --- | --- | --- | --- | --- |
| 36 plies, from x = 0 | 1.022 | 2.07 | 526,200 | 1.43 | 1.72 |
| 32 plies, from x = 12 | 1.013 | 2.13 | 390,500 | 1.12 | 1.37 |
| 28 plies, from x = 24 | 0.990 | 2.16 | 273,000 | 0.81 | 0.99 |
| 40 plies (one ±45° pair added per half) | 1.056 | 2.12 | 648,200 | 1.76 | 2.12 |

The 28-ply row is the clean next step of the drop sequence (all core 0° plies removed); it falls just short in strength (0.990), which is why the search asked for 29. T\_cr scales roughly as h^2.25 (D₂₂^5/8 ∝ h^15/8 times (1/a₁₁)^3/8 ∝ h^3/8), and dropping core 0° plies also cuts the axial stiffness 1/a₁₁, so the 11 % thinner 32-ply wall loses 26 % of its torsional buckling strength. It fails a 1.5 buckling factor on either shear reading.

**Re-stacking for buckling at no weight.** Because order does not change strength, the plies can be re-ordered for D₂₂, which sets torsional buckling. Moving ±45° and 90° plies outward:

| Stacking (36 plies, same counts) | D₁₁ (lb·in) | D₂₂ (lb·in) | γ\_t T\_cr (in·lb) | λ, side shear | λ, torque only | Longest same-angle run |
| --- | --- | --- | --- | --- | --- | --- |
| \[(0/±45/90)₂/(0/±45)₂/0₄\]s (candidate) | 5,331 | 3,796 | 526,200 | 1.43 | 1.72 | 8 (core 0°) |
| \[±45/90/0₂/±45/90/0₂/±45/0₂/±45/0₂\]s | 5,174 | 3,944 | 539,000 | 1.46 | 1.76 | 4 |
| \[±45/90/0/±45/90/0/±45/0₂/±45/0₄\]s | 4,554 | 4,230 | 563,100 | 1.51 | 1.81 | 8 (core 0°) |

The third order clears 1.5 even on the conservative reading, with the same eight-ply 0° core as the candidate. Its lower D₁₁ costs axial buckling capacity (N\_cr = 34,320 lb/in), which has a large margin. If the class limits same-angle runs to four plies, the second order (λ = 1.46) plus a decision on Step 13's shear reading, or the 40-ply wall (λ = 1.76, 11 % heavier), are the options.

**Root pad-up.** Step 12's clamp boundary layer decays over about 2.4 in. A local build-up of ±45° and 90° plies over the first 3 in or so, ramped down with staggered interior drops under continuous outer plies, is the usual way to carry the fitting loads. Size it with the FE Tools model once the fitting is defined.

**If drops are used anyway** (for example if the class's buckling method shows more margin): drop interior plies only, keep the outer ±45° plies continuous, drop symmetrically and in balanced pairs, and stagger successive drops; a common rule is at least 20 times the dropped thickness apart, about 0.1 in per ply pair here. Re-check FPF, LPF and buckling at the start of each thinner segment.

**In the software.** Tools › Thin-walled tube: change Station from root to get R(x) for the current laminate. Set the angles, the 10 % rule and the required R in Tools › Lightest layup, then press Find lightest tube wall to search the thinnest wall at that station. Tools › Stacking order for a bending stiffness ranks orders by one D term on laminates small enough to enumerate; the 36-ply stack, at 138 million orders, is too large, so the orders above were set by hand. Command line: `crago-cla tube --lightest --OD 8 --L 36 --T 275000 --P 65000 --V 8000 --x 12 --rule10 -c max_strain -m "AS4/3501-6 tape (AE project)" --units US`.

## Step 16: Interlaminar stresses and the root joint (Interlaminar Stresses and Joints notes)

The two notes sets add two checks. Interlaminar shear at the clamp peaks at about 2.9 ksi, R ≈ 7, so it does not govern. The root joint is the real question: the top of the root carries a 9,100 lb/in line load, which needs a pad-up for bolts or a long, tapered bond. The notes also show that the re-stacked order of Step 15 carries 11 % more interlaminar shear and a larger free-edge σz tendency than the candidate: a trade to state, not a reason to drop it.

**Variables.** Qx = dMx/dx = transverse shear resultant of the wall (lb/in); τxz = interlaminar shear stress; b, d = coupling and bending blocks of the inverted ABD; XBᵢ, XDᵢ = the notes' ply terms; S₁₃ = interlaminar shear strength, taken as S₁₂ = 19.55 ksi (transverse isotropy, as the app does); e = edge distance, D = fastener diameter, t = laminate thickness; N\_res = resultant line load at the root.

**Proof: interlaminar shear from equilibrium (notes).** With stresses independent of y, the first equilibrium equation is σx,x + τxz,z = 0, so τxz = −∫ σx,x dz from the top face. With σx = Q̄₁ⱼ(εⱼ + zκⱼ) and only Mx varying in x, ε,x = bⱼ₁Qx and κ,x = dⱼ₁Qx:

```latex
\tau_{xz}^{\,k}=-Q_x\sum_{i=1}^{k}\Big[XB_i\,(z_i-z_{i-1})+\tfrac12\,XD_i\,(z_i^2-z_{i-1}^2)\Big],\qquad XB_i=\bar Q^{\,i}_{1j}b_{j1}\ (=0\ \text{if symmetric}),\quad XD_i=\bar Q^{\,i}_{1j}d_{j1}
```

**Code check against the notes.** The software implements exactly this sum (Python and browser). On the notes' exercises it gives 1.500 Qx/t for an isotropic plate, and matches the notes' \[0/90/90/0\] formula at every interface (peak 1.31 Qx/t). It also bears out the AV-8B memo: unidirectional 1.50, \[±45\]₂s 1.53, and the peak can fall below or above the isotropic 1.5 depending on the layup.

**Where Qx comes from in the tube.** The beam's transverse shear travels in-plane as Nxy (Step 6), so the wall carries Qx only where its own bending moment varies: the clamp boundary layer of Step 12. From the edge solution there:

```latex
Q_x(x)=-D_{11}w'''=4\beta^3D_{11}|w_\infty|\,e^{-\beta x}\cos\beta x,\qquad Q_x(0)=4(1.320)^3(5{,}331)(0.00715)=350\ \text{lb/in}
```

Check: at the first element ring of the 72 × 48 shell model (x = 0.375 in) the FE gives Qx = 198 lb/in; the formula gives 350 × e^−0.495 cos 0.495 = 188 lb/in, 5 % apart.

**Numbers.** Qx(0) scales as D₁₁^1/4 (since β ∝ D₁₁^−1/4), so the re-stacked wall sees 350 (4,554/5,331)^1/4 = 336 lb/in:

| Laminate | D₁₁ (lb·in) | Peak τxz t/Qx | Qx(0) (lb/in) | Peak τxz (psi) | R = S₁₃/τ |
| --- | --- | --- | --- | --- | --- |
| Candidate \[(0/±45/90)₂/(0/±45)₂/0₄\]s | 5,331 | 1.527 | 350 | 1.527(350)/0.1872 = 2,855 | 6.8 |
| Re-stacked \[±45/90/0/±45/90/0/±45/0₂/±45/0₄\]s | 4,554 | 1.701 | 336 | 1.701(336)/0.1872 = 3,055 | 6.4 |

Both peak at the mid-plane. This is the memo's rule at work: 0° plies have the most influence, and the layup with the higher D₁₁ has the lower interlaminar shear. Moving the 0° plies to the core costs 11 % here, which a margin of 6.4 easily absorbs.

**Free edges.** A closed tube has none except at fastener holes and trimmed ends, and the notes confine the effect to about one laminate thickness (0.19 in) from the edge. The app's free-edge indicator, for an edge parallel to the load, gives almost no σz tendency from the mechanical loads at any interface (|M| ≤ 1.2 lb, both orders). The cure residual gives a tensile tendency at the mid-plane 0° interface: 6.3 lb for the candidate, 8.7 lb re-stacked. Tensile σz drives delamination, so at bolt holes the re-stacked order is somewhat worse. This is a sign-and-trend indicator, not a stress.

**Root joint (Joints notes).** The joint has to pass the resultant line load at the top of the root:

```latex
N_{res}=\sqrt{N_x^2+N_{xy}^2}=\sqrt{8{,}656^2+2{,}868^2}=9{,}119\ \text{lb/in}
```

*Bolted.* The notes' starting point is about 40/50/10 (0/±45/90) with e/D = 4–5 and t/D ≈ 1; the 44/44/11 wall is close, and Design checks agrees. Each failure mode names the missing plies: shear-out needs ±45°, net tension 0°, splitting 90° or ±45°, bearing 0° or more thickness. At t/D = 1 the bolt would be 3/16 in; one row at a pitch of 4D = 0.75 in puts 9,119 × 0.75 = 6,840 lb on each bolt and a bearing stress of 6,840/(0.1875 × 0.1872) = 195 ksi, far above what a carbon/epoxy laminate carries in bearing (confirm with the class allowable). A bolted root therefore needs a pad-up, larger fasteners and several rows. The notes add: titanium fasteners, wet installation, matched countersinks, allowance for clamp-up relaxation, and a tapered (scarfed) pad-up so the bolts share load evenly (2,500 lb each instead of 4,000 on the outer bolts and 1,000 on the inner in their 10,000 lb example).

*Bonded.* With good surface preparation the adhesive is not the weak link: the bond is limited by the interface between plies 1 and 2, so size it on interlaminar shear. Shear peaks at the ends of a lap (4,000 lb/in at the ends against 200 in the middle in the notes' example; 1,000 lb/in uniform when scarfed), so use a scarf or stepped lap. A perfectly uniform bond would need only N\_res/S₁₃ = 9,119/19,550 = 0.47 in of lap; with end peaks of about four times the average, as in the notes' example, that grows to about 1.9 in before any knockdown or adhesive allowable.

**Recommendation.** A bonded, stepped or scarfed sleeve at the root, sized on the ply 1–2 interlaminar shear and running well past the 2.4 in boundary layer. It drills no holes, so it creates no free edges where the residual σz tendency would matter. If the class requires bolts, pad up toward 40/50/10 with e/D = 4–5 and several tapered rows.

**Not modelled.** The notes also show that fiber waviness and small in-plane misalignment raise interlaminar strains sharply (concentrations of 1 to 2.3 for waves of about 13°, and about 3 at a free edge for 5° of misalignment). The software covers in-plane misalignment only through its effect on \[Q̄\] (`crago-cla qbar --errors`), so treat waviness as a manufacturing-quality item.

**In the software.** Interlaminar tab: Qx = 350 lbf/in and Interlaminar strength = 19.55 ksi give the τxz profile and its margin; the free-edge chart (Free edges along x) gives the σz tendency at every interface, with or without the cure residual. Design checks has the bolted-joint guidance (40/50/10, e/D = 4–5, failure mode → missing plies). Python: `Laminate.interlaminar_shear(Qx=…)` and `free_edge_indicator(…)`. The command line has no Qx input yet, and the shell FE computes Qx and Qy for every element but does not yet check interlaminar shear.

## Software walkthrough: the whole solution in Crago's CLA

One pass through the app reproduces every number in Steps 1–12 and 15; buckling (Step 13) is the one hand step. Each stage says what to enter, where to read the answer and what to export for the report. The command-line script and a MATLAB buckling script follow.

**A. Set up the laminate (Steps 1–4).**

1. Open the app: the browser page, the installed web app or the desktop app. Toolbar › Units › US.
2. Sidebar › Materials: AS4/3501-6 tape (AE project). Edit material should show E₁ = 18.7, E₂ = 1.90, G₁₂ = 0.85 Msi, ν₁₂ = 0.30 and t = 0.0052 in.
3. Sidebar › Stacking sequence: `[(0/±45/90)_2/(0/±45)_2/0_4]s`. Design checks tab: 36 plies, 44.4 / 44.4 / 11.1 %, balanced and symmetric. It also warns about the block of eight 0° plies at the mid-plane (more than four adjacent plies of one angle); see Step 15.
4. Properties tab: \[Q\], \[Q̄\], \[A\], \[B\] = 0, \[D\], Ex = 10.43, Ey = 5.27, Gxy = 2.65 Msi, and the CTEs. These feed every later step.

**B. The critical point at the root (Steps 7–10).**

5. Sidebar › Applied loads: Nx = 8655.7, Ny = 0, Nxy = 2868.1 lbf/in (from Step 6, or read off the tube tool in stage C). Sidebar › Environment: Cure = 350 °F and Service = 350 °F, so ΔT = 0.
6. Ply stresses tab: check against the Step 7 table (90° ply σ₂ = 7.445 ksi).
7. Criteria tab: R under all five criteria at once, the no-residual column of the Step 9 table.
8. Failure sequence tab: the events and last-ply failure of Step 10 (Hashin 3.10; switch the criterion to max strain for 2.07).
9. Sidebar › Environment: Service = 70 °F (ΔT = −280 °F). Repeat 6 to 8 for the residual columns: R = 0.336 Hashin, 0.137 max strain; last-ply 2.95 and 2.07.
10. Export › Results workbook (Excel) once at each temperature; Export › Print or save as PDF gives the drawing and every sheet for an appendix.

**C. The whole tube (Steps 5, 6, 9, 11 and 15).**

11. Tools › Thin-walled tube: OD = 8, L = 36, T = 275000, P = 65000, V = 8000, Station from root = 0, Stations around = 72. Read the critical station and R, then EA, EI, GJ, tip deflection, twist and stretch (Step 11).
12. Change the sidebar criterion to run all five, and Service between 350 and 70 °F for both residual states.
13. Station from root = 6, 12, 18, 24, 30 and 36 fills the R(x) table of Step 15.
14. Tools › Lightest layup: angles 0, 45, 90; 10 % rule on; required R = 1.0 (or 1.5). Back in the tube tool, Find lightest tube wall at each station.
15. Download tube .f06 for the record.

**D. Finite element check (Step 12).**

16. Tools › Shell model from PATRAN or NASTRAN › Sample model › Design-project tube, current laminate. Read the lowest-R elements (first ring, −45° ply, matrix tension) and Download .f06 and Download the .bdf. Open the .bdf in PATRAN to view or refine the mesh, and load it back with Model file.

**E. Hand steps.**

17. Buckling (Step 13): Export › MATLAB / Octave script with US units, then run the MATLAB script below.
18. Re-stacking (Step 15): type `[±45/90/0/±45/90/0/±45/0_2/±45/0_4]s`, confirm that the Criteria and Failure sequence results do not change, and run the buckling script again with the new D.

**Command-line script.** The same solution from a terminal (bash):

```bash
LAM="[(0/±45/90)_2/(0/±45)_2/0_4]s"
MAT="AS4/3501-6 tape (AE project)"
TUBE="--OD 8 --L 36 --T 275000 --P 65000 --V 8000 --units US"

crago-cla parse "$LAM"                                        # Step 2: plies and family
crago-cla qbar -m "$MAT" --angles 0,45,-45,90 --units US      # Steps 1 and 3: [Q], [Q-bar]
crago-cla analyze "$LAM" -m "$MAT" --units US                 # Step 4: ABD and moduli

for c in max_stress max_strain tsai_hill tsai_wu hashin; do   # Steps 5, 6, 9, 11
  crago-cla tube "$LAM" -m "$MAT" $TUBE -c $c
  crago-cla tube "$LAM" -m "$MAT" $TUBE -c $c --dT -280
done

# Steps 7, 8 and 10 at the top of the root, with HTML reports
crago-cla analyze "$LAM" -m "$MAT" --Nx 8655.7 --Nxy 2868.1 -c hashin --units US --html root.html
crago-cla analyze "$LAM" -m "$MAT" --Nx 8655.7 --Nxy 2868.1 -c hashin --dT -280 --units US --html root_residual.html

# Step 15: R along the length, then the thinnest wall at x = 12 in
for x in 0 6 12 18 24 30 36; do crago-cla tube "$LAM" -m "$MAT" $TUBE -c max_strain --x $x; done
crago-cla tube --lightest -m "$MAT" $TUBE --x 12 --rule10 -c max_strain

# Step 12: shell model and mesh study
for mesh in "36 24" "48 36" "72 48"; do
  set -- $mesh
  crago-cla fem tube_$1x$2.bdf --write-tube --n-circ $1 --n-len $2
  crago-cla fem tube_$1x$2.bdf -c hashin --units "lbf, in, psi" --f06 tube_$1x$2.f06
done
```

**MATLAB buckling script (Step 13).** Run the exported .m file first; it creates the struct `cls`.

```matlab
A = cls.A;  D = cls.D;  a = inv(A);          % US units: lbf/in and lbf*in
h = cls.h;  R = 4 - h/2;  L = 36;
Ncr = inf;                                   % orthotropic Donnell, axial compression
for m = 1:200
  al = m*pi/L;
  for n = 0:30
    be = n/R;
    Dw = D(1,1)*al^4 + 2*(D(1,2) + 2*D(3,3))*al^2*be^2 + D(2,2)*be^4;
    Am = a(2,2)*al^4 + (2*a(1,2) + a(3,3))*al^2*be^2 + a(1,1)*be^4;
    Ncr = min(Ncr, (Dw + al^4/R^2/Am)/al^2);
  end
end
teq = (D(1,1)*D(2,2)/(A(1,1)*A(2,2)))^0.25;  phi = sqrt(R/teq)/29.8;
gb  = 1 - 0.731*(1 - exp(-phi));             % SP-8007 bending knockdown
Tcr = 21.75*D(2,2)^(5/8)*(1/a(1,1))^(3/8)*R^(5/4)/sqrt(L);
Nscr = 0.67*Tcr/(2*pi*R^2);                  % torsion with knockdown 0.67
Nc = 8000*36/(pi*R^2) - 65000/(2*pi*R);      % bottom compression at the root
Ns = 275000/(2*pi*R^2) + 8000/(pi*R);        % side shear; torque only: 275000/(2*pi*R^2)
Rc = Nc/(gb*Ncr);  Rs = Ns/Nscr;
lambda = (-Rc + sqrt(Rc^2 + 4*Rs^2))/(2*Rs^2)  % 1.43 for the candidate order
```

## Results summary, what to hand in, and open decisions

**Recommended design.** 36 plies of AS4/3501-6 tape, h = 0.1872 in, full length with no ply drops, re-stacked as \[±45/90/0/±45/90/0/±45/0₂/±45/0₄\]s (same counts as the candidate: 44.4 / 44.4 / 11.1 %). The tube weighs 9.56 lb. A pad-up at the root fitting is still to be sized.

| Quantity | Value | Step |
| --- | --- | --- |
| Mid-surface radius, wall thickness | 3.9064 in, 0.1872 in (R/h = 20.9) | 5 |
| Ex, Ey, Gxy, νxy | 10.43, 5.27, 2.65 Msi, 0.413 | 4 |
| Root running loads | Nx = 8,656 (top) to −3,359 (bottom) lb/in; Nxy = 2,216 to 3,520 lb/in | 6 |
| First-ply failure, no residual | Hashin 1.215, max strain 1.022: 90° plies, matrix tension, top of root | 9 |
| First-ply failure, with residual | Hashin 0.336, max strain 0.137 | 9 |
| Last-ply failure, with residual | Hashin 2.95, max strain 2.07: 0° fiber tension | 10 |
| Tip deflection, twist, stretch | 0.387 in (12 % shear), 3.05°, 0.049 in | 11 |
| FE check | Displacements within 0.8 %; R 2.5 % below beam theory away from the root; rigid-clamp peak R = 0.95 at the root | 12 |
| Buckling load factor | Candidate order 1.43 (side shear) / 1.72 (torque only); re-stacked 1.51 / 1.81 | 13, 15 |
| Margins at ultimate (FS 1.5), re-stacked | Last-ply max strain +0.38; buckling +0.01 / +0.21 | 14, 15 |
| Interlaminar shear at the clamp | Peak 2.86 ksi, R ≈ 6.8 (re-stacked 3.06 ksi, R ≈ 6.4) | 16 |
| Root joint line load | 9,119 lb/in at the top: pad-up for bolts, or a scarfed or stepped bonded sleeve | 16 |

The re-stacked order leaves every beam-theory strength result unchanged, since \[A\] does not depend on order. On the shell model it moves the root and mid-span R by about 1 % (72 × 48 root peak 0.942, now in the −45° ply 2) and the tip displacements by less than 0.1 %.

**What to hand in** (a suggested order for the report):

1. Problem, assumptions (given loads are limit loads, FS = 1.5, ΔT = −280 °F, material data) and the design criterion you adopt.
2. Laminate definition and properties: Steps 1–4 tables.
3. Load analysis: Step 6 table and the R-around-the-root chart.
4. Stress and failure analysis at the critical point with the hand checks: Steps 7–10.
5. Stiffness and deflection: Step 11.
6. Verification: the FE mesh study and the explanation of the differences, Step 12.
7. Buckling: Step 13.
8. Margins and the residual-stress discussion: Step 14.
9. Final layup and sizing rationale: Step 15.
10. Appendix: the Results workbook, the PDF print, the tube and FE .f06 files, and the command-line script.

**Open decisions.**

1. The class's design criterion: which failure basis at limit and at ultimate, and the factor of safety. This alone decides between 36 plies and 45 or more (Step 14).
2. Residual stress: counted at first-ply failure or not. The recommendation is not, with the microcracking prediction reported (Step 14).
3. Buckling: the class method, and whether the transverse shear counts toward torsional buckling. With the conservative reading only the re-stacked order (or 40 plies) clears 1.5.
4. A limit on adjacent same-angle plies. The app warns above four. The re-stacked order keeps the candidate's eight-ply 0° core; with a four-ply limit the best order found gives λ = 1.46 (Step 15). Re-stacking also raises interlaminar shear by 11 % and the free-edge σz tendency at holes (Step 16).
5. The root attachment: Step 16 recommends a scarfed or stepped bonded sleeve, or else a padded bolted joint (toward 40/50/10, e/D = 4–5, several rows). The class may prescribe one, and its bearing or adhesive allowables would size it.
6. Any deflection or twist limit (Step 11).
