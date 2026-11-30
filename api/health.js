import { send } from '../lib/http.js';
import { speechHealth } from '../lib/speech.js';

// Tells the app which services are ready, never the keys themselves.
export default async function handler(req, res) {
  const groq = Boolean(process.env.GROQ_API_KEY);
  const gemini = Boolean(process.env.GEMINI_API_KEY);
  const local = await speechHealth();
  send(res, 200, {
    stt: groq || local.stt,
    tts: local.tts,
    llm: gemini || groq,
    vision: gemini || groq || local.ocr,
  });
}
