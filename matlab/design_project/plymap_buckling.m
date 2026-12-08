function out = plymap_buckling(pm, loads, n, nx)
%PLYMAP_BUCKLING  Buckling load factor of a tailored tube, read two ways at every station:
%   weakest: the local wall with the least hoop bending stiffness D22, as a uniform tube over the full
%            length (a lower bound for a partial drop);
%   smeared: [A], [D] and h averaged around the circumference (equivalent orthotropic tube), the
%            usual estimate for a tailored wall.
if nargin < 3, n = 72; end
if nargin < 4, nx = 13; end
xs = plymap_stations(pm, nx);
out.xs = xs; out.weakest = zeros(size(xs)); out.smeared = zeros(size(xs));
out.weakest_bottom = zeros(size(xs)); out.smeared_bottom = zeros(size(xs)); out.weakest_plies = zeros(size(xs));
for i = 1:numel(xs)
    best = []; A = zeros(3); D = zeros(3); h = 0;
    for j = 0:n-1
        lam = plymap_local(pm, plymap_mask(pm, xs(i), j * 360 / n));
        if isempty(best) || lam.D(2,2) < best.D(2,2) || (lam.D(2,2) == best.D(2,2) && lam.h < best.h)
            best = lam;
        end
        A = A + lam.A / n; D = D + lam.D / n; h = h + lam.h / n;
    end
    b = buckling_from_stiffness(best.A, best.D, best.h, pm.geom, loads, xs(i));
    bs = buckling_from_stiffness(A, D, h, pm.geom, loads, xs(i));
    out.weakest(i) = b.lambda; out.weakest_bottom(i) = b.lambda_bottom; out.weakest_plies(i) = best.n;
    out.smeared(i) = bs.lambda; out.smeared_bottom(i) = bs.lambda_bottom;
end
[out.lambda_weakest, i] = min(out.weakest); out.x_weakest = xs(i);
[out.lambda_smeared, i] = min(out.smeared); out.x_smeared = xs(i);
end
