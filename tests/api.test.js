import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { readFileSync } from 'node:fs';
import { askJson } from '../lib/llm.js';
import { sanitizeFields } from '../lib/fields.js';
import { isSafeSchemeText, maskAadhaar } from '../lib/guard.js';
import { rateLimit } from '../lib/http.js';
import { assess } from '../api/transcribe.js';
import extract from '../api/extract.js';
import respond from '../api/respond.js';
import transcribe from '../api/transcribe.js';

// Tests must never reach the real services.
delete process.env.GEMINI_API_KEY;
delete process.env.GROQ_API_KEY;

let ip = 0;
async function call(handler, body, method = 'POST') {
  const req = Readable.from([Buffer.from(JSON.stringify(body))]);
  Object.assign(req, { method, headers: { 'x-real-ip': `test-${ip++}` } });
  const out = { headers: {} };
  await handler(req, { setHeader: (k, v) => (out.headers[k] = v), set statusCode(s) { out.status = s; }, end: (b) => (out.body = JSON.parse(b)) });
  return out;
}

const reply = (text) => ({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text }] } }], choices: [{ message: { content: text } }] }) });

test('Gemini is tried first and Groq takes over when it fails', async (t) => {
  process.env.GEMINI_API_KEY = 'test';
  process.env.GROQ_API_KEY = 'test';
  t.after(() => { delete process.env.GEMINI_API_KEY; delete process.env.GROQ_API_KEY; });
  const urls = [];
  const fetcher = async (url) => {
    urls.push(url);
    return url.includes('googleapis') ? { ok: false, status: 429 } : reply('{"ok":1}');
  };
  const result = await askJson({ system: 's', user: 'u' }, (x) => x, fetcher);
  assert.deepEqual(result.data, { ok: 1 });
  assert.match(result.source, /^groq:/);
  assert.match(urls[0], /googleapis/);
});

test('a malformed answer is retried once', async (t) => {
  process.env.GROQ_API_KEY = 'test';
  t.after(() => delete process.env.GROQ_API_KEY);
  let calls = 0;
  const result = await askJson({ system: 's', user: 'u' }, (x) => x, async () => reply(++calls === 1 ? 'oops' : '```json\n{"a":2}\n```'));
  assert.equal(calls, 2);
  assert.equal(result.data.a, 2);
});

test('doubtful model values become unknown', () => {
  const f = sanitizeFields({ age: '42', marital_status: 'sad', bpl: 'yes', children: [{ relation: 'x', class: 44 }] });
  assert.equal(f.age, null);
  assert.equal(f.marital_status, 'unknown');
  assert.equal(f.bpl, null);
  assert.deepEqual(f.children, [{ relation: 'unknown', age: null, in_school: null, class: null }]);
});

test('wording guard blocks invented amounts and promises', () => {
  const fixture = JSON.parse(readFileSync(new URL('./fixtures/schemes.json', import.meta.url), 'utf8'));
  const widow = fixture.schemes.find((s) => s.id === 'widow_pension');
  assert.ok(isSafeSchemeText('विधवा पेंशन: हर महीने लगभग ₹500। यह गरीब परिवार की विधवा महिला के लिए है।', widow));
  assert.ok(isSafeSchemeText('Widow Pension: about ₹500 a month. You seem to be eligible.', widow));
  assert.ok(!isSafeSchemeText('Widow Pension: ₹2000 a month.', widow));
  assert.ok(!isSafeSchemeText('Widow Pension: you will get ₹500 a month.', widow));
  assert.ok(!isSafeSchemeText('विधवा पेंशन: आपको हर महीने ₹500 मिलेंगे।', widow));
  assert.ok(!isSafeSchemeText('विधवा पेंशन में दो हज़ार रुपये हैं।', widow));
  assert.ok(!isSafeSchemeText('One. Two. Three.', widow));
});

test('Aadhaar-like numbers are hidden', () => {
  assert.equal(maskAadhaar('number 1234 5678 9012 here'), 'number XXXX XXXX XXXX here');
  assert.equal(maskAadhaar('१२३४५६७८९०१२'), 'XXXX XXXX XXXX');
  assert.equal(maskAadhaar('pay ₹5000'), 'pay ₹5000');
});

test('noisy or invented transcripts are flagged', () => {
  assert.equal(assess({ text: 'धन्यवाद।' }).lowConfidence, true);
  assert.equal(assess({ text: 'abc', segments: [{ no_speech_prob: 0.9, avg_logprob: -0.2 }] }).lowConfidence, true);
  assert.equal(assess({ text: 'abc', segments: [{ no_speech_prob: 0.1, avg_logprob: -1.6 }] }).lowConfidence, true);
  assert.deepEqual(assess({ text: ' haan ', segments: [{ no_speech_prob: 0.05, avg_logprob: -0.3 }] }), { text: 'haan', lowConfidence: false });
});

test('rate limit stops a flood', () => {
  const now = 1_000_000;
  assert.ok(rateLimit('k', 2, 3, now));
  assert.ok(rateLimit('k', 2, 3, now));
  assert.ok(!rateLimit('k', 2, 3, now));
  assert.ok(rateLimit('k', 2, 3, now + 61_000));
  assert.ok(!rateLimit('k', 2, 3, now + 130_000));
});

test('without keys: extract falls back to keywords, others say so', async () => {
  const e = await call(extract, { transcript: 'mere pati guzar gaye, umar meri 40 hai' });
  assert.equal(e.status, 200);
  assert.equal(e.body.source, 'keywords');
  assert.equal(e.body.fields.marital_status, 'widowed');
  assert.equal((await call(respond, { schemeIds: ['widow_pension'] })).status, 503);
  assert.equal((await call(transcribe, { audio: 'AA==', mime: 'audio/webm' })).status, 503);
  assert.equal((await call(extract, {}, 'GET')).status, 405);
  assert.equal((await call(respond, { schemeIds: ['made_up'] })).status, 400);
});

test('server voice says so when the speech service is not set up', async () => {
  const { default: speak } = await import('../api/speak.js');
  delete process.env.SPEECH_URL;
  assert.equal((await call(speak, { text: 'नमस्ते', lang: 'hi' })).status, 503);
  assert.equal((await call(speak, { text: '' })).status, 400);
});
