function R = strength_ratio(crit, s0, s1, e0, e1, m)
%STRENGTH_RATIO  Load factor R on the mechanical load at first failure of one ply point.
%   Stresses are s(R) = s0 + R*s1, where s0 (3x1) is the residual thermal stress, which does not
%   scale with the load, and s1 (3xn) the stress per unit load (one column per load case); e0, e1
%   are the matching mechanical strains.  R is the smallest R >= 0 with FI(s0 + R*s1) = 1
%   (R = 0 if the residual alone fails the ply, Inf if no failure).  Every criterion is convex
%   along the load ray, so FI - 1 changes sign once: the root is bracketed on a coarse
%   logarithmic grid and then bisected to machine precision.
n = size(s1, 2);
R = inf(1, n);
if failure_index(crit, s0, e0, m) >= 1, R(:) = 0; return; end
ratio = max(abs(s1) ./ [min(m.Xt,m.Xc); min(m.Yt,m.Yc); m.S], [], 1);
act = find(ratio > 0);
if isempty(act), return; end
lam0 = 1 ./ ratio(act);
g = logspace(-5, 4, 48);
fi = @(r) failure_index(crit, s0 + s1(:,act) .* r, e0 + e1(:,act) .* r, m);
hi = nan(size(lam0)); lo = zeros(size(lam0));
for q = 1:numel(g)                                     % first grid point past failure
    r = lam0 * g(q);
    hit = isnan(hi) & (fi(r) >= 1);
    hi(hit) = r(hit);
    lo(isnan(hi)) = r(isnan(hi));
    if ~any(isnan(hi)), break; end
end
has = ~isnan(hi);
for it = 1:60                                          % bisection
    mid = 0.5 * (lo + hi);
    h = fi(mid) >= 1;
    hi(has & h) = mid(has & h);
    lo(has & ~h) = mid(has & ~h);
end
Ra = inf(size(lam0)); Ra(has) = hi(has);
R(act) = Ra;
end
