function cl = root_clamp(pm, mats, geom, loads)
%ROOT_CLAMP  Rigid-clamp edge check (clamp_edge) for every distinct wall at the root; the lowest R.
cl = struct('R', Inf);
keys = {};
for t = 0:5:355
    m = plymap_mask(pm, 0, t); k = char('0' + m);
    if any(strcmp(k, keys)), continue; end
    keys{end+1} = k; %#ok<AGROW>
    c = clamp_edge(plymap_local(pm, m), mats, geom, loads);
    if c.R < cl.R, cl = c; cl.plies = sum(m); end
end
end
