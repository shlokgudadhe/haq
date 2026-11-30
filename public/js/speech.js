// Haq's voice. Normally made on our server (/api/speak), so any phone can hear
// it with nothing installed. The browser's own voice is only a fallback.

import { speakableMoney } from './templates.js';

const synth = () => window.speechSynthesis;
const CACHE_LIMIT = 120;

export class Speaker {
  constructor() {
    this.rate = 0.95;
    this.generation = 0;
    this.server = false; // set to true when the server voice is available
    this.cache = new Map(); // "lang|rate|text" -> Promise<object URL>
    this.audio = new Audio();
    this.audio.preload = 'auto';
    synth()?.getVoices(); // Android loads voices late; asking early starts the load.
  }

  /** Browser voice for a language, if the device has one. */
  voice(language) {
    const wanted = language === 'en' ? 'en' : 'hi';
    const voices = synth()?.getVoices() ?? [];
    const matching = voices.filter((v) => v.lang.toLowerCase().startsWith(wanted));
    return matching.find((v) => v.lang.replace('_', '-') === `${wanted}-IN`) ?? matching[0] ?? null;
  }

  /** Call from a tap, so later playback is allowed on every phone. */
  unlock() {
    this.audio.muted = true;
    this.audio.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
    this.audio.play().catch(() => {}).finally(() => (this.audio.muted = false));
  }

  stop() {
    this.generation++;
    this.audio.pause();
    synth()?.cancel();
  }

  /** Short pieces start playing sooner and avoid browsers cutting off long speech. */
  static pieces(text) {
    return (String(text).match(/[^।.?!]+[।.?!]*/g) ?? [text]).map((p) => p.trim()).filter(Boolean);
  }

  /**
   * Make clips ahead of time (for example a saved checklist), one at a time,
   * so they can be played later without internet.
   */
  async prefetch(texts, language) {
    if (!this.server) return;
    for (const text of texts) {
      for (const piece of Speaker.pieces(text)) await this.clip(piece, language).catch(() => {});
    }
  }

  /** Speak text; resolves when finished or stopped. */
  async speak(text, language = 'hi', pitch = 1) {
    if (!text) return;
    const mine = this.generation;
    const pieces = Speaker.pieces(speakableMoney(text, language));

    if (this.server) {
      // Each piece is made while the one before it plays.
      let previous = Promise.resolve();
      const clips = pieces.map((piece) => (previous = previous.catch(() => {}).then(() => this.clip(piece, language))));
      clips.forEach((c) => c.catch(() => {}));
      for (const [i, clip] of clips.entries()) {
        if (mine !== this.generation) return;
        let url;
        try {
          url = await clip;
        } catch {
          // Server voice failed: say the rest with the device voice, if any.
          return this.speakWithBrowser(pieces.slice(i), language, pitch, mine);
        }
        await this.play(url, pitch, mine);
      }
      return;
    }
    return this.speakWithBrowser(pieces, language, pitch, mine);
  }

  clip(text, language) {
    const key = `${language}|${this.rate}|${text}`;
    if (!this.cache.has(key)) {
      const made = fetch('/api/speak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, lang: language, rate: this.rate }),
        signal: AbortSignal.timeout(30000),
      }).then(async (res) => {
        if (!res.ok) throw new Error(`speak HTTP ${res.status}`);
        return URL.createObjectURL(await res.blob());
      });
      made.catch(() => this.cache.delete(key));
      this.cache.set(key, made);
      if (this.cache.size > CACHE_LIMIT) {
        const [oldKey, oldUrl] = this.cache.entries().next().value;
        this.cache.delete(oldKey);
        oldUrl.then((u) => URL.revokeObjectURL(u)).catch(() => {});
      }
    }
    return this.cache.get(key);
  }

  play(url, pitch, mine) {
    return new Promise((resolve) => {
      const audio = this.audio;
      const finish = () => {
        clearInterval(watch);
        audio.onended = audio.onerror = null;
        resolve();
      };
      // A different pitch is used for "her" lines in the example conversation.
      audio.preservesPitch = pitch === 1;
      audio.src = url;
      audio.playbackRate = pitch === 1 ? 1 : 1.15;
      audio.onended = finish;
      audio.onerror = finish;
      const watch = setInterval(() => {
        if (mine !== this.generation) {
          audio.pause();
          finish();
        }
      }, 100);
      audio.play().catch(finish);
    });
  }

  async speakWithBrowser(pieces, language, pitch, mine) {
    if (!synth()) return;
    for (const piece of pieces) {
      if (mine !== this.generation) return;
      await this.utter(piece, language, pitch, mine);
    }
  }

  utter(text, language, pitch, mine) {
    return new Promise((resolve) => {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = language === 'en' ? 'en-IN' : 'hi-IN';
      const voice = this.voice(language);
      if (voice) utterance.voice = voice;
      utterance.rate = this.rate;
      utterance.pitch = pitch;
      const finish = () => {
        clearInterval(watch);
        clearTimeout(limit);
        resolve();
      };
      // onend is unreliable on some phones, so watch for stop and set a limit.
      const watch = setInterval(() => mine !== this.generation && finish(), 150);
      const limit = setTimeout(finish, 3000 + (text.length * 130) / this.rate);
      utterance.onend = finish;
      utterance.onerror = finish;
      synth().speak(utterance);
    });
  }
}
