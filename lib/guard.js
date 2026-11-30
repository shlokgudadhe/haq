// Checks on LLM wording before it is spoken to her. If a check fails we use the
// template sentence built from schemes.json instead.

const toAscii = (s) => String(s).replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966));

/** All numbers in a text, ignoring thousands separators. */
export function numbersIn(text) {
  return (toAscii(text).replace(/(\d),(?=\d)/g, '$1').match(/\d+/g) ?? []).map(Number);
}

// Promises Haq must never make, and amounts spelled in words that the number
// check cannot verify.
const PROMISES = [
  /\b(will|shall) (definitely |surely )?(get|receive)\b/i,
  /\b(guaranteed?|definitely|for sure)\b/i,
  /(ज़रूर|जरूर|पक्का|निश्चित)[^।.]{0,30}(मिलेगा|मिलेगी|मिलेंगे|मिल जाएगा|मिल जाएगी)/,
  /(आपको)[^।.]{0,60}(मिलेगा|मिलेगी|मिलेंगे|मिल जाएगा|मिल जाएगी)/,
  /(गारंटी)/,
];
const SPELLED_MONEY = /(हज़ार|हजार|लाख|करोड़|करोड़|\bthousand\b|\blakh\b|\bcrore\b)/i;

const sentenceCount = (text) => String(text).split(/[।.?!]+(?:\s|$)/).filter((s) => s.trim()).length;

/**
 * True if the model's text only repeats facts we gave it: no new numbers, no
 * spelled-out amounts, no promises, and short.
 */
export function isSafeReply(text, source, maxSentences = 2) {
  if (typeof text !== 'string' || !text.trim() || text.length > 450) return false;
  if (PROMISES.some((p) => p.test(text))) return false;
  const facts = JSON.stringify(source);
  const allowed = new Set(numbersIn(facts));
  if (numbersIn(text).some((n) => !allowed.has(n))) return false;
  if (SPELLED_MONEY.test(text) && !SPELLED_MONEY.test(facts)) return false;
  return sentenceCount(text) <= maxSentences;
}

export const isSafeSchemeText = (text, scheme) => isSafeReply(text, scheme, 2);

/** Hide anything that looks like a 12-digit Aadhaar number. */
export function maskAadhaar(text) {
  return toAscii(text).replace(/(?<!\d)\d{4}[\s-]?\d{4}[\s-]?\d{4}(?!\d)/g, 'XXXX XXXX XXXX');
}
