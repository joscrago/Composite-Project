"""Parser for standard laminate orientation (stacking-sequence) notation.

Supported syntax (whitespace ignored):

    [0/90/±45]s           symmetric                -> 0 90 45 -45 -45 45 90 0
    [0/90]2s  or [0/90]_2s  repeat then mirror      -> (0 90 0 90) + mirror
    [0/90]3               repeat (not symmetric)   -> 0 90 0 90 0 90
    [0_2/90]s or [0₂/90]s subscripted ply count    -> 0 0 90 90 0 0
    [(0/90)_2/±45]s       grouped repeat
    [2(45/0/-45)/90]s     leading multiplier on a group, same as (45/0/-45)_2
    [±45]  [∓30]  [+-60]  [+/-22.5]  [-+30]  plus/minus pairs  (±θ -> +θ, -θ ; ∓θ -> -θ, +θ)
    ±45_2                 means (±45) twice -> 45 -45 45 -45
    [0/45/90bar]s  (or 9̄0 with a combining overline)  odd symmetric laminate, barred
                          ply is the single mid-plane ply -> 0 45 90 45 0
    [0/45/90]os           odd symmetric: the last ply listed is the single mid-plane ply
                          (same as [0/45/90bar]s) -> 0 45 90 45 0
    ([0/±45/90]s)         outer parentheses around the whole code are ignored
    [0/45/90]T            'T' (total) is accepted and ignored
    0/45/-45/90   or  0,45,-45,90   bare list (no brackets) is taken literally
    [45@B/0_2/90]s        material tags: '@B' assigns material B to that ply (or pair or group,
                          e.g. ±45@B, (0/90)_2@C). Untagged plies use the default material.

Ply 1 is the first angle in the expanded list and sits at z = -h/2 (top surface,
z positive downward, Jones convention).
"""
from __future__ import annotations

import re

_SUBSCRIPTS = str.maketrans("₀₁₂₃₄₅₆₇₈₉ₛ", "0123456789s")
_OVERLINE = "̅"


class LayupError(ValueError):
    pass


def _normalize(text: str) -> str:
    # a run of unicode subscript digits is a repeat count: 0₂ -> 0_2 ; ]₂ₛ -> ]_2s
    s = re.sub(r"[₀₁₂₃₄₅₆₇₈₉]+", lambda m: "_" + m.group(0), text.strip())
    s = s.translate(_SUBSCRIPTS)
    s = s.replace(" ", "").replace("°", "").replace("−", "-")
    s = s.replace("+/-", "±").replace("-/+", "∓").replace("+-", "±").replace("-+", "∓")
    s = s.replace("{", "(").replace("}", ")")
    # combining overline anywhere in a ply token (e.g. 9̄0) -> explicit 'bar' suffix (90bar)
    s = re.sub(
        r"[\d.̅]*̅[\d.̅]*",
        lambda m: m.group(0).replace(_OVERLINE, "") + "bar",
        s,
    )
    return s


class _Parser:
    def __init__(self, s: str):
        self.s = s
        self.i = 0

    def peek(self) -> str:
        return self.s[self.i] if self.i < len(self.s) else ""

    def eat(self, ch: str) -> None:
        if self.peek() != ch:
            raise LayupError(f"Expected '{ch}' at position {self.i} in '{self.s}'")
        self.i += 1

    def number(self) -> float:
        m = re.compile(r"\d+(\.\d+)?|\.\d+").match(self.s, self.i)
        if not m:
            raise LayupError(f"Expected an angle at position {self.i} in '{self.s}'")
        self.i = m.end()
        return float(m.group(0))

    def count(self, allow_bare: bool) -> int:
        """Repeat count: '_n', or bare digits when allow_bare (after ')' or ']')."""
        if self.peek() == "_":
            self.i += 1
            m = re.compile(r"\d+").match(self.s, self.i)
            if not m:
                if self.s[self.i:self.i + 3].lower() == "bar":  # '_bar'
                    self.i -= 1
                    return 1
                raise LayupError(f"Expected a count after '_' at position {self.i}")
            self.i = m.end()
            n = int(m.group(0))
            if n < 1:
                raise LayupError("Repeat count must be at least 1")
            return n
        if allow_bare:
            m = re.compile(r"\d+").match(self.s, self.i)
            if m:
                self.i = m.end()
                n = int(m.group(0))
                if n < 1:
                    raise LayupError("Repeat count must be at least 1")
                return n
        return 1

    def bar(self) -> bool:
        if self.s.startswith("_bar", self.i):
            self.i += 4
            return True
        if self.s[self.i:self.i + 3].lower() == "bar":
            self.i += 3
            return True
        return False

    def tag(self):
        if self.peek() != "@":
            return None
        self.i += 1
        m = re.compile(r"[A-Za-z][A-Za-z0-9_]*").match(self.s, self.i)
        if not m:
            raise LayupError(f"Expected a material tag after '@' at position {self.i}")
        self.i = m.end()
        return m.group(0).upper()

    # seq := item ('/' item)*      returns list of (angle, is_bar, tag)
    def seq(self) -> list[tuple]:
        out = self.item()
        while self.peek() in ("/", ","):
            self.i += 1
            out += self.item()
        return out

    def item(self) -> list[tuple[float, bool]]:
        mult = re.compile(r"(\d+)\(").match(self.s, self.i)     # leading multiplier: 2(45/0/-45)
        if mult:
            if int(mult.group(1)) < 1:
                raise LayupError("Group multiplier must be at least 1")
            self.i = mult.end() - 1
        if self.peek() == "(":
            self.i += 1
            inner = self.seq()
            self.eat(")")
            n = self.count(allow_bare=True) * (int(mult.group(1)) if mult else 1)
            t = self.tag()
            if any(p[1] for p in inner):
                raise LayupError("A mid-plane (bar) ply cannot be inside a repeated group")
            if t:
                inner = [(a, b, tg or t) for a, b, tg in inner]
            return inner * n
        return self.ply()

    def ply(self) -> list[tuple[float, bool]]:
        sign = "+"
        if self.peek() in ("+", "-", "±", "∓"):
            sign = self.peek()
            self.i += 1
        ang = self.number()
        is_bar = self.bar()
        n = self.count(allow_bare=False)
        if self.bar():
            is_bar = True
        t = self.tag()
        if sign == "±":
            unit = [ang, -ang]
        elif sign == "∓":
            unit = [-ang, ang]
        elif sign == "-":
            unit = [-ang]
        else:
            unit = [ang]
        if is_bar and (len(unit) != 1 or n != 1):
            raise LayupError("Only a single ply can carry the mid-plane bar")
        return [(a, is_bar, t) for a in unit * n]


def parse_layup(notation: str | list | tuple) -> list[float]:
    """Expand a stacking-sequence string (or list of angles) into a list of ply angles in degrees."""
    return [a for a, _ in parse_layup_tagged(notation)]


def parse_layup_tagged(notation: str | list | tuple) -> list[tuple[float, str | None]]:
    """Like parse_layup but keeps material tags: list of (angle, tag or None)."""
    if isinstance(notation, (list, tuple)):
        return [(float(a), None) if not isinstance(a, (list, tuple)) else (float(a[0]), a[1]) for a in notation]
    raw = notation
    s = _normalize(notation)
    if not s:
        raise LayupError("Empty layup")
    while s.startswith("([") and s.endswith(")"):         # ([0/±45/90]s) -> [0/±45/90]s
        s = s[1:-1]

    if s[0] != "[":
        p = _Parser(s)
        plies = p.seq()
        if p.i != len(s):
            raise LayupError(f"Unexpected text '{s[p.i:]}' in '{raw}'")
        if any(b for _, b, _ in plies):
            raise LayupError("Mid-plane bar requires symmetric notation, e.g. [0/45/90bar]s")
        return [(_wrap(a), t) for a, _, t in plies]

    p = _Parser(s)
    p.eat("[")
    plies = p.seq()
    p.eat("]")
    rest = s[p.i:]
    m = re.fullmatch(r"_?(\d*)((?:[oO]_?)?[sS]?)(\d*)([tT]?)", rest)
    if not m or m.group(2)[:1] in ("o", "O") and not m.group(2)[-1:] in ("s", "S"):
        raise LayupError(f"Could not understand suffix '{rest}' in '{raw}'")
    n_before = int(m.group(1)) if m.group(1) else 1
    sym = bool(m.group(2))
    n_after = int(m.group(3)) if m.group(3) else 1
    if (m.group(1) and n_before < 1) or (m.group(3) and n_after < 1):
        raise LayupError("Repeat count must be at least 1")
    if m.group(2)[:1] in ("o", "O"):                    # odd symmetric: last ply is the mid-plane ply
        if any(b for _, b, _ in plies[:-1]):
            raise LayupError("Use either 'os' or a barred mid-plane ply, not both")
        plies = plies[:-1] + [(plies[-1][0], True, plies[-1][2])]

    bars = [k for k, (_, b, _) in enumerate(plies) if b]
    if bars:
        if not sym:
            raise LayupError("Mid-plane bar ply requires an 's' (symmetric) suffix")
        if len(bars) > 1 or bars[0] != len(plies) - 1:
            raise LayupError("The bar (mid-plane) ply must be the last ply inside the brackets")
        if n_before != 1 or n_after != 1:
            raise LayupError("Repeat counts cannot be combined with a mid-plane bar ply")

    items = [(a, t) for a, _, t in plies]
    if bars:
        half = items[:-1]
        full = half + [items[-1]] + half[::-1]
    else:
        full = items * n_before
        if sym:
            full = full + full[::-1]
        full = full * n_after
    return [(_wrap(a), t) for a, t in full]


def _wrap(a: float) -> float:
    """Map angle into (-90, 90]."""
    a = ((a + 90.0) % 180.0) - 90.0
    if a == -90.0:
        a = 90.0
    return 0.0 if a == 0 else a


def format_layup(angles: list[float]) -> str:
    """Compact human-readable list, e.g. 0/45/-45/90/90/-45/45/0."""
    def f(a):
        return f"{a:g}"
    return "/".join(f(a) for a in angles)


def describe_angles(angles: list[float]) -> dict:
    """Ply counts per orientation (for summary tables)."""
    counts: dict[float, int] = {}
    for a in angles:
        counts[a] = counts.get(a, 0) + 1
    n = len(angles)
    return {a: (c, c / n) for a, c in sorted(counts.items())}


# --------------------------------------------------------------------------- shorthand
def _tok_angle(a: float) -> str:
    return f"{a:g}"


def _simple_tokens(unit: list[tuple[float, str | None]]) -> list[str]:
    """Shortest token list using only runs (θ_n) and ±θ pairs ((±θ)_n); no larger groups."""
    return _encode(tuple(unit), groups=False)


def _encode(unit: tuple, groups: bool = True) -> list[str]:
    """Shortest notation for a ply sequence, by dynamic programming over token choices:
    a run of one angle (0_3), a run of ±θ / ∓θ pairs ((±45)_2), or, when groups=True,
    a repeated block ((45/0/-45)_2). Cost = number of tokens, then length of the text."""
    n = len(unit)
    best: list = [None] * (n + 1)
    best[n] = ((0, 0), [])
    for i in range(n - 1, -1, -1):
        a, t = unit[i]
        tag = f"@{t}" if t else ""
        cands = []
        c = 1                                      # runs of one ply angle
        while i + c <= n and unit[i + c - 1] == (a, t):
            cands.append((c, f"{a:g}" + (f"_{c}" if c > 1 else "") + tag))
            c += 1
        if a not in (0.0, 90.0) and i + 1 < n and unit[i + 1] == (-a, t):
            pair, c = [(a, t), (-a, t)], 1         # runs of ±θ pairs
            while list(unit[i + 2 * c - 2:i + 2 * c]) == pair:
                body = ("±" if a > 0 else "∓") + f"{abs(a):g}"
                cands.append((2 * c, (f"({body})_{c}" if c > 1 else body) + tag))
                c += 1
        if groups:                                 # repeated blocks of 2+ plies
            for L in range(2, (n - i) // 2 + 1):
                block = unit[i:i + L]
                r = 1
                while unit[i + r * L:i + (r + 1) * L] == block:
                    r += 1
                if r >= 2:
                    inner = "/".join(_encode(block, groups=False))
                    for k in range(2, r + 1):
                        cands.append((k * L, f"({inner})_{k}"))
        for used, tok in cands:
            rest = best[i + used]
            cost = (rest[0][0] + 1, rest[0][1] + len(tok) + 1)     # fewest tokens, then shortest text
            if best[i] is None or cost < best[i][0]:
                best[i] = (cost, [tok] + rest[1])
    return best[0][1]


def _tokens(unit: list[tuple[float, str | None]]) -> list[str]:
    return _encode(tuple(unit), groups=True)


def _period(seq: list) -> int:
    n = len(seq)
    for p in range(1, n + 1):
        if n % p == 0 and seq[:p] * (n // p) == seq:
            return p
    return n


def compact_notation(plies) -> str:
    """Shortest standard code for an expanded ply list (angles, or (angle, tag) pairs).

    [45,-45,0,0,-45,45,90,45,-45,0,0,-45,45] -> [±45/0_2/∓45/90]os
    [45,0,-45,90,45,0,-45,90,90,-45,0,45,90,-45,0,45] -> [45/0/-45/90]2s
    Untagged and 'A' plies print without a tag.
    """
    items = []
    for p in plies:
        a, t = (p if isinstance(p, (list, tuple)) else (p, None))
        t = None if t in (None, "A") else t
        items.append((_wrap(float(a)), t))
    n = len(items)
    if n == 0:
        return "[]"
    if all(x == items[0] for x in items):        # one angle throughout: [0_4]
        return "[" + _tokens(items)[0] + "]"
    if n >= 2 and items == items[::-1]:
        half = items[: n // 2]
        if n % 2:                       # odd symmetric: the middle ply is the mid-plane ply
            return "[" + "/".join(_tokens(half) + _tokens([items[n // 2]])) + "]os"
        p = _period(half)
        k = len(half) // p
        return "[" + "/".join(_tokens(half[:p])) + "]" + (f"{k}s" if k > 1 else "s")
    p = _period(items)
    k = n // p
    return "[" + "/".join(_tokens(items[:p])) + "]" + (f"{k}" if k > 1 else "T")


def laminate_family(angles, fabric=None) -> dict:
    """Percent of plies in the 0, ±45 and 90 families (plus 'other' for any other angle).

    fabric: optional list of booleans; a woven ply at θ counts half to θ and half to θ+90.
    """
    fam = {"0": 0.0, "45": 0.0, "90": 0.0, "other": 0.0}

    def add(a, w):
        a = abs(_wrap(a))
        key = "0" if a == 0 else "90" if a == 90 else "45" if a == 45 else "other"
        fam[key] += w

    for k, a in enumerate(angles):
        if fabric and fabric[k]:
            add(a, 0.5)
            add(a + 90, 0.5)
        else:
            add(a, 1.0)
    n = len(angles)
    return {k: 100.0 * v / n for k, v in fam.items()}
