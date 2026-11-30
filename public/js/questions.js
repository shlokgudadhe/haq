// Her own questions, asked at any point ("BPL kya hota hai?", "kitna milega?",
// "gas ke liye kaagaz?"). Detected with keywords and answered from schemes.json,
// so this works without any AI service. When an AI service is set up it gives
// richer answers, and these templates stay as the fallback.

import { normalize, has, words, SCHEME_WORDS, PENSION } from './keywords.js';
import * as T from './templates.js';

const t = (hi, en) => ({ hi, en });

const MARKERS = words([
  'kya hai|kya hota|kya hoti|kya matlab|kya milega|kya milegi|kya chahiye|kya karna|kya karu|kya karun|kya lagega|kya lagta',
  'kaise|kaisa|kahan|kahaan|kidhar|kab|kitna|kitni|kitne|kaun|kaunsi|konsi|kyun|kyon|kiske|matlab',
  'batao|bataiye|batayiye|bataye|samjhao|samjhaiye|explain|tell me',
  'what|how|where|when|why|which|who',
  'क्या है|क्या होता|क्या होती|क्या मतलब|क्या मिलेगा|क्या मिलेगी|क्या चाहिए|क्या करना|क्या करूं|क्या लगेगा',
  'कैसे|कैसा|कहाँ|कहां|किधर|कब|कितना|कितनी|कितने|कौन|कौनसी|क्यों|किसके|मतलब|बताओ|बताइए|बताइये|बताएं|समझाओ|समझाइए',
].join('|'));

// Checked in this order; the first that matches wins.
const TOPICS = [
  ['fee', 'fees|fee|shulk|rishwat|ghoos|ghus|charge|paise lagenge|paise lagte|paisa lagega|paise dene|फीस|फ़ीस|शुल्क|रिश्वत|घूस|पैसे लगेंगे|पैसे लगते|पैसा लगेगा|पैसे देने'],
  ['documents', 'kaagaz|kagaz|kagaj|kaagzat|kagzat|document|documents|papers|dastavez|dastavej|praman|certificate|kya lana|kya le jana|kya lekar|कागज|कागज़|कागजात|दस्तावेज|प्रमाण|सर्टिफिकेट|क्या लाना|क्या ले जाना'],
  ['place', 'kahan|kahaan|kidhar|where|daftar|office|kendra|कहाँ|कहां|किधर|दफ्तर|दफ़्तर|ऑफिस|केंद्र'],
  ['when', 'kab|kitne din|kitna samay|kitna time|how long|when|कब|कितने दिन|कितना समय'],
  ['eligible', 'pakka|pakki|zaroor|jaroor|guarantee|kya mujhe milega|kya mujhe milegi|पक्का|पक्की|ज़रूर|जरूर|गारंटी|क्या मुझे मिलेगा|क्या मुझे मिलेगी|milega kya|milegi kya|mil jayega|mil jayegi|mil sakta|mil sakti|will i get|can i get|eligible|yogya|haqdar|मिलेगा क्या|मिलेगी क्या|मिल जाएगा|मिल जाएगी|मिल सकता|मिल सकती|योग्य|हकदार'],
  ['money', 'kitna|kitni|paisa|paise|rupaye|rupay|rupees|amount|how much|benefit|fayda|faida|labh|milega|milegi|कितना|कितनी|पैसा|पैसे|रुपये|रुपए|फायदा|फ़ायदा|लाभ|मिलेगा|मिलेगी'],
  ['bpl', 'bpl|b p l|garibi rekha|गरीबी रेखा|बीपीएल'],
  ['ration', 'ration card|rashan card|राशन कार्ड'],
  ['who', 'aap kaun|tum kaun|kaun ho|who are you|what can you do|kya kar sakti|kya karti ho|आप कौन|तुम कौन|कौन हो|क्या कर सकती'],
  ['why', 'kyun|kyon|why|क्यों'],
  ['schemes', 'yojana|yojna|yojnaye|scheme|schemes|योजना|योजनाएं|योजनाएँ'],
  ['meaning', 'matlab|meaning|samjhao|samjhaiye|explain|मतलब|समझाओ|समझाइए'],
].map(([topic, list]) => [topic, words(list)]);

/** { topic, schemeId, pension } when she is asking something, else null. */
export function detectQuestion(text) {
  const norm = normalize(text);
  // "Kya isme paise lagenge": a sentence that opens with "kya" is a yes/no question.
  const opensWithKya = /^(kya|क्या) /.test(norm);
  if (!norm || (!String(text).includes('?') && !opensWithKya && !has(norm, MARKERS))) return null;
  const schemeId = Object.entries(SCHEME_WORDS).find(([, list]) => has(norm, list))?.[0] ?? null;
  const topic = TOPICS.find(([, list]) => has(norm, list))?.[0] ?? (schemeId ? 'scheme' : 'unknown');
  return { topic, schemeId, pension: has(norm, PENSION) };
}

/** Her words without scheme names, so "vidhwa pension kya hai" is not read as "I am a widow". */
export function withoutSchemeNames(text) {
  let norm = ` ${normalize(text)} `;
  for (const phrase of [...Object.values(SCHEME_WORDS).flat(), ...PENSION]) norm = norm.split(` ${phrase} `).join(' ');
  return norm.trim();
}

const names = (list, language) => list.map((s) => (language === 'en' ? s.name_en : s.name_hi));
const joinHi = (list) => list.join(', ');

/**
 * Build the answer from scheme data.
 * ctx: { schemes, matchedIds, currentSchemeId, field, expectKind }
 */
export function answerQuestion(q, ctx) {
  const all = ctx.schemes;
  const byId = (id) => all.find((s) => s.id === id);
  const matched = (ctx.matchedIds ?? []).map(byId).filter(Boolean);
  const pensionId = q.pension && (matched.find((s) => s.id.endsWith('pension'))?.id ?? 'widow_pension');
  const scheme = byId(q.schemeId) ?? byId(pensionId) ?? byId(ctx.currentSchemeId) ?? (matched.length === 1 ? matched[0] : null);
  const hasResults = Boolean(ctx.matchedIds);
  const later = t('कुछ सवालों के बाद मैं यह हर योजना के लिए बताऊँगी।', 'After a few questions I will tell you this for each scheme.');

  switch (q.topic) {
    case 'fee':
      return T.feeLine(scheme ? [scheme] : matched.length ? matched : all);
    case 'documents': {
      if (scheme) {
        const docs = scheme.documents;
        return t(`${scheme.name_hi} के लिए: ${joinHi(docs.map((d) => d.name_hi))}।`, `For ${scheme.name_en}: ${docs.map((d) => d.name_en).join(', ')}.`);
      }
      if (!matched.length) return mergeLines(t('कागज़ हर योजना के लिए अलग होते हैं।', 'The papers are different for each scheme.'), later);
      const common = matched[0].documents.filter((d) => matched.every((s) => s.documents.some((x) => x.id === d.id)));
      return t(
        `${common.length ? `हर योजना में ${joinHi(common.map((d) => d.name_hi))} लगेगा। ` : ''}बाकी कागज़ मैं हर योजना के साथ बताऊँगी।`,
        `${common.length ? `Every scheme needs: ${common.map((d) => d.name_en).join(', ')}. ` : ''}I will tell the other papers with each scheme.`,
      );
    }
    case 'place':
      if (scheme) return T.placeLine(scheme);
      if (!matched.length) return later;
      return t(matched.map((s) => `${s.name_hi}: ${s.where_to_apply_hi}`).join('। ') + '।', matched.map((s) => `${s.name_en}: ${s.where_to_apply_en}`).join('. ') + '.');
    case 'when':
      return t(
        'मुझे पक्का नहीं पता कि पैसा कब तक आएगा। फ़ॉर्म जमा करते समय दफ़्तर में पूछिए, और रसीद ज़रूर लीजिए।',
        'I do not know for sure how long it takes. Ask at the office when you submit the form, and always take a receipt.',
      );
    case 'eligible':
      if (scheme && matched.includes(scheme)) {
        return t(`आप ${scheme.name_hi} के लिए योग्य लग रही हैं, पर आख़िरी फ़ैसला दफ़्तर करेगा।`, `You seem to be eligible for ${scheme.name_en}, but the office makes the final decision.`);
      }
      if (scheme && hasResults) {
        return t(`आपकी बताई बातों के हिसाब से ${scheme.name_hi} अभी पक्की नहीं लग रही। दफ़्तर में पूछ सकती हैं।`, `From what you told me, ${scheme.name_en} does not clearly fit yet. You can ask at the office.`);
      }
      return t('कुछ सवालों के बाद मैं बताऊँगी कि आप किन योजनाओं के लिए योग्य लग रही हैं। आख़िरी फ़ैसला दफ़्तर करता है।', 'After a few questions I will tell you which schemes you seem eligible for. The office makes the final decision.');
    case 'money':
      if (scheme) return t(`${scheme.name_hi}: ${scheme.benefit_hi}।`, `${scheme.name_en}: ${scheme.benefit_en}.`);
      if (matched.length && ctx.totals) return T.totalLine(ctx.totals.yearly, ctx.totals.oneTime) ?? later;
      return later;
    case 'bpl':
      return t(
        'BPL सूची सरकार की गरीब परिवारों की सूची है। आपका नाम इसमें है या नहीं, यह पंचायत या राशन दुकान पर पता कर सकती हैं।',
        'The BPL list is the government list of poor families. You can find out at the panchayat or ration shop whether your name is on it.',
      );
    case 'ration':
      return t('राशन कार्ड के लिए नज़दीकी जन सेवा केंद्र या राशन दफ़्तर में पूछिए।', 'For a ration card, ask at the nearest Common Service Centre or ration office.');
    case 'who':
      return t(
        'मैं हक़ हूँ। मैं बताती हूँ कि कौन सी सरकारी योजना आपके लिए हो सकती है, कौन से कागज़ चाहिए, और कहाँ जाना है। मैं सरकारी दफ़्तर नहीं हूँ।',
        'I am Haq. I tell you which government schemes may fit you, which papers you need and where to go. I am not a government office.',
      );
    case 'why':
      return t('मैं यह इसलिए पूछ रही हूँ ताकि बता सकूँ कि कौन सी योजना आप पर लागू होती है।', 'I am asking so I can tell which schemes apply to you.');
    case 'schemes':
      if (matched.length) return t(`आप इनके लिए योग्य लग रही हैं: ${joinHi(names(matched, 'hi'))}।`, `You seem eligible for: ${names(matched, 'en').join(', ')}.`);
      return t(`मैं इन योजनाओं के बारे में बता सकती हूँ: ${joinHi(names(all, 'hi'))}।`, `I can tell you about these schemes: ${names(all, 'en').join(', ')}.`);
    case 'scheme':
      return scheme ? T.schemeLine(scheme) : null;
    case 'meaning':
      if (scheme) return T.schemeLine(scheme);
      if (ctx.expectKind === 'yesno') return t('बस हाँ या नहीं में जवाब दीजिए।', 'Just answer yes or no.');
      if (ctx.expectKind === 'number') return t('अपनी उम्र सालों में बताइए, जैसे चालीस।', 'Tell me your age in years, for example forty.');
      return t('अपने घर के बारे में बताइए, जैसे पति, बच्चे और उम्र।', 'Tell me about your family, for example husband, children and age.');
    default:
      return t(
        'इसकी जानकारी मेरे पास नहीं है, दफ़्तर में पूछिए। मैं योजनाओं, कागज़ों और जगह के बारे में बता सकती हूँ।',
        'I do not have that information; please ask at the office. I can tell you about schemes, papers and where to go.',
      );
  }
}

function mergeLines(a, b) {
  return t(`${a.hi} ${b.hi}`, `${a.en} ${b.en}`);
}
