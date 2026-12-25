"""Drop-in for the /draw worker: one upload -> routes.json in the exact shape
worker.ts posts ({ routes: [{km, points:[[lat,lng],...], label, score}], note, words, ranked }).

  python draw_job.py <upload> <jobdir> [--text=keep|drop] [--lineart]

Lanes: five sizes from ~10 to ~38 km, delivered best match first with a 0..1
score each (match()), so the page can sort them by best or by distance. The
scale budget can refuse a lane: if the picture's main parts cannot stay
readable at a lane's length the lane is grown to the smallest readable size,
and if that lands over MAX_KM it is dropped with a note. Nothing calls a paid
API or the GPU.

Lettering (--text=keep, Oct 30): the logo's words are read offline
(readtext.py), lifted out of the picture, and set back under the mark as
block letters (blocktext.py) that the fit squares up with the street grid.
A logo's own type is too tight for streets: Nike's touching letters came out
as a row of boxes. Lettering needs ~35-50 km, so word logos get their own lanes.

--lineart (Oct 31): the upload is already the simple line drawing that
simplify.py made and the person touched up. Its lines are drawn as they are
(one centre line each), so there is no reading, lifting or readability floor.
"""
import sys, os, json
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fit as F
import plan as P
import blocktext as B
import readtext as R
import simplify as Z

MAX_KM = 65.0
# the page shows up to MAX_ROUTES versions and lets the runner sort them by best
# match or by distance (Ralph, Nov 9), so every size is delivered with its score
MAX_ROUTES = 5
LANES = [("s10", 10.0), ("s15", 15.0), ("s20", 20.0), ("s28", 28.0), ("s38", 38.0)]
# word logos: lettering needs ~25+ km, so their sizes start there; the fifth
# version is the mark on its own (mark_lane). One try per size swung between
# readable and not on Chanel (Oct 30), which is what the score sorts out.
WORD_LANES = [("a", 24.0), ("b", 28.0), ("c", 33.0), ("d", 38.0)]

MARK_KM = 20.0
MARK_MAX = 24.0       # the page shows it as "Under 25 km"
MARK_MIN = 0.15       # the mark must be this share of the drawing's ink, else it is just a frame or a dot


def mark_mask(mask, words_mask):
    """the touched-up drawing without its blue letters, re-centred to fill the
    canvas; None when there is too little mark"""
    from PIL import Image
    from scipy import ndimage as nd
    mark = mask & ~nd.binary_dilation(words_mask, iterations=4)
    if mark.sum() < MARK_MIN * mask.sum(): return None
    tmp = os.path.join(sys.argv[2], "mark_lineart.png")
    Image.fromarray(np.where(mark, 0, 255).astype(np.uint8)).save(tmp)
    return Z.masks_of(tmp)[0]


def mark_lane(mask, words_mask):
    """mark_mask fitted at ~MARK_KM (under MARK_MAX); None when there is too
    little mark"""
    # the drawing the customer approved, minus its letters, re-centred to fill
    # the canvas (simplifying it a second time mangled it: New Holland's oval
    # with an X became a tree, Oct 31)
    m = mark_mask(mask, words_mask)
    if m is None: return None
    # the joins and the size the parts need push a 20 km target past 25 (Oct 31
    # review: 26.5 and 35.5 km, so the page hid them): aim lower until it fits
    target, res = MARK_KM, None
    for _ in range(4):
        res = F.fit_lane(m, target, "keep", words_mask=None)
        if res is None or res["km"] <= MARK_MAX: return res
        target *= 0.9 * MARK_MAX / res["km"]
    return res


SHORT_MIN = 21.0      # a short version smaller than this is fitted once more, larger
SHORT_CHARS = 4       # letters that still read under 25 km: beside a mark, this many at most
SHORT_WORD = 5        # ... and a name with no mark, this many
SHORT_COLS = 12       # the short letters are at least 1/12 of the mark's width a cell
# a block letter is 5 cells wide and 7 tall; on the Nov 11 set letters with
# cells of 120+ m read (L, H, D, YUBA, ZETEO) and under 95 m did not (TW, NH,
# CS, CHEF beside busy marks, whose own lines use up the 25 km)
LETTER_CELL_M = 110.0


def fit_under(m, words_mask, start=MARK_KM, tries=5):
    """the largest fit of this drawing that comes out under MARK_MAX, or None.
    The joins make a route longer than its target by a share that differs per
    drawing (a 20 km target came out 26 to 32 km on the Nov 11 logos), so the
    target is moved by the miss, then halved in between, until the route
    lands between SHORT_MIN and MARK_MAX (or five tries are up)."""
    target, best, lo, hi = start, None, None, None
    for _ in range(tries):
        res = F.fit_lane(m, target, "keep", words_mask=words_mask)
        if res is None: break
        if res["km"] > MARK_MAX:
            hi = target
        else:
            lo = target
            if best is None or res["km"] > best["km"]: best = res
            if res["km"] >= SHORT_MIN: break
        # between a target that fitted and one that did not, else by the miss
        target = (lo + hi) / 2 if lo and hi else target * (MARK_MAX - 1.5) / res["km"]
    return best


def short_text(words):
    """what is lettered beside the mark on the short version: the name when it
    is SHORT_CHARS or less, else its initials (Nov 11: under 25 km the knot
    with THREE under it was a scribble, the knot with a large TW read)"""
    ws = ["".join(c for c in w if c != " " and c in B.FONT) for w in (words or "").upper().split()]
    ws = [w for w in ws if w]
    if not ws: return ""
    name = " ".join(ws)
    return name if len(name) <= SHORT_CHARS else "".join(w[0] for w in ws)[:SHORT_CHARS]


def letter_count(words_mask):
    """how many block letters the drawing's one row of lettering holds (each
    is 5 cells wide and 7 tall, a cell apart)"""
    ys, xs = np.nonzero(words_mask)
    if not len(ys): return 0
    h, w = ys.max() - ys.min() + 1, xs.max() - xs.min() + 1
    return int(round((w / h * 7 + 1) / 6))


def cell_m(words_mask, res):
    """the size on the street, in metres, of one cell of the block letters"""
    ys, _ = np.nonzero(words_mask)
    return (ys.max() - ys.min() + 1) / 7 * 2 * res["placement"][2] / P.HI


def short_lane(m, words_mask):
    """fit_under, kept only when its letters come out large enough to read"""
    res = fit_under(m, words_mask)
    if res is None: return None
    c = cell_m(words_mask, res)
    print(f"  short version: {res['km']} km, letter cells {c:.0f} m" + ("" if c >= LETTER_CELL_M else " - too small, left out"))
    return res if c >= LETTER_CELL_M else None


def initials_lane(mask, words_mask, text):
    """the mark with `text` in large block letters under it, under MARK_MAX;
    None when there is too little mark, it does not fit, or the letters
    would be too small to read"""
    from PIL import Image, ImageDraw
    from scipy import ndimage as nd
    mark = mask & ~nd.binary_dilation(words_mask, iterations=4)
    if not text or mark.sum() < MARK_MIN * mask.sum(): return None
    ys, xs = np.nonzero(mark)
    mark = mark[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    mh, mw = mark.shape
    g = Z.row_grid(text)
    rows, cols = g.shape
    cell = mw / max(cols, SHORT_COLS)
    th, tw, gap = rows * cell, cols * cell, 2 * cell
    pad = 12
    W, H = int(max(mw, tw)) + 2 * pad, int(mh + gap + th) + 2 * pad
    im = Image.new("RGB", (W, H), "white")
    ox = (W - mw) // 2
    a = np.asarray(im).copy()
    a[pad:pad + mh, ox:ox + mw][mark] = 0
    im = Image.fromarray(a)
    d = ImageDraw.Draw(im)
    for s in Z._letters(g, cell, pad + mh + gap, (W - tw) / 2):
        d.line([(float(x), float(y)) for y, x in s], fill=Z.LETTER_RGB, width=7, joint="curve")
    tmp = os.path.join(sys.argv[2], "short_lineart.png")
    im.save(tmp)
    return short_lane(*Z.masks_of(tmp))


LETTERS_KM = 16.0     # the target for a few large letters on their own; comes out 19-24 km
                      # (Nov 24: at a 10 km target MR came out 13 km and its M was a scribble)
WORD_MAX = 7          # one word of this many letters still fits under 25 km ...
WORD_CELL_M = 70.0    # ... with cells this size (TORNION 91 m, CURIOUS 73 m: rough but the word)


def letters_text(words):
    """the one word of the name to letter large on its own under 25 km (Nov 24
    blind review 6: initials were "letters nobody recognises", the ask was
    "one real word: GOAT, LANYON, TORNION"). Tried alone on the streets, GOAT
    read at 21.8 km, BONES at 23.9, RIVER at 22.0, LANYON at 22.2; MAD RIVER
    whole had 65 m cells and did not. So: the whole name when it is 6
    characters or less, else its shortest word of 4 to 6 letters (the first
    of equals), else a word of 7 (HOLLAND, not NEW), else one of 3; initials
    only when no word fits."""
    ws = ["".join(c for c in w if c != " " and c in B.FONT) for w in (words or "").upper().split()]
    ws = [w for w in ws if w]
    if not ws: return ""
    name = " ".join(ws)
    if len(name) <= 6: return name
    for ok in (range(4, 7), (WORD_MAX,), (3,)):
        fit = [w for w in ws if len(w) in ok]
        if fit: return min(fit, key=len)
    return "".join(w[0] for w in ws)[:SHORT_CHARS] if len(ws) >= 2 else ""


def letters_masks(text):
    """`text` alone as one row of block letters: (drawing mask, letters mask)"""
    from PIL import Image, ImageDraw
    g = Z.row_grid(text)
    rows, cols = g.shape
    cell, pad = 40, 20
    im = Image.new("RGB", (cols * cell + 2 * pad, rows * cell + 2 * pad), "white")
    d = ImageDraw.Draw(im)
    for s in Z._letters(g, cell, pad, pad):
        d.line([(float(x), float(y)) for y, x in s], fill=Z.LETTER_RGB, width=7, joint="curve")
    tmp = os.path.join(sys.argv[2], "letters_lineart.png")
    im.save(tmp)
    return Z.masks_of(tmp)


def letters_lane(text):
    """`text` alone in large block letters, under MARK_MAX: a short version
    that still says whose logo it is (Nov 24 blind review: MAD RIVER had
    nothing under 48 km and no initials, since there was no mark to set them
    under; LANYON BOWDLER's short version was its oval with an L and a box,
    where LB alone reads at 19.5 km)"""
    if not text: return None
    m, wm = letters_masks(text)
    # three sizes, and the one that reads best is kept, not the largest: RIVER
    # at 23.8 km lost its R (match 0.80) where the 22.0 km try read (0.85);
    # CURIOUS swung between 28.8 and 15.9 km on two tries
    target, best = LETTERS_KM, None
    for _ in range(3):
        res = F.fit_lane(m, target, "keep", words_mask=wm)
        if res is None: break
        c = cell_m(wm, res)
        print(f"  letters {text!r}: {res['km']} km, letter cells {c:.0f} m, match {match(res):.3f}")
        if res["km"] > MARK_MAX:
            target *= 0.9 * MARK_MAX / res["km"]
            continue
        if c >= WORD_CELL_M and (best is None or match(res) > match(best)): best = res
        target *= 22.5 / res["km"] if res["km"] < SHORT_MIN - 2 else 0.88
    return best


# ---- grid lettering (Dec 24): the name drawn on the street grid itself
# (lattice.py), alone and under the picture. OFF since Dec 24: Ralph judged the
# results worse with it on. Off, the versions are exactly as before 438469ff;
# GRID_NAME=1 turns it on for a test.
GRID_NAME = os.environ.get("GRID_NAME", "0") == "1"
GRID_SCORE = 0.86     # a name on the grid: every stroke is a real straight street
GRID_TIGHT = 0.80     # ... with its letters closed up to fit, or its two lines far apart
COMBO_MAX = 24.5      # picture + name: under 25 km when the picture can still be drawn
COMBO_MARK_MIN = 6.0  # ... which takes at least this many km of picture
COMBO_MARK_SCORE = 0.55   # a picture that matches less than this above its name is not shown
COMBO_SHOW_MAX = 32.0     # ... nor a picture + name longer than this (the long versions do that better)
COMBO_BONUS = 0.10


def _grid_res(route, score, placement, extra=None):
    """a route made off the usual fit, in the shape save() and match() read"""
    res = {"plan": {"strokes": [], "H": float(placement[2]), "kinds": [], "dropped": [], "kept_frac": 1.0,
                    "has_text": True, "lineart": True},
           "placement": placement, "strokes": [route], "route": route, "km": round(F.C.plen(route) / 1000, 1),
           "km_ink": 0.0, "connector_km": 0.0, "coverage": 1.0, "precision": 1.0, "F": score, "support": 1.0,
           "fails": 0, "text_cov": None, "score": score}
    res.update(extra or {})
    return res


def grid_name(name):
    """the best placements of the name on the street grid: [(score, route, info)], or []"""
    import lattice as LT
    # the words the drawing itself letters (one row of 12), then one word, as two lines or one
    lines = LT.split_lines(Z.street_words(name)) if name.strip() else None
    if not lines and name.strip(): lines = LT.split_lines(name.upper().split()[0])
    if not lines: return []
    got = LT.best_text(lines, keep=10)
    for _, route, info in got[:1]:
        print(f"  grid name {'/'.join(lines)!r}: {F.C.plen(route) / 1000:.1f} km, letters {np.mean(info['letter_w']):.0f} m wide, {len(got)} spots"
              + (", letters closed up" if info.get("tight") else "") + (", lines far apart" if info.get("far") else ""))
    return got


def grid_name_lane(placed):
    """the name alone, on the grid"""
    if not placed: return None
    _, route, info = placed[0]
    c = np.mean(info["corners"], axis=0)
    score = GRID_TIGHT if info.get("tight") or info.get("far") else GRID_SCORE
    return _grid_res(route, score, (float(c[0]), float(c[1]), info["width_m"] / 2, info["theta"]))


def grid_combo_lane(mask, words_mask, placed, cap=COMBO_MAX):
    """the picture with the name under it as ONE route: the name on the grid,
    the picture fitted to the streets just above it, turned the same way.
    Every spot the name fits is tried and the one whose streets above suit
    the picture best is kept (the first try took the best spot for the name
    alone: in East New York that put every picture in the cemetery to the
    north). Under `cap` km when the picture still gets COMBO_MARK_MIN km;
    None when there is too little picture or nothing fits."""
    import math
    import lattice as LT
    m = mark_mask(mask, words_mask)
    if m is None or not placed: return None

    def seats(info, pp):
        """the picture's possible seats above this name, best street support first"""
        sku = pp["strokes"]
        allp = np.concatenate(sku)
        xmid, ymin = (allp[:, 0].min() + allp[:, 0].max()) / 2, allp[:, 1].min()
        TS, TT = F.targets(sku)
        bl, br, tr, tl = info["corners"]
        top_mid = (tl + tr) / 2
        th = info["theta"]
        c, s_ = math.cos(math.radians(th)), math.sin(math.radians(th))
        out = []
        for hs in (0.92, 1.0, 1.08):
            H = pp["H"] * hs
            for gap in (110.0, 170.0, 240.0, 320.0):
                for dx in (-240.0, -160.0, -80.0, 0.0, 80.0, 160.0, 240.0):
                    for dth in (-4.0, 0.0, 4.0):
                        lx, ly = dx - xmid * H, gap - ymin * H
                        pl = (float(top_mid[0] + c * lx - s_ * ly), float(top_mid[1] + s_ * lx + c * ly), H, th + dth)
                        sup, off = F.C.support(TS, TT, pl)
                        out.append((sup - 2.0 * off - 0.0004 * gap, pl))
        out.sort(key=lambda t: -t[0])
        return out, (TS, TT)

    def build(troute, info, pp, pl, ts):
        st, fails = F.C.trace(pp["strokes"], pl)
        cov, prec, f1 = F.likeness(ts[0], pl, st, max(30.0, 0.015 * pl[2]))
        sc = f1 - 0.03 * fails
        mroute, _ = F.connect(st)
        if len(mroute) < 2: return None
        opts = []
        for ra in (mroute, mroute[::-1]):
            for rb in (troute, troute[::-1]):
                opts.append((math.hypot(F.C.NX[ra[-1]] - F.C.NX[rb[0]], F.C.NY[ra[-1]] - F.C.NY[rb[0]]), ra, rb))
        _, ra, rb = min(opts, key=lambda t: t[0])
        link = LT._link(ra[-1], rb[0])
        if link is None: return None
        route = ra + link[1:] + rb[1:]
        tscore = GRID_TIGHT if info.get("tight") or info.get("far") else GRID_SCORE
        res = _grid_res(route, 0.5 * sc + 0.5 * tscore + 0.05, pl, {"plan": pp, "strokes": st + [troute]})
        res["mark_score"], res["mark_km"] = sc, F.C.plen(mroute) / 1000
        return res

    # first pass, no tracing: the best-supported seat above each spot for the name
    ranked = []
    plans = {}
    for k, (_, troute, info) in enumerate(placed):
        tkm = F.C.plen(troute) / 1000
        target = cap - tkm - 1.5
        if target < COMBO_MARK_MIN: continue
        key = round(target)
        if key not in plans: plans[key] = F.plan_for_km(m, target, "keep")
        pp = plans[key]
        if not pp["strokes"]: continue
        cands, ts = seats(info, pp)
        for sup, pl in cands[:2]: ranked.append((sup, k, pl, pp, ts, target))
    ranked.sort(key=lambda t: -t[0])
    best = None
    for sup, k, pl, pp, ts, target in ranked[:6]:
        _, troute, info = placed[k]
        res = build(troute, info, pp, pl, ts)
        if res is None: continue
        res["_k"], res["_target"] = k, target
        print(f"  picture + grid name, spot {k}: {res['km']} km (picture {res['mark_km']:.1f}), picture match {res['mark_score']:.3f}")
        if best is None or res["mark_score"] > best["mark_score"]: best = res
    if best is None: return None
    # too long: the same spot with a smaller picture
    k, target = best["_k"], best["_target"]
    for _ in range(3):
        if best["km"] <= cap: break
        target *= 0.85 * cap / best["km"]
        if target < COMBO_MARK_MIN: break
        _, troute, info = placed[k]
        pp = F.plan_for_km(m, target, "keep")
        if not pp["strokes"]: break
        cands, ts = seats(info, pp)
        tries = [r for r in (build(troute, info, pp, pl, ts) for _, pl in cands[:3]) if r is not None]
        if not tries: break
        res = max(tries, key=lambda r: r["mark_score"])
        print(f"  ... smaller picture: {res['km']} km (picture {res['mark_km']:.1f}), picture match {res['mark_score']:.3f}")
        if res["km"] < best["km"]: best = res
    return best


def grid_versions(mask, words_mask, name, short):
    """the short versions with the name on the street grid: the whole name
    under the picture (in place of the picture with initials, which the
    Nov 24 review called "letters nobody recognises") and the whole name
    alone. None when the name fits nowhere on the grid."""
    placed = grid_name(name)
    if not placed: return None
    short = list(short)
    shown = " ".join(placed[0][2]["lines"])
    rough = bool(placed[0][2].get("tight") or placed[0][2].get("far"))
    res = grid_combo_lane(mask, words_mask, placed)
    if res is not None and res["mark_score"] >= COMBO_MARK_SCORE and res["km"] <= COMBO_SHOW_MAX:
        # the one version with picture and name that can be run in one go is
        # what every review asked for: it leads when it is
        if res["km"] <= COMBO_MAX: res["score"] += COMBO_BONUS
        res["text"] = shown
        short = [x for x in short if x[0] != "initials"] + [("initials", res)]
    res = grid_name_lane(placed)
    if res is not None:
        res["text"] = shown
        short.append(("letters", res))
    if (rough or res is None) and len(short) < 4:
        # letters closed up or lines far apart read less well: the one large
        # word is kept beside it
        text = letters_text(name)
        res = letters_lane(text)
        if res is not None:
            res["text"] = text
            short.append(("letters", res))
    return short


NEAR = 0.12           # a route within this share of the asked distance counts as that distance
NEAR_MIN_KM = 1.5     # ... or within this many km, for short runs
ASK_MIN, ASK_MAX = 5.0, MAX_KM


def fit_near(m, km, words_mask, want=1, tries=5):
    """up to `want` fits of this drawing that come out at the asked distance
    (Ralph, Dec 11: the runner chooses BEST QUALITY or a SPECIFIC DISTANCE).
    The joins make a route longer than its target by a share that differs per
    drawing, so the target is moved by the miss until the route lands within
    NEAR of `km`; each further fit starts from another seed, so it is another
    spot in the city. When none lands, the closest try is returned alone:
    the runner asked for a distance and gets the nearest thing to it, with
    its real length on the card."""
    tol = max(NEAR_MIN_KM, NEAR * km)
    target, seed, found, closest = km, 1, [], None
    for _ in range(tries):
        res = F.fit_lane(m, target, "keep", seed=seed, words_mask=words_mask)
        if res is None: break
        miss = res["km"] - km
        print(f"  asked {km:g} km: target {target:.1f} seed {seed} -> {res['km']} km, match {match(res):.3f}")
        if closest is None or abs(miss) < abs(closest["km"] - km): closest = res
        if abs(miss) <= tol:
            found.append(res); seed += 1
            if len(found) >= want: break
        else:
            target *= float(np.clip(km / res["km"], 0.6, 1.6))
    return found or ([closest] if closest is not None else [])


def distance_routes(mask, words_mask, name, km, has_words):
    """every version for a runner who asked for `km`: the drawing as it is
    (two spots), and for a drawing with words also the picture alone and one
    word of the name alone, each fitted to that same distance"""
    out = [("near", r) for r in fit_near(mask, km, words_mask, want=2 if not has_words else 1)]
    if has_words:
        m = mark_mask(mask, words_mask)
        if m is not None:
            out += [("mark", r) for r in fit_near(m, km, None)]
        text = letters_text(name)
        if text:
            lm, lwm = letters_masks(text)
            for r in fit_near(lm, km, lwm):
                r["text"] = text
                out.append(("letters", r))
    return out


# the picture-only versions are ranked by eye.py (the whole finished route, one
# tolerance at every size) instead of the fit's own likeness, which favours the
# shortest. Live since Dec 25: Ralph picked its star 16 times and the old one 4
# on 22 blind pairs. main() turns it off for drawings with words: their versions
# are compared on how the letters read, a different scale. EYE_SCORE=0 = as before
EYE = os.environ.get("EYE_SCORE", "1") != "0"


def match(res):
    """how much the route looks like the drawing, on one 0..1 scale for every
    version: the likeness of the whole drawing (less the tilt and broken-line
    charges) and, where there is lettering, how much of it the streets cover,
    half and half (the same order as the fit's own score among word versions;
    the mark on its own has no letters to cover and is judged as a picture)"""
    tcov = res["text_cov"]
    if tcov is None and EYE and res["plan"]["strokes"]:
        import eye
        if "eye" not in res: res["eye"] = float(np.clip(eye.score(res), 0, 1))
        return res["eye"]
    if tcov is None: return float(res["score"])
    return 0.5 * float(res["score"] - tcov) + 0.5 * float(tcov)


def main():
    global EYE
    src, out = sys.argv[1], sys.argv[2]
    text_mode = next((a.split("=", 1)[1] for a in sys.argv[3:] if a.startswith("--text=")), "drop")
    lineart = "--lineart" in sys.argv[3:]
    # the name read off the upload at the drawing step, for the short version's letters
    name = next((a.split("=", 1)[1] for a in sys.argv[3:] if a.startswith("--words=")), "")
    # --km=N: the runner asked for a specific distance; without it, best quality at any length
    ask = next((a.split("=", 1)[1] for a in sys.argv[3:] if a.startswith("--km=")), "")
    ask = float(np.clip(float(ask), ASK_MIN, ASK_MAX)) if ask else None
    if lineart:
        text_mode = "keep"              # the letters are already lines in the drawing
        F.STYLE, F.OUTLINE_W = "line", 1e9   # every line is one centre line, no size floor
    os.makedirs(out, exist_ok=True)
    words, words_mask = "", None
    if text_mode == "keep" and not lineart:
        try:
            words, boxes = R.read_words(src)
        except Exception as e:          # no OCR available: draw the picture as it is
            print(f"reading text failed: {e}")
    if words:
        try:
            mark, _ = P.ink_parts(R.lift(src, boxes, os.path.join(out, "lifted.png")))
        except ValueError:              # nothing but words: a pure wordmark
            mark = np.zeros((P.HI, P.HI), bool)
        mask, words_mask, _ = B.compose(mark, words)
        F.PARTS = None                  # the canvas was re-laid; colour parts no longer line up
        lanes = WORD_LANES
        print(f"words: {words!r}")
    elif lineart:
        mask, words_mask = Z.masks_of(src)
        F.PARTS = None
        lanes = LANES
        if words_mask.sum() > 0.05 * mask.sum():
            lanes = WORD_LANES
            words = "(letters)"         # rank by how well the letters read, as for word logos
    else:
        mask, F.PARTS = P.ink_parts(src)
        lanes = LANES
    EYE = EYE and lineart and not words
    results, notes, seen = [], [], set()
    if ask is not None:
        results = distance_routes(mask, words_mask, name, ask, bool(lineart and words))
        lanes = []
    for label, km in lanes:
        res = F.fit_lane(mask, km, text_mode, words_mask=words_mask)
        if res is None: continue
        if res["km"] > MAX_KM:
            print(f"  {label}: target {km} km came out {res['km']} km, over {MAX_KM:.0f}")
            notes.append(f"No readable version under {MAX_KM:.0f} km."); continue
        key = round(res["km"])
        if key in seen: continue          # a bumped lane can duplicate another
        seen.add(key)
        results.append((label, res))
    if lineart and words and ask is None:
        # a run under 25 km: lettering needs 30+ km, so the short version is the
        # mark alone, redrawn coarser so its parts stay a few blocks wide
        # (Oct 31 blind customer review: "$10-20 for a recognisable sub-25 km
        # route of my logo"; at 24 blocks across the inside detail blurred)
        short = []
        res = mark_lane(mask, words_mask)
        if res is not None and res["km"] <= MAX_KM:
            short.append(("mark", res))
        # ... and the mark with the name's initials, or the name itself when it
        # is very short (Nov 11 blind review: "mark + name under ~25 km" was the
        # one ask; whole names need 40+ km, two to four large letters do not)
        text = short_text(name)
        res = initials_lane(mask, words_mask, text)
        if res is not None:
            res["text"] = text
            short.append(("initials", res))
        if res is None and not short and 0 < letter_count(words_mask) <= SHORT_WORD:
            # no mark, a short name: the whole drawing fits under 25 km (YUBA, 22 km)
            res = short_lane(mask, words_mask)
            if res is not None and round(res["km"]) not in seen:
                short.append(("word", res))
        grid = None
        if GRID_NAME:
            try:
                grid = grid_versions(mask, words_mask, name, short)
            except Exception as e:      # anything wrong on the grid: the versions as they were
                print(f"  grid name failed, left out: {e!r}")
        if grid is not None:
            short = grid
        elif len(short) < 3:
            # ... and one word of the name on its own, large: the short version
            # that still says whose logo it is
            text = letters_text(name)
            res = letters_lane(text)
            if res is not None:
                res["text"] = text
                short.append(("letters", res))
        # the short versions are always shown; the longer ones fill the rest
        results = sorted(results, key=lambda r: -match(r[1]))[:MAX_ROUTES - len(short)] + short
    # best match first (for word logos that is best letters first: the largest
    # Nike, 59 km, had the messiest "IT"); the page can re-sort by distance
    results = sorted(results, key=lambda r: -match(r[1]))[:MAX_ROUTES]
    routes = []
    for k, (label, res) in enumerate(results):
        F.save(res, out, label if ask is None else f"{label}{k}", label)
        routes.append({"km": res["km"], "label": label, "score": round(match(res), 3),
                       "points": [[float(F.C.lat[n]), float(F.C.lng[n])] for n in res["route"]]})
        if res.get("text"): routes[-1]["text"] = res["text"]
    if routes:
        # one size coming out too long says nothing when another size is on the page
        # (Oct 31 review: "No readable version under 65 km" beside a 46.5 km route)
        notes = [n for n in notes if not n.startswith("No readable version")]
    if not words and not lineart and P.find_text(mask).any() and text_mode == "drop":
        notes.append("The lettering was left out: text needs roughly 40+ km to read on streets.")
    if lineart and words: words = ""       # the worker reads "words" as typed text
    json.dump({"routes": routes, "note": " ".join(dict.fromkeys(notes)) or None, "words": words or None,
               "ranked": True},
              open(os.path.join(out, "routes.json"), "w"))
    print(f"{len(routes)} routes: " + ", ".join(f"{r['label']} {r['km']} km ({r['score']})" for r in routes))

if __name__ == "__main__":
    main()
