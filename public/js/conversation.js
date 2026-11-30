// Haq's conversation as a small state machine. No browser APIs here, so it can
// be unit tested. The UI feeds in what she said and speaks the returned turn.
//
// describe -> followup (max 4) <-> confirmNumber -> confirm <-> change
//          -> details (one scheme at a time) -> sheet -> done
//
// At any point she may ask her own question. Haq answers it, then goes back to
// where it was ("aside" turns), so nothing she needs to hear is skipped.

import { emptyFields, matchSchemes, nextQuestionField } from './matching.js';
import {
  extractWithKeywords, hasUsefulFields, mentionsHardship, mergeFields,
  parseNumber, parseYesNo, isRepeatCommand, recallScheme,
  isPauseCommand, isMoveOn, wantsToKnow, mentionsPapers, namedSchemes,
} from './keywords.js';
import { detectQuestion, answerQuestion, withoutSchemeNames } from './questions.js';
import * as T from './templates.js';

export const MAX_QUESTIONS = 4;
const FACT_KEYS = ['age', 'marital_status', 'children', 'pregnant', 'has_ration_card', 'bpl'];
const VALUE_TEXT = { yes: 'haan', no: 'nahi', unsure: 'pata nahi' };

/** A stray sound such as "झाल.": one short word that means nothing here. */
function isNoise(said) {
  const word = said.replace(/[^\p{L}\p{M}\p{N}\s]/gu, '').trim();
  return !word.includes(' ') && word.length <= 4 && parseYesNo(word) === null && parseNumber(word) === null && !isPauseCommand(word) && !isMoveOn(word) && !isRepeatCommand(word) && !namedSchemes(word).ids.length && !namedSchemes(word).pension;
}

/** Short yes/no/number answers that rules understand reliably. */
function isPlainAnswer(said) {
  const short = said.split(/\s+/).length <= 3 && !detectQuestion(said);
  return short && (parseYesNo(said) !== null || parseNumber(said) !== null);
}

/**
 * The model's answer to the open question, or null if she did not give one.
 * When the model also replies, she probably asked something; her words then
 * count as an answer only if they open with that yes or no ("haan, aur ...").
 */
function answerIn(help, said) {
  const value = help?.answer;
  if (VALUE_TEXT[value] === undefined && !Number.isInteger(value)) return null;
  if (!help.reply) return value;
  const opening = said.split(/\s+/).slice(0, 2).join(' ');
  if (Number.isInteger(value)) return parseNumber(said) === value ? value : null;
  return value !== 'unsure' && parseYesNo(opening) === value ? value : null;
}

export class Conversation {
  /**
   * @param schemes  list from schemes.json
   * @param extract  async (text, known) => fields   (LLM with keyword fallback)
   * @param phrase   async (fields, schemeIds) => { [id]: {hi, en} } | null
   * @param ask      async (text, context) => { answer, reply } | null   (optional LLM help)
   * @param saved    result of her last visit, if any
   * @param language 'hi' | 'en': the language she chose; replies always use it
   */
  constructor({ schemes, extract, phrase, ask = null, saved = null, language = 'hi' }) {
    this.schemes = schemes;
    this.extract = extract ?? (async (text) => extractWithKeywords(text));
    this.phrase = phrase ?? (async () => null);
    this.ask = ask;
    this.saved = saved;
    this.language = language;
    this.reset();
  }

  reset() {
    this.state = 'describe';
    this.fields = emptyFields();
    this.asked = [];
    this.attempts = 0;
    this.silenced = false;
    this.acknowledged = false;
    this.pendingNumber = null;
    this.question = null;
    this.field = null;
    this.match = null;
    this.phrased = null;
    this.index = 0;
    this.focus = null;        // scheme she has turned the talk to
    this.back = null;         // where to return afterwards
    this.covered = new Set(); // schemes whose papers she has already heard
    this.recent ??= [];       // the last lines of the conversation, for context
    this.paper ??= null;      // what the last photographed paper said
  }

  /** Remember a line of the conversation so the AI can follow it. */
  note(who, text) {
    if (!text) return;
    this.recent.push({ who, text: String(text).slice(0, 300) });
    if (this.recent.length > 12) this.recent.shift();
  }

  /**
   * What to say back: a picture list of papers, the place, or a spoken reply.
   * The AI may choose the papers card; the papers themselves come from data.
   */
  replyMessages(help, said, question = detectQuestion(said)) {
    const id = (help?.scheme_id && this.byId(help.scheme_id) ? help.scheme_id : null)
      ?? this.namedScheme(said) ?? this.currentSchemeId()
      ?? (this.match?.eligible.length === 1 ? this.match.eligible[0].scheme.id : null);
    const scheme = id ? this.byId(id) : null;
    const wantsPapers = help?.show === 'documents' || (!help?.show && (mentionsPapers(said) || question?.topic === 'documents'));
    if (scheme && wantsPapers) {
      this.covered.add(scheme.id);
      return this.documentMessages(scheme);
    }
    if (help?.show === 'schemes' && this.match?.eligible.length) return this.resultsRecap();
    if (scheme && help?.show === 'place') {
      // Asked again about a place just named: answer the question instead.
      const place = T.placeLine(scheme);
      const recentHaq = this.recent.filter((m) => m.who === 'haq').slice(-4).map((m) => m.text);
      const shownAlready = recentHaq.some((text) => text === place.hi || text === place.en);
      if (!shownAlready) return [...(help.reply ? [{ ...help.reply, kind: 'answer' }] : []), { ...place, kind: 'place' }];
    }
    return help?.reply ? [{ ...help.reply, kind: 'answer' }] : [];
  }

  byId(id) {
    return this.schemes.find((s) => s.id === id);
  }

  // ---------- building turns

  turn(messages, expect, extra = {}) {
    return { messages: messages.filter(Boolean), expect, state: this.state, language: this.language, ...extra };
  }

  /** Remember the question being asked so it can be repeated. */
  ask_(line, expect, before = [], extra = {}) {
    this.question = { line: { ...line, kind: 'question' }, expect };
    this.silenced = false;
    return this.turn([...before, this.question.line], expect, extra);
  }

  /** Say something, then repeat the open question. The state does not move. */
  /** Her schemes again: the money card, the fee warning and each scheme. */
  resultsRecap() {
    const list = this.match.eligible.map((e) => e.scheme);
    const total = T.totalLine(this.match.yearlyTotal, this.match.oneTimeTotal);
    this.recapResults = this.snapshot();
    return [
      T.countLine(list.length),
      total && { ...total, kind: 'total' },
      { ...T.feeLine(list), kind: 'fee' },
      ...list.map((s) => ({ ...this.schemeText(s), kind: 'scheme', schemeId: s.id })),
    ].filter(Boolean);
  }

  aside(messages, extra = {}) {
    if (this.recapResults) {
      extra = { ...extra, results: this.recapResults };
      this.recapResults = null;
    }
    const expect = this.question?.expect ?? { kind: 'free' };
    let again = this.question?.line;
    if (this.state === 'done') again = null; // nothing left to ask
    // Before her story, after answering her own question (say, about a bill), just listen.
    else if (this.state === 'describe') again = null;
    return this.turn([...messages, again], expect, { aside: true, ...extra });
  }

  start() {
    this.reset();
    const turn = this.ask_(T.LINES.greeting, { kind: 'free' });
    // The greeting is said once; later repeats use a short question.
    this.question.line = { ...T.LINES.describeAgain, kind: 'question' };
    return turn;
  }

  // ---------- input

  async hear(text) {
    const said = String(text ?? '').trim();
    if (!said || isNoise(said)) return this.notHeard();
    if (isPauseCommand(said)) return { pause: true };
    if (isRepeatCommand(said)) return { replay: true };

    if (this.state === 'describe' || this.state === 'done') {
      const savedIds = this.match?.eligible.map((e) => e.scheme.id) ?? this.saved?.schemeIds ?? [];
      const id = recallScheme(said, savedIds);
      if (id && this.byId(id)) return this.recall(id);
    }

    // With a language model available, it reads every reply first, so she can
    // answer in her own words and ask anything. Rules are only the fallback.
    // If she turns to a scheme, stay with it until she is done.
    const named = this.namedScheme(said);
    if (this.state === 'topic') {
      if (named && named !== this.focus) return this.enterTopic(named, said);
      return this.onTopic(said);
    }
    if (named && this.turnsTo(said, named)) return this.enterTopic(named, said);

    // A plain "haan" or "42" needs no model, so it stays instant.
    const useModel = this.ask && !['describe', 'change', 'done'].includes(this.state) && !isPlainAnswer(said);
    if (useModel) {
      const turn = await this.understand(said);
      if (turn) return turn;
    }

    const question = detectQuestion(said);
    if (question) {
      // "Mere pati nahi rahe, mujhe kya milega?" is still her story: go on, and
      // the results will answer it.
      if (this.state === 'describe' || this.state === 'done') {
        const story = withoutSchemeNames(said);
        if (hasUsefulFields(extractWithKeywords(story))) {
          if (this.state === 'done') this.restart();
          return this.onDescribe(story, [T.LINES.willTell]);
        }
      }
      return this.answer(question, said);
    }

    const turn = await this.dispatch(said);
    if (turn?.unclear && this.ask && !useModel) return (await this.rescue(said)) ?? turn;
    return turn;
  }

  dispatch(said) {
    switch (this.state) {
      case 'describe': return this.onDescribe(said);
      case 'followup': return this.onFollowUp(said);
      case 'confirmNumber': return this.onConfirmNumber(said);
      case 'confirm': return this.onConfirm(said);
      case 'change': return this.onChange(said);
      case 'details': return this.onDetails(said);
      case 'sheet': return this.onSheet(said);
      default: return this.onDone(said);
    }
  }

  /** A big button was pressed instead of speaking. */
  async tap(value) {
    if (this.state === 'followup' && this.field === 'age' && typeof value === 'number') {
      this.fields.age = value;
      return this.askNext();
    }
    if (value === 'unsure' && this.state === 'followup') return this.askNext();
    return this.hear(value === 'yes' ? 'haan' : value === 'no' ? 'nahi' : String(value));
  }

  /** Nothing said: wait quietly. She taps the mic or types when ready. */
  silence() {
    return null;
  }

  /** Audio was too noisy or unclear. */
  notHeard() {
    this.attempts++;
    const expect = this.question?.expect ?? { kind: 'free' };
    if (this.attempts >= 2) {
      const hint = expect.kind === 'free' ? T.LINES.typeInstead : T.LINES.useButtons;
      return this.turn([T.LINES.notHeard, hint, this.question?.line], { ...expect, taps: true }, { aside: true });
    }
    return this.turn([T.LINES.notHeard], expect, { aside: true });
  }

  /** Heard words, but not a usable answer. */
  unclear() {
    this.attempts++;
    const expect = this.question.expect;
    if (this.attempts >= 2) {
      const hint = expect.kind === 'free' ? T.LINES.typeInstead : T.LINES.useButtons;
      return this.turn([hint, this.question.line], { ...expect, taps: true }, { aside: true, unclear: true });
    }
    return this.turn([T.LINES.offTopic, this.question.line], expect, { aside: true, unclear: true });
  }

  // ---------- following her to one scheme

  currentSchemeId() {
    if (this.state === 'topic') return this.focus;
    return this.state === 'details' ? this.match?.eligible[this.index]?.scheme.id ?? null : null;
  }

  namedScheme(said) {
    const { ids, pension } = namedSchemes(said);
    const matched = this.match?.eligible.map((e) => e.scheme.id) ?? [];
    const found = ids.find((id) => id !== this.currentSchemeId()) ?? ids[0]
      ?? (pension ? matched.find((id) => id.endsWith('pension')) ?? 'widow_pension' : null);
    return found && this.byId(found) ? found : null;
  }

  /** Is she moving the talk to this scheme, rather than answering Haq? */
  turnsTo(said, id) {
    // Her own story ("main vidhwa hoon") is not a change of topic.
    if (this.state === 'describe' && hasUsefulFields(extractWithKeywords(withoutSchemeNames(said)))) return false;
    if (detectQuestion(said) || wantsToKnow(said)) return true;
    return ['details', 'sheet'].includes(this.state) && id !== this.currentSchemeId() && said.split(' ').length > 1;
  }

  enterTopic(id, said) {
    if (this.state !== 'topic') this.back = { state: this.state, question: this.question, current: this.currentSchemeId() };
    this.state = 'topic';
    this.focus = id;
    this.attempts = 0;
    return this.topicReply(said);
  }

  async topicReply(said) {
    const scheme = this.byId(this.focus);
    const question = detectQuestion(said);
    let lines;
    if (mentionsPapers(said) || question?.topic === 'documents') {
      this.covered.add(scheme.id);
      lines = this.documentMessages(scheme);
    } else {
      const help = await this.askService(said);
      const shown = this.replyMessages(help ? { ...help, scheme_id: help.scheme_id ?? scheme.id } : null, said, question);
      if (shown.length) lines = shown;
      else {
        const topic = question && question.topic !== 'unknown' ? question.topic : 'scheme';
        const reply = answerQuestion({ topic, schemeId: scheme.id, pension: false }, this.context());
        lines = [{ ...reply, kind: 'answer', schemeId: scheme.id }];
      }
    }
    return this.ask_(T.askMore(scheme), { kind: 'yesno', field: 'topic' }, lines, { topic: true, focusId: scheme.id });
  }

  onTopic(said) {
    const asking = detectQuestion(said) || wantsToKnow(said) || mentionsPapers(said);
    const answer = parseYesNo(said);
    if (!asking && (isMoveOn(said) || answer === 'no')) return this.leaveTopic();
    if (!asking && answer === 'yes' && said.split(' ').length <= 3) {
      return this.ask_(T.LINES.goAhead, { kind: 'free', field: 'topic' }, [], { topic: true, focusId: this.focus });
    }
    return this.topicReply(said);
  }

  /** She is done with that scheme: return to where Haq was. */
  leaveTopic() {
    const { back, focus } = this;
    this.focus = null;
    this.back = null;
    this.state = back.state;
    this.attempts = 0;
    const extra = { resumeMain: true };
    if (back.state === 'details') {
      // If that was the scheme under discussion, it is finished with.
      if (back.current === focus) this.covered.add(focus);
      const item = this.match.eligible[this.index];
      if (item && !this.covered.has(item.scheme.id)) {
        return this.ask_(T.askDetails(item.scheme), { kind: 'yesno', field: 'details' }, [T.LINES.backNow], { ...extra, focusId: item.scheme.id });
      }
      return this.presentScheme([T.LINES.backNow], extra);
    }
    if (back.state === 'done') {
      this.question = back.question;
      return this.turn([T.LINES.anythingElse], { kind: 'free' }, extra);
    }
    return this.ask_(back.question.line, back.question.expect, [T.LINES.backNow], extra);
  }

  // ---------- her own questions

  /** What Haq knows right now, for answering her questions. */
  context() {
    const current = this.currentSchemeId();
    return {
      schemes: this.schemes,
      matchedIds: this.match ? this.match.eligible.map((e) => e.scheme.id) : null,
      totals: this.match ? { yearly: this.match.yearlyTotal, oneTime: this.match.oneTimeTotal } : null,
      currentSchemeId: current,
      recent: this.recent.slice(-10),
      paper: this.paper,
      field: this.question?.expect?.field ?? this.state,
      expectKind: this.question?.expect?.kind,
      question: this.question?.line,
      fields: this.fields,
      language: this.language,
    };
  }

  /** Ask the AI service (if any) about what she said. Never throws. */
  async askService(said) {
    if (!this.ask) return null;
    try {
      const { schemes, ...context } = this.context();
      return await this.ask(said, context);
    } catch {
      return null;
    }
  }

  /** Answer her question, apply any answer she gave with it, and carry on. */
  async answer(question, said) {
    const help = await this.askService(said);
    let before = this.replyMessages(help, said, question);
    if (!before.length) {
      const reply = answerQuestion(question, this.context());
      before = reply ? [{ ...reply, kind: 'answer' }] : [];
    }
    const value = answerIn(help, said);
    if (value !== null) {
      const next = await this.dispatch(VALUE_TEXT[value] ?? String(value));
      if (!next.unclear) return { ...next, messages: [...before.filter((m) => m.kind === 'answer'), ...next.messages] };
    }
    return this.aside(before);
  }

  /**
   * The language model's reading of what she said: an answer to the open
   * question, a reply to her own question, or both. Null if it has nothing.
   */
  async understand(said) {
    // A correction at the summary ("nahi, umar 45 hai") is applied by the
    // summary step itself, which keeps the new details.
    const facts = extractWithKeywords(said);
    if (this.state === 'confirm' && hasUsefulFields(facts)) return null;
    const help = await this.askService(said);
    if (!help) return null;
    const reply = this.replyMessages(help, said);
    const value = answerIn(help, said);
    // Extra facts count only when she is answering: "BPL kya hota hai, samajh
    // nahi aaya" is a question and must not record "not BPL".
    if (this.state === 'followup' && value !== null && !detectQuestion(said)) {
      for (const key of FACT_KEYS) {
        if (key !== this.field && facts[key] != null && facts[key] !== 'unknown') this.fields[key] = facts[key];
      }
    }
    if (value !== null) {
      const next = await this.dispatch(VALUE_TEXT[value] ?? String(value));
      if (!next.unclear) {
        this.attempts = 0;
        // Her answer already moves the flow on (which may show the papers),
        // so keep only a spoken reply, not a second card.
        return { ...next, messages: [...reply.filter((m) => m.kind === 'answer'), ...next.messages] };
      }
    }
    return reply.length ? this.aside(reply) : null;
  }

  /** Keywords did not understand her: let the AI service try once. */
  async rescue(said) {
    const help = await this.askService(said);
    if (!help) return null;
    const value = answerIn(help, said);
    if (value !== null) {
      const next = await this.dispatch(VALUE_TEXT[value] ?? String(value));
      if (!next.unclear) {
        this.attempts = 0;
        return help.reply ? { ...next, messages: [{ ...help.reply, kind: 'answer' }, ...next.messages] } : next;
      }
    }
    const shown = this.replyMessages(help, said);
    if (shown.length) return this.aside(shown);
    return null;
  }

  // ---------- states

  async onDescribe(text, before = []) {
    const found = await this.extract(text, this.fields);
    if (!hasUsefulFields(found)) return this.unclear();

    this.fields = mergeFields(this.fields, found);
    // Haq is built for women; a helper can correct this at the summary step.
    if (this.fields.gender === 'unknown') this.fields.gender = 'female';

    const lines = [...before];
    const hardship = mentionsHardship(text) || ['widowed', 'separated'].includes(this.fields.marital_status);
    if (hardship && !this.acknowledged) {
      this.acknowledged = true;
      lines.unshift(T.LINES.sorry);
    }
    return this.askNext(lines);
  }

  askNext(before = []) {
    const field = this.asked.length < MAX_QUESTIONS ? nextQuestionField(this.schemes, this.fields, this.asked) : null;
    if (!field) return this.confirm(before);
    this.asked.push(field);
    this.field = field;
    this.attempts = 0;
    this.state = 'followup';
    const { line, kind } = T.QUESTIONS[field];
    return this.ask_(line, { kind, field }, before);
  }

  onFollowUp(text) {
    if (this.field === 'age') {
      const n = parseNumber(text);
      if (n === null || n < 10 || n > 110) {
        return parseYesNo(text) === 'unsure' ? this.askNext() : this.unclear();
      }
      return this.confirmNumber(n);
    }
    if (this.field === 'state') {
      this.fields.state = text;
      return this.askNext();
    }
    const answer = parseYesNo(text);
    if (answer === null) return this.unclear();
    // "Nahi, par BPL card hai": keep the extra facts she gave along the way.
    const extra = extractWithKeywords(text);
    for (const key of FACT_KEYS) {
      if (key !== this.field && extra[key] != null && extra[key] !== 'unknown') this.fields[key] = extra[key];
    }
    if (answer !== 'unsure') this.apply(this.field, answer === 'yes');
    return this.askNext();
  }

  apply(field, yes) {
    const f = this.fields;
    if (field === 'marital_status') f.marital_status = yes ? 'widowed' : 'not_widowed';
    else if (field === 'children') {
      const children = (f.children ?? []).map((c) => ({ ...c }));
      const girls = children.filter((c) => c.relation !== 'son');
      if (yes) {
        if (girls.length) Object.assign(girls[0], { relation: 'daughter', in_school: true });
        else children.push({ relation: 'daughter', age: null, in_school: true, class: null });
      } else {
        girls.forEach((c) => Object.assign(c, { in_school: false, class: null }));
        f.no_school_daughter = true;
      }
      f.children = children;
    } else {
      f[field] = yes;
      if (field === 'bpl' && yes && f.has_ration_card == null) f.has_ration_card = true;
    }
  }

  confirmNumber(n) {
    this.pendingNumber = n;
    this.attempts = 0;
    this.state = 'confirmNumber';
    return this.ask_(T.LINES.confirmNumber(n), { kind: 'yesno', field: 'confirmNumber' });
  }

  onConfirmNumber(text) {
    const answer = parseYesNo(text);
    const n = parseNumber(text);
    if (n !== null && n !== this.pendingNumber && n >= 10 && n <= 110) return this.confirmNumber(n);
    if (answer === 'yes' || n === this.pendingNumber) {
      this.fields.age = this.pendingNumber;
      return this.askNext();
    }
    if (answer === 'no') {
      this.state = 'followup';
      this.attempts = 0;
      return this.ask_(T.LINES.askAgeAgain, { kind: 'number', field: 'age' });
    }
    return this.unclear();
  }

  confirm(before = []) {
    this.state = 'confirm';
    this.attempts = 0;
    return this.ask_(T.summaryLine(this.fields), { kind: 'yesno', field: 'confirm' }, before);
  }

  async onConfirm(text) {
    const answer = parseYesNo(text);
    const correction = extractWithKeywords(text);
    if (hasUsefulFields(correction)) {
      this.fields = mergeFields(this.fields, correction);
      return this.confirm();
    }
    if (answer === 'yes') {
      const missing = this.asked.length < MAX_QUESTIONS && nextQuestionField(this.schemes, this.fields, this.asked);
      return missing ? this.askNext() : this.results();
    }
    if (answer === 'no') {
      this.state = 'change';
      this.attempts = 0;
      return this.ask_(T.LINES.askChange, { kind: 'free', field: 'change' });
    }
    return this.unclear();
  }

  async onChange(text) {
    const update = await this.extract(text, this.fields);
    if (!hasUsefulFields(update)) {
      return this.attempts >= 1 ? this.confirm() : this.unclear();
    }
    this.fields = mergeFields(this.fields, update);
    return this.confirm();
  }

  async results() {
    this.match = matchSchemes(this.schemes, this.fields);
    const { eligible, unknown, yearlyTotal, oneTimeTotal, exclusive } = this.match;
    const unsure = unknown.length ? T.unknownLine(unknown.map((u) => u.scheme)) : null;

    if (!eligible.length) {
      this.state = 'done';
      this.question = { line: { ...T.LINES.anythingElse, kind: 'question' }, expect: { kind: 'free' } };
      return this.turn([T.LINES.noMatch, unsure, T.LINES.end], { kind: 'free' }, { results: this.snapshot() });
    }

    const list = eligible.map((e) => e.scheme);
    try {
      this.phrased = await this.phrase(this.fields, list.map((s) => s.id));
    } catch {
      this.phrased = null;
    }

    const total = T.totalLine(yearlyTotal, oneTimeTotal);
    const fee = T.feeLine(list);
    const headline = [
      T.countLine(list.length),
      total && { ...total, kind: 'total' },
      total && list.some((s) => s.is_demo_data) ? T.LINES.demoAmounts : null,
      exclusive.length ? T.LINES.pensionOne : null,
      fee && { ...fee, kind: 'fee' },
    ];
    this.index = 0;
    return this.presentScheme(headline, { results: this.snapshot() });
  }

  schemeText(scheme) {
    return this.phrased?.[scheme.id] ?? T.schemeLine(scheme);
  }

  /** Describe the current scheme and offer its papers, or move on to the sheet. */
  presentScheme(before = [], extra = {}) {
    // Schemes she already went through on her own are not repeated.
    while (this.covered.has(this.match.eligible[this.index]?.scheme.id)) this.index++;
    const item = this.match.eligible[this.index];
    this.attempts = 0;
    if (!item) {
      const unsure = this.match.unknown.length ? T.unknownLine(this.match.unknown.map((u) => u.scheme)) : null;
      this.state = 'sheet';
      const plan = { ...T.LINES.nextSteps, kind: 'plan' };
      return this.ask_(T.LINES.askSheet, { kind: 'yesno', field: 'sheet' }, [...before, unsure, plan], extra);
    }
    this.state = 'details';
    const { scheme } = item;
    const description = { ...this.schemeText(scheme), kind: 'scheme', schemeId: scheme.id };
    return this.ask_(T.askDetails(scheme), { kind: 'yesno', field: 'details' }, [...before, description], extra);
  }

  documentMessages(scheme) {
    return [
      T.documentsIntro(scheme),
      ...scheme.documents.map((d, i) => ({ ...T.documentLine(d, i), kind: 'doc', icon: d.icon })),
      { ...T.placeLine(scheme), kind: 'place' },
    ];
  }

  onDetails(text) {
    const answer = parseYesNo(text);
    if (answer === null) return this.unclear();
    const { scheme } = this.match.eligible[this.index];
    this.index++;
    return this.presentScheme(answer === 'yes' ? this.documentMessages(scheme) : []);
  }

  onSheet(text) {
    const answer = parseYesNo(text);
    if (answer === null) return this.unclear();
    this.state = 'done';
    this.question = { line: { ...T.LINES.anythingElse, kind: 'question' }, expect: { kind: 'free' } };
    const extra = answer === 'yes' ? { openSheet: this.match.eligible.map((e) => e.scheme.id) } : {};
    return this.turn([T.LINES.end], { kind: 'free' }, { ...extra, ended: true });
  }

  recall(id) {
    const scheme = this.byId(id);
    this.state = 'done';
    const fee = T.feeLine([scheme]);
    this.question = { line: { ...T.LINES.anythingElse, kind: 'question' }, expect: { kind: 'free' } };
    return this.turn([...this.documentMessages(scheme), { ...fee, kind: 'fee' }], { kind: 'free' }, { recalled: id });
  }

  /** Start over with a new story, keeping her saved results. */
  restart() {
    const saved = this.saved;
    this.reset();
    this.saved = saved;
    this.question = { line: T.LINES.describeAgain, expect: { kind: 'free' } };
  }

  /** After the end: a new story starts again; anything else gets a gentle pointer. */
  async onDone(text) {
    if (hasUsefulFields(extractWithKeywords(text))) {
      this.restart();
      return this.onDescribe(text);
    }
    this.question = { line: { ...T.LINES.anythingElse, kind: 'question' }, expect: { kind: 'free' } };
    return this.turn([T.LINES.anythingElse], { kind: 'free' }, { unclear: true });
  }

  /** What gets saved on her phone. */
  snapshot() {
    const m = this.match;
    return {
      date: new Date().toISOString().slice(0, 10),
      language: this.language,
      fields: this.fields,
      schemeIds: m?.eligible.map((e) => e.scheme.id) ?? [],
      unknownIds: m?.unknown.map((u) => u.scheme.id) ?? [],
      yearlyTotal: m?.yearlyTotal ?? 0,
      oneTimeTotal: m?.oneTimeTotal ?? 0,
      texts: Object.fromEntries((m?.eligible ?? []).map((e) => [e.scheme.id, this.schemeText(e.scheme)])),
    };
  }
}
