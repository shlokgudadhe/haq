// Calls to our serverless functions, with on-device fallbacks so a conversation
// never dead-ends.

import { extractWithKeywords, hasUsefulFields } from './keywords.js';

export const services = { stt: false, tts: false, llm: false, vision: false };

async function post(path, body, timeoutMs = 25000) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `HTTP ${res.status}`), { status: res.status });
  return data;
}

export async function checkServices() {
  try {
    const res = await fetch('/api/health', { signal: AbortSignal.timeout(5000) });
    if (res.ok) Object.assign(services, await res.json());
  } catch {
    // Offline or no server: stay with on-device fallbacks.
  }
  return services;
}

export const toBase64 = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

export async function transcribe(blob, language) {
  return post('/api/transcribe', { audio: await toBase64(blob), mime: blob.type, language });
}

export async function extract(text, known) {
  if (services.llm && navigator.onLine) {
    try {
      const { fields } = await post('/api/extract', { transcript: text, known: hasUsefulFields(known) ? known : null });
      if (fields) return fields;
    } catch (err) {
      console.warn('extract failed, using keywords', err.message);
    }
  }
  return extractWithKeywords(text);
}

export async function phrase(fields, schemeIds, language) {
  if (!services.llm || !navigator.onLine) return null;
  const { texts } = await post('/api/respond', { fields, schemeIds, language }, 20000);
  return texts ?? null;
}

/** Ask the AI service what she meant, or to answer her own question. */
export async function converse(said, context) {
  if (!services.llm || !navigator.onLine) return null;
  return post('/api/converse', { said, context }, 15000);
}

export const readDocument =(image, mime) => post('/api/read-document', { image, mime }, 40000);
