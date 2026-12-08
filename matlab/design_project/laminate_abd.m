function lam = laminate_abd(angles, matid, mats)
%LAMINATE_ABD  Classical lamination theory for a stack of plies (ply 1 = outer surface, z = -h/2).
%   angles(k) in degrees, matid(k) indexes mats.  Returns A, B, D, the ply z coordinates, and the
%   free thermal resultants NT, MT for a unit temperature change (multiply by dT).
n = numel(angles);
tk = arrayfun(@(i) mats(i).t, matid(:)');
h = sum(tk);
z = [-h/2, -h/2 + cumsum(tk)];
A = zeros(3); B = zeros(3); D = zeros(3); NT = zeros(3,1); MT = zeros(3,1);
Qb = zeros(3,3,n); ax = zeros(3,n);
for k = 1:n
    m = mats(matid(k));
    Qb(:,:,k) = T_sigma(angles(k)) \ (lamina_Q(m) * T_eps(angles(k)));
    ax(:,k) = T_eps(angles(k)) \ [m.a1; m.a2; 0];          % CTE in x-y axes (engineering shear)
    z0 = z(k); z1 = z(k+1);
    A = A + Qb(:,:,k) * (z1 - z0);
    B = B + Qb(:,:,k) * (z1^2 - z0^2) / 2;
    D = D + Qb(:,:,k) * (z1^3 - z0^3) / 3;
    NT = NT + Qb(:,:,k) * ax(:,k) * (z1 - z0);
    MT = MT + Qb(:,:,k) * ax(:,k) * (z1^2 - z0^2) / 2;
end
B(abs(B) < 1e-12 * max(abs(A(:))) * h) = 0;           % round-off: symmetric stacks give B = 0
lam.angles = angles(:)'; lam.matid = matid(:)'; lam.n = n; lam.h = h; lam.z = z;
lam.A = A; lam.B = B; lam.D = D; lam.ABD = [A, B; B, D]; lam.abd = inv(lam.ABD);
lam.Qb = Qb; lam.ax = ax; lam.NT = NT; lam.MT = MT;
end
