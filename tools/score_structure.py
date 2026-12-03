"""Structure score for rendered head poses (two-stage).

Stage 1: estimate the head's global similarity transform (SIFT + RANSAC) between the rest pose and a
frame, restricted to the face pixels (built from the PSD), and warp the frame back into rest space.
A head turn must be rigid, so after this the face should sit exactly where it was.

Stage 2: locate the two irises, the mouth and the nose by template matching in the aligned frame and
compare the inter-feature geometry with the rest pose. Every % of deviation is non-rigid reshaping of
the face — squashed cheeks, drifting eyes, a torn jaw.
"""
import json, sys
import cv2
import numpy as np
from psd_tools import PSDImage

CANVAS, VIEW = 1280, 900
S = VIEW / CANVAS
FRAMES = ("x-1", "x-0.5", "x0", "x0.5", "x1", "y-1", "y0", "y1", "z-1", "z0", "z1")

def psd_features(psd_path):
    psd = PSDImage.open(psd_path)
    cents, mask = {}, np.zeros((CANVAS, CANVAS), np.uint8)
    want = {"irides-r": "eye_l", "irides-l": "eye_r", "mouth": "mouth", "nose": "nose"}
    face_layers = {"face", "eyewhite-r", "eyewhite-l", "irides-r", "irides-l", "eyelash-r", "eyelash-l",
                   "eyebrow-r", "eyebrow-l", "nose", "mouth", "eyewhite"}
    for layer in psd:
        if layer.is_group():
            continue
        name = layer.name
        if name in want:
            a = np.asarray(layer.topil().convert("RGBA"))[..., 3]
            ys, xs = np.where(a > 40)
            if len(xs):
                bx0, by0 = layer.bbox[0], layer.bbox[1]
                cents[want[name]] = (float(xs.mean() + bx0) * S, float(ys.mean() + by0) * S)
        if name in face_layers:
            a = np.asarray(layer.topil().convert("RGBA"))[..., 3]
            bx0, by0 = layer.bbox[0], layer.bbox[1]
            sub = mask[by0:by0 + a.shape[0], bx0:bx0 + a.shape[1]]
            np.maximum(sub, (a > 40).astype(np.uint8) * 255, out=sub)
    # soft face window: the face mask dilated, mapped to view space
    k = np.ones((25, 25), np.uint8)
    m = cv2.dilate(mask, k)
    m = cv2.resize(m, (VIEW, VIEW), interpolation=cv2.INTER_NEAREST)
    return cents, m

def align(rest, frame, mask):
    sift = cv2.SIFT_create(nfeatures=3000)
    k1, d1 = sift.detectAndCompute(rest, mask)
    k2, d2 = sift.detectAndCompute(frame, mask)
    if d1 is None or d2 is None or len(k1) < 6 or len(k2) < 6:
        return np.eye(2, 3, dtype=np.float32), 0
    bf = cv2.BFMatcher()
    pairs = bf.knnMatch(d1, d2, k=2)
    good = [m for m, n in pairs if m.distance < 0.8 * n.distance]
    if len(good) < 6:
        return np.eye(2, 3, dtype=np.float32), 0
    src = np.float32([k1[m.queryIdx].pt for m in good]).reshape(-1, 1, 2)
    dst = np.float32([k2[m.trainIdx].pt for m in good]).reshape(-1, 1, 2)
    M, inl = cv2.estimateAffinePartial2D(src, dst, method=cv2.RANSAC, ransacReprojThreshold=2.5)
    if M is None:
        return np.eye(2, 3, dtype=np.float32), 0
    return M.astype(np.float32), int(inl.sum()) if inl is not None else 0

def patch_at(img, c, r):
    x, y = int(round(c[0])), int(round(c[1]))
    return img[max(0, y - r):y + r, max(0, x - r):x + r], (x, y)

def locate(aligned, tpl, prior, r=14):
    h, w = tpl.shape[:2]
    x0 = int(max(0, prior[0] - w / 2 - r)); y0 = int(max(0, prior[1] - h / 2 - r))
    win = aligned[y0:y0 + h + 2 * r, x0:x0 + w + 2 * r]
    if win.shape != (h + 2 * r, w + 2 * r):
        return prior, 0.0
    res = cv2.matchTemplate(win, tpl, cv2.TM_CCOEFF_NORMED)
    _, mx, _, loc = cv2.minMaxLoc(res)
    return (x0 + loc[0] + w / 2, y0 + loc[1] + h / 2), float(mx)

def masked_ncc(a, b, m):
    v = m > 0
    x = a[v].astype(np.float32); y = b[v].astype(np.float32)
    x = x - x.mean(); y = y - y.mean()
    den = float(np.sqrt((x * x).sum() * (y * y).sum()))
    return float((x * y).sum() / den) if den else 0.0


def geom(c):
    el, er, m, n = c["eye_l"], c["eye_r"], c["mouth"], c["nose"]
    mid = ((el[0] + er[0]) / 2, (el[1] + er[1]) / 2)
    return dict(
        d_eyes=float(np.hypot(el[0] - er[0], el[1] - er[1])),
        d_eye_mouth=float(np.hypot(mid[0] - m[0], mid[1] - m[1])),
        d_eye_nose=float(np.hypot(mid[0] - n[0], mid[1] - n[1])),
        d_l_mouth=float(np.hypot(el[0] - m[0], el[1] - m[1])),
        d_r_mouth=float(np.hypot(er[0] - m[0], er[1] - m[1])),
    )

def main(tag, psd_path):
    cents0, mask = psd_features(psd_path)
    rest = cv2.imread(f"frames/{tag}_x0.png", cv2.IMREAD_GRAYSCALE)
    tpl = {k: patch_at(rest, c, 26 if k.startswith("eye") else 18)[0] for k, c in cents0.items()}
    g0 = geom(cents0)
    rows = []
    for n in FRAMES:
        f = cv2.imread(f"frames/{tag}_{n}.png", cv2.IMREAD_GRAYSCALE)
        M, inl = align(rest, f, mask)
        aligned = cv2.warpAffine(f, M, (VIEW, VIEW),
                                 flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
        found, ncc = {}, {}
        for k, t in tpl.items():
            p, s = locate(aligned, t, cents0[k])
            found[k], ncc[k] = p, s
        g = geom(found)
        drift = {k: round(100 * (g[k] - g0[k]) / g0[k], 2) for k in g}
        worst = max(abs(v) for v in drift.values())
        ncc_face = masked_ncc(rest, aligned, mask)
        rows.append(dict(frame=n, worst=round(worst, 2), ncc_face=round(ncc_face, 4),
                         d_eyes_pct=drift["d_eyes"], score=round(100 * (1 - ncc_face), 2), drift=drift,
                         scale=round(float(np.hypot(M[0, 0], M[1, 0])), 4),
                         rot=round(float(np.degrees(np.arctan2(M[1, 0], M[0, 0]))), 2), inliers=inl,
                         ncc={k: round(v, 3) for k, v in ncc.items()}))
        print(f"{tag} {n:6s} ncc_face={ncc_face:.3f} dEyes={drift['d_eyes']:+6.2f}% ncc_eyes="
              f"{(ncc['eye_l'] + ncc['eye_r']) / 2:.3f} ncc_mouth={ncc['mouth']:.3f} rot={rows[-1]['rot']:+6.2f} inl={inl}")
    json.dump(rows, open(f"struct_{tag}.json", "w"), indent=1)
    print(tag, "mean ncc_face", round(float(np.mean([r["ncc_face"] for r in rows])), 4),
          "mean |dEyes|", round(float(np.mean([abs(r["d_eyes_pct"]) for r in rows])), 2), "%")

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
