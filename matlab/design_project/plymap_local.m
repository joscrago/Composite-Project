function lam = plymap_local(pm, mask)
%PLYMAP_LOCAL  Laminate made of the plies in mask (cached).
key = char('0' + mask);
if isKey(pm.cache, key)
    lam = pm.cache(key);
else
    if ~any(mask), error('the wall has no plies here'); end
    lam = laminate_abd(pm.angles(mask), pm.matid(mask), pm.mats);
    lam.plies = find(mask);                  % numbers in the full stack
    pm.cache(key) = lam;
end
end
