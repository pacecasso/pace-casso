"""Grid lettering (Dec 24): a name drawn ON the street grid, not fitted to it.

blocktext + fit place a free 5x7 block font over the streets and trace it:
the cells have to be ~110-130 m to read, so a letter is ~650 x 900 m, its
strokes wobble (a cell is not a block) and a name costs 4-5 km a letter.

Where the letters already land (East New York, Jackson Heights, Ozone Park)
the cross streets are ~80 m apart and the avenues ~250 m. A letter laid on
those lines themselves - 5 cross streets wide, 3 avenues tall - is ~320 x
500 m, every stroke is a real straight street, and it costs ~2 km.

  find(n_cols, ...)      -> lattices: 3 through streets (rows) x cross streets (columns)
  word_route(lat, text)  -> one continuous node path that letters `text`
  best(text)             -> the best few (score, route, info) over the city

A lattice is rows[r] (node walks left to right) and cols[k] (node walks
bottom to top); node(k, r) is where they share a node.
"""
import os, math, pickle, heapq
import numpy as np
import city as C

TOL = math.cos(math.radians(14))     # a walk stays within this of its direction ...
TOL_SHORT = math.cos(math.radians(50))   # ... except over a kerb or a crossing (edges under SHORT_M)
SHORT_M = 14.0
STRAY_M = 22.0                       # a row or column may stray this far from a straight line
COL_MIN, COL_MAX = 55.0, 150.0       # spacing of the cross streets a letter is built on, m
GAP_MIN = 130.0                      # letters stand at least this far apart (two cross streets): closer and they run together
GAP_MAX = 330.0                      # ... and of the one between two letters
ROW_MIN, ROW_MAX = 150.0, 400.0      # spacing of the rows (bottom-mid, mid-top), m
LINE_GAP_MIN = 110.0                 # two lines of text are at least this far apart
TILT_MAX = 40.0                      # the baseline's tilt from east, deg
LETTER_COLS = 5                      # a letter is 5 columns (4 spaces) wide, then one space

# ---------------------------------------------------------------- the font
# strokes on a 5 x 3 lattice: (column 0..4, row 0 bottom..2 top); every move
# runs along a row or a column. Diagonals are steps (N, K, V, R).
FONT = {
    "A": [[(0, 0), (0, 2), (4, 2), (4, 0)], [(0, 1), (4, 1)]],
    "B": [[(0, 0), (0, 2), (3, 2), (3, 1), (0, 1)], [(3, 1), (4, 1), (4, 0), (0, 0)]],
    "C": [[(4, 2), (0, 2), (0, 0), (4, 0)]],
    "D": [[(0, 2), (4, 2), (4, 0), (0, 0)], [(1, 0), (1, 2)]],
    "E": [[(4, 2), (0, 2), (0, 0), (4, 0)], [(0, 1), (3, 1)]],
    "F": [[(4, 2), (0, 2), (0, 0)], [(0, 1), (3, 1)]],
    "G": [[(4, 2), (0, 2), (0, 0), (4, 0), (4, 1), (2, 1)]],
    "H": [[(0, 0), (0, 2)], [(4, 0), (4, 2)], [(0, 1), (4, 1)]],
    "I": [[(0, 2), (4, 2)], [(2, 2), (2, 0)], [(0, 0), (4, 0)]],
    "J": [[(4, 2), (4, 0), (0, 0), (0, 1)]],
    "K": [[(0, 0), (0, 2)], [(0, 1), (2, 1)], [(4, 2), (2, 2), (2, 0), (4, 0)]],
    "L": [[(0, 2), (0, 0), (4, 0)]],
    "M": [[(0, 0), (0, 2), (4, 2), (4, 0)], [(2, 2), (2, 1)]],
    "N": [[(0, 0), (0, 2), (4, 2), (4, 0)]],
    "O": [[(0, 0), (0, 2), (4, 2), (4, 0), (0, 0)]],
    "P": [[(0, 0), (0, 2), (4, 2), (4, 1), (0, 1)]],
    "Q": [[(0, 0), (0, 2), (4, 2), (4, 0), (0, 0)], [(3, 0), (3, 1)]],
    "R": [[(0, 0), (0, 2), (4, 2), (4, 1), (0, 1)], [(2, 1), (2, 0), (4, 0)]],
    "S": [[(4, 2), (0, 2), (0, 1), (4, 1), (4, 0), (0, 0)]],
    "T": [[(0, 2), (4, 2)], [(2, 2), (2, 0)]],
    "U": [[(0, 2), (0, 0), (4, 0), (4, 2)]],
    "V": [[(0, 2), (0, 1), (1, 1), (1, 0), (3, 0), (3, 1), (4, 1), (4, 2)]],
    "W": [[(0, 2), (0, 0), (4, 0), (4, 2)], [(2, 0), (2, 1)]],
    "X": [[(0, 2), (1, 2), (1, 1), (3, 1), (3, 0), (4, 0)], [(4, 2), (3, 2), (3, 1)], [(1, 1), (1, 0), (0, 0)]],
    "Y": [[(0, 2), (0, 1), (4, 1), (4, 2)], [(2, 1), (2, 0)]],
    "Z": [[(0, 2), (4, 2), (4, 1), (0, 1), (0, 0), (4, 0)]],
    "0": [[(0, 0), (0, 2), (4, 2), (4, 0), (0, 0)]],
    "1": [[(1, 2), (2, 2), (2, 0)], [(0, 0), (4, 0)]],
    "2": [[(0, 2), (4, 2), (4, 1), (0, 1), (0, 0), (4, 0)]],
    "3": [[(0, 2), (4, 2), (4, 0), (0, 0)], [(1, 1), (4, 1)]],
    "4": [[(0, 2), (0, 1), (4, 1)], [(4, 2), (4, 0)]],
    "5": [[(4, 2), (0, 2), (0, 1), (4, 1), (4, 0), (0, 0)]],
    "6": [[(4, 2), (0, 2), (0, 0), (4, 0), (4, 1), (0, 1)]],
    "7": [[(0, 2), (4, 2), (4, 0)]],
    "8": [[(0, 0), (0, 2), (4, 2), (4, 0), (0, 0)], [(0, 1), (4, 1)]],
    "9": [[(4, 1), (0, 1), (0, 2), (4, 2), (4, 0), (0, 0)]],
    "&": [[(0, 1), (4, 1)], [(2, 0), (2, 2)]],
    "-": [[(0, 1), (4, 1)]],
}


def glyph_edges(ch):
    """unit lattice edges of a letter: {((c, r), (c', r')), ...}, each sorted"""
    out = set()
    for stroke in FONT[ch]:
        for (c0, r0), (c1, r1) in zip(stroke[:-1], stroke[1:]):
            if c0 != c1 and r0 != r1: raise ValueError(f"{ch}: a stroke may not run diagonally")
            n = abs(c1 - c0) + abs(r1 - r0)
            for k in range(n):
                a = (c0 + (c1 - c0) * k // n, r0 + (r1 - r0) * k // n)
                b = (c0 + (c1 - c0) * (k + 1) // n, r0 + (r1 - r0) * (k + 1) // n)
                out.add((min(a, b), max(a, b)))
    return out


# ---------------------------------------------------------------- lattices
# The walk graph has three lines a street (the roadway and both pavements)
# and a knot of crossings at every corner, so a street cannot be followed
# node to node. Streets are found on a raster instead: which 10 m cells hold
# a street heading which way. A row or a column is a straight ray along
# which such cells run without a break.
NB = C.NB
BIN = 180.0 / NB
BREAK_M = 45.0          # a street may be missing this far along a ray (a wide avenue, a plaza) and still be one street
STEP = 10.0

def _tight():
    """TIGHT[b, j, i]: a street heading within bin b passes within ~15 m of cell (j, i)"""
    ns = np.maximum(1, (C._el / 5).astype(int))
    rep = np.repeat(np.arange(len(C._EG)), ns)
    t = (np.arange(len(rep)) - np.repeat(np.cumsum(ns) - ns, ns)) / np.repeat(ns, ns)
    px = C.ax_[rep] + t * (C.bx_ - C.ax_)[rep]; py = C.ay_[rep] + t * (C.by_ - C.ay_)[rep]
    ci = ((px - C.x0) / C.CELL).astype(int); cj = ((py - C.y0) / C.CELL).astype(int)
    T = np.zeros((NB, C.GH, C.GW), bool)
    T[C._eb[rep], cj, ci] = True
    for k in range(NB): T[k] = C.nd.binary_dilation(T[k], C._st, iterations=1)
    return T

TIGHT = _tight()
# long edges, for reading the two street directions at a place
_long = C._el >= 25.0
_mid = np.stack([(C.ax_ + C.bx_)[_long] / 2, (C.ay_ + C.by_)[_long] / 2], 1)
_ang = np.degrees(np.arctan2((C.by_ - C.ay_)[_long], (C.bx_ - C.ax_)[_long])) % 180.0
_len = C._el[_long]
_mtree = C.cKDTree(_mid)


def directions(x, y, radius=260.0):
    """the two street directions at a place: (theta, phi) in degrees, theta
    the one nearest east (within TILT_MAX), phi the one that crosses it; or None"""
    idx = _mtree.query_ball_point([x, y], radius)
    if len(idx) < 12: return None
    hist = np.bincount((_ang[idx] % 180).astype(int) % 180, weights=_len[idx], minlength=180)
    sm = np.convolve(np.concatenate([hist[-3:], hist, hist[:3]]), np.ones(5), "same")[3:-3]
    def peak(lo, hi):
        ks = [k % 180 for k in range(lo, hi + 1)]
        k = max(ks, key=lambda q: sm[q])
        if sm[k] < 0.12 * hist.sum(): return None
        near = [(q, hist[q % 180]) for q in range(k - 4, k + 5)]
        w = sum(v for _, v in near)
        return sum(q * v for q, v in near) / w + 0.5 if w > 0 else None
    th = peak(-int(TILT_MAX), int(TILT_MAX))
    if th is None: return None
    if th > 90: th -= 180
    ph = peak(int(th) + 60, int(th) + 120)
    if ph is None: return None
    return float(th), float(ph)


def _sup(xs, ys, ang):
    """is there a street heading `ang` (deg) at each point?"""
    b = int((ang % 180.0) / BIN) % NB
    i = ((xs - C.x0) / C.CELL).astype(int); j = ((ys - C.y0) / C.CELL).astype(int)
    ok = (i >= 0) & (i < C.GW) & (j >= 0) & (j < C.GH)
    out = np.zeros(xs.shape, bool)
    io, jo = i[ok], j[ok]
    out[ok] = TIGHT[b, jo, io] | TIGHT[(b - 1) % NB, jo, io] | TIGHT[(b + 1) % NB, jo, io]
    return out


def _run(ok):
    """along each row of a bool grid (rays x steps): how many steps the street
    runs from the start before a break longer than BREAK_M"""
    w = int(BREAK_M / STEP) + 1
    n, m = ok.shape
    cs = np.concatenate([np.zeros((n, 1), int), np.cumsum(ok, axis=1)], axis=1)
    # the last step with a street before it, when nothing breaks
    last = m - np.argmax(ok[:, ::-1], axis=1)
    last[~ok.any(axis=1)] = 0
    if m < w: return last
    gap = (cs[:, w:] - cs[:, :-w]) == 0          # gap[:, j]: steps j .. j+w-1 are all empty
    first = np.where(gap.any(axis=1), np.argmax(gap, axis=1), m)
    return np.minimum(first, last)


def _centres(flags):
    """centres (index, float) of the runs of True in a 1-D bool array"""
    out, k, n = [], 0, len(flags)
    while k < n:
        if flags[k]:
            j = k
            while j + 1 < n and flags[j + 1]: j += 1
            out.append((k + j) / 2.0); k = j + 1
        else: k += 1
    return out


def lattice_at(x, y, width, rows=3, reach=4500.0):
    """the lattice with its bottom-left corner at (x, y): `rows` through
    streets and every cross street that runs from the bottom one to the top
    one, as far right as the streets run (at least `width` m). -> dict or None"""
    dirs = directions(x, y)
    if dirs is None: return None
    th, ph = dirs
    u = np.array([math.cos(math.radians(th)), math.sin(math.radians(th))])
    v = np.array([math.cos(math.radians(ph)), math.sin(math.radians(ph))])
    p0 = np.array([x, y], float)
    # rows: rays along u from points up the cross direction
    hs = np.arange(-40.0, ROW_MAX * (rows - 1) + 40.0, STEP / 2)
    al = np.arange(0.0, reach, STEP)
    gx = p0[0] + hs[:, None] * v[0] + al[None, :] * u[0]
    gy = p0[1] + hs[:, None] * v[1] + al[None, :] * u[1]
    runs = _run(_sup(gx.ravel(), gy.ravel(), th).reshape(gx.shape)) * STEP
    cents = [(hs[int(round(c))], float(np.interp(c, np.arange(len(hs)), runs))) for c in _centres(runs >= width)]
    base = [c for c in cents if abs(c[0]) <= 30.0]
    if not base: return None
    chosen = [min(base, key=lambda c: abs(c[0]))]
    for i in range(1, rows):
        h0 = chosen[-1][0]
        if i % 3 == 0:
            # the next line of text stands on the first street far enough above the line below
            nxt = [c for c in cents if LINE_GAP_MIN <= c[0] - h0 <= ROW_MAX]
            if not nxt: return None
            chosen.append(min(nxt, key=lambda c: c[0])); continue
        nxt = [c for c in cents if ROW_MIN <= c[0] - h0 <= ROW_MAX]
        if not nxt: return None
        # a letter's two halves the same height read best
        want = h0 + (chosen[-1][0] - chosen[-2][0] if i % 3 == 2 else 250.0)
        chosen.append(min(nxt, key=lambda c: abs(c[0] - want)))
    W = min(c[1] for c in chosen)
    h_lo, h_hi = chosen[0][0], chosen[-1][0]
    # columns: rays along v from points along the bottom row, bottom row to top row
    xs = np.arange(-40.0, W + 40.0, STEP / 2)
    up = np.arange(h_lo, h_hi + 1.0, STEP)
    gx = p0[0] + xs[:, None] * u[0] + up[None, :] * v[0]
    gy = p0[1] + xs[:, None] * u[1] + up[None, :] * v[1]
    cruns = _run(_sup(gx.ravel(), gy.ravel(), ph).reshape(gx.shape))
    cols = [float(np.interp(c, np.arange(len(xs)), xs)) for c in _centres(cruns >= len(up) - 1)]
    cols = [c for c in cols if -30.0 <= c <= W]
    if len(cols) < LETTER_COLS: return None
    return {"theta": th, "phi": ph, "p0": p0, "u": u, "v": v, "xs": cols, "hs": [c[0] for c in chosen],
            "cols": [{"x": c} for c in cols], "heights": [c[0] - h_lo for c in chosen],
            "snap": {}, "seg": {}, "bend": 0.0}


def node_xy(lat, n):
    k, r = n
    return lat["p0"] + lat["xs"][k] * lat["u"] + lat["hs"][r] * lat["v"]


def _snap(lat, n):
    if n not in lat["snap"]:
        lat["snap"][n] = int(C.snap(node_xy(lat, n)[None, :])[1][0])
    return lat["snap"][n]


class Blocked(Exception):
    """a lattice segment has no street along it after all"""


def seg_path(lat, a, b):
    """the street nodes from lattice node a = (col k, row r) to an adjacent one"""
    key = (a, b)
    if key not in lat["seg"]:
        A, B = node_xy(lat, a), node_xy(lat, b)
        na, nb = _snap(lat, a), _snap(lat, b)
        p = [na] if na == nb else C.route_leg(na, nb, A, B, 12.0)
        straight = float(np.hypot(*(B - A)))
        if p is None or C.plen(p) > 1.3 * straight + 40.0: raise Blocked()
        lat["seg"][key] = p
        lat["seg"][(b, a)] = p[::-1]
    return lat["seg"][key]


# ---------------------------------------------------------------- routing a word
def _postman(edges, length, start, end):
    """shortest walk over every edge of a connected graph from start to end
    (they may be equal), going back only over the graph's own edges.
    edges: set of (a, b); length: {(a, b): m}. -> list of nodes"""
    adj = {}
    for a, b in edges:
        adj.setdefault(a, []).append(b); adj.setdefault(b, []).append(a)
    nodes = list(adj)
    def dist_from(s):
        D, P, pq = {s: 0.0}, {}, [(0.0, s)]
        while pq:
            d, u = heapq.heappop(pq)
            if d > D[u]: continue
            for v in adj[u]:
                w = d + length[(min(u, v), max(u, v))]
                if w < D.get(v, 1e18): D[v] = w; P[v] = u; heapq.heappush(pq, (w, v))
        return D, P
    odd = [n for n in nodes if (len(adj[n]) + (n == start) + (n == end)) % 2 == 1]
    info = {n: dist_from(n) for n in odd}
    best = [1e18, None]
    def pair(rest, cost, acc):
        if cost >= best[0]: return
        if not rest:
            best[0], best[1] = cost, list(acc); return
        a = rest[0]
        for i in range(1, len(rest)):
            b = rest[i]
            acc.append((a, b)); pair(rest[1:i] + rest[i + 1:], cost + info[a][0][b], acc); acc.pop()
    pair(odd, 0.0, [])
    multi = {}
    def add(a, b):
        multi.setdefault(a, []).append(b); multi.setdefault(b, []).append(a)
    for a, b in edges: add(a, b)
    for a, b in best[1] or []:
        P = info[a][1]; v = b
        while v != a: add(v, P[v]); v = P[v]
    # Hierholzer, from start; with start != end the walk is open and ends at end
    stack, out = [start], []
    while stack:
        u = stack[-1]
        if multi.get(u):
            v = multi[u].pop(); multi[v].remove(u); stack.append(v)
        else:
            out.append(stack.pop())
    out = out[::-1]
    if out[-1] != end and start != end:
        raise ValueError("postman: walk did not end where asked")
    return out


def layout(lat, text, first=0):
    """which lattice columns each letter stands on, from column `first` on:
    -> [first column of each letter] or None when the streets there are not
    spaced for letters. Each letter takes the first five evenly spaced cross
    streets after the one before it, so a missing or odd cross street just
    widens one gap (up to GAP_MAX); a space in the text is a letter's width
    left blank."""
    x = lat["xs"]
    cols = x
    starts, k, prev_end, blank = [], first, None, 0.0
    for ch in text:
        if ch == " ":
            blank += 4 * 85.0
            starts.append(None); continue
        while True:
            if k + LETTER_COLS - 1 >= len(cols): return None
            gaps = np.diff(x[k:k + LETTER_COLS])
            if gaps.min() >= COL_MIN and gaps.max() <= COL_MAX and (prev_end is None or x[k] - prev_end >= blank + GAP_MIN): break
            k += 1
        if prev_end is not None and x[k] - prev_end > GAP_MAX + blank: return None
        starts.append(k)
        prev_end = x[k + LETTER_COLS - 1]
        k += LETTER_COLS
        blank = 0.0
    return starts


def line_starts(lat, lines):
    """the first column of every letter of every line, the lines centred on
    each other: -> [[col or None, ...], ...] or None"""
    xs = lat["xs"]
    def span(st):
        ks = [k for k in st if k is not None]
        return xs[ks[0]], xs[ks[-1] + LETTER_COLS - 1]
    first = [layout(lat, t) for t in lines]
    if any(f is None for f in first): return None
    mids = [sum(span(f)) / 2 for f in first]
    want = max(mids)
    out = []
    for t, f, m in zip(lines, first, mids):
        best, k0 = f, 0
        # slide a shorter line right until it sits under the middle of the longest
        while sum(span(best)) / 2 < want - 45.0:
            k0 += 1
            nxt = layout(lat, t, k0)
            if nxt is None: break
            best = nxt
        out.append(best)
    return out


def word_route(lat, text, first=0):
    """one line of text (see text_route)"""
    return text_route(lat, [text])


def text_route(lat, lines):
    """`lines` (top line first) lettered on the lattice as one continuous
    walk: -> (street nodes, info) or None. A lattice of 3 rows a line is
    needed. The top line is walked left to right, the next right to left, and
    so on, so the walk between lines is short. Letters are joined along a row
    both have ink on (the bottom one first); a join that needs a new line
    under or over a letter is charged for it. info["joins_m"] is the length of
    line drawn that belongs to no letter."""
    nl = len(lines)
    if len(lat["hs"]) < 3 * nl: return None
    starts = line_starts(lat, lines)
    if starts is None: return None
    xs = lat["xs"]
    letters = []
    for li, (text, st) in enumerate(zip(lines, starts)):
        rb = 3 * (nl - 1 - li)
        row = []
        for ch, k in zip(text, st):
            if k is None: continue
            ed = {((k + a[0], rb + a[1]), (k + b[0], rb + b[1])) for a, b in glyph_edges(ch)}
            row.append((ch, k, rb, ed))
        letters += row if li % 2 == 0 else row[::-1]
    if not letters: return None
    length = {}
    def elen(a, b):
        key = (min(a, b), max(a, b))
        if key not in length: length[key] = max(C.plen(seg_path(lat, *key)), 1.0)
        return length[key]
    ink = set()
    for _, _, _, ed in letters:
        ink |= ed
        for a, b in ed: elen(a, b)
    boxes = [(k, rb) for _, k, rb, _ in letters]
    def in_box(u, v):
        for k, rb in boxes:
            if k <= min(u[0], v[0]) and max(u[0], v[0]) <= k + 4 and rb <= min(u[1], v[1]) and max(u[1], v[1]) <= rb + 2:
                return True
        return False
    # joins: cheapest lattice path from one letter's ink to the next one's.
    # Ink already drawn costs next to nothing; a new line costs its length,
    # more on the middle or top row than the bottom (an underline reads as
    # nothing, a line through the middle as a stroke), x3 inside a letter's
    # box where it changes the letter
    ROW_COST = {0: 1.0, 2: 1.3, 1: 1.8}
    R, K = len(lat["hs"]), len(xs)
    joins = []
    for (c0, k0, rb0, e0), (c1, k1, rb1, e1) in zip(letters[:-1], letters[1:]):
        src = {n for e in e0 for n in e}; dst = {n for e in e1 for n in e}
        lo, hi = max(0, min(k0, k1) - 1), min(K - 1, max(k0, k1) + LETTER_COLS)
        D = {n: 0.0 for n in src}; P = {}; pq = [(0.0, n) for n in src]; heapq.heapify(pq)
        got = None
        while pq:
            d, u = heapq.heappop(pq)
            if d > D[u]: continue
            if u in dst: got = u; break
            k, r = u
            for v in ((k + 1, r), (k - 1, r), (k, r + 1), (k, r - 1)):
                if not (lo <= v[0] <= hi and 0 <= v[1] < R): continue
                key = (min(u, v), max(u, v))
                try:
                    e = elen(u, v)
                except Blocked:
                    continue
                if key in ink: w = 0.05 * e
                else: w = e * (3.0 if in_box(u, v) else 1.0) * (ROW_COST[r % 3] if v[1] == r else 2.0)
                if d + w < D.get(v, 1e18): D[v] = d + w; P[v] = u; heapq.heappush(pq, (d + w, v))
        if got is None: return None
        path = [got]
        while path[-1] in P: path.append(P[path[-1]])
        path = path[::-1]
        i = max(j for j, n in enumerate(path) if n in src)
        joins.append(path[i:])
    route, joins_m = [], 0.0
    for idx, (ch, k, rb, ed) in enumerate(letters):
        leave = joins[idx][0] if idx < len(joins) else None
        enter = joins[idx - 1][-1] if idx > 0 else None
        nodes = sorted({n for e in ed for n in e})
        if enter is None and leave is None: enter = leave = nodes[0]
        elif enter is None:
            # the first letter may start anywhere: where its walk is shortest
            enter = min(nodes, key=lambda n: _walk_len(ed, length, n, leave))
        elif leave is None:
            leave = min(nodes, key=lambda n: _walk_len(ed, length, enter, n))
        seq = _postman(ed, length, enter, leave) + (joins[idx][1:] if idx < len(joins) else [])
        for a, b in zip(seq[:-1], seq[1:]):
            p = seg_path(lat, a, b)
            route += p if not route else p[1:]
        if idx < len(joins):
            jn = joins[idx]
            joins_m += sum(elen(a, b) for a, b in zip(jn[:-1], jn[1:]) if (min(a, b), max(a, b)) not in ink)
            for a, b in zip(jn[:-1], jn[1:]): ink.add((min(a, b), max(a, b)))
    ink_m = sum(length[e] for _, _, _, ed in letters for e in ed)
    widths = [xs[k + 4] - xs[k] for _, k, _, _ in letters]
    left = min(xs[k] for _, k, _, _ in letters); right = max(xs[k + 4] for _, k, _, _ in letters)
    top = lat["hs"][3 * nl - 1]; bot = lat["hs"][0]
    corners = [lat["p0"] + x * lat["u"] + h * lat["v"] for x, h in ((left, bot), (right, bot), (right, top), (left, top))]
    return route, {"km": C.plen(route) / 1000, "ink_km": ink_m / 1000, "joins_m": joins_m,
                   "width_m": right - left, "height_m": top - bot, "letter_w": widths,
                   "theta": lat["theta"], "corners": corners, "lines": list(lines)}


def _walk_len(ed, length, a, b):
    w = _postman(ed, length, a, b)
    return sum(length[(min(x, y), max(x, y))] for x, y in zip(w[:-1], w[1:]))


# ---------------------------------------------------------------- search
def pre_score(lat, lines):
    """how good a lattice looks for `lines` before any routing (lower is
    better), or None when they do not fit: even letters, a letter shape near
    2:3, each line's middle row half way up, upright, square corners"""
    starts = line_starts(lat, lines)
    if starts is None: return None
    xs = lat["xs"]
    ks = [k for st in starts for k in st if k is not None]
    w = np.array([xs[k + 4] - xs[k] for k in ks])
    inner = np.concatenate([np.diff(xs[k:k + 5]) for k in ks])
    hh = lat["hs"]
    h = float(np.mean([hh[3 * i + 2] - hh[3 * i] for i in range(len(lines))]))
    mid = float(np.mean([(hh[3 * i + 1] - hh[3 * i]) / (hh[3 * i + 2] - hh[3 * i]) for i in range(len(lines))]))
    skew = abs(lat["phi"] - lat["theta"] - 90.0)
    return (2.0 * float(inner.std() / inner.mean()) + 1.5 * abs(math.log((w.mean() / h) / 0.62))
            + 2.0 * abs(mid - 0.5) + 0.02 * abs(lat["theta"]) + 0.02 * skew)


def _candidates(text, near=None, radius=None):
    """every lattice in the city that `text` (one line) fits on, best first: [(pre_score, entry)]"""
    out = []
    for e in index():
        if near is not None and math.hypot(e["p0"][0] - near[0], e["p0"][1] - near[1]) > radius: continue
        sc = pre_score(e, [text])
        if sc is not None: out.append((sc, e))
    out.sort(key=lambda t: t[0])
    return out


def best(lines, keep=6, near=None, radius=None, route_top=14):
    """the best few placements of one line of text: [(score, route, info, lattice)].
    near=(x, y), radius: only lattices that start within radius m of there."""
    if isinstance(lines, str): lines = [lines]
    out = []
    for sc, e in _candidates(lines[0], near, radius):
        if any(float(np.hypot(*(e["p0"] - o[3]["p0"]))) < 700 for o in out): continue
        lat = _fresh(e)
        try:
            got = text_route(lat, lines)
        except Blocked:
            continue
        if got is None: continue
        route, info = got
        out.append((sc + 0.002 * info["joins_m"], route, info, lat))
        if len(out) >= keep or len(out) >= route_top: break
    out.sort(key=lambda t: t[0])
    return out


# ---------------------------------------------------------------- two lines
LINE_MAX = 7          # letters on one line: the longest run of even cross streets found holds 6-7
GAP_LINES = (110.0, 430.0)   # the street gap between two lines of text, m


def split_lines(name):
    """a name as one or two lines of at most LINE_MAX letters: [line, ...] or
    None when it cannot be done. Two words go on a line each (Nov 24 blind
    review: "MAD over RIVER, BYRNE over DAIRY"); one long word is broken in half."""
    ws = ["".join(c for c in w if c in FONT) for w in (name or "").upper().split()]
    ws = [w for w in ws if w]
    if not ws: return None
    whole = " ".join(ws)
    if len(whole) <= LINE_MAX: return [whole]
    if len(ws) == 1:
        w = ws[0]
        if len(w) > 2 * LINE_MAX: return None
        h = (len(w) + 1) // 2
        return [w[:h], w[h:]]
    best = None
    for i in range(1, len(ws)):
        a, b = " ".join(ws[:i]), " ".join(ws[i:])
        if max(len(a), len(b)) <= LINE_MAX and (best is None or max(len(a), len(b)) < max(len(best[0]), len(best[1]))):
            best = [a, b]
    return best


def _link(a, b):
    """a short walk between two street nodes"""
    if a == b: return [a]
    A = np.array([C.NX[a], C.NY[a]]); B = np.array([C.NX[b], C.NY[b]])
    return C.route_leg(a, b, A, B, 80.0)


def _span(lat, text):
    st = [k for k in layout(lat, text) if k is not None]
    return lat["xs"][st[0]], lat["xs"][st[-1] + LETTER_COLS - 1]


def best_text(lines, keep=4, near=None, radius=None):
    """the best few placements of one or two lines: [(score, route, info)].
    Letters stand two cross streets apart and two lines one avenue apart
    where the streets allow; where they do not, the letters close up to one
    cross street and then the lines move apart (info["tight"], info["far"]):
    two five-letter lines one avenue apart exist nowhere in the city at the
    wider spacing."""
    global GAP_MIN
    if isinstance(lines, str): lines = [lines]
    keepg = GAP_MIN
    try:
        for gmin, gmax in ((keepg, GAP_LINES[1]), (60.0, GAP_LINES[1]), (keepg, 820.0), (60.0, 820.0)):
            GAP_MIN = gmin
            got = _best_text(lines, keep, near, radius, gmax)
            for _, _, info in got: info["tight"] = gmin < keepg; info["far"] = gmax > GAP_LINES[1]
            if got or len(lines) == 1 and gmin < keepg: return got
        return []
    finally:
        GAP_MIN = keepg


def _best_text(lines, keep, near, radius, gap_max):
    """the best few placements of one or two lines: [(score, route, info)].
    Two lines are two lattices, one under the other: a single lattice six
    rows tall with the same cross streets running through all of them hardly
    exists (1 corner in 6000)."""
    if isinstance(lines, str): lines = [lines]
    if len(lines) == 1:
        return [(sc, r, i) for sc, r, i, _ in best(lines, keep, near, radius)]
    top, bot = lines[0], lines[1]
    A = _candidates(top, near, radius)[:400]
    B = _candidates(bot, near, radius and radius + 1500.0)[:1500]
    if not A or not B: return []
    bp = np.array([e["p0"] for _, e in B])
    pairs = []
    for sc1, l1 in A:
        a0, a1 = _span(l1, top)
        mid1 = l1["p0"] + (a0 + a1) / 2 * l1["u"] + l1["hs"][0] * l1["v"]     # middle of the top line's foot
        for j in np.nonzero(np.hypot(bp[:, 0] - mid1[0], bp[:, 1] - mid1[1]) < 2500.0)[0]:
            sc2, l2 = B[j]
            if abs(l2["theta"] - l1["theta"]) > 6.0: continue
            b0, b1 = _span(l2, bot)
            mid2 = l2["p0"] + (b0 + b1) / 2 * l2["u"] + l2["hs"][2] * l2["v"]  # middle of the lower line's top
            d = mid1 - mid2
            # in the top line's own axes: how far below, how far sideways
            M = np.array([[l1["u"][0], l1["v"][0]], [l1["u"][1], l1["v"][1]]])
            off, gap = np.linalg.solve(M, d)
            if not (GAP_LINES[0] <= gap <= gap_max) or abs(off) > 260.0: continue
            pairs.append((sc1 + sc2 + abs(off) / 300.0 + gap / 600.0, l1, l2))
    pairs.sort(key=lambda t: t[0])
    kept = []
    for t in pairs:
        if all(float(np.hypot(*(t[1]["p0"] - q[1]["p0"]))) > 400 for q in kept): kept.append(t)
        if len(kept) >= 3 * keep: break
    pairs = [(tot, _fresh(l1), _fresh(l2)) for tot, l1, l2 in kept]
    pairs.sort(key=lambda t: t[0])
    out = []
    for tot, l1, l2 in pairs:
        try:
            g1, g2 = text_route(l1, [top]), text_route(l2, [bot])
        except Blocked:
            continue
        if g1 is None or g2 is None: continue
        (r1, i1), (r2, i2) = g1, g2
        # walk the top line, then the lower one from whichever end is nearer
        opts = []
        for ra in (r1, r1[::-1]):
            for rb in (r2, r2[::-1]):
                opts.append((math.hypot(C.NX[ra[-1]] - C.NX[rb[0]], C.NY[ra[-1]] - C.NY[rb[0]]), ra, rb))
        _, ra, rb = min(opts, key=lambda t: t[0])
        link = _link(ra[-1], rb[0])
        if link is None: continue
        route = ra + link[1:] + rb[1:]
        info = {"km": C.plen(route) / 1000, "ink_km": i1["ink_km"] + i2["ink_km"],
                "joins_m": i1["joins_m"] + i2["joins_m"] + C.plen(link), "theta": l1["theta"],
                "width_m": max(i1["width_m"], i2["width_m"]), "height_m": i1["height_m"] + i2["height_m"],
                "letter_w": i1["letter_w"] + i2["letter_w"], "lines": list(lines),
                "corners": [i2["corners"][0], i2["corners"][1], i1["corners"][2], i1["corners"][3]]}
        out.append((tot + 0.002 * info["joins_m"], route, info))
        if len(out) >= keep: break
    out.sort(key=lambda t: t[0])
    return out


# ---------------------------------------------------------------- the city's lattices, found once
INDEX = os.path.join(os.path.dirname(os.path.abspath(__file__)), "lattice_cache.pkl")
INDEX_MIN_W = 1000.0     # three letters' worth of row
_index = None


def index(progress=False):
    """every lattice in the city wide enough for three letters, one per street
    corner: found once (about ten minutes) and kept in lattice_cache.pkl
    beside the street cache, so a job only lays text out on them"""
    global _index
    if _index is not None: return _index
    if os.path.exists(INDEX):
        with open(INDEX, "rb") as f: _index = pickle.load(f)
        return _index
    # one corner per 25 m cell: a corner is a knot of a dozen nodes
    cell = {}
    for n in C.land:
        cell.setdefault((int(C.NX[n] // 25), int(C.NY[n] // 25)), int(n))
    out = []
    for i, n in enumerate(cell.values()):
        lat = lattice_at(float(C.NX[n]), float(C.NY[n]), INDEX_MIN_W)
        if lat is not None:
            out.append({k: lat[k] for k in ("theta", "phi", "p0", "u", "v", "xs", "hs", "heights")})
        if progress and i % 5000 == 0: print(f"  lattices: {i} of {len(cell)} corners, {len(out)} kept", flush=True)
    with open(INDEX, "wb") as f: pickle.dump(out, f)
    _index = out
    return out


def _fresh(e):
    """an index entry as a lattice to route on"""
    lat = dict(e)
    lat.update({"cols": [{"x": c} for c in e["xs"]], "snap": {}, "seg": {}, "bend": 0.0})
    return lat
