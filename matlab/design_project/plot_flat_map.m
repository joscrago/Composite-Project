function fig = plot_flat_map(pm, res, ttl, Rcap)
%PLOT_FLAT_MAP  Load factor R over the flattened tube (x along the length, theta around), with the
%   outlines of every ply that does not cover the whole tube and the lowest point marked.
if nargin < 3, ttl = ''; end
if nargin < 4, Rcap = 3; end
fig = figure('Color', 'w', 'Position', [100 100 900 420]);
[X, TH] = meshgrid(res.xs, [res.theta, 360]);
Rp = min([res.R, res.R(:,1)]', Rcap);
pcolor(X, TH, Rp); shading interp; hold on;
colormap(flipud(hot(64)) * 0.9 + 0.1); cb = colorbar; ylabel(cb, sprintf('load factor R (capped at %g)', Rcap));
caxis([1, Rcap]);
contour(X, TH, min([res.R, res.R(:,1)]', 99), [1.5 1.5], 'k--', 'LineWidth', 1.2);
draw_outlines(pm);
plot(res.crit.x, res.crit.theta, 'kp', 'MarkerSize', 14, 'MarkerFaceColor', 'c');
xlabel('x from the root (in)'); ylabel('\theta from the top (deg)');
set(gca, 'YTick', 0:45:360, 'XLim', [0 pm.geom.L], 'YLim', [0 360], 'Layer', 'top', 'Box', 'on');
title(sprintf('%s   R_{min} = %.3f at x = %.2f in, \\theta = %g deg (%s, %d plies)', ttl, res.crit.R, ...
      res.crit.x, res.crit.theta, res.crit.mode, res.crit.nplies));
end

function draw_outlines(pm)
L = pm.geom.L;
for k = 1:pm.n/2                                  % outer-half pieces (the inner half mirrors them)
    e = pm.ext(k,:);
    full = e(4) - e(3) >= 360 - 1e-9;
    if e(1) <= 0 && e(2) >= L && full, continue; end
    x0 = max(e(1), 0); x1 = min(e(2), L);
    c = ply_colors(pm.angles(k), pm.matid(k));
    if full, segs = [0 360];
    elseif mod(e(3),360) < mod(e(4),360) || mod(e(4),360) == 0, segs = [mod(e(3),360), mod(e(3),360) + mod(e(4)-e(3),360)];
    else, segs = [mod(e(3),360) 360; 0 mod(e(4),360)];
    end
    for s = 1:size(segs, 1)
        plot([x0 x1 x1 x0 x0], segs(s,[1 1 2 2 1]), '-', 'Color', c, 'LineWidth', 1.5);
    end
end
end
