function [FI, idx, names] = failure_index(crit, s, e, m)
%FAILURE_INDEX  Ply failure index (>= 1 means failure) for each column of s (stress, 1-2 axes) and
%   e (mechanical strain, engineering shear).  idx(i,:) holds the index of mode names{i}.
%   crit: 'max_stress' | 'max_strain' | 'tsai_hill' | 'tsai_wu' | 'hashin'
%   Woven fabric (m.fabric) uses the fabric Hashin form (Matzenmiller-Lubliner-Taylor 1995):
%   warp and fill each get tension (s/X)^2 + (t/S)^2 and compression (s/X)^2.
%   Modes: FT fiber tension, FC fiber compression, MT matrix tension, MC matrix compression,
%   S shear (for fabric FT/FC = warp, MT/MC = fill).
s = clean(s); e = clean(e);
s1 = s(1,:); s2 = s(2,:); t = s(3,:);
switch crit
    case 'max_stress'
        names = {'FT','FC','MT','MC','S'};
        idx = [ (s1 > 0) .* s1 / m.Xt;  (s1 < 0) .* -s1 / m.Xc;
                (s2 > 0) .* s2 / m.Yt;  (s2 < 0) .* -s2 / m.Yc;  abs(t) / m.S ];
    case 'max_strain'
        names = {'FT','FC','MT','MC','S'};
        e1 = e(1,:); e2 = e(2,:); g = e(3,:);
        idx = [ (e1 > 0) .* e1 / m.e1t;  (e1 < 0) .* -e1 / m.e1c;
                (e2 > 0) .* e2 / m.e2t;  (e2 < 0) .* -e2 / m.e2c;  abs(g) / m.g12u ];
    case 'tsai_hill'
        names = {'ALL'};
        X = m.Xt * (s1 >= 0) + m.Xc * (s1 < 0);
        Y = m.Yt * (s2 >= 0) + m.Yc * (s2 < 0);
        idx = (s1 ./ X).^2 - s1 .* s2 ./ X.^2 + (s2 ./ Y).^2 + (t / m.S).^2;
    case 'tsai_wu'
        names = {'ALL'};
        F1 = 1/m.Xt - 1/m.Xc;  F2 = 1/m.Yt - 1/m.Yc;
        F11 = 1/(m.Xt*m.Xc);   F22 = 1/(m.Yt*m.Yc);  F66 = 1/m.S^2;
        F12 = -0.5 * sqrt(F11 * F22);                 % normalized interaction f12* = -0.5
        idx = F1*s1 + F2*s2 + F11*s1.^2 + F22*s2.^2 + F66*t.^2 + 2*F12*s1.*s2;
    case 'hashin'
        names = {'FT','FC','MT','MC'};
        sh = (t / m.S).^2;
        if m.fabric
            idx = [ (s1 >= 0) .* ((s1/m.Xt).^2 + sh);  (s1 < 0) .* (s1/m.Xc).^2;
                    (s2 >= 0) .* ((s2/m.Yt).^2 + sh);  (s2 < 0) .* (s2/m.Yc).^2 ];
        else                                          % Hashin (1980), Hashin-Rotem fiber tension
            mc = (s2/(2*m.ST)).^2 + ((m.Yc/(2*m.ST))^2 - 1) * s2/m.Yc + sh;
            idx = [ (s1 >= 0) .* (s1/m.Xt).^2;  (s1 < 0) .* (s1/m.Xc).^2;
                    (s2 >= 0) .* ((s2/m.Yt).^2 + sh);  (s2 < 0) .* mc ];
        end
    otherwise
        error('unknown criterion %s', crit);
end
FI = max(idx, [], 1);
end

function v = clean(v)
% round-off (e.g. s2 = -1e-15 under pure shear) must not decide tension vs compression
tol = 1e-9 * max(abs(v), [], 1);
v(abs(v) < tol) = 0;
end
