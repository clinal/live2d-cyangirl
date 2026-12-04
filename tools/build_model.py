"""See-through PSD (single image) -> Live2D model with a movable head.

usage: python tools/build_model.py <psd> <out_dir> <work_dir>

Requires the image2live2d pipeline on sys.path (see docs/playbook.md).

Layers come from See-through v0.0.2 (23-part naming). Left/right eye parts are split by
geometry: the part whose centre is further left on screen becomes the *_l role.
"""
import os, sys
from pathlib import Path

from psd_tools import PSDImage

_HERE = Path(__file__).resolve()
# pipeline location: $I2L_SRC, else the kit root this script sits under, else the dev workspace
for _cand in (os.environ.get("I2L_SRC"), str(_HERE.parents[1]), "i2l/src"):
    if _cand and (Path(_cand) / "image2live2d").is_dir():
        sys.path.insert(0, str(Path(_cand).resolve()))
        break
from image2live2d.core.decompose.sources import from_psd
from image2live2d.irr.schema import SemanticRole as R
from image2live2d.pipeline import rig_from_stack
from image2live2d.core.qa import evaluate
from image2live2d.backends.live2d import Live2DEmitter
from image2live2d.backends.live2d.moc3_emit import native_moc_writer

PSD, OUT, WORK = sys.argv[1], sys.argv[2], sys.argv[3]

psd = PSDImage.open(PSD)
cx = {}
def walk(layers):
    for l in layers:
        if l.is_group():
            walk(l)
        else:
            b = l.bbox
            cx[l.name] = (b[0] + b[2]) / 2
walk(psd)
print("layers:", {k: int(v) for k, v in cx.items()}, flush=True)

SIDE = {}
for base in ("eyewhite", "irides", "eyelash", "eyebrow", "handwear", "eyewhite", "ears"):
    names = [n for n in cx if n.startswith(base)]
    if len(names) == 2:
        names.sort(key=lambda n: cx[n])
        SIDE[names[0]] = "l"
        SIDE[names[1]] = "r"
print("sides:", SIDE, flush=True)

def role(name: str):
    n = name.lower()
    side = SIDE.get(name, "")
    def lr(l, r):
        return r if side == "r" else l
    if "back hair" in n: return R.hair_back
    if "front hair" in n: return R.hair_front
    if "hair" in n: return R.hair_side
    if "eyewhite" in n: return lr(R.eye_white_l, R.eye_white_r)
    if "irides" in n or "iris" in n: return lr(R.pupil_l, R.pupil_r)
    if "eyelash" in n: return lr(R.eye_l, R.eye_r)
    if "eyebrow" in n: return lr(R.eyebrow_l, R.eyebrow_r)
    if "eyes" in n: return lr(R.eye_white_l, R.eye_white_r)
    if "headwear" in n: return R.accessory
    if "topwear" in n or "bottomwear" in n or "legwear" in n or "footwear" in n: return R.clothing
    if "handwear" in n: return lr(R.hand_l, R.hand_r)
    if "neckwear" in n: return R.clothing
    if n.startswith("ear"): return R.ear_l
    if "face" in n: return R.face_base
    if "nose" in n: return R.nose
    if "mouth" in n: return R.mouth
    if "neck" in n: return R.neck
    return R.other

stack = from_psd(PSD, WORK, role_map=role)
print("stack parts:", [(l.id, l.semantic_role.value) for l in stack.layers], flush=True)

rig = rig_from_stack(stack, name="model")
print("params:", [(p.id, p.min, p.max) for p in rig.parameters], flush=True)
print("parts:", [p.id for p in rig.parts], flush=True)
print("qa:", evaluate(rig).passed, flush=True)

os.environ["I2L_NO_WARP"] = "1"
em = Live2DEmitter(asset_root=WORK, moc_writer=native_moc_writer)
b = em.build(rig, OUT)
print("ok", b.model3_path, b.moc_written, flush=True)
