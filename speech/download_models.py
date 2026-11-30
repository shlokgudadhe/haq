"""Fetch the voices and the speech-recognition model while the image is built,
so nothing needs downloading when the app runs. Retries, because large
downloads over flaky connections sometimes drop."""

import os
import shutil
import sys
import time

from faster_whisper import download_model
from huggingface_hub import hf_hub_download

MODELS = os.environ.get("MODELS_DIR", "/models")
ATTEMPTS = 5


def retry(what, task):
    for attempt in range(1, ATTEMPTS + 1):
        try:
            return task()
        except Exception as error:  # network errors come in many types
            if attempt == ATTEMPTS:
                raise
            wait = 5 * attempt
            print(f"{what}: {type(error).__name__}, retrying in {wait}s ({attempt}/{ATTEMPTS})", flush=True)
            time.sleep(wait)


def voice(name: str):
    # "hi_IN-priyamvada-medium" lives at hi/hi_IN/priyamvada/medium/
    locale, speaker, quality = name.split("-")
    folder = f"{locale.split('_')[0]}/{locale}/{speaker}/{quality}"
    for suffix in (".onnx", ".onnx.json"):
        print(f"downloading {name}{suffix}", flush=True)
        path = retry(name, lambda: hf_hub_download("rhasspy/piper-voices", f"{folder}/{name}{suffix}"))
        shutil.copy(path, f"{MODELS}/voices/{name}{suffix}")


if __name__ == "__main__":
    os.makedirs(f"{MODELS}/voices", exist_ok=True)
    for name in sys.argv[2:]:
        voice(name)
    print(f"downloading whisper {sys.argv[1]}", flush=True)
    retry("whisper", lambda: download_model(sys.argv[1], output_dir=f"{MODELS}/whisper"))
