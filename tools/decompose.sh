#!/usr/bin/env bash
# One image -> layered PSD on the AutoDL box (See-through v0.0.2).
# Run ON the GPU box, after: source /etc/network_turbo
#   ./decompose.sh /root/in.png [out_dir]
set -euo pipefail

SRC="${1:?usage: decompose.sh <image> [out_dir]}"
OUT="${2:-/root/see-through/workspace/layerdiff_output}"
ST=/root/see-through
PY=/root/venv_st/bin/python

# Weights are downloaded once into /root/models (aria2, 8 connections, via the academic proxy).
# Mirrors that actually work from China:
#   pip  -> https://pypi.tuna.tsinghua.edu.cn/simple  (or aliyun)
#   git  -> https://ghfast.top/https://github.com/...
#   hf   -> hf-mirror.com  (slow on xet-backed big files; the proxy beats it)
[ -d /root/models/layerdiff ] || {
  echo "weights missing: run the aria2 download described in docs/playbook.md"; exit 1; }

cd "$ST"
HF_ENDPOINT=https://huggingface.co \
HF_HUB_ENABLE_HF_TRANSFER=0 \
"$PY" inference/scripts/inference_psd.py \
  --srcp "$SRC" --save_to_psd --tblr_split --disable_progressbar \
  --repo_id_layerdiff /root/models/layerdiff \
  --repo_id_depth /root/models/24yearsold_seethroughv0.0.1_marigold \
  --save_dir "$OUT"

echo "psd: $OUT/$(basename "${SRC%.*}").psd"
