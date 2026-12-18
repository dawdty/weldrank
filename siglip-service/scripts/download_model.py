"""Bake model weights into the image at build time (run from the Dockerfile).

Downloads only what AutoModel/AutoProcessor need into $HF_HOME so the
container can run with HF_HUB_OFFLINE=1.
"""

import os
import sys

from huggingface_hub import snapshot_download

model = sys.argv[1] if len(sys.argv) > 1 else os.environ.get("SIGLIP_MODEL", "google/siglip2-base-patch16-224")
path = snapshot_download(
    model,
    allow_patterns=["*.json", "*.safetensors", "tokenizer.model", "*.txt"],
)
print(f"downloaded {model} -> {path}")
