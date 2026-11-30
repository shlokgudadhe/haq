import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Conversation, MAX_QUESTIONS } from '../public/js/conversation.js';
import { feeLine } from '../public/js/templates.js';

const { schemes } = JSON.parse(readFileSync(new URL('./fixtures/schemes.json', import.meta.url), 'utf8'));
const DEMO = 'Mera husband pichhle saal guzar gaya, do betiyan hain, ek chhathi class mein hai';
const said = (turn) => turn.messages.map((m) => m.hi).join(' | ');
const make = (over = {}) => {
  const c = new Conversation({ schemes, ...over });
  c.start();
  return c;
};

/** Answer follow-ups until the summary is read back. */
async function toConfirm(c, answers = {}) {
  let turn = await c.hear(DEMO);
  let asked = 0;
  while (c.state === 'followup' || c.state === 'confirmNumber') {
    if (c.state === 'confirmNumber') turn = await c.hear('haan');
    else {
      asked++;
      turn = await c.hear(answers[c.field] ?? { age: '42', has_ration_card: 'haan', bpl: 'haan', pregnant: 'nahi', children: 'haan' }[c.field]);
    }
  }
  return { turn, asked };
}

test('full demo conversation from greeting to sheet', async () => {
  const c = make();
  let turn = await c.hear(DEMO);
  assert.match(said(turn), /मुझे दुख है/);
  assert.equal(turn.expect.field, 'age');

  turn = await c.hear('bayalees');
  assert.match(said(turn), /आपने 42 कहा/);
  await c.hear('haan');
  await c.hear('haan'); // ration card
  await c.hear('haan'); // BPL
  turn = c.state === 'followup' ? await c.hear('nahi') : turn; // pregnancy
  assert.equal(c.state, 'confirm');

  turn = await c.hear('haan sahi hai');
  assert.ok(turn.results);
  assert.deepEqual(turn.results.schemeIds.sort(), ['gas_connection', 'girl_scholarship', 'widow_pension']);
  assert.match(said(turn), /योग्य लग रही हैं/);
  assert.match(said(turn), /₹9,000/);
  assert.match(said(turn), /मत देना/);
  assert.doesNotMatch(said(turn), /ज़रूर मिलेगा/);
  assert.equal(c.state, 'details');

  turn = await c.hear('haan');
  assert.ok(turn.messages.filter((m) => m.kind === 'doc').length >= 3);
  assert.ok(turn.messages.some((m) => m.kind === 'place'));

  await c.hear('nahi');
  turn = await c.hear('nahi');
  assert.equal(c.state, 'sheet');
  turn = await c.hear('haan');
  assert.equal(turn.openSheet.length, 3);
  assert.match(said(turn), /कभी भी वापस/);
});

test('never asks more than four questions', async () => {
  const c = make();
  const { asked } = await toConfirm(c);
  assert.ok(asked <= MAX_QUESTIONS, `asked ${asked}`);
});

test('after two unclear answers it offers tap buttons', async () => {
  const c = make();
  await c.hear(DEMO);
  let turn = await c.hear('kal bazaar gayi thi');
  assert.match(said(turn), /सरकारी योजनाओं/);
  assert.ok(!turn.expect.taps);
  turn = await c.hear('wahan bheed thi');
  assert.equal(turn.expect.taps, true);
  turn = await c.tap(50);
  assert.equal(c.fields.age, 50);
  assert.notEqual(turn.expect.field, 'age');
});

test('silence repeats the question only once', async () => {
  const c = make();
  assert.ok(c.silence());
  assert.equal(c.silence(), null);
});

test('noisy audio gets the "come closer" message', () => {
  const c = make();
  assert.match(said(c.notHeard()), /फ़ोन थोड़ा पास/);
});

test('she can correct the summary', async () => {
  const c = make();
  await toConfirm(c);
  let turn = await c.hear('nahi');
  assert.equal(c.state, 'change');
  turn = await c.hear('meri umar 62 hai');
  assert.equal(c.state, 'confirm');
  assert.equal(c.fields.age, 62);
  assert.match(said(turn), /62/);
});

test('a correction said together with "no" is applied at once', async () => {
  const c = make();
  await toConfirm(c);
  await c.hear('nahi, meri umar 45 saal hai');
  assert.equal(c.fields.age, 45);
  assert.equal(c.state, 'confirm');
});

test('a wrong number is asked again', async () => {
  const c = make();
  await c.hear(DEMO);
  await c.hear('24');
  const turn = await c.hear('nahi');
  assert.equal(turn.expect.field, 'age');
  await c.hear('42');
  await c.hear('haan');
  assert.equal(c.fields.age, 42);
});

test('"phir se bolo" asks the UI to replay', async () => {
  const c = make();
  assert.deepEqual(await c.hear('phir se bolo'), { replay: true });
});

test('returning user can ask what the pension needed', async () => {
  const c = make({ saved: { schemeIds: ['widow_pension'] } });
  const turn = await c.hear('pension ke liye kya chahiye tha?');
  assert.equal(turn.recalled, 'widow_pension');
  assert.match(said(turn), /मृत्यु प्रमाण पत्र/);
});

test('LLM wording is used but money and fee lines come from code', async () => {
  const phrase = async (_f, ids) => Object.fromEntries(ids.map((id) => [id, { hi: `LLM ${id}`, en: id }]));
  const c = make({ phrase });
  await toConfirm(c);
  const turn = await c.hear('haan');
  assert.match(said(turn), /LLM widow_pension/);
  assert.ok(turn.messages.some((m) => m.kind === 'total'));
  assert.ok(turn.messages.some((m) => m.kind === 'fee'));
});

test('a failing phrasing service falls back to templates', async () => {
  const c = make({ phrase: async () => { throw new Error('quota'); } });
  await toConfirm(c);
  const turn = await c.hear('haan');
  assert.match(said(turn), /विधवा पेंशन/);
});

test('"no fee" is only said when the data says the fee is zero', () => {
  const base = { name_hi: 'योजना', name_en: 'Scheme' };
  assert.match(feeLine([{ ...base, fee_inr: 0 }]).hi, /कोई फ़ीस नहीं/);
  assert.match(feeLine([{ ...base, fee_inr: 50 }]).hi, /₹50/);
  assert.doesNotMatch(feeLine([{ ...base, fee_inr: 50 }]).hi, /कोई फ़ीस नहीं/);
  assert.doesNotMatch(feeLine([{ ...base, fee_inr: null }]).hi, /कोई फ़ीस नहीं/);
});

test('the summary reads back children in correct Hindi', async () => {
  const c = make();
  const { turn } = await toConfirm(c);
  assert.match(said(turn), /आपकी दो बेटियाँ हैं, एक कक्षा 6 में है/);
});
