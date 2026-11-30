// Which service is tried first, and what happens when each one fails.
// All outside services are replaced with fakes; nothing goes over the network.

import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import transcribe from '../api/transcribe.js';
import readDocument from '../api/read-document.js';
import converse, { ELIGIBILITY_CLAIM } from '../api/converse.js';

let ip = 0;
async function call(handler, body) {
  const req = Readable.from([Buffer.from(JSON.stringify(body))]);
  Object.assign(req, { method: 'POST', headers: { 'x-real-ip': `fallback-${ip++}` } });
  const out = {};
  await handler(req, { setHeader() {}, set statusCode(s) { out.status = s; }, end: (b) => (out.body = JSON.parse(b)) });
  return out;
}

const json = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });
const AUDIO = { audio: Buffer.from('fake audio').toString('base64'), mime: 'audio/webm', language: 'hi' };
const IMAGE = { image: Buffer.from('fake image').toString('base64'), mime: 'image/jpeg' };
const PAPER = {
  readable: true, doc_type: 'Notice', summary_spoken_hi: 'यह बिजली का बिल है। आधार 1234 5678 9012', action_needed: '',
  deadline: null, amount: null, scam_warning: false, display_en: 'Electricity bill',
};

/** Run a test with given env vars and a fake fetch that routes by URL. */
async function withServices(env, routes, run) {
  const saved = { fetch: globalThis.fetch, env: { ...process.env } };
  for (const key of ['GROQ_API_KEY', 'GEMINI_API_KEY', 'SPEECH_URL']) delete process.env[key];
  Object.assign(process.env, env);
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    const route = Object.entries(routes).find(([part]) => String(url).includes(part));
    if (!route) throw new Error(`unexpected call ${url}`);
    return route[1]();
  };
  try {
    await run(calls);
  } finally {
    globalThis.fetch = saved.fetch;
    process.env = saved.env;
  }
}

const groqHeard = () => json({ text: 'मेरे पति नहीं रहे', segments: [{ no_speech_prob: 0.05, avg_logprob: -0.3 }] });
const localHeard = () => json({ text: 'बयालीस', segments: [{ no_speech_prob: 0.05, avg_logprob: -0.3 }] });
const healthy = () => json({ tts: ['hi'], stt: true, ocr: true });

test('listening: Groq Whisper is used first when its key is set', () =>
  withServices({ GROQ_API_KEY: 'k', SPEECH_URL: 'http://speech' }, { 'api.groq.com': groqHeard, '/health': healthy, '/stt': localHeard }, async (calls) => {
    const { body } = await call(transcribe, AUDIO);
    assert.equal(body.engine, 'groq');
    assert.equal(body.text, 'मेरे पति नहीं रहे');
    assert.ok(!calls.some((c) => c.includes('/stt')));
  }));

test('listening: falls back to local Whisper when Groq fails', () =>
  withServices({ GROQ_API_KEY: 'k', SPEECH_URL: 'http://speech' }, { 'api.groq.com': () => json({}, 429), '/health': healthy, '/stt': localHeard }, async () => {
    const { body } = await call(transcribe, AUDIO);
    assert.equal(body.engine, 'local');
    assert.equal(body.text, 'बयालीस');
  }));

test('listening: an unhealthy local service is skipped, so the browser takes over', () =>
  withServices({ SPEECH_URL: 'http://speech' }, { '/health': () => json({}, 503), '/stt': localHeard }, async (calls) => {
    const { status } = await call(transcribe, AUDIO);
    assert.equal(status, 503); // the app then uses browser speech recognition
    assert.ok(!calls.some((c) => c.includes('/stt')));
  }));

test('listening: with nothing set up the app is told to use the browser', () =>
  withServices({}, {}, async () => {
    assert.equal((await call(transcribe, AUDIO)).status, 503);
  }));

test('paper: Gemini first, Aadhaar hidden', () =>
  withServices({ GEMINI_API_KEY: 'k', GROQ_API_KEY: 'k', SPEECH_URL: 'http://speech' }, {
    googleapis: () => json({ candidates: [{ content: { parts: [{ text: JSON.stringify(PAPER) }] } }] }),
  }, async (calls) => {
    const { body } = await call(readDocument, IMAGE);
    assert.match(body.source, /^gemini:/);
    assert.match(body.summary_spoken_hi, /XXXX XXXX XXXX/);
    assert.equal(calls.length, 1);
  }));

test('paper: Groq vision when Gemini fails, then Tesseract when both fail', async () => {
  await withServices({ GEMINI_API_KEY: 'k', GROQ_API_KEY: 'k', SPEECH_URL: 'http://speech' }, {
    googleapis: () => json({}, 429),
    'api.groq.com': () => json({ choices: [{ message: { content: JSON.stringify(PAPER) } }] }),
  }, async () => {
    assert.match((await call(readDocument, IMAGE)).body.source, /^groq:/);
  });
  await withServices({ GEMINI_API_KEY: 'k', GROQ_API_KEY: 'k', SPEECH_URL: 'http://speech' }, {
    googleapis: () => json({}, 500),
    'api.groq.com': () => json({}, 500),
    '/paper': () => json({ ...PAPER, scam_warning: true }),
  }, async () => {
    const { body } = await call(readDocument, IMAGE);
    assert.equal(body.source, 'ocr');
    assert.equal(body.scam_warning, true);
  });
});

test('understanding: Gemini first, Groq second; eligibility claims before results are dropped', async () => {
  const reply = (text) => JSON.stringify({ answer: 'yes', reply_hi: text, reply_en: text });
  await withServices({ GEMINI_API_KEY: 'k', GROQ_API_KEY: 'k' }, {
    googleapis: () => json({}, 500),
    'api.groq.com': () => json({ choices: [{ message: { content: reply('BPL means poor families.') } }] }),
  }, async () => {
    const { body } = await call(converse, { said: 'haan, BPL kya hai', context: { field: 'bpl' } });
    assert.match(body.source, /^groq:/);
    assert.equal(body.answer, 'yes');
    assert.equal(body.reply.en, 'BPL means poor families.');
  });
  await withServices({ GEMINI_API_KEY: 'k' }, {
    googleapis: () => json({ candidates: [{ content: { parts: [{ text: reply('You are eligible for the pension.') }] } }] }),
  }, async () => {
    const { body } = await call(converse, { said: 'kya mujhe pension milegi', context: { field: 'age' } });
    assert.equal(body.reply, null);
  });
  assert.ok(ELIGIBILITY_CLAIM.test('आप पेंशन के लिए योग्य हैं'));
  assert.ok(!ELIGIBILITY_CLAIM.test('BPL सूची गरीब परिवारों की सूची है'));
});
