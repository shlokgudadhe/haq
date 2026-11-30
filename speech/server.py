"""Haq speech service. Runs entirely on this machine, no accounts or keys:

  GET  /health                       -> {"tts": [...], "stt": true, "ocr": true}
  POST /tts   {"text","lang","rate"} -> audio/wav       (Piper voices)
  POST /stt?language=hi   (audio)    -> {"text", "segments"}   (faster-whisper)
  POST /paper             (image)    -> same JSON as /api/read-document (Tesseract)

Audio and images are held in memory for one request and never written to disk
or logged.
"""

import io
import json
import os
import threading
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from faster_whisper import WhisperModel
from piper import PiperVoice, SynthesisConfig

import paper
from spoken import spoken

MODELS = os.environ.get("MODELS_DIR", "/models")
VOICES = {
    "hi": os.environ.get("VOICE_HI", "hi_IN-priyamvada-medium"),
    "en": os.environ.get("VOICE_EN", "en_US-ljspeech-medium"),
}
MAX_BODY = 6_000_000
# Vocabulary hint only. No example facts, so noise cannot be "heard" as a story.
HINTS = {
    "hi": "हक़ सरकारी योजना। पति, बेटी, बेटा, कक्षा, उम्र, साल, विधवा, राशन कार्ड, BPL, पेंशन, गर्भवती, स्कूल, गैस।",
    "en": "Haq government schemes. Husband, daughter, son, class, age, widow, ration card, BPL, pension, pregnant, school.",
}

voices = {lang: PiperVoice.load(f"{MODELS}/voices/{name}.onnx") for lang, name in VOICES.items()}
whisper = WhisperModel(f"{MODELS}/whisper", device="cpu", compute_type="int8", cpu_threads=int(os.environ.get("THREADS", "4")))
# One job at a time per model keeps memory and timing predictable.
tts_lock = threading.Lock()
stt_lock = threading.Lock()


def synthesize(text: str, lang: str, rate: float) -> bytes:
    buffer = io.BytesIO()
    config = SynthesisConfig(length_scale=1.0 / min(max(rate, 0.5), 1.5))
    with tts_lock, wave.open(buffer, "wb") as wav_file:
        voices[lang].synthesize_wav(text, wav_file, syn_config=config)
    return buffer.getvalue()


def transcribe(audio: bytes, lang: str) -> dict:
    with stt_lock:
        segments, _ = whisper.transcribe(
            io.BytesIO(audio),
            language=lang,
            initial_prompt=HINTS[lang],
            beam_size=3,
            temperature=0.0,
            vad_filter=True,  # skips stretches that are only background noise
            condition_on_previous_text=False,
        )
        parts = list(segments)
    return {
        "text": "".join(s.text for s in parts).strip(),
        "segments": [{"no_speech_prob": s.no_speech_prob, "avg_logprob": s.avg_logprob} for s in parts],
    }


class Handler(BaseHTTPRequestHandler):
    def reply(self, status: int, body: bytes, kind: str = "application/json; charset=utf-8"):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def json(self, status: int, data: dict):
        self.reply(status, json.dumps(data, ensure_ascii=False).encode("utf-8"))

    def do_GET(self):
        if self.path == "/health":
            return self.json(200, {"tts": sorted(voices), "stt": True, "ocr": True})
        self.json(404, {"error": "not_found"})

    def do_POST(self):
        url = urlparse(self.path)
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > MAX_BODY:
            return self.json(413, {"error": "bad_size"})
        body = self.rfile.read(length)
        try:
            if url.path == "/tts":
                data = json.loads(body)
                lang = "en" if data.get("lang") == "en" else "hi"
                text = spoken(data.get("text", ""), lang)
                if not text:
                    return self.json(400, {"error": "empty"})
                return self.reply(200, synthesize(text, lang, float(data.get("rate", 0.95))), "audio/wav")
            if url.path == "/stt":
                lang = "en" if parse_qs(url.query).get("language") == ["en"] else "hi"
                return self.json(200, transcribe(body, lang))
            if url.path == "/paper":
                return self.json(200, paper.explain(paper.recognize(body)))
            self.json(404, {"error": "not_found"})
        except Exception as error:  # report the kind of failure, never her words
            print(f"[speech] {url.path} failed: {type(error).__name__}", flush=True)
            self.json(500, {"error": "speech_failed"})

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8000"))
    print(f"speech service ready on :{port} ({', '.join(VOICES.values())})", flush=True)
    ThreadingHTTPServer(("0.0.0.0", port), Handler).serve_forever()
