import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Conversation } from '../public/js/conversation.js';
import { detectQuestion, withoutSchemeNames } from '../public/js/questions.js';
import { checkAnswer, ELIGIBILITY_CLAIM } from '../api/converse.js';

const { schemes } = JSON.parse(readFileSync(new URL('./fixtures/schemes.json', import.meta.url), 'utf8'));
const DEMO = 'Mera husband pichhle saal guzar gaya, do betiyan hain, ek chhathi class mein hai';
const said = (turn) => turn.messages.map((m) => m.hi).join(' | ');
const saidEn = (turn) => turn.messages.map((m) => m.en).join(' | ');
const last = (turn) => turn.messages.at(-1);
const make = (over = {}) => {
  const c = new Conversation({ schemes, ...over });
  c.start();
  return c;
};

async function toResults(c) {
  await c.hear(DEMO);
  for (const answer of ['42', 'haan', 'haan', 'haan', 'nahi']) {
    if (c.state === 'confirm') break;
    await c.hear(answer);
  }
  return c.hear('haan sahi hai');
}

test('questions are told apart from answers', () => {
  assert.equal(detectQuestion('BPL kya hota hai?').topic, 'bpl');
  assert.equal(detectQuestion('gas ke liye kaagaz kya chahiye').topic, 'documents');
  assert.equal(detectQuestion('gas ke liye kaagaz kya chahiye').schemeId, 'gas_connection');
  assert.equal(detectQuestion('pension kitna milega').topic, 'money');
  assert.equal(detectQuestion('कहाँ जाना होगा').topic, 'place');
  assert.equal(detectQuestion('where do I go?').topic, 'place');
  assert.equal(detectQuestion('kya isme paise lagenge').topic, 'fee');
  for (const answer of ['haan', 'nahi', 'bayalees', 'haan hai', 'mere pati nahi rahe']) assert.equal(detectQuestion(answer), null, answer);
});

test('a question mid-flow is answered, then the same question is asked again', async () => {
  const c = make();
  await c.hear(DEMO);
  await c.hear('42');
  await c.hear('haan'); // age confirmed; now asking about the ration card
  const before = c.question.line;
  const turn = await c.hear('BPL kya hota hai?');
  assert.match(said(turn), /गरीब परिवारों की सूची/);
  assert.deepEqual(last(turn), before);
  assert.equal(turn.aside, true);
  assert.equal(c.state, 'followup');
  await c.hear('haan'); // answering still works afterwards
  assert.equal(c.fields.has_ration_card, true);
});

test('questions during results are answered from the data', async () => {
  const c = make();
  await toResults(c);
  let turn = await c.hear('gas ke liye kaagaz kya chahiye?');
  assert.match(said(turn), /आधार कार्ड/);
  assert.equal(c.state, 'topic');
  turn = await c.hear('aage');
  assert.equal(c.state, 'details');
  turn = await c.hear('kya mujhe pakka milega?');
  assert.match(said(turn), /आख़िरी फ़ैसला दफ़्तर करेगा/);
  turn = await c.hear('isme fees lagegi kya?');
  assert.match(said(turn), /कोई फ़ीस नहीं/);
});

test('a question in her story does not stop the story', async () => {
  const c = make();
  const turn = await c.hear('mere pati nahi rahe, mujhe kya milega?');
  assert.equal(c.fields.marital_status, 'widowed');
  assert.match(said(turn), /मैं यह भी बताऊँगी/);
  assert.equal(c.state, 'followup');
});

test('asking about the widow pension does not make her a widow', async () => {
  assert.doesNotMatch(withoutSchemeNames('vidhwa pension kya hai'), /vidhwa/);
  const c = make();
  const turn = await c.hear('vidhwa pension kya hai?');
  assert.equal(c.fields.marital_status, 'unknown');
  assert.match(said(turn), /विधवा पेंशन/);
  await c.hear('aage');
  assert.equal(c.state, 'describe');
});

test('extra facts given with an answer are kept', async () => {
  const c = make();
  await c.hear(DEMO);
  await c.hear('42');
  await c.hear('haan');
  assert.equal(c.field, 'has_ration_card');
  await c.hear('nahi, lekin hum BPL mein hain');
  assert.equal(c.fields.has_ration_card, false);
  assert.equal(c.fields.bpl, true);
  assert.notEqual(c.field, 'bpl'); // not asked again
});

test('the chosen language is used even if she speaks the other one', async () => {
  const c = make({ language: 'en' });
  const turn = await c.hear('मेरे पति गुज़र गए, दो बेटियाँ हैं');
  assert.equal(turn.language, 'en');
  const hindi = make({ language: 'hi' });
  assert.equal((await hindi.hear('My husband died last year')).language, 'hi');
  assert.match(saidEn(turn), /How old are you/);
});

test('the AI service can turn an unusual answer into a real one', async () => {
  const ask = async () => ({ answer: 'yes', reply: null });
  const c = make({ ask });
  await c.hear(DEMO);
  await c.hear('42');
  await c.hear('haan');
  await c.hear('woh peela wala card toh rakha hai ghar mein');
  assert.equal(c.fields.has_ration_card, true);
});

test('the AI service answers questions keywords do not cover, and its failure is harmless', async () => {
  const c = make({ ask: async () => ({ answer: null, reply: { hi: 'उत्तर', en: 'Answer' } }) });
  await c.hear(DEMO);
  const turn = await c.hear('mausam kaisa rahega kal?');
  assert.match(said(turn), /उत्तर/);
  assert.equal(c.field, 'age');
  const broken = make({ ask: async () => { throw new Error('down'); } });
  await broken.hear(DEMO);
  assert.match(said(await broken.hear('BPL kya hota hai?')), /गरीब परिवारों/);
});

test('only answers that fit the question are accepted from the AI service', () => {
  assert.equal(checkAnswer('yes', 'bpl'), 'yes');
  assert.equal(checkAnswer('maybe', 'bpl'), null);
  assert.equal(checkAnswer(42, 'age'), 42);
  assert.equal(checkAnswer('42', 'age'), null);
  assert.equal(checkAnswer('yes', 'change'), null);
});

test('with a language model, every reply is read by it first', async () => {
  const seen = [];
  const ask = async (said) => {
    seen.push(said);
    return said.includes('purana') ? { answer: 'yes', reply: { hi: 'ठीक है।', en: 'All right.' } } : null;
  };
  const c = make({ ask });
  await c.hear(DEMO);
  await c.hear('42');
  await c.hear('haan');
  const turn = await c.hear('haan ek purana sa card hai, pila wala');
  assert.equal(c.fields.has_ration_card, true);
  assert.match(said(turn), /ठीक है/);
  assert.deepEqual(seen, ['haan ek purana sa card hai, pila wala']); // short answers skip the model
});

test('a question mentioning BPL does not record that she lacks it', async () => {
  const c = make({ ask: async () => ({ answer: null, reply: { hi: 'गरीब परिवारों की सूची।', en: 'List of poor families.' } }) });
  await c.hear(DEMO);
  await c.hear('42');
  await c.hear('haan');
  await c.hear('arre ye BPL kya cheez hoti hai mujhe samajh nahi aaya');
  assert.equal(c.fields.bpl, null);
});

test('a question the model also labels "no" does not skip the scheme', async () => {
  const ask = async () => ({ answer: 'no', reply: { hi: 'आधार कार्ड।', en: 'Aadhaar card.' } });
  const c = make({ ask });
  await toResults(c);
  const index = c.index;
  await c.hear('mujhe isme kya kya le jaana padega bhai');
  assert.equal(c.index, index);
  await c.hear('nahi, rehne dijiye abhi mujhe');
  assert.equal(c.index, index + 1);
});

test('asking a question never counts as "I do not know"', async () => {
  const ask = async () => ({ answer: 'unsure', reply: { hi: 'ब्लॉक कार्यालय।', en: 'Block office.' } });
  const c = make({ ask });
  await toResults(c);
  const index = c.index;
  const turn = await c.hear('iske liye mujhe kis jagah jaana padega bhai');
  assert.equal(c.index, index);
  assert.equal(c.state, 'details');
  assert.match(said(turn), /ब्लॉक कार्यालय/);
});

test('a correction at the summary still works when a language model is set up', async () => {
  const c = make({ ask: async (_said, ctx) => (ctx.field === 'confirm' ? { answer: 'no', reply: null } : null) });
  await c.hear(DEMO);
  for (const a of ['42', 'haan', 'haan', 'haan', 'nahi']) if (c.state !== 'confirm') await c.hear(a);
  assert.equal(c.state, 'confirm');
  await c.hear('nahi, umar 45 hai');
  assert.equal(c.fields.age, 45);
  assert.equal(c.state, 'confirm');
});

test('she changes the topic: Haq stays on it until she says next, then returns', async () => {
  const c = make();
  await toResults(c); // discussing the widow pension
  let turn = await c.hear('gas wale ke baare mein batao');
  assert.equal(turn.topic, true);
  assert.equal(turn.focusId, 'gas_connection');
  turn = await c.hear('isme fees lagti hai kya?');
  assert.equal(c.state, 'topic');
  assert.equal(c.focus, 'gas_connection');
  turn = await c.hear('kitna milega?');
  assert.equal(c.focus, 'gas_connection'); // still the gas scheme, not the pension
  assert.match(said(turn), /गैस/);
  turn = await c.hear('kaagaz bataiye');
  assert.ok(turn.messages.some((m) => m.kind === 'doc'));
  turn = await c.hear('aage');
  assert.equal(turn.resumeMain, true);
  assert.match(said(turn), /विधवा पेंशन के लिए कागज़/);
  await c.hear('nahi'); // widow papers
  await c.hear('nahi'); // scholarship papers
  assert.equal(c.state, 'sheet'); // gas was already covered, so it is not repeated
});

test('"ruko" pauses', async () => {
  const c = make();
  assert.deepEqual(await c.hear('ruko'), { pause: true });
});

test('asking for papers in her own words shows the picture list, even via the AI', async () => {
  const ask = async () => ({ answer: null, reply: { hi: 'ये कागज़ लगेंगे।', en: 'These papers.' }, show: 'documents', scheme_id: 'widow_pension' });
  const c = make({ ask });
  await toResults(c);
  const turn = await c.hear('mujhe kya kya kavijat lagenge is yojana ka labh uthane ke liye');
  assert.ok(turn.messages.filter((m) => m.kind === 'doc').length >= 5);
});

test('the AI gets the recent conversation and the photographed paper', async () => {
  let seen;
  const c = make({ ask: async (_s, ctx) => { seen = ctx; return null; } });
  c.note('her', 'mere pati nahi rahe');
  c.paper = { type: 'Scheme page', said: 'Widow pension website' };
  await c.hear(DEMO);
  await c.hear('42');
  await c.hear('is chitra mein kaunsi website hai');
  assert.equal(seen.recent[0].text, 'mere pati nahi rahe');
  assert.equal(seen.paper.type, 'Scheme page');
});

test('asking to hear all her schemes again repeats the results', async () => {
  const c = make({ ask: async () => ({ answer: null, reply: null, show: 'schemes' }) });
  await toResults(c);
  const turn = await c.hear('mujhe fir se saari yojanaon ke baare mein bataiye');
  assert.ok(turn.results);
  assert.ok(turn.messages.some((m) => m.kind === 'total'));
  assert.equal(turn.messages.filter((m) => m.kind === 'scheme').length, 3);
});

test('yes plus a papers request shows the papers only once', async () => {
  const c = make({ ask: async () => ({ answer: 'yes', reply: null, show: 'documents', scheme_id: 'widow_pension' }) });
  await toResults(c);
  const turn = await c.hear('haan ji zaroor sunaiye kaagaz');
  const intros = turn.messages.filter((m) => /ये कागज़ ले जाइए/.test(m.hi)).length;
  assert.equal(intros, 1);
});
