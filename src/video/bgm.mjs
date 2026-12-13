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

// 효과음 (12/14, 끝까지 보게): 코드로 합성 — tick 째깍(카운트다운), ding 띵(가격 등장), boom 쾅(가격 차이 공개), pop 뿅(호멍이 표정 바뀜).
// events = [{ t: 초, kind }]. 목소리보다 작게(FX_GAIN). seconds 길이 16bit mono WAV
const FX_GAIN = { tick: 0.6, ding: 0.32, boom: 0.5, pop: 0.3 };
function fx(out, kind, at) {
  const s0 = Math.floor(at * RATE);
  const put = (len, f) => { const n = Math.floor(len * RATE); for (let i = 0; i < n && s0 + i < out.length; i++) if (s0 + i >= 0) out[s0 + i] += FX_GAIN[kind] * f(i / RATE); };
  if (kind === 'tick') put(0.09, (t) => Math.exp(-t * 55) * (Math.sin(2 * Math.PI * 1800 * t) + 0.5 * Math.sin(2 * Math.PI * 2700 * t)) * Math.min(1, t * 2000));
  else if (kind === 'ding') put(0.7, (t) => Math.exp(-t * 6) * Math.min(1, t * 800) * (Math.sin(2 * Math.PI * 1568 * t) + 0.5 * Math.sin(2 * Math.PI * 2093 * t) + 0.25 * Math.sin(2 * Math.PI * 3136 * t)));
  else if (kind === 'boom') { // 낮게 떨어지는 사인 + 짧은 잡음 타격
    let seed = 99;
    put(0.6, (t) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const f = 110 * Math.exp(-t * 5) + 45;
      return Math.exp(-t * 7) * Math.min(1, t * 1500) * Math.sin(2 * Math.PI * f * t) * 1.4 + Math.exp(-t * 40) * ((seed / 0x7fffffff) * 2 - 1) * 0.5;
    });
  } else if (kind === 'pop') put(0.12, (t) => Math.exp(-t * 35) * Math.min(1, t * 3000) * Math.sin(2 * Math.PI * (500 + 4000 * t) * t * 1.6));
}
export function effects(seconds, events) {
  const out = new Float32Array(Math.ceil(seconds * RATE));
  for (const e of events) fx(out, e.kind, e.t);
  const pcm = Buffer.alloc(out.length * 2);
  for (let i = 0; i < out.length; i++) pcm.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(out[i] * 32767))), i * 2);
  return wav(pcm, RATE);
}
