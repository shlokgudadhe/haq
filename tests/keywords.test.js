import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractWithKeywords, parseNumber, parseYesNo, isRepeatCommand, recallScheme, detectLanguage, mergeFields,
} from '../public/js/keywords.js';

const relations = (children) => children.map((c) => c.relation);

test('the demo sentence in Hinglish', () => {
  const f = extractWithKeywords('Mera husband pichhle saal guzar gaya, do betiyan hain, ek chhathi class mein hai');
  assert.equal(f.marital_status, 'widowed');
  assert.deepEqual(relations(f.children), ['daughter', 'daughter']);
  assert.equal(f.children[0].class, 6);
  assert.equal(f.age, null);
});

test('the same sentence in Devanagari', () => {
  const f = extractWithKeywords('मेरे पति पिछले साल गुज़र गए। मेरी दो बेटियाँ हैं, एक छठी कक्षा में है।');
  assert.equal(f.marital_status, 'widowed');
  assert.equal(f.children.length, 2);
  assert.equal(f.children[0].class, 6);
});

test('English description', () => {
  const f = extractWithKeywords('My husband died last year. I have two daughters, one is in Class 6.');
  assert.equal(f.marital_status, 'widowed');
  assert.equal(f.children.length, 2);
  assert.equal(f.children[0].class, 6);
  assert.equal(f.language_mix, 'en');
});

test('dialect words for death', () => {
  for (const text of ['mere pati nahi rahe', 'husband expire ho gaye', 'aadmi guzar gaye', 'घरवाले चल बसे', 'main vidhwa hoon']) {
    assert.equal(extractWithKeywords(text).marital_status, 'widowed', text);
  }
});

test('another relative dying does not make her a widow', () => {
  assert.notEqual(extractWithKeywords('mere pitaji guzar gaye').marital_status, 'widowed');
});

test('her age is not confused with a child age', () => {
  const f = extractWithKeywords('meri umar bayalees saal hai aur meri beti 12 saal ki hai');
  assert.equal(f.age, 42);
  assert.equal(f.children[0].age, 12);
});

test('her age inside an unpunctuated sentence', () => {
  assert.equal(extractWithKeywords('meri umar 35 hai meri beti class 4 mein padhti hai').age, 35);
});

test('"two years ago" is not an age', () => {
  assert.equal(extractWithKeywords('pati 20 saal pehle guzar gaye').age, null);
});

test('ration card, BPL and pregnancy with negation', () => {
  const f = extractWithKeywords('mere paas ration card nahi hai, main pregnant hoon');
  assert.equal(f.has_ration_card, false);
  assert.equal(f.pregnant, true);
  assert.equal(extractWithKeywords('hamare paas BPL ration card hai').bpl, true);
  assert.equal(extractWithKeywords('hamare paas BPL ration card hai').has_ration_card, true);
});

test('numbers in digits, Hindi words and English words', () => {
  assert.equal(parseNumber('42'), 42);
  assert.equal(parseNumber('४२ साल'), 42);
  assert.equal(parseNumber('bayalees saal'), 42);
  assert.equal(parseNumber('पैंतालीस'), 45);
  assert.equal(parseNumber('forty two'), 42);
  assert.equal(parseNumber('pata nahi'), null);
});

test('yes, no and unsure', () => {
  for (const s of ['haan', 'हाँ जी', 'ji bilkul', 'yes', 'sahi hai', 'theek hai na', 'hai']) assert.equal(parseYesNo(s), 'yes', s);
  for (const s of ['nahi', 'नहीं है', 'ji nahi', 'no', 'galat hai', 'sahi nahi hai']) assert.equal(parseYesNo(s), 'no', s);
  assert.equal(parseYesNo('pata nahi'), 'unsure');
  assert.equal(parseYesNo('aaj mausam accha lag raha tha bahar'), null);
});

test('commands and recall', () => {
  assert.ok(isRepeatCommand('phir se bolo'));
  assert.ok(isRepeatCommand('फिर से बोलिए'));
  assert.equal(recallScheme('pension ke liye kya chahiye tha?', ['widow_pension', 'gas_connection']), 'widow_pension');
  assert.equal(recallScheme('गैस के लिए क्या कागज़ चाहिए?', ['gas_connection']), 'gas_connection');
  assert.equal(recallScheme('pension ke liye kya chahiye tha?', ['gas_connection']), null);
});

test('language detection', () => {
  assert.equal(detectLanguage('My husband died last year'), 'en');
  assert.equal(detectLanguage('Mera husband last year expire ho gaya'), 'hinglish');
  assert.equal(detectLanguage('मेरे पति नहीं रहे'), 'hi');
});

test('merge keeps old values when the new ones are empty', () => {
  const merged = mergeFields({ age: 42, bpl: true, confidence: {} }, { age: null, bpl: false, marital_status: 'unknown' });
  assert.equal(merged.age, 42);
  assert.equal(merged.bpl, false);
});

test('"no children" means none, "children do not go to school" does not', () => {
  assert.deepEqual(extractWithKeywords('I have no children').children, []);
  assert.deepEqual(extractWithKeywords('मेरे कोई बच्चे नहीं हैं').children, []);
  assert.equal(extractWithKeywords('mere bachche nahi padhte school mein').children.length, 2);
});

test('common mishearings from local speech recognition still work', () => {
  const f = extractWithKeywords('मेरे पति पिछले साल उजर गए, मेरी तो बेटिया है, एक छती खलास में है।');
  assert.equal(f.marital_status, 'widowed');
  assert.equal(f.children[0].class, 6);
  assert.equal(extractWithKeywords('mere husband kheti karte hain').marital_status, 'unknown');
});

test('money printed on papers is spoken in Hindi', async () => {
  const { speakableMoney } = await import('../public/js/templates.js');
  assert.equal(speakableMoney('रकम: Rs.300/- to Rs.500/- per month।', 'hi'), 'रकम: ₹300 से ₹500 हर महीने।');
  assert.equal(speakableMoney('₹9,000 हर साल', 'hi'), '₹9000 हर साल');
});
