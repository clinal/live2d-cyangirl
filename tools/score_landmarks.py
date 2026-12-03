"""Anime-landmark structure score (28 keypoints from hysts anime-face-detector).

A head turn must move the face rigidly, so after the best similarity fit (rotation + uniform scale +
translation) from the rest pose's keypoints the residual should be ~0. Residual is reported in % of
the inter-ocular distance; per-keypoint drift shows which feature broke.
"""
import glob, json, os, sys
import numpy as np

# keypoint layout of the anime-face-detector (28 pts): 0-7 face outline, 8 right eye, 12 left eye,
# 16 right brow, 19 left brow?, 22 nose?, 24 mouth... — we only rely on the outline/eyes/mouth groups
EYE_R = [8, 9, 10, 11]
EYE_L = [12, 13, 14, 15]
MOUTH = [24, 25, 26, 27]
NOSE = [22, 23]

def load(p):
    d = json.load(open(p))
    return np.asarray(d["pts"], dtype=np.float64)

def similarity_fit(a, b):
    ca, cb = a.mean(0), b.mean(0)
    A, B = a - ca, b - cb
    H = A.T @ B
    U, S, Vt = np.linalg.svd(H)
    d = np.sign(np.linalg.det(Vt.T @ U.T))
    R = Vt.T @ np.diag([1, d]) @ U.T
    s = (S * np.array([1, d])).sum() / (A * A).sum()
    t = cb - s * (R @ ca)
    pred = s * (a @ R.T) + t
    return s, R, t, np.linalg.norm(pred - b, axis=1)

def centroid(pts, idx):
    return pts[idx].mean(0)

def geo(pts):
    er, el = centroid(pts, EYE_R), centroid(pts, EYE_L)
    m, n = centroid(pts, MOUTH), centroid(pts, NOSE)
    return dict(ioc=np.linalg.norm(er - el),
                eye_w_r=np.linalg.norm(pts[8] - pts[11]),
                eye_w_l=np.linalg.norm(pts[12] - pts[15]),
                mouth_w=np.linalg.norm(pts[24] - pts[27]),
                eye_mouth=np.linalg.norm((er + el) / 2 - m),
                eye_nose=np.linalg.norm((er + el) / 2 - n))

def main(tag):
    rest_p = f"alm/{tag}_x0.png.alm.json"
    if not os.path.exists(rest_p):
        print("missing rest", rest_p); return
    rest = load(rest_p)
    g0 = geo(rest)
    rows = []
    for p in sorted(glob.glob(f"alm/{tag}_*.png.alm.json")):
        name = os.path.basename(p)[:-len(".png.alm.json")]
        if name.endswith("_face"):
            continue
        fr = load(p)
        s, R, t, err = similarity_fit(rest, fr)
        rms = float(np.sqrt((err ** 2).mean()))
        g = geo(fr)
        drift = {k: round(100 * (g[k] - g0[k]) / g0[k], 2) for k in g if k != "ioc"}
        rows.append(dict(frame=name, rms_pct=round(100 * rms / g0["ioc"], 2),
                         max_pt_px=round(float(err.max()), 2), scale=round(float(s), 3),
                         drift=drift, worst=round(max(abs(v) for v in drift.values()), 2)))
        print(f"{tag} {name[2:]:6s} rms={100 * rms / g0['ioc']:5.2f}%  " +
              " ".join(f"{k}={v:+.1f}%" for k, v in drift.items()))
    if rows:
        print(tag, "mean rms", round(float(np.mean([r["rms_pct"] for r in rows])), 2),
              "% max", max(r["rms_pct"] for r in rows), "%")
        json.dump(rows, open(f"anime_lm_{tag}.json", "w"), indent=1)

if __name__ == "__main__":
    main(sys.argv[1])
