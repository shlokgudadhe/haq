// Every fixed sentence Haq says, plus template replies built from schemes.json.
// Hindi is written in Devanagari so text-to-speech pronounces it properly.
// Each entry is { hi, en }.

const t = (hi, en) => ({ hi, en });

/**
 * Money as printed on papers ("Rs.300/- to Rs.500/- per month") turned into
 * what a person would say in the chosen language.
 */
const MONTHS = {
  hi: ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};

/** "15/12/2026" or "15-12-26" -> "15 दिसंबर 2026", as people say dates in India. */
export function speakableDate(text, language = 'hi') {
  const names = MONTHS[language === 'en' ? 'en' : 'hi'];
  return String(text ?? '').replace(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})\b/g, (all, d, m, y) => {
    const month = names[Number(m) - 1];
    if (!month || Number(d) < 1 || Number(d) > 31) return all;
    return `${Number(d)} ${month} ${y.length === 2 ? `20${y}` : y}`;
  });
}

export function speakableMoney(text, language = 'hi') {
  let out = speakableDate(String(text ?? ''), language)
    .replace(/(?:rs\.?|inr|रु\.?)\s*(?=\d)/gi, '₹')
    .replace(/(\d)\s*\/-/g, '$1')
    .replace(/(\d),(?=\d{2,3}\b)/g, '$1');
  if (language !== 'en') {
    out = out
      .replace(/(₹?\d+)\s+(?:to|-|–)\s+(₹?\d+)/gi, '$1 से $2')
      .replace(/\s*(?:per|\/|a)\s*month\b/gi, ' हर महीने')
      .replace(/\s*(?:per|\/|a)\s*(?:year|annum)\b/gi, ' हर साल')
      .replace(/\bonly\b/gi, '');
  }
  return out.replace(/\s{2,}/g, ' ').trim();
}

export const rupees = (n) => `₹${Number(n).toLocaleString('en-IN')}`;

export const LINES = {
  greeting: t(
    'नमस्ते, मैं हक़ हूँ। बताइए, मैं आपकी क्या मदद कर सकती हूँ? आप अपने और अपने परिवार के बारे में थोड़ा बताइए, तो मैं बताऊँगी कि कौन सी सरकारी योजनाएँ आपके काम आ सकती हैं।',
    'Namaste, I am Haq. How can I help you? Tell me a little about yourself and your family, and I will tell you which government schemes can help you.',
  ),
  notHeard: t(
    'मुझे ठीक से सुनाई नहीं दिया। क्या आप फ़ोन थोड़ा पास रखकर दोबारा बोल सकती हैं?',
    "I couldn't hear clearly. Could you hold the phone closer and say it again?",
  ),
  sorry: t('मुझे दुख है।', "I'm sorry to hear that."),
  offTopic: t(
    'मैं सरकारी योजनाओं की जानकारी में आपकी मदद कर सकती हूँ।',
    'I can help you find government schemes.',
  ),
  demoAmounts: t(
    'ध्यान दीजिए, ये रकमें अभी नमूना आंकड़े हैं, पक्की नहीं।',
    'Please note: these amounts are demo figures, not yet verified.',
  ),
  anythingElse: t('और कुछ पूछना है? किसी योजना, कागज़ या जगह के बारे में पूछिए।', 'Anything else? Ask about any scheme, paper or place.'),
  goAhead: t('जी, पूछिए।', 'Yes, please ask.'),
  backNow: t('ठीक है, अब वापस वहीं से।', 'All right, back to where we were.'),
  describeAgain: t('बताइए, मैं आपकी क्या मदद कर सकती हूँ? अपने और अपने परिवार के बारे में थोड़ा बताइए।', 'How can I help you? Tell me a little about yourself and your family.'),
  willTell: t('मैं यह भी बताऊँगी। पहले कुछ छोटे सवाल।', 'I will tell you that too. First a few short questions.'),
  paperNotSetUp: t(
    'कागज़ पढ़ने की सुविधा अभी चालू नहीं है।',
    'Paper reading is not switched on here. Start Haq with Docker Compose to turn it on.',
  ),
  askAge: t('आपकी उम्र कितनी है?', 'How old are you?'),
  askAgeAgain: t('ठीक है। आपकी उम्र कितनी है, दोबारा बताइए।', 'All right. Please tell me your age again.'),
  askMarital: t('क्या आपके पति का देहांत हो चुका है?', 'Has your husband passed away?'),
  askRation: t('क्या आपके पास राशन कार्ड है?', 'Do you have a ration card?'),
  askBpl: t(
    'क्या आपका परिवार गरीबी रेखा यानी BPL सूची में है?',
    'Is your family on the poverty line (BPL) list?',
  ),
  askChildren: t('क्या आपकी कोई बेटी स्कूल में पढ़ती है?', 'Do you have a daughter who studies in school?'),
  askPregnant: t('क्या आप अभी गर्भवती हैं?', 'Are you pregnant at the moment?'),
  askState: t('आप किस राज्य में रहती हैं?', 'Which state do you live in?'),
  confirmNumber: (n) => t(`आपने ${n} कहा, सही है?`, `You said ${n}, is that right?`),
  askChange: t('क्या बदलना है? बताइए।', 'What should I change? Please tell me.'),
  useButtons: t('नीचे बटन दबाकर भी जवाब दे सकती हैं।', 'You can also answer by pressing a button below.'),
  typeInstead: t('आप नीचे लिखकर भी बता सकती हैं।', 'You can also type below.'),
  noMatch: t(
    'आपकी बताई बातों के हिसाब से मेरी सूची की कोई योजना अभी पक्की नहीं लग रही। नज़दीकी जन सेवा केंद्र में एक बार ज़रूर पूछिए।',
    'From what you told me, none of the schemes in my list clearly fits yet. Please do ask at your nearest Common Service Centre.',
  ),
  nextSteps: t(
    'अब आगे क्या करें: पहला, ये कागज़ और उनकी फोटोकॉपी इकट्ठा कीजिए। दूसरा, हर योजना के लिए बताई जगह पर जाइए। तीसरा, फ़ॉर्म जमा करके रसीद ज़रूर लीजिए। कोई पैसे या OTP माँगे, तो मत दीजिए।',
    'What to do next: first, collect these papers and photocopies. Second, go to the place named for each scheme. Third, submit the form and always take a receipt. If anyone asks for money or an OTP, do not give it.',
  ),
  askSheet: t(
    'क्या आप कागज़ों की सूची देखना और छापना चाहेंगी?',
    'Would you like to see and print the checklist of papers?',
  ),
  end: t('आप कभी भी वापस आकर पूछ सकती हैं।', 'You can come back and ask anytime.'),
  pensionOne: t(
    'ध्यान दीजिए, दो पेंशन में से आम तौर पर एक ही मिलती है, इसलिए जोड़ में एक ही गिनी है।',
    'Note: you can usually receive only one of these pensions, so I counted just one in the total.',
  ),
  offline: t(
    'अभी इंटरनेट नहीं है। आपकी पहले सहेजी हुई जानकारी आप देख और सुन सकती हैं।',
    'There is no internet right now. You can still see and hear your saved information.',
  ),
  paperIntro: t('कागज़ की साफ़ फोटो खींचिए।', 'Take a clear photo of the paper.'),
  paperUnreadable: t(
    'मैं यह कागज़ ठीक से पढ़ नहीं पाई। थोड़ी ज़्यादा रोशनी में दोबारा फोटो खींचिए।',
    "I couldn't read this paper. Please take the photo again with more light.",
  ),
  paperFailed: t(
    'अभी मैं कागज़ नहीं पढ़ पा रही। किसी भरोसेमंद व्यक्ति या दफ़्तर से पढ़वा लीजिए, या थोड़ी देर बाद कोशिश कीजिए।',
    "I can't read the paper right now. Ask someone you trust or the office, or try again a little later.",
  ),
};

export const QUESTIONS = {
  age: { line: LINES.askAge, kind: 'number' },
  marital_status: { line: LINES.askMarital, kind: 'yesno' },
  has_ration_card: { line: LINES.askRation, kind: 'yesno' },
  bpl: { line: LINES.askBpl, kind: 'yesno' },
  children: { line: LINES.askChildren, kind: 'yesno' },
  pregnant: { line: LINES.askPregnant, kind: 'yesno' },
  state: { line: LINES.askState, kind: 'text' },
};

const MARITAL = {
  widowed: t('आप विधवा हैं', 'you are a widow'),
  married: t('आप शादीशुदा हैं', 'you are married'),
  separated: t('आप पति से अलग रहती हैं', 'you live apart from your husband'),
  single: t('आपकी शादी नहीं हुई है', 'you are not married'),
};

const HI_COUNT = ['शून्य', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ', 'दस'];
const hiCount = (n) => HI_COUNT[n] ?? String(n);

function childrenPhrase(children) {
  if (children == null) return null;
  if (!children.length) return t('कोई बच्चा नहीं है', 'no children');
  const groups = [
    ['daughter', (n) => (n === 1 ? 'आपकी एक बेटी है' : `आपकी ${hiCount(n)} बेटियाँ हैं`), (n) => `${n} daughter${n > 1 ? 's' : ''}`],
    ['son', (n) => (n === 1 ? 'आपका एक बेटा है' : `आपके ${hiCount(n)} बेटे हैं`), (n) => `${n} son${n > 1 ? 's' : ''}`],
    ['unknown', (n) => (n === 1 ? 'आपका एक बच्चा है' : `आपके ${hiCount(n)} बच्चे हैं`), (n) => `${n} child${n > 1 ? 'ren' : ''}`],
  ];
  const hi = [];
  const en = [];
  for (const [relation, hiText, enText] of groups) {
    const list = children.filter((c) => c.relation === relation);
    if (!list.length) continue;
    const girl = relation === 'daughter';
    let h = hiText(list.length);
    let e = enText(list.length);
    for (const child of list) {
      const who = list.length === 1 ? 'वह' : 'एक';
      if (child.class) {
        h += `, ${who} कक्षा ${child.class} में है`;
        e += list.length === 1 ? ` in Class ${child.class}` : `, one in Class ${child.class}`;
      } else if (child.in_school && list.length === 1) {
        h += `, जो स्कूल ${girl ? 'पढ़ती' : 'पढ़ता'} है`;
        e += ' studying in school';
      }
    }
    hi.push(h);
    en.push(e);
  }
  return t(hi.join(' और '), `you have ${en.join(' and ')}`);
}

/** Read back what Haq understood, ending with "is that right?". */
export function summaryLine(fields) {
  const parts = [];
  if (MARITAL[fields.marital_status]) parts.push(MARITAL[fields.marital_status]);
  if (fields.age != null) parts.push(t(`आपकी उम्र ${fields.age} साल है`, `you are ${fields.age} years old`));
  // "No daughter in school" must not be read back as "no children".
  const kids = fields.no_school_daughter && !fields.children?.length ? null : childrenPhrase(fields.children);
  if (kids) parts.push(kids);
  if (fields.pregnant === true) parts.push(t('आप गर्भवती हैं', 'you are pregnant'));
  if (fields.has_ration_card != null) {
    parts.push(fields.has_ration_card ? t('आपके पास राशन कार्ड है', 'you have a ration card') : t('आपके पास राशन कार्ड नहीं है', 'you do not have a ration card'));
  }
  if (fields.bpl != null) {
    parts.push(fields.bpl ? t('आपका परिवार BPL सूची में है', 'your family is on the BPL list') : t('आपका परिवार BPL सूची में नहीं है', 'your family is not on the BPL list'));
  }
  if (!parts.length) return t('मुझे अभी ज़्यादा जानकारी नहीं मिली। क्या मैं आगे बढ़ूँ?', 'I do not have many details yet. Shall I continue?');
  return t(
    `मैंने समझा: ${parts.map((p) => p.hi).join(', ')}। सही है?`,
    `I understood: ${parts.map((p) => p.en).join(', ')}. Is that right?`,
  );
}

export function countLine(count) {
  const n = hiCount(count);
  return t(
    `आप ${n} ${count === 1 ? 'योजना' : 'योजनाओं'} के लिए योग्य लग रही हैं।`,
    `You seem to be eligible for ${count} scheme${count > 1 ? 's' : ''}.`,
  );
}

/** The money headline. Built by code so it can never be altered by the LLM. */
export function totalLine(yearly, oneTime) {
  if (yearly && oneTime) {
    return t(
      `अगर ये मिलें, तो आप शायद हर साल लगभग ${rupees(yearly)} और एक बार लगभग ${rupees(oneTime)} के फ़ायदे से चूक रही हैं।`,
      `You may be missing about ${rupees(yearly)} every year, plus about ${rupees(oneTime)} once.`,
    );
  }
  if (yearly) {
    return t(
      `आप शायद हर साल लगभग ${rupees(yearly)} के फ़ायदे से चूक रही हैं।`,
      `You may be missing about ${rupees(yearly)} every year.`,
    );
  }
  if (oneTime) {
    return t(
      `आप शायद एक बार मिलने वाले लगभग ${rupees(oneTime)} के फ़ायदे से चूक रही हैं।`,
      `You may be missing a one-time benefit of about ${rupees(oneTime)}.`,
    );
  }
  return null;
}

/**
 * Anti-middleman warning, also built by code.
 * "No fee" is said only when every scheme's data says the fee is exactly 0.
 */
export function feeLine(schemes) {
  if (!schemes.length) return null;
  if (schemes.every((s) => s.fee_inr === 0)) {
    const which = schemes.length === 1 ? t('इस फ़ॉर्म', 'this form') : t('इन फ़ॉर्म', 'these forms');
    return t(
      `${which.hi} के लिए कोई फ़ीस नहीं लगती। अगर कोई पैसे माँगे, मत देना।`,
      `There is no fee for ${which.en}. If anyone asks for money, don't pay.`,
    );
  }
  const paid = schemes.filter((s) => s.fee_inr > 0);
  const unknown = schemes.filter((s) => s.fee_inr == null);
  const hi = paid.map((s) => `${s.name_hi} की सरकारी फ़ीस ${rupees(s.fee_inr)} है।`);
  const en = paid.map((s) => `The official fee for ${s.name_en} is ${rupees(s.fee_inr)}.`);
  if (unknown.length) {
    hi.push(`${unknown.map((s) => s.name_hi).join(', ')} की फ़ीस दफ़्तर में पूछिए।`);
    en.push(`Ask the office about the fee for ${unknown.map((s) => s.name_en).join(', ')}.`);
  }
  hi.push('बिना रसीद के, या इससे ज़्यादा पैसे किसी को मत देना।');
  en.push("Don't pay anyone more than that, or without a receipt.");
  return t(hi.join(' '), en.join(' '));
}

/** Template description of one scheme: at most two sentences. */
export function schemeLine(scheme) {
  return t(
    `${scheme.name_hi}: ${scheme.benefit_hi}। यह ${scheme.condition_hi} है।`,
    `${scheme.name_en}: ${scheme.benefit_en}. ${scheme.condition_en}.`,
  );
}

export function askDetails(scheme) {
  return t(
    `${scheme.name_hi} के लिए कागज़ और जगह सुनना चाहेंगी?`,
    `Would you like to hear the papers and where to go for ${scheme.name_en}?`,
  );
}

export function documentsIntro(scheme) {
  return t(`${scheme.name_hi} के लिए ये कागज़ ले जाइए।`, `Take these papers for ${scheme.name_en}.`);
}

export const documentLine = (doc, index) => t(`${hiCount(index + 1)}: ${doc.name_hi}।`, `${index + 1}: ${doc.name_en}.`);

export function placeLine(scheme) {
  return t(`कहाँ जाना है: ${scheme.where_to_apply_hi}।`, `Where to go: ${scheme.where_to_apply_en}.`);
}

export function askMore(scheme) {
  return t(
    `${scheme.name_hi} के बारे में और कुछ पूछना है? पूछिए, या बोलिए "आगे"।`,
    `Anything more about ${scheme.name_en}? Ask, or say "next".`,
  );
}

export function unknownLine(schemes) {
  return t(
    `${schemes.map((s) => s.name_hi).join(', ')} के बारे में पक्का बताने के लिए और जानकारी चाहिए। दफ़्तर में पूछ लीजिए।`,
    `I need more details to be sure about ${schemes.map((s) => s.name_en).join(', ')}. Please ask at the office.`,
  );
}
