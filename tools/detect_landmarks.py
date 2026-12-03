"""Anime face landmarks (hysts anime-face-detector: mmdet yolov3 + mmpose hrnetv2) on rendered frames.

usage: python tools/detect_landmarks.py "<glob of pngs>"
Needs the py3.10 mmpose 0.29 env (see docs/playbook.md)."""
import glob, json, os, sys
sys.path.insert(0, os.environ.get("SEE_THROUGH_ANNOTATORS", "/root/see-through/annotators"))
import cv2
import numpy as np
import anime_face_detector as afd

det = afd.create_detector(device=os.environ.get("LANDMARK_DEVICE", "cpu"), flip_test=False)

for p in sorted(glob.glob(sys.argv[1] if len(sys.argv) > 1 else "/root/frames_mp/*.png")):
    img = cv2.imread(p)
    if img is None:
        continue
    out = det(img)
    if not out:
        print(os.path.basename(p), "faces: 0", flush=True)
        continue
    best = max(out, key=lambda d: (d["bbox"][2] - d["bbox"][0]) * (d["bbox"][3] - d["bbox"][1]))
    lm = np.asarray(best["keypoints"])
    print(os.path.basename(p), "faces:", len(out), "landmarks:", len(lm),
          "mean score:", round(float(lm[:, 2].mean()), 3), flush=True)
    json.dump({"bbox": [float(x) for x in best["bbox"][:4]],
               "pts": lm[:, :2].round(3).tolist(), "scores": lm[:, 2].round(4).tolist()},
              open(p + ".alm.json", "w"))
