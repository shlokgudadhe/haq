// The self-hosted speech service (speech/ in Docker Compose): voice, listening
// and paper reading with no accounts or keys. Without SPEECH_URL (for example on
// Vercel) the app falls back to the cloud services and the phone's own voice.

export const speechUrl = () => process.env.SPEECH_URL?.replace(/\/$/, '') || null;

export async function speechHealth() {
  const base = speechUrl();
  const none = { tts: false, stt: false, ocr: false };
  if (!base) return none;
  try {
    const res = await fetch(`${base}/health`, { signal: AbortSignal.timeout(2000) });
    if (!res.ok) return none;
    const data = await res.json();
    return { tts: Boolean(data.tts?.length), stt: Boolean(data.stt), ocr: Boolean(data.ocr) };
  } catch {
    return none;
  }
}

async function call(path, body, type, timeoutMs) {
  const res = await fetch(`${speechUrl()}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': type },
    body,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`speech ${path} HTTP ${res.status}`);
  return res;
}

export async function synthesize(text, lang, rate) {
  const res = await call('/tts', JSON.stringify({ text, lang, rate }), 'application/json', 30_000);
  return Buffer.from(await res.arrayBuffer());
}

export async function localTranscribe(audio, mime, language) {
  return (await call(`/stt?language=${language}`, audio, mime, 60_000)).json();
}

export async function localPaper(image, mime) {
  return (await call('/paper', image, mime, 90_000)).json();
}
