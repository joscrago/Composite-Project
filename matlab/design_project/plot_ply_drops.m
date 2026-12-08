function fig = plot_ply_drops(pm, ttl, cuts)
%PLOT_PLY_DROPS  Ply drop layup diagram:
%   top    - region map (critical border sketch): plies in the local wall over the flattened tube;
%   bottom - through-the-thickness view of the outer half of the stack along the length at the
%            circumferential cuts given (deg), each ply drawn where it is present (ply 1 = outer).
if nargin < 2, ttl = ''; end
if nargin < 3, cuts = [0 90]; end
L = pm.geom.L; nh = pm.nlayers / 2;
fig = figure('Color', 'w', 'Position', [100 100 1000 300 + 230 * numel(cuts)]);
% --- region map
subplot(1 + numel(cuts), 1, 1);
xs = linspace(0, L, 289); xs(end) = L; th = 0:2.5:360;
NP = zeros(numel(th), numel(xs));
for i = 1:numel(xs), for j = 1:numel(th), NP(j,i) = sum(plymap_mask(pm, xs(i), th(j))); end, end
lv = unique(NP(:))';
imagesc(xs, th, NP); set(gca, 'YDir', 'normal'); hold on;
if numel(lv) > 1, colormap(gca, flipud(gray(numel(lv) + 2))); caxis([min(lv) - 0.5, max(lv) + 0.5]); end
cb = colorbar; ylabel(cb, 'plies'); set(cb, 'YTick', lv);
contour(xs, th, NP, lv(1:end-1) + 0.5, 'k-', 'LineWidth', 1.4);
stats = regionprops_lite(NP);
for r = 1:numel(stats)
    text(xs(stats(r).ix), th(stats(r).iy), sprintf('%d', stats(r).n), 'HorizontalAlignment', 'center', ...
         'FontWeight', 'bold', 'Color', [0.8 0 0], 'FontSize', 11);
end
set(gca, 'YTick', 0:90:360, 'Box', 'on'); ylabel('\theta (deg)');
title(sprintf('%s: plies in the local wall (critical border sketch)', ttl));
% --- thickness views
for c = 1:numel(cuts)
    subplot(1 + numel(cuts), 1, 1 + c); hold on;
    pres = cell2mat(arrayfun(@(x) plymap_mask(pm, x, cuts(c)), xs', 'UniformOutput', false));
    for k = 1:nh                                        % layer k: any of its pieces present
        q1 = find(pm.layer == k, 1);
        [col, ~] = ply_colors(pm.angles(q1), pm.matid(q1));
        on = any(pres(:, pm.layer == k), 2)';
        d = diff([0, on, 0]); s0 = find(d == 1); s1 = find(d == -1) - 1;
        for q = 1:numel(s0)
            xa = xs(s0(q)); xb = xs(min(s1(q) + (s1(q) < numel(xs)), numel(xs)));
            rectangle('Position', [xa, k - 0.42, xb - xa, 0.84], 'FaceColor', col, 'EdgeColor', 'none');
        end
    end
    set(gca, 'YDir', 'reverse', 'YLim', [0.4, nh + 0.6], 'XLim', [0 L], 'YTick', 1:nh, 'Box', 'on', 'FontSize', 8);
    ylabel('layer (1 = outer)');
    title(sprintf('outer half of the stack along the length at \\theta = %g deg (inner half mirrors it)', cuts(c)));
    if c == numel(cuts), xlabel('x from the root (in)'); end
end
% legend swatches
axes('Position', [0.80 0.005 0.18 0.04], 'Visible', 'off'); hold on;
types = [0 1; 0 2; 45 2]; 
for q = 1:3
    [col, lab] = ply_colors(types(q,1), types(q,2));
    rectangle('Position', [(q-1) * 1.1, 0, 0.25, 1], 'FaceColor', col, 'EdgeColor', 'none');
    text((q-1) * 1.1 + 0.3, 0.5, lab, 'FontSize', 8);
end
xlim([0 3.3]); ylim([0 1]);
end

function st = regionprops_lite(NP)
% one label position per connected region of equal ply count (4-connected flood fill)
[ny, nx] = size(NP); seen = false(ny, nx); st = struct('n', {}, 'ix', {}, 'iy', {});
for j0 = 1:ny
    for i0 = 1:nx
        if seen(j0, i0), continue; end
        v = NP(j0, i0); stack = [j0, i0]; seen(j0, i0) = true; pts = zeros(0, 2);
        while ~isempty(stack)
            p = stack(end, :); stack(end, :) = []; pts(end+1, :) = p; %#ok<AGROW>
            nb = [p(1)+1 p(2); p(1)-1 p(2); p(1) p(2)+1; p(1) p(2)-1];
            for q = 1:4
                a = nb(q,1); b = nb(q,2);
                if a >= 1 && a <= ny && b >= 1 && b <= nx && ~seen(a,b) && NP(a,b) == v
                    seen(a,b) = true; stack(end+1, :) = [a b]; %#ok<AGROW>
                end
            end
        end
        if size(pts, 1) < 40, continue; end
        c = round(mean(pts, 1));
        [~, w] = min(sum((pts - c).^2, 2));          % a point of the region nearest its centroid
        st(end+1) = struct('n', v, 'ix', pts(w, 2), 'iy', pts(w, 1)); %#ok<AGROW>
    end
end
end
