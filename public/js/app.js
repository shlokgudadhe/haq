// The screen and the voice loop: listen -> understand -> speak -> wait.

import { Conversation } from './conversation.js';
import { $, el, icon, button, bilingual, ICONS, SCHEME_ICONS } from './ui.js';
import { storage } from './storage.js';
import { Speaker } from './speech.js';
import { record, recognize, beep, canRecord, canRecognize } from './mic.js';
import { showOnStage, showHeard, clearStage, showSchemeRow } from './stage.js';
import { renderSheet, checkedLabel } from './sheet.js';
import { renderPaper } from './paper.js';
import * as api from './api.js';
import * as T from './templates.js';

// After this many unusable answers in a row, stop opening the mic by itself.
const AUTO_LISTEN_LIMIT = 3;
const EXAMPLE = 'मेरे husband पिछले साल गुज़र गए। मेरी दो बेटियाँ हैं, एक छठी class में है।';
const EXAMPLE_ANSWERS = { age: 'बयालीस', confirmNumber: 'हाँ', marital_status: 'हाँ', has_ration_card: 'हाँ', bpl: 'हाँ', children: 'हाँ', pregnant: 'नहीं', confirm: 'हाँ, सही है', sheet: 'हाँ' };

const UI = {
  tap: ['बोलने के लिए दबाइए', 'Press to speak'],
  listening: ['अब बोलिए, मैं सुन रही हूँ', 'Speak now, I am listening'],
  thinking: ['सोच रही हूँ…', 'Thinking…'],
  speaking: ['हक़ बोल रही है · पूछना हो तो माइक दबाइए', 'Haq is speaking · press the mic to ask'],
  paused: ['रुका हुआ है', 'Paused'],
  pauseButton: ['रोकिए', 'Pause'],
  resumeButton: ['चालू करें', 'Resume'],
  againButton: ['फिर से', 'Repeat'],
  typeButton: ['लिखिए', 'Type'],
  homeTitle: ['बोलिए, अपना हक़ जानिए', 'Speak, and know your rights'],
  homeSub: ['सरकारी योजनाएँ, आपकी बोली में', 'Government schemes, in your own words'],
  paper: ['कागज़ पढ़वाइए', 'Have a paper read'],
  example: ['एक उदाहरण देखिए', 'Try an example'],
  saved: ['पिछली जानकारी', 'My saved results'],
  noisy: ['बहुत शोर है, फ़ोन पास लाइए', 'Too noisy, please come closer'],
  typeHere: ['यहाँ लिखिए', 'Type here'],
  send: ['भेजें', 'Send'],
  yes: ['हाँ', 'Yes'],
  no: ['नहीं', 'No'],
  unsure: ['पता नहीं', "Don't know"],
  docs: ['कागज़ और जगह', 'Documents & where to go'],
  micDenied: ['माइक बंद है। नीचे लिखकर बताइए।', 'The microphone is blocked. Please type below.'],
  again: ['कृपया एक बार फिर बोलिए।', 'Please say that once more.'],
  forget: ['मेरी जानकारी मिटाएँ', 'Delete my data'],
  forgotten: ['आपकी जानकारी इस फ़ोन से मिटा दी गई है।', 'Your data has been deleted from this phone.'],
  privacy: [
    'आवाज़ सहेजी नहीं जाती। आपकी जानकारी इसी फ़ोन में रहती है। बात और फोटो समझने के लिए उन्हें मुफ़्त AI सेवाओं (Groq, Google) को भेजा जाता है। Google इस जानकारी का इस्तेमाल अपनी सेवाएँ सुधारने में कर सकता है, इसलिए इस नमूने में अपनी असली निजी जानकारी न दें।',
    'Audio is not stored and your details stay on this phone. To understand speech and photos they are sent to free AI services (Groq, Google). Google may use free-tier data to improve its products, so do not use real personal details in this demo.',
  ],
  showText: ['लिखा हुआ देखिए', 'Show text'],
  hideText: ['लिखा हुआ छिपाइए', 'Hide text'],
  privacyShort: ['आवाज़ सहेजी नहीं जाती · निजता', 'Audio is not stored · Privacy'],
  needChrome: ['इस ब्राउज़र में आवाज़ पहचान नहीं चलती। Chrome में खोलिए।', 'Voice input does not work in this browser. Open it in Chrome.'],
  demo: ['नमूना ऐप। योजना के नियम सरल किए गए हैं। Chrome में सबसे अच्छा चलता है।','Demo prototype. Scheme rules simplified. Best used in Chrome.'],
};

const speaker = new Speaker();
let settings = storage.settings;
let schemes = [];
let conversation;
let listener = null;        // active mic session
let sttMode = 'server';     // 'server' | 'browser' | 'none'
let run = 0;                // bumps whenever the user takes over, cancelling old speech
let expect = { kind: 'free' };
let lastTurn = null;
let typing = false;         // she chose the keyboard, so do not open the mic
let demo = false;
let busy = false;
let current = null;         // { turn, index } while Haq is speaking
let pending = null;         // what she had not heard yet when she interrupted
let stash = null;           // the main story, set aside while she follows a topic
let paused = false;

const t = (key) => UI[key][settings.language === 'en' ? 1 : 0];
const replyText = (line, language) => (language === 'en' ? line.en : line.hi);

/** Speak a {hi, en} line outside the conversation flow. */
async function say(line, language = settings.language) {
  takeOver();
  await speaker.speak(replyText(line, language), language);
}

/**
 * She started talking while Haq was speaking: keep the rest of what Haq was
 * saying, so it can carry on after answering her.
 */
function interrupt() {
  if (current && current.index < current.turn.messages.length) {
    const { turn, index } = current;
    pending = { messages: turn.messages.slice(index), results: turn.results ?? turn.stageResults, expect: turn.expect };
  }
}

/** Carry on with what was left unsaid (she interrupted, then said nothing). */
function resume() {
  return present({ messages: [], expect: pending.expect, aside: true, state: conversation.state, language: conversation.language });
}

/** Stop whatever is being said or heard. */
function takeOver() {
  run++;
  current = null;
  paused = false;
  speaker.stop();
  listener?.cancel();
  listener = null;
  document.querySelectorAll('.speaking').forEach((n) => n.classList.remove('speaking'));
}

// ---------------------------------------------------------------- screens

function show(view) {
  $('main').scrollTop = 0;
  for (const section of document.querySelectorAll('main > section')) section.hidden = section.id !== view;
  $('#dock').hidden = view !== 'talk';
  $('#homeButton').hidden = view === 'home';
  window.scrollTo(0, 0);
}

function goHome() {
  takeOver();
  demo = false;
  busy = false;
  pending = null;
  stash = null;
  setStatus('idle');
  $('#savedButton').hidden = !storage.result?.schemeIds?.length;
  show('home');
}

function setStatus(status) {
  const mic = $('#mic');
  mic.dataset.state = status;
  mic.innerHTML = status === 'listening' ? ICONS.stop : ICONS.mic;
  mic.disabled = status === 'thinking';
  document.body.dataset.voice = status;
  $('#status').textContent = t({ idle: 'tap', listening: 'listening', thinking: 'thinking', speaking: 'speaking', paused: 'paused' }[status]);
  const label = $('#pause [data-ui]');
  label.dataset.ui = status === 'paused' ? 'resumeButton' : 'pauseButton';
  label.textContent = t(label.dataset.ui);
  $('#pause svg').outerHTML = status === 'paused' ? ICONS.play : ICONS.pause;
  $('#pause').setAttribute('aria-pressed', String(status === 'paused'));
  if (status !== 'listening') {
    $('#meter').hidden = true;
    $('#noisy').hidden = true;
  }
}

function addBubble(node) {
  $('#chat').append(node);
  if (!$('#chat').hidden) node.scrollIntoView({ behavior: 'smooth', block: 'end' });
  return node;
}

function haqBubble(message, language) {
  const iconName = { doc: 'document', place: 'office', total: 'rupee', fee: 'shield', scheme: 'rupee' }[message.kind];
  return el(
    'div', { class: `bubble haq ${message.kind ?? ''}` },
    message.kind === 'doc' ? el('img', { class: 'doc-picture', src: `icons/docs/${message.icon}`, alt: '', width: 56, height: 56 }) : iconName ? icon(iconName) : null,
    bilingual(message, language),
    button('speaker', null, () => say(message, language), { class: 'speak', 'aria-label': 'Replay' }),
  );
}

function userBubble(text, engine) {
  showHeard(text, engine);
  return addBubble(el('div', { class: 'bubble user' }, el('p', {}, text)));
}

/** ₹ banner, one card per scheme, and the anti-middleman strip. */
function resultsBlock(result, language, messages = {}) {
  const pick = (hi, en) => (language === 'en' ? en : hi);
  const matched = result.schemeIds.map((id) => schemes.find((s) => s.id === id)).filter(Boolean);
  if (!matched.length) return null;
  const total = messages.total ?? T.totalLine(result.yearlyTotal, result.oneTimeTotal);
  const fee = messages.fee ?? T.feeLine(matched);

  const banner = total && el(
    'div', { class: 'banner', 'data-kind': 'total' },
    result.yearlyTotal ? el('p', { class: 'amount' }, `${T.rupees(result.yearlyTotal)} `, el('small', {}, pick('हर साल', 'per year'))) : null,
    result.oneTimeTotal ? el('p', { class: result.yearlyTotal ? 'once' : 'amount' }, `${result.yearlyTotal ? '+ ' : ''}${T.rupees(result.oneTimeTotal)} `, el('small', {}, pick('एक बार', 'one time'))) : null,
    bilingual(total, language),
    matched.some((s) => s.is_demo_data) ? el('p', { class: 'demo-tag' }, 'नमूना रकम · Demo amounts, not verified') : null,
    button('speaker', null, () => say(total, language), { class: 'speak', 'aria-label': 'Read the amount' }),
  );

  const cards = matched.map((scheme) => {
    const text = result.texts?.[scheme.id] ?? T.schemeLine(scheme);
    return el(
      'article', { class: 'card', 'data-scheme': scheme.id },
      el('div', { class: 'card-head' },
        el('span', { class: 'emoji', 'aria-hidden': 'true' }, SCHEME_ICONS[scheme.icon] ?? '📄'),
        el('h2', {}, pick(scheme.name_hi, scheme.name_en)),
        button('speaker', null, () => say(text, language), { class: 'speak', 'aria-label': `Read: ${scheme.name_en}` })),
      el('p', {}, pick(scheme.benefit_hi, scheme.benefit_en)),
      button('document', pick(...UI.docs), () => openSheet([scheme.id], result), { class: 'btn' }),
      el('p', { class: 'checked' }, icon('calendar'), `${checkedLabel(scheme)} · `,
        el('a', { href: scheme.source_url, target: '_blank', rel: 'noopener' }, 'Source')),
    );
  });

  const strip = fee && el('div', { class: 'fee-strip', 'data-kind': 'fee' }, icon('shield'), bilingual(fee, language),
    button('speaker', null, () => say(fee, language), { class: 'speak', 'aria-label': 'Read the fee warning' }));

  return el('div', { class: 'results' }, banner, cards, strip);
}

function openSheet(ids, result = storage.result) {
  takeOver();
  setStatus('idle');
  const chosen = ids.map((id) => schemes.find((s) => s.id === id)).filter(Boolean);
  renderSheet($('#sheetBody'), { schemes: chosen, result, language: settings.language, say });
  $('#sheetBack').hidden = !$('#chat').childElementCount;
  show('sheet');
}

// ---------------------------------------------------------------- dock

function renderTaps() {
  const taps = $('#taps');
  taps.replaceChildren();
  if (!expect.taps) return;
  const press = (value, label) => () => {
    if (busy) return;
    interrupt();
    takeOver();
    userBubble(label);
    converse(() => conversation.tap(value));
  };
  const choice = (value, iconName) => button(iconName, t(value), press(value, t(value)), { class: `tap ${value}` });
  if (expect.kind === 'yesno') taps.append(choice('yes', 'yes'), choice('no', 'no'), choice('unsure', 'unsure'));
  if (expect.kind === 'number') {
    if (expect.field === 'age') {
      for (const n of [20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75]) {
        taps.append(el('button', { type: 'button', class: 'tap number', onclick: press(n, String(n)) }, String(n)));
      }
      taps.append(button('keyboard', null, () => toggleType(true), { class: 'tap', 'aria-label': 'Type a number' }));
    }
  }
  if (expect.kind === 'free' || expect.kind === 'text') $('#typeForm').hidden = false;
}

function toggleType(open = $('#typeForm').hidden) {
  typing = open;
  if (open && listener) {
    takeOver();
    setStatus('idle');
  }
  $('#typeForm').hidden = !open;
}

// ---------------------------------------------------------------- the loop

/** Run one step of the conversation and speak the reply. */
async function converse(step) {
  busy = true;
  setStatus('thinking');
  let turn;
  try {
    turn = await step();
  } catch (err) {
    console.error(err);
    turn = conversation.notHeard();
  }
  busy = false;
  if (turn) await present(turn);
  else setStatus('idle');
}

/** Pause: stop talking and listening until she presses again. */
function pauseHaq() {
  if (busy) return;
  interrupt();
  takeOver();
  demo = false;
  paused = true;
  setStatus('paused');
}

function togglePause() {
  if (!paused) return pauseHaq();
  paused = false;
  if (pending) return resume();
  const { question, state, language } = conversation;
  if (question) return present({ messages: [question.line], expect: question.expect, aside: true, state, language });
  setStatus('idle');
}

async function present(turn) {
  if (turn.pause) return pauseHaq();
  if (turn.replay) {
    if (!lastTurn) return setStatus('idle');
    turn = { ...lastTurn, results: undefined, openSheet: undefined };
  } else {
    if (turn.topic) {
      // She changed the subject: keep the headline for later, drop the rest.
      if (pending?.results) stash = pending;
      pending = null;
    } else if (turn.resumeMain && stash) {
      const unheard = stash.messages.filter((m) => m.kind === 'total' || m.kind === 'fee' || (m.kind === 'scheme' && m.schemeId === turn.focusId));
      const [first, ...rest] = turn.messages;
      turn = { ...turn, messages: [first, ...unheard, ...rest], stageResults: stash.results };
      stash = null;
      pending = null;
    } else if (turn.aside && pending) {
      // Answer her first, then finish what she interrupted (which ends with
      // the same open question).
      const rest = pending;
      turn = {
        ...turn,
        messages: [...turn.messages.filter((m) => m.kind !== 'question'), ...rest.messages],
        expect: rest.expect,
        stageResults: rest.results,
      };
    }
    pending = null;
    lastTurn = turn;
  }
  const mine = ++run;
  speaker.stop();
  expect = turn.expect;
  $('#taps').replaceChildren();
  const language = turn.language;
  if (turn.results) {
    storage.saveResult(turn.results);
    conversation.saved = turn.results;
    // Make the checklist's voice ahead of time so it can be heard offline later.
    const lines = matchedSchemes(turn.results).flatMap((s) => [
      T.documentsIntro(s), ...s.documents.map(T.documentLine), T.placeLine(s), T.feeLine([s]),
    ]);
    setTimeout(() => speaker.prefetch(lines.map((l) => replyText(l, language)), language), 8000);
  }

  let block = null;
  const stageResults = turn.results ?? turn.stageResults;
  setStatus('speaking');
  for (const [index, message] of turn.messages.entries()) {
    if (mine !== run) return;
    current = { turn, index };
    const mark = message.schemeId ?? turn.focusId;
    if (mark) document.querySelectorAll('.scheme-chip').forEach((c) => c.classList.toggle('on', c.dataset.scheme === mark));
    let node;
    const inBlock = turn.results?.schemeIds.length && (message.kind === 'total' || message.kind === 'fee');
    if (inBlock) {
      if (!block) block = addBubble(resultsBlock(turn.results, language, Object.fromEntries(turn.messages.filter((m) => m.kind).map((m) => [m.kind, m]))));
      node = block.querySelector(`[data-kind="${message.kind}"]`);
      node?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } else {
      node = addBubble(haqBubble(message, language));
    }
    node?.classList.add('speaking');
    showOnStage(message, language, {
      expect: turn.expect,
      scheme: schemes.find((x) => x.id === message.schemeId),
      result: stageResults,
      pendingNumber: conversation.pendingNumber,
    });
    if (stageResults && message.kind === 'total') showSchemeRow(matchedSchemes(stageResults), language, (id) => openSheet([id], storage.result));
    await speaker.speak(replyText(message, language), language);
    node?.classList.remove('speaking');
  }
  if (mine !== run) return;
  current = null;

  setStatus('idle');
  renderTaps();
  if (turn.recalled) addBubble(button('document', t('docs'), () => openSheet([turn.recalled]), { class: 'btn primary' }));
  if (turn.openSheet) return openSheet(turn.openSheet, storage.result);
  if (demo) return continueDemo(turn, mine);
  return autoListen(mine, turn);
}

/** Voice first: when Haq finishes speaking, the microphone opens by itself. */
async function autoListen(mine, turn) {
  // After the end, keep listening only while she is still asking things.
  if (conversation.state === 'done' && !turn.aside) return;
  if (conversation.attempts >= AUTO_LISTEN_LIMIT || sttMode === 'none') return;
  await new Promise((resolve) => setTimeout(resolve, 350)); // let Haq's voice die away
  if (mine !== run || listener || busy || typing || document.hidden || $('#talk').hidden) return;
  await listen({ auto: true });
}

const matchedSchemes = (result) => result.schemeIds.map((id) => schemes.find((s) => s.id === id)).filter(Boolean);

function heard(text, engine) {
  userBubble(text, engine);
  return converse(() => conversation.hear(text));
}

// ---------------------------------------------------------------- listening

async function listen({ auto = false } = {}) {
  if (busy) return;
  if (listener) return listener.stop(); // second tap: "I have finished"
  if (!auto) interrupt();
  takeOver();
  demo = false;
  typing = false;
  if (!auto) $('#taps').replaceChildren();

  if (!navigator.onLine) return typeOnly(T.LINES.offline);
  if (sttMode === 'server' && !(api.services.stt && canRecord())) sttMode = canRecognize() ? 'browser' : 'none';
  if (sttMode === 'browser' && !canRecognize()) sttMode = 'none';
  if (sttMode === 'none') return typeOnly(T.LINES.typeInstead);

  const mine = run;
  try {
    return sttMode === 'server' ? await listenWithServer(mine) : await listenWithBrowser(mine);
  } catch (err) {
    listener = null;
    console.warn('microphone problem', err.name, err.message);
    return typeOnly({ hi: UI.micDenied[0], en: UI.micDenied[1] });
  }
}

async function listenWithServer(mine) {
  beep();
  setStatus('listening');
  $('#meter').hidden = false;
  const session = await record({
    onLevel: (level, state) => {
      document.body.style.setProperty('--level', Math.min(1, level * 5).toFixed(2));
      $('#meterFill').style.width = `${Math.min(100, Math.round(level * 500))}%`;
      $('#meter').classList.toggle('noisy', state.noisy);
      $('#noisy').hidden = !state.noisy;
    },
  });
  if (mine !== run) return session.cancel();
  listener = session;
  const audio = await session.result;
  if (mine !== run || audio.reason === 'cancelled') return;
  listener = null;

  if (audio.reason === 'no_speech') {
    if (pending && !audio.noisy) return resume();
    const turn = audio.noisy ? conversation.notHeard() : conversation.silence();
    return turn ? present(turn) : setStatus('idle');
  }

  setStatus('thinking');
  busy = true;
  let transcript;
  try {
    transcript = await api.transcribe(audio.blob, settings.language);
  } catch (err) {
    busy = false;
    // Server speech-to-text is unavailable or over its limit: switch to the browser's.
    console.warn('transcription failed', err.message);
    sttMode = canRecognize() ? 'browser' : 'none';
    if (sttMode === 'none') return typeOnly(T.LINES.typeInstead);
    setStatus('idle');
    const again = { hi: UI.again[0], en: UI.again[1] };
    const retry = conversation.question;
    return present({ messages: [again, retry?.line].filter(Boolean), expect: retry?.expect ?? expect, state: conversation.state, language: conversation.language });
  }
  busy = false;
  if (mine !== run) return;
  if (transcript.lowConfidence || !transcript.text) return present(conversation.notHeard());
  return heard(transcript.text, transcript.engine);
}

async function listenWithBrowser(mine) {
  beep();
  setStatus('listening');
  showHeard('');
  const session = recognize(settings.language, { onText: (text) => showHeard(text, "browser") });
  listener = session;
  const outcome = await session.result;
  if (mine !== run || outcome.reason === 'cancelled') return;
  listener = null;

  if (outcome.text && !outcome.lowConfidence) return heard(outcome.text, "browser");
  if (['not-allowed', 'service-not-allowed', 'audio-capture'].includes(outcome.reason)) {
    return typeOnly({ hi: UI.micDenied[0], en: UI.micDenied[1] });
  }
  if (['network', 'language-not-supported'].includes(outcome.reason)) {
    sttMode = 'none';
    $('#notice').textContent = t('needChrome');
    return typeOnly(T.LINES.typeInstead);
  }
  if (outcome.reason === 'no-speech') {
    if (pending) return resume();
    const turn = conversation.silence();
    return turn ? present(turn) : setStatus('idle');
  }
  return present(conversation.notHeard());
}

/** Voice is not possible right now: show a big box to type in. */
function typeOnly(line) {
  setStatus('idle');
  addBubble(haqBubble(line, conversation.language));
  showOnStage(line, conversation.language);
  expect = { ...expect, taps: true };
  renderTaps();
  toggleType(true);
  speaker.speak(replyText(line, conversation.language), conversation.language);
}

// ---------------------------------------------------------------- start points

function newConversation() {
  conversation = new Conversation({
    schemes,
    extract: api.extract,
    phrase: (fields, ids) => api.phrase(fields, ids, conversation.language),
    ask: (said, context) => api.converse(said, context),
    saved: storage.result,
    language: settings.language,
  });
}

function startTalk() {
  takeOver();
  busy = false;
  pending = null;
  stash = null;
  newConversation();
  typing = false;
  $('#chat').replaceChildren();
  $('#typeForm').hidden = true;
  clearStage();
  showHistory(false);
  show('talk');
  return conversation.start();
}

async function startVoice() {
  demo = false;
  await present(startTalk());
}

async function startDemo() {
  const turn = startTalk();
  demo = true;
  await present(turn);
}

/** Scripted answers, so the whole flow works in a noisy room or without a mic. */
async function continueDemo(turn, mine) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const state = conversation.state;
  if (state === 'done') {
    demo = false;
    return;
  }
  let answer;
  if (state === 'describe') answer = EXAMPLE;
  else if (state === 'details') answer = conversation.index === 0 ? 'हाँ' : 'नहीं';
  else answer = EXAMPLE_ANSWERS[turn.expect.field];
  if (!answer) {
    demo = false;
    return;
  }
  await wait(600);
  if (mine !== run || !demo) return;
  userBubble(answer);
  setStatus('speaking');
  await speaker.speak(answer, 'hi', 1.4); // a different voice pitch for "her"
  await wait(300);
  if (mine !== run || !demo) return;
  await converse(() => conversation.hear(answer));
}

function showSaved() {
  const result = storage.result;
  if (!result?.schemeIds?.length) return;
  takeOver();
  newConversation();
  conversation.state = 'done';
  conversation.question = { line: T.LINES.end, expect: { kind: 'free' } };
  $('#chat').replaceChildren();
  $('#typeForm').hidden = true;
  clearStage();
  showHistory(true);
  show('talk');
  expect = { kind: 'free' };
  setStatus('idle');
  const language = result.language ?? settings.language;
  const block = resultsBlock(result, language);
  if (block) $('#chat').append(el('p', { class: 'hint' }, `📅 ${result.date}`), block);
  $('#chat').append(button('document', t('docs'), () => openSheet(result.schemeIds, result), { class: 'btn primary' }));
  window.scrollTo(0, 0);
}

// ---------------------------------------------------------------- set-up

/** The written transcript is optional; the voice stage is the main screen. */
function showHistory(open) {
  $('#chat').hidden = !open;
  $('#stage').hidden = open;
  $('#historyToggle').setAttribute('aria-expanded', String(open));
  const label = $('#historyToggle [data-ui]');
  label.dataset.ui = open ? 'hideText' : 'showText';
  label.textContent = t(label.dataset.ui);
}

function applyLanguage() {
  const english = settings.language === 'en';
  document.documentElement.lang = english ? 'en' : 'hi';
  for (const node of document.querySelectorAll('[data-ui]')) node.textContent = t(node.dataset.ui);
  $('#typeInput').placeholder = t('typeHere');
  $('#langHi').setAttribute('aria-pressed', String(!english));
  $('#langEn').setAttribute('aria-pressed', String(english));
  $('#slow').setAttribute('aria-pressed', String(settings.slow));
  speaker.rate = settings.slow ? 0.7 : 0.95;
  warnIfSilent();
}

/** Some computers have no Hindi voice; say so instead of staying silently mute. */
function warnIfSilent() {
  const voices = window.speechSynthesis?.getVoices() ?? [];
  const deviceMissing = !window.speechSynthesis || (voices.length > 0 && !speaker.voice('hi'));
  const missing = !speaker.server && deviceMissing;
  $('#notice').textContent = missing
    ? '🔇 इस फ़ोन या कंप्यूटर में हिंदी आवाज़ नहीं मिली। · No Hindi voice found on this device. Try Chrome on Android.'
    : '';
}

function setLanguage(language) {
  settings = { ...settings, language };
  storage.saveSettings(settings);
  if (conversation) conversation.language = language;
  applyLanguage();
  if (!$('#paper').hidden) renderPaper($('#paperBody'), { language, say });
  setStatus($('#mic').dataset.state || 'idle');
}

async function init() {
  document.querySelectorAll('[data-icon]').forEach((n) => n.insertAdjacentHTML('afterbegin', ICONS[n.dataset.icon]));

  $('#langHi').onclick = () => setLanguage('hi');
  $('#langEn').onclick = () => setLanguage('en');
  $('#slow').onclick = () => {
    settings = { ...settings, slow: !settings.slow };
    storage.saveSettings(settings);
    applyLanguage();
  };
  $('#homeButton').onclick = goHome;
  $('#paperButton').onclick = () => {
    takeOver();
    renderPaper($('#paperBody'), { language: settings.language, say });
    show('paper');
  };
  $('#sheetBack').onclick = () => {
    takeOver();
    show('talk');
    setStatus('idle');
  };
  $('#savedButton').onclick = showSaved;
  $('#forget').onclick = () => {
    storage.clear();
    // Saved voice clips can contain her details too.
    window.caches?.delete('haq-voice-v1').catch(() => {});
    settings = storage.settings;
    $('#chat').replaceChildren();
    $('#sheetBody').replaceChildren();
    applyLanguage();
    goHome();
    $('#notice').textContent = t('forgotten');
    say({ hi: UI.forgotten[0], en: UI.forgotten[1] });
  };
  $('#replay').onclick = () => {
    if (busy || !lastTurn) return;
    takeOver();
    present({ replay: true });
  };
  $('#pause').onclick = () => togglePause();
  // The big picture is also a microphone: tap anywhere on it to talk or interrupt.
  $('#visual').onclick = () => listen();
  $('#keyboard').onclick = () => {
    toggleType();
    if (!$('#typeForm').hidden) $('#typeInput').focus({ preventScroll: true });
  };
  $('#typeInput').onfocus = () => { if (!typing) toggleType(true); };
  $('#historyToggle').onclick = () => showHistory($('#chat').hidden);
  // Never keep listening while the app is in the background.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !$('#talk').hidden && (listener || current)) pauseHaq();
  });
  $('#typeForm').onsubmit = (event) => {
    event.preventDefault();
    const text = $('#typeInput').value.trim();
    if (!text || busy) return;
    $('#typeInput').value = '';
    interrupt();
    takeOver();
    demo = false;
    typing = false;
    heard(text, "typed");
  };
  window.addEventListener('online', () => ($('#offline').hidden = true));
  window.addEventListener('offline', () => ($('#offline').hidden = false));
  $('#offline').hidden = navigator.onLine;

  applyLanguage();
  window.speechSynthesis?.addEventListener?.('voiceschanged', warnIfSilent);

  try {
    const res = await fetch('data/schemes.json');
    schemes = (await res.json()).schemes;
  } catch (err) {
    console.error(err);
    $('#notice').textContent = 'Could not load scheme data. Please open once with internet.';
    return;
  }

  // Use the server's voice when it has one, so the phone needs nothing installed.
  await api.checkServices();
  speaker.server = Boolean(api.services.tts);
  warnIfSilent();
  // The first tap anywhere allows sound to play on every phone.
  document.addEventListener('pointerdown', () => speaker.unlock(), { once: true, capture: true });

  // Buttons start working once the data is here.
  $('#mic').onclick = () => listen();
  $('#startButton').onclick = startVoice;
  $('#exampleButton').onclick = startDemo;
  for (const id of ['startButton', 'exampleButton', 'paperButton', 'savedButton']) $(`#${id}`).disabled = false;
  goHome();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch((e) => console.warn(e.message));
}

init();
