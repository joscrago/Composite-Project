function [s12, e12] = ply_stresses(lam, N, M, dT)
%PLY_STRESSES  Ply stresses and mechanical strains in material axes at the top, middle and bottom
%   of every ply.  s12(:, p, k): p = 1 top, 2 middle, 3 bottom of ply k.  N, M are 3x1 resultants
%   (lb/in, in-lb/in) and dT the temperature change; the free thermal strain is removed so e12 is
%   the mechanical strain (used by the maximum strain criterion).
sol = lam.abd * ([N(:); M(:)] + dT * [lam.NT; lam.MT]);
e0 = sol(1:3); kap = sol(4:6);
s12 = zeros(3,3,lam.n); e12 = zeros(3,3,lam.n);
for k = 1:lam.n
    zs = [lam.z(k), 0.5*(lam.z(k) + lam.z(k+1)), lam.z(k+1)];
    for p = 1:3
        mech = e0 + zs(p) * kap - lam.ax(:,k) * dT;
        sxy = lam.Qb(:,:,k) * mech;
        s12(:,p,k) = T_sigma(lam.angles(k)) * sxy;
        e12(:,p,k) = T_eps(lam.angles(k)) * mech;
    end
end
end
