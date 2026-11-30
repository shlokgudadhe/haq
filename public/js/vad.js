// Decides from the microphone level when she has finished speaking and whether
// the surroundings are too noisy. Pure logic, so it can be tested.

export class Vad {
  constructor({ silenceMs = 1500, noSpeechMs = 8000, maxMs = 30000, noisyFloor = 0.045 } = {}) {
    Object.assign(this, { silenceMs, noSpeechMs, maxMs, noisyFloor });
    this.window = []; // recent [time, level] pairs
    this.start = null;
    this.last = null;
    this.voicedMs = 0;
    this.lastVoice = null;
    this.heard = false;
    this.noisy = false;
  }

  /** @param level RMS loudness 0..1  @param time milliseconds */
  push(level, time) {
    this.start ??= time;
    const step = this.last === null ? 0 : time - this.last;
    this.last = time;

    this.window.push([time, level]);
    while (this.window.length && time - this.window[0][0] > 3000) this.window.shift();
    // The quieter moments of the last few seconds show the background noise.
    const sorted = this.window.map((p) => p[1]).sort((a, b) => a - b);
    const floor = sorted[Math.floor(sorted.length * 0.15)];
    // Capped, so speaking from the very first moment is still detected.
    const threshold = Math.min(Math.max(floor * 2.2, 0.015), 0.08);

    const speaking = level > threshold;
    if (speaking) {
      this.voicedMs += step;
      this.lastVoice = time;
      if (this.voicedMs >= 200) this.heard = true;
    }
    this.noisy = time - this.start > 800 && floor > this.noisyFloor;

    let done = null;
    if (time - this.start >= this.maxMs) done = 'max';
    else if (this.heard && time - this.lastVoice >= this.silenceMs) done = 'end';
    else if (!this.heard && time - this.start >= this.noSpeechMs) done = 'no_speech';
    return { speaking, noisy: this.noisy, done };
  }
}
