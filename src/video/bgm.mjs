// 배경음 (12/11, 가격 맞히기·점심 투표 영상): 저작권 걱정 없게 코드로 직접 합성한 마림바풍 퀴즈 브금.
// 다장조 펜타토닉 4마디 반복 + 낮은 베이스 + 살짝 째깍 소리. 16bit mono WAV 를 돌려준다
import { wav } from './tts.mjs';

const RATE = 44100;
const BPM = 128;
const midi = (n) => 440 * 2 ** ((n - 69) / 12);
// 8분음표 단위 멜로디 (null = 쉼). C5=72
const MELODY = [
  72, 76, 79, 76, 81, 79, 76, null,
  74, 77, 81, 77, 79, null, 76, 74,
  72, 76, 79, 84, 81, 79, 76, 79,
  77, 74, 76, 72, 74, null, 72, null,
];
const BASS = [48, 48, 53, 53, 55, 55, 48, 43]; // 2박마다

function pluck(out, start, freq, len, amp) {
  const s0 = Math.floor(start * RATE), n = Math.floor(len * RATE);
  for (let i = 0; i < n && s0 + i < out.length; i++) {
    const t = i / RATE;
    const env = Math.exp(-t * 9) * Math.min(1, t * 400);
    out[s0 + i] += amp * env * (Math.sin(2 * Math.PI * freq * t) + 0.35 * Math.sin(2 * Math.PI * freq * 4 * t) * Math.exp(-t * 30));
  }
}
function tick(out, start, amp) {
  const s0 = Math.floor(start * RATE), n = Math.floor(0.03 * RATE);
  let seed = s0 + 7;
  for (let i = 0; i < n && s0 + i < out.length; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    out[s0 + i] += amp * ((seed / 0x7fffffff) * 2 - 1) * Math.exp(-(i / RATE) * 160);
  }
}

export function bgm(seconds) {
  const out = new Float32Array(Math.ceil(seconds * RATE));
  const eighth = 60 / BPM / 2;
  const loop = MELODY.length * eighth;
  for (let base = 0; base < seconds; base += loop) {
    MELODY.forEach((m, i) => { if (m) pluck(out, base + i * eighth, midi(m), 0.6, 0.32); });
    BASS.forEach((m, i) => pluck(out, base + i * eighth * 4, midi(m), 1.2, 0.38));
    for (let i = 0; i < MELODY.length; i += 2) tick(out, base + (i + 1) * eighth, 0.08);
  }
  const fade = Math.floor(0.8 * RATE); // 끝 0.8초 페이드아웃
  const pcm = Buffer.alloc(out.length * 2);
  for (let i = 0; i < out.length; i++) {
    const f = Math.min(1, (out.length - i) / fade);
    pcm.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(out[i] * f * 0.7 * 32767))), i * 2);
  }
  return wav(pcm, RATE);
}

// 카운트다운 째깍 소리 (12/11): times(초)마다 짧은 나무 블록 소리. seconds 길이의 WAV
export function ticks(seconds, times) {
  const out = new Float32Array(Math.ceil(seconds * RATE));
  for (const at of times) {
    const s0 = Math.floor(at * RATE), n = Math.floor(0.09 * RATE);
    for (let i = 0; i < n && s0 + i < out.length; i++) {
      const t = i / RATE;
      out[s0 + i] += 0.8 * Math.exp(-t * 55) * (Math.sin(2 * Math.PI * 1800 * t) + 0.5 * Math.sin(2 * Math.PI * 2700 * t)) * Math.min(1, t * 2000);
    }
  }
  const pcm = Buffer.alloc(out.length * 2);
  for (let i = 0; i < out.length; i++) pcm.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(out[i] * 0.6 * 32767))), i * 2);
  return wav(pcm, RATE);
}
