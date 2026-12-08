function [c, label] = ply_colors(angle, matid)
%PLY_COLORS  Drawing color and label of a ply type.
if matid == 1
    c = [0.13 0.36 0.62]; label = sprintf('%g tape', angle);
elseif abs(angle) == 45
    c = [0.85 0.45 0.10]; label = sprintf('%g cloth', angle);
else
    c = [0.55 0.55 0.55]; label = sprintf('%g cloth', angle);
end
end
