FROM python:3.12-slim

# Voice licences: priyamvada (Hindi) is CC BY-NC-SA 4.0, non-commercial use only.
# ljspeech (English) is public domain. Piper itself is GPL-3.0.
ARG VOICE_HI=hi_IN-priyamvada-medium
ARG VOICE_EN=en_US-ljspeech-medium
# base = faster, less accurate. small = default. medium = better Hindi, much slower.
ARG WHISPER_MODEL=small

ENV PYTHONUNBUFFERED=1 MODELS_DIR=/models VOICE_HI=$VOICE_HI VOICE_EN=$VOICE_EN

# Printed-text recognition for "read a paper", in Hindi and English.
RUN apt-get update \
 && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-hin tesseract-ocr-eng \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
RUN pip install --no-cache-dir piper-tts==1.8.0 faster-whisper==1.2.1

COPY download_models.py .
RUN python download_models.py "$WHISPER_MODEL" "$VOICE_HI" "$VOICE_EN" && rm -rf /root/.cache/huggingface

# av is pinned: version 16 and later removed an option faster-whisper 1.2.1
# uses, which breaks listening.
# If this download fails, the build still succeeds; the app then skips local
# listening and uses Groq or the browser instead.
RUN pip install --no-cache-dir --default-timeout=60 --retries 3 av==15.1.0 || echo "WARNING: av not pinned; local listening may fail"

COPY server.py spoken.py paper.py test_speech.py ./
RUN python -m unittest test_speech
ENV HF_HUB_OFFLINE=1
RUN useradd --system haq
USER haq

EXPOSE 8000
HEALTHCHECK --interval=10s --timeout=5s --start-period=90s --retries=6 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4)"
CMD ["python", "server.py"]
