// Microphone capture. Two ways to listen:
//  - record(): MediaRecorder with browser noise suppression and a level meter,
//    for server transcription (Groq Whisper).
//  - recognize(): the browser's own speech recognition, used as the fallback.

import { Vad } from './vad.js';

const MIMES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];

export const canRecord = () => Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
const Recognition = () => window.SpeechRecognition || window.webkitSpeechRecognition;
export const canRecognize = () => Boolean(Recognition());

/**
 * Start recording. Returns { result, stop, cancel }.
 * result resolves to { blob, reason, heard, noisy } and the mic is released.
 * Audio stays in memory only.
 */
export async function record({ onLevel } = {}) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { noiseSuppression: true, echoCancellation: true, autoGainControl: true },
  });
  const Context = window.AudioContext || window.webkitAudioContext;
  const context = new Context();
  await context.resume().catch(() => {});
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  context.createMediaStreamSource(stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);

  const mimeType = MIMES.find((m) => MediaRecorder.isTypeSupported(m));
  const recorder = new MediaRecorder(stream, { ...(mimeType && { mimeType }), audioBitsPerSecond: 32000 });
  const chunks = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);

  const vad = new Vad();
  let reason = 'manual';
  let cancelled = false;
  let timer;

  const result = new Promise((resolve) => {
    recorder.onstop = () => {
      clearInterval(timer);
      stream.getTracks().forEach((track) => track.stop());
      context.close().catch(() => {});
      const blob = new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/webm' });
      resolve({ blob, reason: cancelled ? 'cancelled' : reason, heard: vad.heard, noisy: vad.noisy });
    };
  });

  const stop = () => recorder.state !== 'inactive' && recorder.stop();
  recorder.start();
  timer = setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    let sum = 0;
    for (const s of samples) sum += s * s;
    const level = Math.sqrt(sum / samples.length);
    const state = vad.push(level, performance.now());
    onLevel?.(level, state);
    if (state.done) {
      reason = state.done;
      stop();
    }
  }, 50);

  return { result, stop, cancel: () => { cancelled = true; stop(); } };
}

/**
 * Browser speech recognition. Returns { result, stop, cancel }.
 * result resolves to { text, reason, lowConfidence }.
 * Stops about 1.8 s after her last words, or after 8 s of nothing.
 */
export function recognize(language, { onText, silenceMs = 1800, noSpeechMs = 8000, maxMs = 30000 } = {}) {
  const recognition = new (Recognition())();
  recognition.lang = language === 'en' ? 'en-IN' : 'hi-IN';
  recognition.interimResults = true;
  // Continuous mode waits through hesitant speech; Android repeats words in it.
  recognition.continuous = !/Android/i.test(navigator.userAgent);
  let text = '';
  let confidence = 1;
  let reason = 'end';
  let pause;
  const wait = (ms) => {
    clearTimeout(pause);
    pause = setTimeout(() => recognition.stop(), ms);
  };
  const limit = setTimeout(() => recognition.stop(), maxMs);
  const result = new Promise((resolve) => {
    recognition.onresult = (event) => {
      const all = [...event.results];
      text = all.map((r) => r[0].transcript).join(' ').replace(/\s+/g, ' ').trim();
      // Interim results and some Android builds report no score (0).
      const scores = all.filter((r) => r.isFinal && r[0].confidence).map((r) => r[0].confidence);
      confidence = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 1;
      onText?.(text);
      wait(silenceMs);
    };
    recognition.onerror = (event) => {
      // "aborted" or "no-speech" after we already have words is a normal end.
      if (!(text && ['aborted', 'no-speech'].includes(event.error)) && reason !== 'cancelled') reason = event.error;
    };
    recognition.onend = () => {
      clearTimeout(pause);
      clearTimeout(limit);
      if (!text && reason === 'end') reason = 'no-speech';
      resolve({ text, reason, lowConfidence: confidence < 0.35 });
    };
  });
  recognition.start();
  wait(noSpeechMs);
  return {
    result,
    stop: () => recognition.stop(),
    cancel: () => { reason = 'cancelled'; recognition.abort(); },
  };
}

/** A short soft tone: "now you can speak", for someone who does not read the screen. */
let tones;
export function beep() {
  try {
    const Context = window.AudioContext || window.webkitAudioContext;
    tones ??= new Context();
    tones.resume();
    const oscillator = tones.createOscillator();
    const gain = tones.createGain();
    oscillator.frequency.value = 880;
    gain.gain.setValueAtTime(0.12, tones.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, tones.currentTime + 0.18);
    oscillator.connect(gain).connect(tones.destination);
    oscillator.start();
    oscillator.stop(tones.currentTime + 0.2);
  } catch {
    // No sound support: the pulsing microphone still shows it is listening.
  }
}
