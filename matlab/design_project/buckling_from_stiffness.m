function b = buckling_from_stiffness(A, D, h, geom, loads, x)
%BUCKLING_FROM_STIFFNESS  Tube buckling load factor at station x (orthotropic hand method).
%   axial (Donnell):  Ncr = min over m, n of [Dw + alpha^4 / (R^2 Am)] / alpha^2,
%                     alpha = m pi / L, beta = n / R,
%                     Dw = D11 alpha^4 + 2 (D12 + 2 D66) alpha^2 beta^2 + D22 beta^4,
%                     Am = a22 alpha^4 + (2 a12 + a66) alpha^2 beta^2 + a11 beta^4  (a = inv(A))
%   knockdowns (NASA SP-8007): phi = sqrt(R / t_eq) / 29.8, t_eq = (D11 D22 / (A11 A22))^(1/4),
%                     gamma_axial = 1 - 0.901 (1 - exp(-phi)), gamma_bending = 1 - 0.731 (1 - exp(-phi))
%   torsion (SP-8007, moderate length): Tcr = 21.75 D22^(5/8) (1/a11)^(3/8) R^(5/4) / L^(1/2),
%                     gamma_torsion = 0.67
%   interaction: Rc + Rs^2 = 1; the load factor lambda solves lambda Rc + (lambda Rs)^2 = 1.
%   Two shear readings: the largest shear (side: torsion + tip-load shear flow) and the shear at the
%   point of largest compression (torsion only).
R = geom.OD / 2 - h / 2; L = geom.L;
a = inv(A);
[m, nn] = ndgrid(1:400, 0:80);
al = m * pi / L; be = nn / R;
Dw = D(1,1) * al.^4 + 2 * (D(1,2) + 2 * D(3,3)) * al.^2 .* be.^2 + D(2,2) * be.^4;
Amn = a(2,2) * al.^4 + (2 * a(1,2) + a(3,3)) * al.^2 .* be.^2 + a(1,1) * be.^4;
Nm = (Dw + al.^4 ./ (R^2 * Amn)) ./ al.^2;
[Ncr, q] = min(Nm(:));
t_eq = (D(1,1) * D(2,2) / (A(1,1) * A(2,2)))^0.25;
phi = sqrt(R / t_eq) / 29.8;
ga = 1 - 0.901 * (1 - exp(-phi)); gb = 1 - 0.731 * (1 - exp(-phi)); gt = 0.67;
Tcr = 21.75 * D(2,2)^0.625 * (1 / a(1,1))^0.375 * R^1.25 / L^0.5;
Nxy_cr = gt * Tcr / (2 * pi * R^2);
M = abs(loads.V * (L - x));
Na = loads.P / (2 * pi * R); Nb = M / (pi * R^2);
if loads.P >= 0
    Rc = max(Nb - Na, 0) / (gb * Ncr);
else
    Rc = -Na / (ga * Ncr) + Nb / (gb * Ncr);
end
Ns_side = abs(loads.T) / (2 * pi * R^2) + abs(loads.V) / (pi * R);
Ns_bot = abs(loads.T) / (2 * pi * R^2);
b = struct('Ncr', Ncr, 'm', m(q), 'n', nn(q), 'phi', phi, 'gamma_axial', ga, 'gamma_bending', gb, ...
           'Tcr', Tcr, 'Nxy_cr', Nxy_cr, 'Rc', Rc, 'Rs_side', Ns_side / Nxy_cr, 'Rs_bottom', Ns_bot / Nxy_cr);
b.lambda = interaction(Rc, b.Rs_side);
b.lambda_bottom = interaction(Rc, b.Rs_bottom);
end

function lam = interaction(Rc, Rs)
if Rs <= 0
    if Rc > 0, lam = 1 / Rc; else, lam = Inf; end
else
    lam = (-Rc + sqrt(Rc^2 + 4 * Rs^2)) / (2 * Rs^2);
end
end
