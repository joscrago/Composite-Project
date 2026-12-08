function xs = plymap_breakpoints(pm)
%PLYMAP_BREAKPOINTS  x positions where a ply starts or ends, with 0 and L.
L = pm.geom.L;
xs = unique([0; L; min(max(pm.ext(:,1), 0), L); min(max(pm.ext(:,2), 0), L)])';
end
