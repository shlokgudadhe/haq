// Speech to text with Groq Whisper. The audio is held in memory only for this
// request and is never written to disk or logged.

import { postHandler } from '../lib/http.js';
import { env } from '../lib/llm.js';
import { speechUrl, speechHealth, localTranscribe } from '../lib/speech.js';

// Vocabulary hint only. No example facts, so noise cannot be "heard" as a story.
const PROMPTS = {
  hi: 'हक़ सरकारी योजना। पति, बेटी, बेटा, कक्षा, उम्र, साल, विधवा, ration card, BPL, pension, pregnant, school, gas.',
  en: 'Haq government schemes. Husband, daughter, son, class, age, widow, ration card, BPL, pension, pregnant, school.',
};
const EXT = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'mp4', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-m4a': 'm4a' };
// Whisper tends to invent these on silent or noisy clips.
const PHANTOM = /^(धन्यवाद|शुक्रिया|thank you( for watching)?|thanks for watching|subscribe|सब्सक्राइब( करें)?|\.+)[\s.!।]*$/i;

/** Judge from Whisper's own scores whether the clip was unclear. */
export function assess(result) {
  const text = String(result.text ?? '').trim();
  const segments = result.segments ?? [];
  const average = (key) => (segments.length ? segments.reduce((sum, s) => sum + (s[key] ?? 0), 0) / segments.length : 0);
  const lowConfidence =
    !text ||
    PHANTOM.test(text) ||
    (segments.length > 0 && average('no_speech_prob') > 0.6) ||
    (segments.length > 0 && average('avg_logprob') < -1);
  return { text: lowConfidence ? '' : text, lowConfidence };
}

export default postHandler('transcribe', { perMinute: 15, perDay: 300, maxBytes: 4_000_000 }, async (body) => {
  // Order: Groq Whisper (main, if a key is set) -> our own Whisper (only if it
  // is healthy) -> the app then falls back to the browser's speech recognition.
  const mime = String(body.mime || '').split(';')[0];
  if (typeof body.audio !== 'string' || !body.audio || !EXT[mime]) return { status: 400, error: 'bad_audio' };
  const language = body.language === 'en' ? 'en' : 'hi';
  const audio = Buffer.from(body.audio, 'base64');

  const engines = [];
  if (process.env.GROQ_API_KEY) engines.push(['groq', groqTranscribe]);
  if (speechUrl() && (await speechHealth()).stt) engines.push(['local', localTranscribe]);
  if (!engines.length) return { status: 503, error: 'not_configured' };

  let status = 502;
  for (const [engine, run] of engines) {
    try {
      return { ...assess(await run(audio, mime, language)), engine };
    } catch (err) {
      console.error('[transcribe]', engine, err.message);
      status = err.status || 502;
    }
  }
  return { status, error: 'stt_failed' };
});

async function groqTranscribe(audio, mime, language) {
  const form = new FormData();
  form.append('file', new Blob([audio], { type: mime }), `speech.${EXT[mime]}`);
  form.append('model', env('GROQ_STT_MODEL'));
  // With the English button on she may still speak Hindi, so let Whisper detect
  // the language instead of forcing English onto Hindi speech.
  if (language === 'hi') {
    form.append('language', language);
    form.append('prompt', PROMPTS[language]);
  }
  form.append('response_format', 'verbose_json');
  form.append('temperature', '0');
  const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: form,
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw Object.assign(new Error(`groq HTTP ${res.status}`), { status: res.status === 429 ? 429 : 502 });
  return res.json();
}
