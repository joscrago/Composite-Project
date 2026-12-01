"""Layup design searches.

stacking_order_search  Reorder a laminate's plies (keeping it symmetric) to maximize or
                       minimize one bending-stiffness term, e.g. "which order of two each
                       of 0, ±45, 90, ±22.5 gives the largest D66?"
lightest_layup         Find the fewest plies of a material that carry a load case:
                       symmetric (even or odd), optionally balanced, built from the chosen
                       angles, with first-ply failure R >= a required factor.

Both enumerate exhaustively (no heuristics), so the answer is the true optimum within the
stated rules. Search sizes are capped; the functions raise ValueError when a request is
too large instead of running for minutes.
"""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field

import numpy as np

from .analysis import LoadCase, Settings, first_ply_failure
from .failure import strength_ratio
from .clt import Laminate, Ply
from .layup import compact_notation, laminate_family

D_TERMS = {"D11": (0, 0), "D22": (1, 1), "D12": (0, 1), "D66": (2, 2), "D16": (0, 2), "D26": (1, 2)}
ORDER_TERMS = tuple(D_TERMS) + ("bend_twist",)     # bend_twist = |D16| + |D26|


def _term_value(D: np.ndarray, term: str) -> float:
    if term == "bend_twist":
        return abs(D[0, 2]) + abs(D[1, 2])
    i, j = D_TERMS[term]
    return float(D[i, j])


def _multiset_permutations(keys: list):
    """Unique orderings of a list with repeated items (lexicographic over first-seen order)."""
    counts = Counter(keys)
    uniq = list(dict.fromkeys(keys))
    n = len(keys)
    out = [None] * n

    def rec(pos):
        if pos == n:
            yield tuple(out)
            return
        for u in uniq:
            if counts[u]:
                counts[u] -= 1
                out[pos] = u
                yield from rec(pos + 1)
                counts[u] += 1
    yield from rec(0)


def _n_permutations(keys: list) -> int:
    from math import factorial
    n = factorial(len(keys))
    for c in Counter(keys).values():
        n //= factorial(c)
    return n


def _is_symmetric(plies: list[Ply]) -> bool:
    n = len(plies)
    return all(plies[k].angle == plies[n - 1 - k].angle and plies[k].material is plies[n - 1 - k].material
               and plies[k].thickness == plies[n - 1 - k].thickness for k in range(n // 2))


@dataclass
class OrderCandidate:
    value: float
    plies: list            # [(angle, tag)]
    notation: str


@dataclass
class OrderSearch:
    term: str
    maximize: bool
    symmetric: bool
    n_orders: int
    best: list = field(default_factory=list)       # OrderCandidate, best first
    worst: OrderCandidate | None = None
    n_ties: int = 1                                  # orders sharing the best value
    current: float = 0.0


def stacking_order_search(lam: Laminate, term: str = "D66", maximize: bool = True,
                          keep_symmetric: bool = True, top: int = 5, limit: int = 400_000) -> OrderSearch:
    """Try every distinct ordering of the laminate's plies and rank them by one D term.

    When keep_symmetric and the laminate is symmetric, only the half-stack is reordered (the
    other half mirrors it and an odd mid-plane ply stays in the middle).
    """
    if term not in ORDER_TERMS:
        raise ValueError(f"term must be one of {', '.join(ORDER_TERMS)}")
    plies = list(lam.plies)
    n = len(plies)
    sym = keep_symmetric and _is_symmetric(plies)
    movable = plies[: n // 2] if sym else plies
    mid = [plies[n // 2]] if sym and n % 2 else []
    key_of = {}
    for p in movable:
        key_of.setdefault((p.angle, p.tag, id(p.material), p.thickness), p)
    keys = [(p.angle, p.tag, id(p.material), p.thickness) for p in movable]
    total = _n_permutations(keys)
    if total > limit:
        raise ValueError(f"{total:,} distinct orders is too many to search (limit {limit:,}). "
                         "Search a smaller laminate or fix some plies in place.")
    Qb = {k: v.Qbar for k, v in key_of.items()}
    Qmid = [p.Qbar for p in mid]
    tmid = [p.thickness for p in mid]
    sign = 1.0 if maximize else -1.0
    results = []
    for order in _multiset_permutations(keys):
        seq_Q = [Qb[k] for k in order]
        seq_t = [k[3] for k in order]
        if sym:
            seq_Q = seq_Q + Qmid + seq_Q[::-1]
            seq_t = seq_t + tmid + seq_t[::-1]
        h = sum(seq_t)
        z0 = -h / 2
        D = np.zeros((3, 3))
        for Q, t in zip(seq_Q, seq_t):
            z1 = z0 + t
            D += Q * (z1 ** 3 - z0 ** 3) / 3.0
            z0 = z1
        results.append((sign * _term_value(D, term), order))
    results.sort(key=lambda r: -r[0])

    def cand(r):
        order = r[1]
        full = list(order) + ([(mid[0].angle, mid[0].tag, None, None)] if mid else []) + (list(order[::-1]) if sym else [])
        pl = [(k[0], k[1]) for k in full]
        return OrderCandidate(sign * r[0], pl, compact_notation(pl))

    best_v = results[0][0]
    ties = sum(1 for r in results if abs(r[0] - best_v) <= 1e-9 * max(abs(best_v), 1e-30))
    return OrderSearch(term, maximize, sym, len(results), [cand(r) for r in results[:top]], cand(results[-1]),
                       ties, _term_value(lam.D, term))


# --------------------------------------------------------------------------- lightest layup
@dataclass
class LayupCandidate:
    plies: list            # angles
    notation: str
    R: float               # first-ply failure load factor
    mode: str
    critical_plies: list
    family: dict


@dataclass
class LightestSearch:
    n_plies: int | None                 # fewest plies that pass (None if none up to max_plies)
    passing: list                       # LayupCandidate at n_plies, highest R first
    best_by_count: dict                 # n -> best LayupCandidate (shows how close smaller laminates get)
    evaluated: int
    required_R: float
    in_plane: bool = False              # no moments: only ply counts were searched (order cannot change R)
    incomplete: bool = False            # stopped at max_evals; every count up to searched_to was finished
    searched_to: int = 0


def _units(angles, balanced: bool):
    units = []
    for a in angles:
        a = float(a)
        if a in (0.0, 90.0):
            units.append((a,))
        elif balanced:
            units += [(a, -a), (-a, a)]
        else:
            units += [(a,), (-a,)]
    return list(dict.fromkeys(units))


def _sequences(units, size):
    """All sequences of units whose ply count is exactly `size`."""
    if size == 0:
        yield ()
        return
    for u in units:
        if len(u) <= size:
            for rest in _sequences(units, size - len(u)):
                yield u + rest


def _compositions(sizes, total, k=0):
    """Counts c_k >= 0 with sum(c_k * sizes[k]) == total."""
    if k == len(sizes) - 1:
        if total % sizes[k] == 0:
            yield (total // sizes[k],)
        return
    c = 0
    while c * sizes[k] <= total:
        for rest in _compositions(sizes, total - c * sizes[k], k + 1):
            yield (c,) + rest
        c += 1


def _rep_order(counts, units):
    """One representative half-stack for a composition: round-robin, so no long runs of one angle."""
    left, out = list(counts), []
    while any(left):
        for u, unit in enumerate(units):
            if left[u]:
                out += unit
                left[u] -= 1
    return tuple(out)


def _first_pair_negative(seq) -> bool:
    for a in seq:
        if a not in (0.0, 90.0):
            return a < 0
    return False


def lightest_layup(material, load, settings: Settings | None = None, angles=(0, 45, 90),
                   balanced: bool = True, allow_odd: bool = True, max_plies: int = 16,
                   required_R: float = 1.0, min_family: float = 0.0, t_ply: float | None = None,
                   top: int = 5, max_evals: int = 60_000) -> LightestSearch:
    """Fewest symmetric plies that carry `load` with first-ply failure R >= required_R.

    load       a LoadCase, a list of LoadCases (R = the smallest over all of them), or a function
               of laminate thickness h returning such a list (for loads that depend on thickness,
               such as a tube's running loads at its mid-surface radius)

    angles     ply angles to use; ±θ for θ not 0/90 (as balanced pairs when balanced=True)
    allow_odd  allow an odd count with a 0 or 90 ply on the mid-plane
    min_family minimum percent of each of the 0, ±45 and 90 families present in `angles`
               (10 for the 10% rule); 0 = no rule

    With no moments the ply stresses of a symmetric laminate depend only on [A], so the stacking
    order cannot change R and only ply counts are searched (one representative order is shown).
    With no shear or twist load a laminate and its mirror image (+θ <-> -θ) have the same R, so
    only one of each mirror pair is evaluated.
    """
    from .materials import get_material
    st = settings or Settings()
    mat = get_material(material)
    t = t_ply if t_ply is not None else mat.t_ply
    loads_at = load if callable(load) else (lambda h, L=(list(load) if isinstance(load, (list, tuple)) else [load]): L)
    probe = loads_at(t * 2)
    if not any(c.has_mech() for c in probe):
        raise ValueError("The lightest-layup search needs a mechanical load")
    in_plane = all(not any(c.M) for c in probe)
    mirror_free = all(c.N[2] == 0 and c.M[2] == 0 for c in probe)
    units = _units(angles, balanced)
    if in_plane:
        units = [u for u in units if not (len(u) == 2 and u[0] < 0)]
    sizes = [len(u) for u in units]
    mids = [a for a in (0.0, 90.0) if a in {float(x) for x in angles}] if allow_odd else []
    fams = {k for k, a in (("0", 0), ("45", 45), ("90", 90)) if any(abs(float(x)) == a for x in angles)}
    ply_cache: dict = {}

    def ply(a):
        if a not in ply_cache:
            ply_cache[a] = Ply(a, mat, t)
        return ply_cache[a]

    def fast_in_plane_R(lam, cases):
        """Smallest R over many in-plane load cases for a symmetric laminate in one vectorized call.

        With B = 0 and M = 0 the strain is uniform through the thickness, so every ply of one angle
        has the same stresses, and they are linear in (Nx, Ny, Nxy). Three unit solves give every
        case; the same strength_ratio routine as first_ply_failure gives identical R values.
        """
        reps = list({p.angle: k for k, p in enumerate(lam.plies)}.values())
        dT, dC = cases[0].dT, cases[0].dC
        r0 = lam.solve(dT=dT, dC=dC)
        units = [lam.solve(N=tuple(1.0 if i == j else 0.0 for i in range(3))) for j in range(3)]
        Ns = np.array([c.N for c in cases])                       # (m, 3)
        S0, E0, S1, E1 = [], [], [], []
        for k in reps:
            s_u = np.array([u.plies[k].stress_12[1] for u in units])   # (3 load comps, 3 stress comps)
            e_u = np.array([u.plies[k].strain_12[1] for u in units])
            S1.append(Ns @ s_u); E1.append(Ns @ e_u)
            S0.append(np.repeat(r0.plies[k].stress_12[1][None, :], len(cases), 0))
            E0.append(np.repeat(r0.plies[k].strain_12[1][None, :], len(cases), 0))
        R = strength_ratio(st.criterion, np.vstack(S0), np.vstack(S1), np.vstack(E0), np.vstack(E1), mat,
                           frozenset(), st.f12, st.hashin_alpha)
        R = R.reshape(len(reps), len(cases))
        worst_case = int(np.argmin(R.min(axis=0)))
        return float(R.min()), worst_case

    uniform_env = len({(c.dT, c.dC) for c in probe}) == 1

    def evaluate(angles_full, cases):
        lam = Laminate([ply(a) for a in angles_full])
        if in_plane and uniform_env and len(cases) > 1:
            R, w = fast_in_plane_R(lam, cases)
            Rw, crit, _ = first_ply_failure(lam, cases[w], st.criterion, f12=st.f12, hashin_alpha=st.hashin_alpha)
            return LayupCandidate(list(angles_full), compact_notation(angles_full), float(Rw),
                                  crit[0].mode if crit else "", sorted({p.ply for p in crit}), laminate_family(angles_full))
        best = None
        for c in cases:
            if not c.has_mech():
                continue
            R, crit, _ = first_ply_failure(lam, c, st.criterion, f12=st.f12, hashin_alpha=st.hashin_alpha)
            if best is None or R < best[0]:
                best = (R, crit)
        R, crit = best
        return LayupCandidate(list(angles_full), compact_notation(angles_full), float(R),
                              crit[0].mode if crit else "", sorted({p.ply for p in crit}), laminate_family(angles_full))

    evaluated, best_by_count = 0, {}
    for n in range(1, max_plies + 1):
        half = n // 2
        options = [()] if n % 2 == 0 else [(m,) for m in mids]
        if not options:
            continue
        halves = (_rep_order(c, units) for c in _compositions(sizes, half)) if in_plane else _sequences(units, half)
        cases = loads_at(n * t)
        passing = []
        for seq in halves:
            if mirror_free and not in_plane and _first_pair_negative(seq):
                continue
            for mid in options:
                angles_full = list(seq) + list(mid) + list(seq[::-1])
                if min_family:
                    fam = laminate_family(angles_full)
                    if any(fam[k] < min_family - 1e-9 for k in fams):
                        continue
                if evaluated >= max_evals:
                    return LightestSearch(None, [], best_by_count, evaluated, required_R, in_plane, True, n - 1)
                evaluated += 1
                c = evaluate(angles_full, cases)
                if n not in best_by_count or c.R > best_by_count[n].R:
                    best_by_count[n] = c
                if c.R >= required_R * (1 - 1e-12):
                    passing.append(c)
        if passing:
            passing.sort(key=lambda c: -c.R)
            return LightestSearch(n, passing[:top], best_by_count, evaluated, required_R, in_plane)
    return LightestSearch(None, [], best_by_count, evaluated, required_R, in_plane)
