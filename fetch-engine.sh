#!/usr/bin/env bash
# Downloads the open-source speech engine (about 360 MB: two speech models and a voice model) into ./engine and checks it is unaltered.
# Versions are pinned. GitHub runs this when it publishes; nobody needs to run it by hand.
set -euo pipefail
cd "$(dirname "$0")"
js=https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1
hf=https://huggingface.co/onnx-community
mkdir -p engine
get() { curl -fsSL --retry 3 "$1" -o "engine/$2"; }
for f in transformers.min.js ort-wasm-simd-threaded.jsep.mjs ort-wasm-simd-threaded.jsep.wasm; do get "$js/dist/$f" "$f"; done
get "$js/LICENSE" LICENSE
for m in whisper-base.en/51eefc0af78b103839eda9e7e4f4186acc6517fe whisper-small.en/482fb8ba081b6e906f92efe103622316b2a0cc69; do
  name=${m%/*}; mkdir -p "engine/models/$name/onnx"
  for f in config.json generation_config.json preprocessor_config.json tokenizer.json tokenizer_config.json onnx/encoder_model_quantized.onnx onnx/decoder_model_merged_quantized.onnx; do get "$hf/$name/resolve/${m#*/}/$f" "models/$name/$f"; done
done
voice=https://huggingface.co/onnx-community/wespeaker-voxceleb-resnet34-LM/resolve/6a61a1833ff2583aabeba044f5c8221f00b67ceb
mkdir -p engine/models/wespeaker/onnx
for f in config.json preprocessor_config.json onnx/model_quantized.onnx; do get "$voice/$f" "models/wespeaker/$f"; done
cd engine && sha256sum -c ../engine.sha256
# GitHub refuses files over 100 MB, so the one that is larger is cut in two; transcriber.js puts it back together.
big=models/whisper-small.en/onnx/decoder_model_merged_quantized.onnx
split -b 80M -d -a 1 "$big" "$big.part" && rm "$big"
too_big=$(find . -type f -size +99999999c)
if [ -n "$too_big" ]; then echo "Too large for GitHub: $too_big"; exit 1; fi
