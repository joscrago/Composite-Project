function s = plymap_stiffness(pm, loads, n)
%PLYMAP_STIFFNESS  Tip deflection, tip twist and stretch, integrating the piecewise-constant sections
%   between ply boundaries: w = int kappa (L - x) dx + V int dx / GAs, phi = int T / GJ dx,
%   GJ = 4 Am^2 / int a66 ds, 1/GAs = int (q/V)^2 a66 ds.
if nargin < 3, n = 72; end
L = pm.geom.L; bp = plymap_breakpoints(pm); d = 2 * pi / n;
wb = 0; ws = 0; ph = 0; ext = 0;
for i = 1:numel(bp) - 1
    x0 = bp(i); x1 = bp(i+1);
    if x1 <= x0, continue; end
    sec = tube_section(pm, 0.5 * (x0 + x1), n);
    S = inv(sec.K);
    GJ = 4 * sec.Am^2 / sum(sec.a66 .* sec.R * d);
    iGAs = sum(sec.q_unit.^2 .* sec.a66 .* sec.R * d);
    u0 = L - x1; u1 = L - x0;
    wb = wb + S(2,1) * loads.P * (u1^2 - u0^2) / 2 + S(2,2) * loads.V * (u1^3 - u0^3) / 3;
    ws = ws + loads.V * iGAs * (x1 - x0);
    ph = ph + loads.T / GJ * (x1 - x0);
    ext = ext + S(1,1) * loads.P * (x1 - x0) + S(1,2) * loads.V * (u1^2 - u0^2) / 2;
    if x0 == 0, s.EI_root = 1 / S(2,2); s.GJ_root = GJ; end
end
s.tip_deflection = wb + ws; s.tip_deflection_bending = wb; s.tip_twist_deg = ph * 180 / pi; s.stretch = ext;
end
