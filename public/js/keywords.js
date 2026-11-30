// Keyword and synonym understanding for Hindi (Devanagari), romanised Hindi,
// Hinglish and English. Used for short follow-up answers (no LLM call needed)
// and as the offline fallback when the LLM is unavailable.

import { emptyFields } from './matching.js';

/** Normalise so spelling variants match: drops nukta and nasal marks, folds digits. */
export function normalize(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[़ँं]/g, '')
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966))
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();
}

export const words = (s) => s.split('|').map(normalize);

/** True if any phrase appears as whole words in already-normalised text. */
export function has(norm, phrases) {
  const padded = ` ${norm} `;
  return phrases.some((p) => padded.includes(` ${p} `));
}

// ---------------------------------------------------------------- numbers

// Index = value. Each entry lists Devanagari and common romanised spellings.
const HINDI_NUMBERS = [
  'शून्य|shunya|zero', 'एक|ek', 'दो|do', 'तीन|teen', 'चार|char|chaar', 'पांच|paanch|panch', 'छह|छे|छः|chhe|chhah|cheh|che', 'सात|saat', 'आठ|aath', 'नौ|nau',
  'दस|das', 'ग्यारह|gyarah', 'बारह|barah|baarah', 'तेरह|terah', 'चौदह|chaudah', 'पंद्रह|पन्द्रह|pandrah', 'सोलह|solah', 'सत्रह|satrah', 'अठारह|atharah|athaarah', 'उन्नीस|unnees|unnis',
  'बीस|bees', 'इक्कीस|ikkees|ikkis', 'बाईस|baees|bais|baais', 'तेईस|teis|teyees', 'चौबीस|chaubees|chaubis', 'पच्चीस|pachchees|pachis|pachees', 'छब्बीस|chhabbees|chhabbis', 'सत्ताईस|sattaees|sattais', 'अट्ठाईस|atthaees|atthais', 'उनतीस|untees|untis',
  'तीस|tees', 'इकतीस|इकत्तीस|ikattees|iktis', 'बत्तीस|battees|battis', 'तैंतीस|taintees|tetis', 'चौंतीस|chauntees|chautis', 'पैंतीस|paintees|paintis', 'छत्तीस|chhattees|chhattis', 'सैंतीस|saintees|saintis', 'अड़तीस|adtees|adtis', 'उनतालीस|untalees|untalis',
  'चालीस|chalees|chalis|chaalis', 'इकतालीस|iktalees|iktalis', 'बयालीस|bayalees|bayalis|byalis', 'तैंतालीस|taintalees|taintalis', 'चवालीस|चौवालीस|chauwalees|chawalis', 'पैंतालीस|paintalees|paintalis', 'छियालीस|chhiyalees|chhiyalis', 'सैंतालीस|saintalees|saintalis', 'अड़तालीस|adtalees|adtalis', 'उनचास|unchas|unchaas',
  'पचास|pachas|pachaas', 'इक्यावन|ikyavan', 'बावन|bavan|baawan', 'तिरपन|tirpan', 'चौवन|chauvan|chauwan', 'पचपन|pachpan', 'छप्पन|chhappan', 'सत्तावन|sattavan', 'अट्ठावन|atthavan', 'उनसठ|unsath',
  'साठ|saath', 'इकसठ|iksath', 'बासठ|basath', 'तिरसठ|tirsath', 'चौंसठ|chausath', 'पैंसठ|painsath', 'छियासठ|chhiyasath', 'सड़सठ|sadsath', 'अड़सठ|adsath', 'उनहत्तर|unhattar',
  'सत्तर|sattar', 'इकहत्तर|ikhattar', 'बहत्तर|bahattar', 'तिहत्तर|tihattar', 'चौहत्तर|chauhattar', 'पचहत्तर|pachhattar', 'छिहत्तर|chhihattar', 'सतहत्तर|satattar', 'अठहत्तर|athhattar', 'उन्यासी|unasi',
  'अस्सी|assi', 'इक्यासी|ikyasi', 'बयासी|bayasi', 'तिरासी|tirasi', 'चौरासी|chaurasi', 'पचासी|pachasi', 'छियासी|chhiyasi', 'सत्तासी|sattasi', 'अट्ठासी|athasi', 'नवासी|navasi',
  'नब्बे|nabbe', 'इक्यानवे|ikyanve', 'बानवे|banve', 'तिरानवे|tiranve', 'चौरानवे|chauranve', 'पचानवे|pachanve', 'छियानवे|chhiyanve', 'सत्तानवे|sattanve', 'अट्ठानवे|atthanve', 'निन्यानवे|ninyanve',
  'सौ|sau',
];

const NUMBER_MAP = new Map();
HINDI_NUMBERS.forEach((entry, value) => words(entry).forEach((w) => NUMBER_MAP.set(w, value)));

const EN_UNITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const EN_TENS = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
EN_UNITS.forEach((w, i) => NUMBER_MAP.set(w, i));
Object.entries(EN_TENS).forEach(([w, v]) => NUMBER_MAP.set(w, v));

/** Turn normalised text into tokens where spoken numbers become digits. */
export function tokens(text) {
  const raw = normalize(text).split(' ').filter(Boolean);
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const word = raw[i];
    if (EN_TENS[word] !== undefined && EN_UNITS.indexOf(raw[i + 1]) > 0 && EN_UNITS.indexOf(raw[i + 1]) < 10) {
      out.push(String(EN_TENS[word] + EN_UNITS.indexOf(raw[i + 1])));
      i++;
    } else if (NUMBER_MAP.has(word)) {
      out.push(String(NUMBER_MAP.get(word)));
    } else {
      out.push(word);
    }
  }
  return out;
}

const isNum = (t) => /^\d{1,3}$/.test(t ?? '');

/** First number in an answer such as "bayalees saal" or "umar 42 hai". */
export function parseNumber(text) {
  const found = tokens(text).find(isNum);
  return found === undefined ? null : Number(found);
}

// ---------------------------------------------------------------- yes / no

const UNSURE = words('pata nahi|pata nahin|pata nai|maloom nahi|malum nahi|nahi pata|yaad nahi|dont know|do not know|not sure|पता नहीं|मालूम नहीं|नहीं पता|याद नहीं');
const NO = words('nahi|nahin|nahee|nai|nhi|nope|not|galat|wrong|नहीं|गलत');
// "na" and "no" are also tags ("theek hai na"), so a clear yes beats them.
const WEAK_NO = words('na|no|ना|नो');
const YES = words('jiha|jihan|jeehan|जिहां|जीहां|जिहाँ|जीहाँ|haan|ha|han|haa|haanji|hanji|haji|ji|yes|yeah|yep|sahi|theek|thik|bilkul|correct|right|ok|okay|हां|हा|जी|सही|ठीक|बिल्कुल|बिलकुल|यस|ओके');
const WEAK_YES = words('hai|hain|है|हैं');

/** 'yes' | 'no' | 'unsure' | null */
export function parseYesNo(text) {
  const norm = normalize(text);
  if (!norm) return null;
  if (has(norm, UNSURE)) return 'unsure';
  if (has(norm, NO)) return 'no';
  if (has(norm, YES)) return 'yes';
  if (has(norm, WEAK_NO)) return 'no';
  if (norm.split(' ').length <= 4 && has(norm, WEAK_YES)) return 'yes';
  return null;
}

// ---------------------------------------------------------------- commands

const REPEAT = words('phir se bolo|phir se boliye|fir se bolo|phir se sunao|fir se sunao|phir se|fir se|dobara bolo|dobara boliye|dubara bolo|dobara sunao|repeat|say it again|say again|फिर से बोलो|फिर से बोलिए|फिर से सुनाओ|फिर से|दोबारा बोलो|दोबारा बोलिए|दुबारा बोलो|रिपीट');

export function isRepeatCommand(text) {
  const norm = normalize(text);
  return norm.split(' ').length <= 8 && has(norm, REPEAT);
}

export const SCHEME_WORDS = {
  widow_pension: words('vidhwa|vidhva|widow|विधवा'),
  gas_connection: words('gas|cylinder|ujjwala|ujwala|chulha|गैस|सिलेंडर|उज्ज्वला|चूल्हा'),
  girl_scholarship: words('scholarship|chhatravritti|chatravriti|vazifa|wazifa|स्कॉलरशिप|छात्रवृत्ति|वजीफा'),
  maternity_benefit: words('maternity|pregnancy|delivery|matritva|garbh|मातृत्व|प्रसव|डिलीवरी|गर्भ'),
  old_age_pension: words('old age|budhapa|budhape|vridha|vriddha|बुढ़ापा|बुढ़ापे|वृद्धा|वृद्धावस्था'),
};
export const PENSION = words('pension|penshan|पेंशन');
const RECALL = words('chahiye tha|chahiye thi|chahiye the|kya chahiye|kaagaz|kagaz|kagaj|document|documents|papers|what do i need|did i need|बताया था|चाहिए था|चाहिए थी|चाहिए थे|क्या चाहिए|कागज|कागजात|दस्तावेज');

/**
 * "pension ke liye kya chahiye tha?" -> the saved scheme she is asking about.
 * savedIds are the schemes from her last visit.
 */
export function recallScheme(text, savedIds) {
  const norm = normalize(text);
  if (!has(norm, RECALL)) return null;
  for (const [id, list] of Object.entries(SCHEME_WORDS)) {
    if (savedIds.includes(id) && has(norm, list)) return id;
  }
  if (has(norm, PENSION)) return savedIds.find((id) => id.endsWith('pension')) ?? null;
  return null;
}

const PAUSE = words('ruko|ruk jao|rukiye|rukie|ruk ja|stop|pause|chup|chup raho|रुको|रुकिए|रुकिये|रुक जाओ|रुक जा|चुप|चुप रहो|स्टॉप');
const ABOUT = words('batao|bataiye|batayiye|bataye|bare mein|baare mein|bare me|sunao|sunaiye|jaanna|janna|chahiye|about|tell me|बताओ|बताइए|बताइये|बताएं|बारे|सुनाओ|सुनाइए|जानना|चाहिए');
const MOVE_ON = words('aage|aage badho|aage badhiye|bas|bas itna|ho gaya|samajh gaya|samajh gayi|theek hai|thik hai|wapas|chaliye|next|move on|done|go on|go back|आगे|बस|हो गया|समझ गया|समझ गई|ठीक है|वापस|चलिए');
const PAPERS = words('kaagaz|kagaz|kagaj|kaagzat|kagzat|document|documents|papers|dastavez|कागज|कागज़|कागजात|दस्तावेज');

const brief = (norm, list, max) => norm.split(' ').length <= max && has(norm, list);

export const isPauseCommand = (text) => brief(normalize(text), PAUSE, 4);
export const isMoveOn = (text) => brief(normalize(text), MOVE_ON, 6);
export const wantsToKnow = (text) => has(normalize(text), ABOUT);
export const mentionsPapers = (text) => has(normalize(text), PAPERS);

/** Scheme ids she names in this sentence. */
export function namedSchemes(text) {
  const norm = normalize(text);
  const ids = Object.entries(SCHEME_WORDS).filter(([, list]) => has(norm, list)).map(([id]) => id);
  return { ids, pension: has(norm, PENSION) };
}

// ---------------------------------------------------------------- language

const EN_MARKERS = new Set('i my me is am are was were the a an have has had and of in he she they husband wife daughter daughters son sons yes no years year old last died passed away widow children school need help'.split(' '));
const HI_MARKERS = new Set('main mera meri mere mujhe hai hain hoon hun mein me ko ka ki ke se nahi nahin aur gaya gaye gayi tha thi the ho kar rahi raha beti betiyan beta pati saal umar ghar paas chahiye kya'.split(' '));

/** 'en' | 'hi' | 'hinglish' */
export function detectLanguage(text) {
  const list = normalize(text).split(' ').filter(Boolean);
  let en = 0;
  let hi = 0;
  for (const w of list) {
    if (/[ऀ-ॿ]/.test(w)) hi++;
    else if (HI_MARKERS.has(w)) hi++;
    else if (EN_MARKERS.has(w)) en++;
  }
  if (en >= 2 && hi === 0) return 'en';
  if (en >= 1 && hi >= 1) return 'hinglish';
  return 'hi';
}

// ---------------------------------------------------------------- extraction

const HUSBAND = words('husband|pati|patidev|aadmi|admi|mard|ghar wale|gharwale|ghar vale|shauhar|khasam|mister|पति|आदमी|मर्द|घर वाले|घरवाले|शौहर|खसम|हसबैंड|हस्बैंड|मिस्टर');
// Includes common speech-recognition mishearings ("उजर गए" for "गुज़र गए").
const DIED = words('उजर गए|उजर गये|उजर गया|गुजार गए|गुजर गई|ujar gaye|guzar gaye|guzar gaya|gujar gaye|gujar gaya|gujar gye|nahi rahe|nahin rahe|nahi raha|expire|expired|death|died|passed away|mar gaye|mar gaya|mar gya|chal base|chal basa|dehant|intkaal|inteqal|swargwas|swarg sidhar|khatam ho gaye|गुजर गए|गुजर गये|गुजर गया|नहीं रहे|नहीं रहा|एक्सपायर|डेथ|मर गए|मर गये|मर गया|चल बसे|चल बसा|देहांत|इंतकाल|स्वर्गवास|स्वर्ग सिधार|खत्म हो गए|निधन|मौत|maut');
const WIDOW = words('widow|vidhwa|vidhva|bewa|विधवा|बेवा');
const OTHER_RELATIVE = words('father|mother|papa|pitaji|pita|mummy|maa|mata|bhai|brother|sister|behen|beta|bete|son|beti|daughter|sasur|saas|dada|dadi|पिता|पिताजी|पापा|मां|माता|मम्मी|भाई|बहन|बेटा|बेटे|बेटी|ससुर|सास|दादा|दादी');
const SEPARATED = words('chhod diya|chod diya|chhod gaya|chhod gaye|chhod ke chale|talaq|talak|divorce|divorced|alag rehti|alag rahti|separated|छोड़ दिया|छोड़ गया|छोड़ गए|तलाक|अलग रहती|डिवोर्स');
const SINGLE = words('shaadi nahi hui|shadi nahi hui|unmarried|not married|kunwari|kunvari|शादी नहीं हुई|कुंवारी|अविवाहित');
const MARRIED = words('married|shaadi shuda|shadi shuda|shaadi ho chuki|शादीशुदा|शादी शुदा|विवाहित');

const PREGNANT = words('pregnant|pregnancy|garbhvati|garbhwati|pet se|umeed se|bachcha hone wala|baccha hone wala|गर्भवती|प्रेग्नेंट|प्रेगनेंट|पेट से|उम्मीद से|बच्चा होने वाला');
const RATION = words('ration card|rashan card|ration kard|rashan kard|राशन कार्ड|राशन');
const BPL = words('bpl|b p l|garibi rekha|garibi ki rekha|below poverty|antyodaya|बीपीएल|बी पी एल|गरीबी रेखा|अंत्योदय');

const DAUGHTER_ONE = words('beti|bitiya|ladki|daughter|बेटी|बिटिया|लड़की|डॉटर');
const DAUGHTER_MANY = words('betiyan|betiya|betiyaan|ladkiyan|ladkiya|daughters|बेटियां|लड़कियां');
const SON_ONE = words('beta|ladka|son|बेटा|लड़का');
const SON_MANY = words('bete|ladke|sons|बेटे|लड़के');
const CHILD_ONE = words('bachcha|baccha|bacha|child|kid|बच्चा');
const CHILD_MANY = words('bachche|bacche|bachchon|bacchon|bache|children|kids|बच्चे|बच्चों');
const NO_CHILDREN = words('bachche nahi|bacche nahi|koi bachcha nahi|koi baccha nahi|aulad nahi|no children|no child|बच्चे नहीं|कोई बच्चा नहीं|औलाद नहीं');
const SCHOOL = words('school|skool|padhti|padhta|padhte|padhai|padh rahi|padh raha|studying|studies|स्कूल|पढ़ती|पढ़ता|पढ़ते|पढ़ाई|पढ़ रही|पढ़ रहा');

const CLASS_WORD = words('class|kaksha|klas|std|standard|क्लास|कक्षा|दर्जा|खलास|कलास|किलास|क्लॉस');
const ORDINALS = ['pehli|pahli|पहली', 'doosri|dusri|दूसरी', 'teesri|tisri|तीसरी', 'chauthi|चौथी', 'paanchvi|panchvi|paanchvin|पांचवी|पांचवीं', 'chhathi|chhatthi|chathi|chati|छठी|छठवी|छती|छटी|छत्ती', 'saatvi|satvi|saatvin|सातवी|सातवीं', 'aathvi|athvi|aathvin|आठवी|आठवीं', 'nauvi|navi|navmi|नौवी|नौवीं|नवी', 'dasvi|dasvin|दसवी|दसवीं', 'gyarahvi|ग्यारहवी|ग्यारहवीं', 'barahvi|baarahvi|बारहवी|बारहवीं'];
const ORDINAL_MAP = new Map();
ORDINALS.forEach((entry, i) => words(entry).forEach((w) => ORDINAL_MAP.set(w, i + 1)));

const AGE_WORD = new Set(words('umar|umr|umra|age|aayu|उम्र|उमर|आयु'));
const YEAR_WORD = new Set(words('saal|sal|baras|year|years|साल|वर्ष|बरस'));
const AGO_WORD = words('pehle|pahle|ago|se|पहले|से');

function classNumber(t) {
  const m = /^(\d{1,2})(st|nd|rd|th|vi|vin|वी)?$/.exec(t ?? '');
  if (m) {
    const n = Number(m[1]);
    return n >= 1 && n <= 12 ? n : null;
  }
  return ORDINAL_MAP.get(t) ?? null;
}

/** Split into short clauses so "beti 12 saal" is not read as the mother's age. */
function clauses(text) {
  return String(text ?? '')
    .split(/[,.;!?।\n]+|\s(?:aur|and|lekin|par|but|और|लेकिन)\s/iu)
    .map((c) => tokens(c))
    .filter((c) => c.length);
}

const negated = (norm) => has(norm, NO) || has(norm, WEAK_NO);

function extractClass(list) {
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    if (CLASS_WORD.includes(t)) {
      const n = classNumber(list[i + 1]) ?? classNumber(list[i - 1]);
      if (n) return n;
    }
    // "chhathi mein", "8th mein", "छठी में"
    if (/^(\d{1,2}(st|nd|rd|th|वी))$/.test(t) || ORDINAL_MAP.has(t)) {
      if (['mein', 'me', normalize('में')].includes(list[i + 1])) return classNumber(t);
    }
  }
  return null;
}

function extractChildren(parts) {
  const counts = { daughter: 0, son: 0, unknown: 0 };
  const details = []; // { relation, class, age, in_school }
  let lastRelation = null;
  let none = false;

  for (const list of parts) {
    const norm = list.join(' ');
    // "bachche nahi hain" means none; "bachche school nahi jaate" does not.
    if (has(norm, NO_CHILDREN) && !has(norm, SCHOOL)) {
      none = true;
      continue;
    }
    let relationHere = null;
    list.forEach((t, i) => {
      let relation = null;
      let many = false;
      if (DAUGHTER_MANY.includes(t)) [relation, many] = ['daughter', true];
      else if (DAUGHTER_ONE.includes(t)) relation = 'daughter';
      else if (SON_MANY.includes(t)) [relation, many] = ['son', true];
      else if (SON_ONE.includes(t)) relation = 'son';
      else if (CHILD_MANY.includes(t)) [relation, many] = ['unknown', true];
      else if (CHILD_ONE.includes(t)) relation = 'unknown';
      if (!relation) return;
      const before = list.slice(Math.max(0, i - 2), i).reverse().find(isNum);
      const count = before ? Math.min(Number(before), 10) : many ? 2 : 1;
      counts[relation] = Math.max(counts[relation], count);
      relationHere = relation;
    });

    if (relationHere) lastRelation = relationHere;
    const cls = extractClass(list);
    const school = has(norm, SCHOOL);
    let age = null;
    if (relationHere) {
      const i = list.findIndex((t, k) => isNum(t) && YEAR_WORD.has(list[k + 1]));
      if (i >= 0 && !has(norm, AGO_WORD) && Number(list[i]) <= 40) age = Number(list[i]);
    }
    const relation = relationHere ?? lastRelation;
    if (cls || age !== null || (school && relation)) {
      details.push({
        relation: relation ?? 'daughter',
        class: cls,
        age,
        in_school: cls ? true : school ? !negated(norm) : null,
        all: school && !cls && /\b(dono|both|sab|all)\b|दोनो|सब/u.test(norm),
      });
    }
  }

  const specific = counts.daughter + counts.son;
  counts.unknown = Math.max(0, counts.unknown - specific);
  // A class mentioned for a child we did not otherwise count still implies one child.
  for (const d of details) if (!counts[d.relation]) counts[d.relation] = 1;

  const children = [];
  for (const relation of ['daughter', 'son', 'unknown']) {
    for (let i = 0; i < counts[relation]; i++) children.push({ relation, age: null, in_school: null, class: null });
  }
  if (!children.length) return none ? [] : null;

  for (const d of details) {
    const pool = children.filter((c) => c.relation === d.relation);
    const targets = d.all ? pool : [pool.find((c) => c.class === null && c.age === null && c.in_school === null) ?? pool[0]];
    for (const child of targets.filter(Boolean)) {
      if (d.class !== null) child.class = d.class;
      if (d.age !== null) child.age = d.age;
      if (d.in_school !== null) child.in_school = d.in_school;
    }
  }
  return children;
}

const SELF_MY = new Set(words('meri|mari|my|मेरी|हमारी|hamari'));
const SELF_I = new Set(words('main|mai|hum|मैं|हम'));

function extractAge(parts) {
  // "meri umar 42" / "main 42 saal" is hers even inside a long unpunctuated sentence.
  const all = parts.flat();
  for (let i = 0; i < all.length; i++) {
    let candidate;
    if (SELF_MY.has(all[i]) && AGE_WORD.has(all[i + 1])) candidate = all.slice(i + 2, i + 5).find(isNum);
    else if (SELF_I.has(all[i]) && isNum(all[i + 1]) && YEAR_WORD.has(all[i + 2])) candidate = all[i + 1];
    const n = Number(candidate);
    if (n >= 15 && n <= 110) return n;
  }
  for (const list of parts) {
    const norm = list.join(' ');
    const aboutChild = has(norm, [...DAUGHTER_ONE, ...DAUGHTER_MANY, ...SON_ONE, ...SON_MANY, ...CHILD_ONE, ...CHILD_MANY]);
    if (aboutChild || extractClass(list)) continue;
    for (let i = 0; i < list.length; i++) {
      if (!isNum(list[i])) continue;
      const n = Number(list[i]);
      if (n < 15 || n > 110) continue;
      const nearAgeWord = list.slice(Math.max(0, i - 4), i + 3).some((t) => AGE_WORD.has(t));
      const yearsOld = YEAR_WORD.has(list[i + 1]) && !has(norm, AGO_WORD);
      const iAm = list[i - 1] === 'am' || list[i - 1] === 'im';
      if (nearAgeWord || yearsOld || iAm) return n;
    }
  }
  return null;
}

/** True if she mentions a death or hardship, so Haq can acknowledge it first. */
export function mentionsHardship(text) {
  const norm = normalize(text);
  return has(norm, DIED) || has(norm, SEPARATED) || has(norm, WIDOW);
}

/** Best-effort structured fields from free speech, without any LLM. */
export function extractWithKeywords(text) {
  const fields = emptyFields();
  const norm = tokens(text).join(' ');
  if (!norm) return fields;
  const parts = clauses(text);
  fields.language_mix = detectLanguage(text);

  const died = has(norm, DIED);
  if (has(norm, WIDOW)) {
    fields.marital_status = 'widowed';
    fields.confidence.marital_status = 0.9;
  } else if (died && has(norm, HUSBAND)) {
    fields.marital_status = 'widowed';
    fields.confidence.marital_status = 0.85;
  } else if (died && !has(norm, OTHER_RELATIVE)) {
    // "woh nahi rahe" with nobody else named: likely the husband; confirmed later.
    fields.marital_status = 'widowed';
    fields.confidence.marital_status = 0.5;
  } else if (has(norm, SEPARATED)) {
    fields.marital_status = 'separated';
  } else if (has(norm, SINGLE)) {
    fields.marital_status = 'single';
  } else if (has(norm, MARRIED)) {
    // Only an explicit "married". A husband merely mentioned stays unknown, so
    // Haq asks; a misheard "guzar gaye" must not hide the widow pension.
    fields.marital_status = 'married';
  }

  fields.age = extractAge(parts);
  fields.children = extractChildren(parts);

  for (const list of parts) {
    const clause = list.join(' ');
    if (has(clause, PREGNANT)) fields.pregnant = !negated(clause);
    if (has(clause, BPL)) fields.bpl = !negated(clause);
    else if (has(clause, RATION)) fields.has_ration_card = !negated(clause);
  }
  // A BPL ration card also means she has a ration card.
  if (fields.bpl === true && has(norm, RATION)) fields.has_ration_card = true;

  if (/\b(karti|rehti|rahti|sakti|chahti)\b|करती|रहती|सकती|चाहती/u.test(norm) || fields.marital_status === 'widowed' || fields.pregnant === true) {
    fields.gender = 'female';
  }
  return fields;
}

/** Did we learn anything usable from her description? */
export function hasUsefulFields(fields) {
  return Boolean(
    fields.age != null ||
      (fields.marital_status && fields.marital_status !== 'unknown') ||
      fields.children != null ||
      fields.pregnant != null ||
      fields.has_ration_card != null ||
      fields.bpl != null,
  );
}

/** Newer non-empty values win. */
export function mergeFields(base, update) {
  const out = { ...base, confidence: { ...(base.confidence || {}), ...(update.confidence || {}) } };
  for (const [key, value] of Object.entries(update)) {
    if (key === 'confidence') continue;
    if (value === null || value === undefined || value === 'unknown' || value === '') continue;
    out[key] = value;
  }
  return out;
}
