"""How much a finished route looks like the drawing, judged the way an eye does.

The fit's own likeness allows a line to be 30 m off at every size under 2 km,
so a 10 km route was graded about twice as loosely as a 40 km one, and it
looks at the traced lines without the joins between them. On 36 stored
drawings with their routes ranked blind (Dec 25 2026) its first choice was the
eye's first choice 9 times. This one measures the whole route, joins included,
with the same tolerance at every size (a share of the picture, not metres):

  near:  drawing and route lie on each other within 2% of the picture's half-size
  part:  the worst-kept stroke, within 3% (no part may go missing)
  rooms: the closed shapes (a head, a wheel, a window) are still closed shapes
"""
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.spatial import cKDTree
import city as C

G = 300
KM_COST = 0.0       # no charge for length: with distances hidden Ralph's picks agreed 18 of 20, with 0.001 a km 16 (Dec 25)


def _raster(lines, w=3):
    im = Image.new("1", (G, G)); d = ImageDraw.Draw(im)
    for s in lines: d.line([((x + 1.3) / 2.6 * G, (1.3 - y) / 2.6 * G) for x, y in s], fill=1, width=w)
    return np.asarray(im)


def _rooms(m):
    lab, k = nd.label(~m)
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])))
    n = np.bincount(lab.ravel())
    return [lab == i for i in range(1, k + 1) if i not in edge and n[i] >= 0.0012 * G * G]


def drawing(strokes):
    """what the route is compared with; made once per drawing"""
    parts = [C.densify(s, 0.01) for s in strokes]
    T = np.concatenate(parts)
    return parts, T, cKDTree(T), _rooms(_raster(strokes))


def likeness(draw, route, pl):
    """0..1 for a route (graph nodes) placed at pl"""
    parts, T, kt, A = draw
    cx, cy, H, th = pl
    c, s = np.cos(np.radians(-th)), np.sin(np.radians(-th))
    x, y = (C.NX[route] - cx) / H, (C.NY[route] - cy) / H
    u = np.stack([c * x - s * y, s * x + c * y], 1)
    R = C.densify(u, 0.01); kr = cKDTree(R)
    cov, pre = float((kr.query(T)[0] < 0.02).mean()), float((kt.query(R)[0] < 0.02).mean())
    near = 2 * cov * pre / max(cov + pre, 1e-9)
    part = min(float((kr.query(p)[0] < 0.03).mean()) for p in parts)
    if not A: return (near + 0.5 * part) / 1.5
    B = _rooms(_raster([u]))
    kept = [max([float((a & b).sum() / (a | b).sum()) for b in B] or [0.0]) for a in A]
    rooms = float(np.average(kept, weights=[a.sum() ** 0.5 for a in A]))
    return (near + 0.5 * part + 0.3 * rooms) / 1.8


def score(res):
    return likeness(drawing(res["plan"]["strokes"]), res["route"], res["placement"]) - KM_COST * res["km"]
