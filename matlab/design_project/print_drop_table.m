function print_drop_table(pm)
%PRINT_DROP_TABLE  Drop table: every ply piece of the outer half that does not cover the whole tube
%   (the mirror layer of the inner half has the same extent).
L = pm.geom.L; e = pm.ext; rows = 0;
for k = 1:pm.n / 2
    full = e(k,4) - e(k,3) >= 360 - 1e-9;
    if e(k,1) <= 0 && e(k,2) >= L && full, continue; end
    if rows == 0
        fprintf('  Drop table (outer half; mirror layer = %d + 1 - layer):\n', pm.nlayers);
        fprintf('    %5s %6s %6s %8s %8s %8s %8s\n', 'layer', 'angle', 'mat', 'x0 in', 'x1 in', 'th0', 'th1');
    end
    rows = rows + 1;
    mt = {'tape', 'cloth'};
    fprintf('    %5d %6g %6s %8.2f %8.2f %8g %8g\n', pm.layer(k), pm.angles(k), mt{pm.matid(k)}, e(k,1), ...
            min(e(k,2), L), mod(e(k,3), 360), ifelse(full, 360, mod(e(k,4), 360)));
end
if rows == 0, fprintf('  No drops: every ply covers the whole tube.\n'); end
end

function v = ifelse(c, a, b)
if c, v = a; else, v = b; end
end
