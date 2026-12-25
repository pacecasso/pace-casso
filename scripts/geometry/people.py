"""A person who is one part of a logo, drawn the way someone would sketch them:
a round head of its own, the body as its outline, thin arms (and a hose, a
stick, a strap) as single lines standing clear of the body.

simplify() closes every gap under half a block first, so where the person is a
small part of the mark the head, what is worn on it and the arm beside it
close into one lump (the Gas Digital logo, Dec 25 2026: a hooded shape with no
head). Here the head is found first, as a disc over shoulders, taken out, and
drawn again a little larger on a neck.

people(mask) -> strokes (row, col on the HI canvas), or None when no head is found
"""
import numpy as np
from scipy import ndimage as nd
from skimage import measure, morphology
import plan as P

HI = P.HI
CELLS = 24
HEAD_MIN, HEAD_MAX = 0.9, 4.0     # head radius, blocks
CLEAR = 0.38                      # this share of the ring just outside the head is paper
TOP_CLEAR = 0.45                  # ... and this share of its upper half
NECK = 105                        # degrees: what holds the head is narrower than this (a rod's end: 125+)
SHOULDERS = 2.5                   # the body under it is this many head radii wide
BODY_R = 0.9                      # half-width in blocks above which a part is a body, drawn as its outline
STAND_OFF = 1.6                   # blocks between an arm's line and the body's
HEAD_R, HEAD_R_WORN = 1.9, 2.2      # a head is drawn at least this big, in blocks (with something worn on it)
WORN_GAP = 1.5                    # ... and what is worn on it this far out: smaller, the two merge under 30 km
RING = np.linspace(0, 2 * np.pi, 73)[:-1]
YY, XX = np.ogrid[:HI, :HI]


def _at(m, y, x):
    y, x = np.round(y).astype(int), np.round(x).astype(int)
    ok = (y >= 0) & (y < m.shape[0]) & (x >= 0) & (x < m.shape[1])
    out = np.zeros(y.shape, bool); out[ok] = m[y[ok], x[ok]]
    return out


def _run(b):
    """longest unbroken run of a ring of booleans"""
    if b.all(): return len(b)
    best = run = 0
    for v in np.concatenate([b, b]):
        run = run + 1 if v else 0
        best = max(best, run)
    return best


def heads(m):
    """[(y, x, r)]: discs narrow at the neck, over shoulders wider than themselves"""
    c = HI / CELLS
    dt = nd.distance_transform_edt(np.pad(m, 1))[1:-1, 1:-1]
    top = (dt >= nd.maximum_filter(dt, size=int(1.2 * c)) - 0.01) & (dt >= HEAD_MIN * c) & (dt <= HEAD_MAX * c)
    lab, n = nd.label(top, np.ones((3, 3)))
    total, out = m.sum(), []
    peaks = [tuple(np.round(p).astype(int)) for p in nd.center_of_mass(top, lab, range(1, n + 1))]
    for y, x in sorted(peaks, key=lambda p: -dt[p]):
        r = dt[y, x]
        if r < HEAD_MIN * c or np.pi * r * r > 0.25 * total: continue
        if any(np.hypot(y - a, x - b) < q + r for a, b, q in out): continue
        ring = _at(m, y + 1.14 * r * np.sin(RING), x + 1.14 * r * np.cos(RING))
        if (~ring).mean() < CLEAR or (~ring[np.sin(RING) < 0]).mean() < TOP_CLEAR or _run(ring) * 5 > NECK: continue
        # paper on both sides under the chin (the rounded corner of a box has it on neither)
        deg = np.degrees(RING)
        if not all((~ring[(deg >= lo) & (deg <= lo + 55)]).sum() >= 3 for lo in (20, 105)): continue
        wide = 0
        for yy in range(int(y + 1.15 * r), min(HI, int(y + 2.6 * r))):
            row = m[yy]
            lb, _ = nd.label(row)
            for k in np.unique(lb[max(0, int(x - 0.6 * r)):int(x + 0.6 * r) + 1]):
                if k: wide = max(wide, int((lb == k).sum()))
        if wide < SHOULDERS * r or wide > 8 * r: continue
        # a head is the top of its figure: only something worn may be over it
        if (m & (np.abs(XX - x) < 0.8 * r) & (YY < y - 2.0 * r)).sum() > 0.3 * np.pi * r * r: continue
        # and the figure stands on something longer than the head is wide
        if (m & (np.abs(XX - x) < 1.5 * r) & (YY > y + 3.0 * r)).sum() < np.pi * r * r: continue
        out.append((float(y), float(x), float(r)))
    return out if len(out) <= 4 else []


def _worn(rest, y, x, r):
    """a band round the head with paper between (headphones, a halo): (its ink, first angle, last angle) or None"""
    d, a = np.hypot(YY - y, XX - x), np.arctan2(YY - y, XX - x)
    up = np.radians(np.arange(-150, -29, 5))
    over = np.array([_at(rest, y + k * r * np.sin(up), x + k * r * np.cos(up)) for k in np.arange(1.14, 1.95, 0.04)])
    # out along each direction: paper first, then ink
    gap = [(~col[:np.argmax(col)]).any() if col.any() else False for col in over.T]
    if np.mean(gap) < 0.6: return None
    reach = 1.14 + 0.04 * np.median([len(col) - np.argmax(col[::-1]) for col in over.T if col.any()])
    ink = rest & (d < (reach + 0.12) * r) & (YY < y + 0.6 * r)
    lo, hi = -np.pi / 2, -np.pi / 2
    step = np.radians(5)
    near = lambda q: _at(ink, y + np.arange(1.14, reach, 0.05) * r * np.sin(q), x + np.arange(1.14, reach, 0.05) * r * np.cos(q)).any()
    while lo > -np.pi * 1.15 and near(lo - step): lo -= step
    while hi < np.pi * 0.15 and near(hi + step): hi += step
    return ink, lo, hi


def _resample(p, step):
    s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
    if s[-1] < step: return p
    q = np.linspace(0, s[-1], max(2, int(s[-1] / step) + 1))
    return np.stack([np.interp(q, s, p[:, 0]), np.interp(q, s, p[:, 1])], 1)


def _lines(thin, solid, ink, joins, c):
    """centre lines of the thin parts, run on to what they touch (the body, or
    a point in joins), and standing clear of the body in between"""
    import simplify as S
    sk = S._prune(morphology.skeletonize(thin), 0.9 * c)
    if solid.any():
        dist, idx = nd.distance_transform_edt(~solid, return_indices=True)
        gy, gx = np.gradient(nd.gaussian_filter(dist, 0.3 * c))
    out = []
    for p in P._skeleton_paths(sk, max(2, int(1.2 * c))):
        p = _resample(np.asarray(p, float), 0.25 * c)
        touch = [False, False]
        if solid.any():
            y, x = p[:, 0].astype(int), p[:, 1].astype(int)
            d = dist[y, x]
            # joined to the body only where ink runs between them (a hand beside a hip is not)
            def joined(k):
                if d[k] >= 1.4 * c: return False
                q = np.linspace(p[k], idx[:, y[k], x[k]], 40)
                return _at(ink, q[:, 0], q[:, 1]).mean() > 0.95
            touch = [joined(0), joined(-1)]
            s = np.arange(len(p)) * 0.25
            want = np.full(len(p), STAND_OFF * c)
            if touch[0]: want = np.minimum(want, d[0] + s * c)
            if touch[1]: want = np.minimum(want, d[-1] + s[::-1] * c)
            push = np.clip(want - d, 0, None)
            g = np.stack([gy[y, x], gx[y, x]], 1); g /= np.maximum(np.hypot(*g.T), 1e-6)[:, None]
            ends = [idx[:, y[0], x[0]].astype(float), idx[:, y[-1], x[-1]].astype(float)]
            p = p + g * nd.gaussian_filter1d(push, 1.5)[:, None]
        for e, at in ((0, 0), (1, -1)):
            near = [j for j in joins if np.hypot(*(j - p[at])) < 1.9 * c]
            if near: q = min(near, key=lambda j: np.hypot(*(j - p[at])))
            elif touch[e]: q = ends[e]
            else: continue
            p = np.concatenate([q[None], p]) if e == 0 else np.concatenate([p, q[None]])
        out.append(measure.approximate_polygon(p, 0.35 * c))
    return out


def _outlines(solid, c, tol=0.4):
    pad = 12
    sm = nd.gaussian_filter(np.pad(solid, pad).astype(float), 0.25 * c)
    out = []
    for q in measure.find_contours(sm, 0.5):
        q = q - pad
        if 0.5 * abs(np.dot(q[:-1, 0], q[1:, 1]) - np.dot(q[1:, 0], q[:-1, 1])) < 2.2 * c * c: continue
        out.append(measure.approximate_polygon(q, tol * c))
    return out


def _open(m, r):
    pad = int(2 * r) + 2
    return nd.binary_opening(np.pad(m, pad), morphology.disk(int(r)))[pad:-pad, pad:-pad]


def lost(mask, strokes):
    """a drawing of this mark has no closed shape of its own for some head in it"""
    hs = heads(mask)
    if not hs: return False
    import simplify as S
    lab, _ = nd.label(~nd.binary_dilation(S._raster(strokes), iterations=2))
    size = np.bincount(lab.ravel())
    for y, x, r in hs:
        k = lab[int(y), int(x)]
        if not k or not 0.35 < size[k] / (np.pi * r * r) < 1.9: return True
    return False


def people(mask):
    c = HI / CELLS
    hs = heads(mask)
    if not hs: return None
    rest, strokes, joins, worn = mask.copy(), [], [], []
    for y, x, r in hs: rest &= np.hypot(YY - y, XX - x) > 1.1 * r
    for y, x, r in hs:
        w = _worn(rest, y, x, r)
        if w is not None: rest &= ~nd.binary_dilation(w[0], iterations=2)
        worn.append(w)
    rest = morphology.remove_small_objects(rest, max_size=int(0.15 * c * c))
    # a window (a pump's screen) belongs to its body: without it the frame round it is only thin parts
    windows = np.zeros_like(rest)
    hl, hn = nd.label(nd.binary_fill_holes(rest) & ~rest)
    for k, sl in enumerate(nd.find_objects(hl), 1):
        g = hl[sl] == k
        if g.sum() > 0.3 * c * c and g.sum() > 0.88 * morphology.convex_hull_image(g).sum(): windows[sl] |= g
    core = morphology.remove_small_objects(_open(rest | windows, BODY_R * c), max_size=int(4.0 * c * c))
    core = rest & nd.binary_dilation(core, morphology.disk(int(0.35 * c)))
    # legs stay part of the body's outline: solid parts that hang below it
    lab, _ = nd.label(core)
    limbs, n = nd.label(_open(rest & ~core, 0.5 * c))
    solid = core.copy()
    for k in range(1, n + 1):
        g = limbs == k
        t = np.unique(lab[nd.binary_dilation(g, iterations=int(0.6 * c)) & core])
        if len(t) and np.nonzero(g)[0].mean() > np.nonzero(np.isin(lab, t[t > 0]))[0].max():
            solid |= rest & nd.binary_dilation(g, morphology.disk(int(0.3 * c)))
    thin = morphology.remove_small_objects(rest & ~nd.binary_dilation(solid, morphology.disk(2)), max_size=int(0.7 * c * c))
    for (y, x, r), w in zip(hs, worn):
        R = max(1.1 * r, HEAD_R * c) if w is None else max(1.05 * r, HEAD_R_WORN * c)
        # the head goes up off the shoulders by a neck
        col = np.nonzero(rest[int(y):, int(x)])[0]
        ny = y + (col[0] if len(col) else 1.1 * r)
        cy = min(y, ny - 0.6 * c - R)
        t = np.radians(22.5 + 45 * np.arange(9))
        strokes.append(np.stack([cy + R * np.sin(t), x + R * np.cos(t)], 1))
        strokes.append(np.array([[ny, x], [cy + 0.93 * R, x]]))
        joins += [np.array([cy + R * np.sin(q), x + R * np.cos(q)]) for q in np.radians([150, 180, 0, 30])]
        if w is not None:
            _, lo, hi = w
            q = np.linspace(lo, hi, max(3, int(round((hi - lo) / 0.6)) + 1)); RW = R + WORN_GAP * c
            arc = np.stack([cy + RW * np.sin(q), x + RW * np.cos(q)], 1)
            on = lambda a: np.array([[cy + 0.97 * R * np.sin(a), x + 0.97 * R * np.cos(a)]])
            strokes.append(np.concatenate([on(lo), arc, on(hi)]))
            joins += [arc[0], arc[-1]]
    if solid.any(): strokes += _outlines(solid, c)
    if thin.any(): strokes += _lines(thin, solid, rest, joins, c)
    # back inside the canvas: the head may have moved past its top
    pts = np.concatenate(strokes); lo, hi = pts.min(0), pts.max(0)
    k = (HI * 0.96) / max(hi - lo)
    return [(s - lo) * k + (HI - (hi - lo) * k) / 2 for s in strokes]
