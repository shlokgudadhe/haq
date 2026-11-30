// Haq's voice, made on the server so the phone needs no voice installed.

import { postHandler } from '../lib/http.js';
import { speechUrl, synthesize } from '../lib/speech.js';

export default postHandler('speak', { perMinute: 150, perDay: 4000, maxBytes: 8_000 }, async (body) => {
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text || text.length > 600) return { status: 400, error: 'bad_text' };
  if (!speechUrl()) return { status: 503, error: 'not_configured' };
  const lang = body.lang === 'en' ? 'en' : 'hi';
  const rate = Number.isFinite(body.rate) ? Math.min(Math.max(body.rate, 0.5), 1.5) : 0.95;
  return { raw: await synthesize(text, lang, rate), type: 'audio/wav' };
});
