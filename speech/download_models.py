"""Fetch the voices and the speech-recognition model while the image is built,
so nothing needs downloading when the app runs."""

import os
import sys
import urllib.request

from faster_whisper import download_model

MODELS = os.environ.get("MODELS_DIR", "/models")
PIPER = "https://huggingface.co/rhasspy/piper-voices/resolve/main"


def voice(name: str):
    # "hi_IN-priyamvada-medium" lives at hi/hi_IN/priyamvada/medium/
    locale, speaker, quality = name.split("-")
    base = f"{PIPER}/{locale.split('_')[0]}/{locale}/{speaker}/{quality}/{name}"
    for suffix in (".onnx", ".onnx.json"):
        print(f"downloading {name}{suffix}", flush=True)
        urllib.request.urlretrieve(base + suffix, f"{MODELS}/voices/{name}{suffix}")


if __name__ == "__main__":
    os.makedirs(f"{MODELS}/voices", exist_ok=True)
    for name in sys.argv[2:]:
        voice(name)
    print(f"downloading whisper {sys.argv[1]}", flush=True)
    download_model(sys.argv[1], output_dir=f"{MODELS}/whisper")
