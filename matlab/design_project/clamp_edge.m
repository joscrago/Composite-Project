function c = clamp_edge(lam, mats, geom, loads, n)
%CLAMP_EDGE  Boundary layer at a rigid root clamp for a uniform wall.
%   Far from the root the wall changes radius by w = eps_y R; the clamp holds w = w' = 0, which bends
%   the wall over a length pi/beta, beta^4 = 1 / (4 R^2 D11 a22).  Edge shear Qx0 = 4 beta^3 D11 |w|
%   drives the interlaminar shear tau_xz (equilibrium through the thickness), checked against S12.
if nargin < 5, n = 72; end
h = lam.h; R = geom.OD / 2 - h / 2; a = inv(lam.A); D11 = lam.D(1,1);
th = (0:n-1) * 360 / n;
Nx = loads.P / (2*pi*R) + loads.V * geom.L * cosd(th) / (pi * R^2);
Nxy = loads.T / (2*pi*R^2) + loads.V * sind(th) / (pi * R);
ey = a(2,1) * Nx + a(2,3) * Nxy;
[~, k] = max(abs(ey));
w = ey(k) * R;
beta = (1 / (4 * R^2 * D11 * a(2,2)))^0.25;
Qx0 = 4 * beta^3 * D11 * abs(w);
% tau_xz(z) for Qx = 1:  -sum over plies above of [XB (z - z0) + XD (z^2 - z0^2)/2],
% XB = Qbar(1,:) b(:,1), XD = Qbar(1,:) d(:,1), with b, d blocks of inv(ABD)
b = lam.abd(1:3, 4:6); d = lam.abd(4:6, 4:6);
per = 16; acc = 0; Rmin = Inf; ply = 1; tmax = 0;
for kk = 1:lam.n
    XB = lam.Qb(1,:,kk) * b(:,1); XD = lam.Qb(1,:,kk) * d(:,1);
    z0 = lam.z(kk); seg = 0;
    if kk == 1, seg = 0; end
    for s = 1:per
        zz = z0 + (lam.z(kk+1) - z0) * s / per;
        v = acc + XB * (zz - z0) + 0.5 * XD * (zz^2 - z0^2);
        seg = max(seg, abs(v));
    end
    if kk > 1, seg = max(seg, abs(acc)); end
    acc = v; tmax = max(tmax, seg);
    S = mats(lam.matid(kk)).S;
    if seg > 0 && S / (seg * Qx0) < Rmin * (1 - 1e-9)
        Rmin = S / (seg * Qx0); ply = kk;
    end
end
if abs(w) < 1e-12 * R, Rmin = Inf; end            % no hoop strain (e.g. pure torsion of a balanced wall)
c = struct('beta', beta, 'decay_length', pi / beta, 'theta', th(k), 'w', w, 'Qx0', Qx0, ...
           'tau_max', tmax * Qx0, 'R', Rmin, 'ply', ply);
end
