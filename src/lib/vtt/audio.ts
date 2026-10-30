import type { Cue } from "./types";

let ctx: AudioContext | null = null;

function context(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

export function unlockAudio(): void {
  context();
}

function tone(audio: AudioContext, freq: number, when: number, dur: number, gainValue: number, type: OscillatorType) {
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, when);
  gain.gain.setValueAtTime(gainValue, when);
  gain.gain.exponentialRampToValueAtTime(0.001, when + dur);
  osc.connect(gain);
  gain.connect(audio.destination);
  osc.start(when);
  osc.stop(when + dur + 0.02);
}

function noise(audio: AudioContext, when: number, dur: number, freq: number, gainValue: number) {
  const frames = Math.max(1, Math.floor(audio.sampleRate * dur));
  const buffer = audio.createBuffer(1, frames, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (frames * 0.35));
  const src = audio.createBufferSource();
  src.buffer = buffer;
  const filter = audio.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = freq;
  filter.Q.value = 0.8;
  const gain = audio.createGain();
  gain.gain.value = gainValue;
  src.connect(filter);
  filter.connect(gain);
  gain.connect(audio.destination);
  src.start(when);
}

export function playDice(kind: "roll" | "crit" | "fumble", muted: boolean): void {
  if (muted) return;
  const audio = context();
  if (!audio) return;
  const now = audio.currentTime;
  const dur = kind === "crit" ? 0.28 : 0.16;
  const frames = Math.floor(audio.sampleRate * dur);
  const buffer = audio.createBuffer(1, frames, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frames; i++) {
    const env = Math.exp(-i / (frames * (kind === "fumble" ? 0.45 : 0.22)));
    data[i] = (Math.random() * 2 - 1) * env;
  }
  const src = audio.createBufferSource();
  src.buffer = buffer;
  const filter = audio.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = kind === "fumble" ? 240 : kind === "crit" ? 1600 : 900;
  filter.Q.value = 0.7;
  const gain = audio.createGain();
  gain.gain.value = 0.22;
  src.connect(filter);
  filter.connect(gain);
  gain.connect(audio.destination);
  src.start(now);
  if (kind === "crit") {
    tone(audio, 523, now, 0.22, 0.06, "triangle");
    tone(audio, 784, now + 0.08, 0.28, 0.05, "triangle");
  } else if (kind === "fumble") {
    tone(audio, 196, now, 0.3, 0.05, "sine");
  } else {
    tone(audio, 440, now, 0.08, 0.03, "triangle");
  }
}

export function playCue(cue: Cue, muted: boolean): void {
  if (muted || cue === "none") return;
  const audio = context();
  if (!audio) return;
  const now = audio.currentTime;
  if (cue === "slash") {
    noise(audio, now, 0.12, 1400, 0.18);
    tone(audio, 740, now, 0.07, 0.04, "square");
  } else if (cue === "shot") {
    noise(audio, now, 0.08, 2200, 0.2);
    tone(audio, 180, now, 0.06, 0.05, "sine");
  } else if (cue === "spell") {
    tone(audio, 392, now, 0.18, 0.05, "sine");
    tone(audio, 523, now + 0.08, 0.22, 0.045, "triangle");
    tone(audio, 659, now + 0.16, 0.26, 0.04, "sine");
  } else if (cue === "heal") {
    tone(audio, 523, now, 0.2, 0.04, "sine");
    tone(audio, 659, now + 0.1, 0.28, 0.04, "triangle");
  } else if (cue === "thunder") {
    noise(audio, now, 0.45, 180, 0.28);
    tone(audio, 70, now, 0.4, 0.08, "sine");
  } else if (cue === "door") {
    noise(audio, now, 0.05, 400, 0.16);
    noise(audio, now + 0.08, 0.12, 180, 0.22);
  } else if (cue === "step") {
    noise(audio, now, 0.06, 320, 0.12);
    noise(audio, now + 0.14, 0.06, 260, 0.1);
  } else if (cue === "roar") {
    tone(audio, 140, now, 0.35, 0.07, "sawtooth");
    tone(audio, 90, now + 0.12, 0.4, 0.05, "triangle");
  } else if (cue === "trap") {
    tone(audio, 880, now, 0.04, 0.05, "square");
    noise(audio, now + 0.05, 0.16, 700, 0.16);
  } else if (cue === "coin") {
    tone(audio, 1318, now, 0.08, 0.04, "sine");
    tone(audio, 1568, now + 0.07, 0.12, 0.035, "triangle");
  }
}
