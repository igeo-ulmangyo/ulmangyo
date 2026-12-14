// AI 음성. 둘 다 WAV(16bit PCM) 를 돌려준다. 키가 없으면 null → 자막만 있는 무음 영상
// 1순위: Gemini TTS (FREE_GEMINI_API_KEY, 결제 없는 프로젝트의 무료 등급) — 말투 지시로 부산 사투리 억양을 낸다
//   https://ai.google.dev/gemini-api/docs/speech-generation
// 2순위: Google Cloud Text-to-Speech (GOOGLE_TTS_API_KEY) — Gemini 실패(한도 초과 등) 시 대체. 억양은 표준어
//   https://cloud.google.com/text-to-speech/docs/reference/rest/v1/text/synthesize
export const STYLE =
  '부산 사투리 쓰는 귀여운 아기 호랑이 캐릭터처럼 읽어라. 목소리는 밝고 앳되고 통통 튀게. ' +
  '성격이 급해서 말이 빠르고 툭툭 내뱉는다. 말끝을 길게 끌지 마라. ' +
  '진한 경상도 사투리 억양 그대로, 높낮이를 크게 살려서, 표준어처럼 읽지 마라.';
// 목소리: 12/6 캐릭터 호멍이(아기 호랑이)에 맞춰 Laomedeia 로 (전: Gacrux 자갈치 아지매). Autonoe 는 말끝을 끌어서 탈락
const GEMINI_MODEL = 'gemini-2.5-flash-preview-tts';
const RATE = 24000; // Gemini 출력: 24kHz mono s16le

export function enabled(env) {
  return Boolean(env.FREE_GEMINI_API_KEY || env.GOOGLE_TTS_API_KEY);
}

export async function synthesize(text, env) {
  return (await synthesizeAll([text], env))[0];
}

// 한 영상의 모든 문장을 같은 목소리로. Gemini 가 실패하면 전부 Cloud TTS 로 다시 (목소리 섞임 방지)
// 무료 등급은 하루 10회(17시 KST 초기화)이고 점심·저녁 영상이 나눠 쓴다 → 영상 하나에 GEMINI_BUDGET 회까지만.
// 1) 대사 전체를 한 번에 요청해 쉼 구간에서 자르고(1회), 2) 안 맞으면 CHUNK 문장씩 묶어서(묶음마다 1회),
// 3) 묶음도 안 맞으면 그 묶음만 문장별로, 4) 횟수가 모자라면 영상 전체를 Cloud TTS 로.
// (12/14: 장면 8개짜리 영상이 1회 + 문장별 8회로 하루 한도를 다 써서 Cloud 목소리로 나감)
// 문장별 요청은 짧은 문장('11번가, 칠천오백칠십 원.')에서 음성 없는 응답(finishReason OTHER)이 나기도 함 (2026-12-05)
const say = (text, env) => `${env.TTS_STYLE || STYLE}\n\n${text}`;
const sayAll = (texts, env) =>
  `${env.TTS_STYLE || STYLE} 줄이 바뀔 때마다 한 박자(1초) 쉬고 다음 줄을 읽어라. 줄 번호나 다른 말은 붙이지 마라.\n\n${texts.join('\n')}`;
export const GEMINI_BUDGET = 4;
const CHUNK = 3;

// 묶음 계획: 전체 1회 → CHUNK 씩 → 문장별. 남은 횟수로 끝낼 수 없으면 Error('budget')
export async function geminiVoices(texts, env, call = (p) => gemini(p, env)) {
  let left = Number(env.TTS_GEMINI_BUDGET || GEMINI_BUDGET);
  const fail = () => { throw new Error(`gemini tts: 영상당 호출 한도(${env.TTS_GEMINI_BUDGET || GEMINI_BUDGET}회) 안에 못 끝냄`); };
  const use = () => { if (left < 1) fail(); left -= 1; };
  const group = async (list, why) => {
    use();
    const parts = splitPcm(await call(sayAll(list, env)), list.length);
    if (parts && splitFits(parts, list)) return parts.map((p) => wav(p, RATE));
    console.warn(`gemini tts: ${why} ${list.length}문장을 한 번에 읽은 음성이 ${parts ? '대사와 안 맞게 잘림' : '안 나뉨'}`);
    return null;
  };
  const single = async (t) => { use(); return wav(await call(say(t, env)), RATE); };
  if (texts.length === 1) return [await single(texts[0])];
  const whole = await group(texts, '전체');
  if (whole) return whole;
  const chunks = [];
  const size = Math.max(CHUNK, Math.ceil(texts.length / Math.max(1, left))); // 장면이 많으면 묶음을 키워 남은 횟수에 맞춤
  for (let i = 0; i < texts.length; i += size) chunks.push(texts.slice(i, i + size));
  const out = [];
  for (let k = 0; k < chunks.length; k++) {
    // 남은 묶음을 하나씩이라도 끝낼 수 있어야 시작 (중간에 Cloud 로 바뀌면 호출만 버림)
    if (left < chunks.length - k) fail();
    const c = chunks[k];
    const got = c.length > 1 ? await group(c, '묶음') : null;
    if (got) { out.push(...got); continue; }
    if (left - (chunks.length - k - 1) < c.length) fail(); // 문장별로 할 횟수가 없음
    for (const t of c) out.push(await single(t));
  }
  return out;
}

export async function synthesizeAll(texts, env) {
  if (env.FREE_GEMINI_API_KEY && texts.length) {
    try {
      return await geminiVoices(texts, env);
    } catch (e) {
      if (!env.GOOGLE_TTS_API_KEY) throw e;
      console.warn(`gemini tts 실패 → 이 영상은 cloud tts 로: ${e.message.split('\n')[0]}`);
    }
  }
  const out = [];
  for (const t of texts) out.push(await cloud(t, env));
  return out;
}

// 자른 조각이 장면 대사와 맞는지: 글자당 초가 조각마다 비슷해야 한다 (12/11, 영상·음성 어긋남 신고).
// 문장 중간의 긴 쉼에서 잘리면 한 조각은 너무 길고 다른 조각은 너무 짧아진다 → 중간값의 0.55~1.8배 밖이면 실패
const spoken = (t) => Math.max(1, [...String(t).replace(/[\s,.!?~'"·…-]/g, '')].length);
export function splitFits(parts, texts, { lo = 0.55, hi = 1.8 } = {}) {
  const r = parts.map((p, i) => p.length / 2 / RATE / spoken(texts[i]));
  const mid = [...r].sort((a, b) => a - b)[Math.floor(r.length / 2)];
  return r.every((x) => x >= mid * lo && x <= mid * hi);
}

// 날 PCM(16bit mono)을 가장 긴 쉼 구간 n-1 곳에서 잘라 n 조각으로. 조각이 너무 짧거나 쉼이 모자라면 null
export function splitPcm(pcm, n, { rate = RATE, win = 0.02, quiet = 600, minGap = 0.35, minPart = 0.4, pad = 0.12 } = {}) {
  const step = Math.round(rate * win);
  const frames = Math.floor(pcm.length / 2 / step);
  const loud = [];
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let k = 0; k < step; k++) { const v = pcm.readInt16LE((i * step + k) * 2); sum += v * v; }
    loud.push(Math.sqrt(sum / step) > quiet);
  }
  const first = loud.indexOf(true), last = loud.lastIndexOf(true);
  if (first < 0) return null;
  const gaps = []; // 말 사이 쉼 [시작, 끝) (앞뒤 무음 제외)
  for (let i = first; i <= last; i++) {
    if (loud[i]) continue;
    let j = i; while (j <= last && !loud[j]) j++;
    if ((j - i) * win >= minGap) gaps.push([i, j]);
    i = j;
  }
  if (gaps.length < n - 1) return null;
  const cuts = gaps.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0])).slice(0, n - 1).sort((a, b) => a[0] - b[0]);
  const padF = Math.round(pad / win);
  const bounds = [[first, ...cuts.map((g) => g[1])], [...cuts.map((g) => g[0]), last + 1]];
  const parts = bounds[0].map((s, k) => [Math.max(0, s - padF), Math.min(frames, bounds[1][k] + padF)]);
  if (parts.some(([s, e]) => (e - s) * win < minPart)) return null;
  return parts.map(([s, e]) => pcm.subarray(s * step * 2, e * step * 2));
}

async function gemini(prompt, env, { tries = 3, wait = 25000 } = {}) {
  for (let a = 1; ; a++) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.FREE_GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: env.TTS_GEMINI_VOICE || 'Laomedeia' } } },
        },
      }),
    });
    const json = await res.json().catch(() => ({}));
    const data = json.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (res.ok && data) return Buffer.from(data, 'base64'); // 날 PCM
    // 200 인데 음성이 빈 응답이 가끔 온다 (finishReason OTHER 등, 2026-12-05 실호출) → 바로 다시
    if (res.ok && a < tries) continue;
    if (res.ok) throw new Error(`gemini tts: 음성 없는 응답 (finishReason ${json.candidates?.[0]?.finishReason || '?'})`);
    // 무료 등급은 분당 호출 수가 적다 → 429 면 잠깐 쉬고 다시
    // (하루 한도 초과는 기다려도 안 풀리니 바로 포기)
    if (res.status === 429 && a < tries && !/per day/i.test(json.error?.message || '')) { await new Promise((r) => setTimeout(r, wait)); continue; }
    throw new Error(`gemini tts: ${json.error?.message || res.status}`);
  }
}

async function cloud(text, env) {
  const res = await fetch(`https://texttospeech.googleapis.com/v1/text:synthesize?key=${env.GOOGLE_TTS_API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      input: { text },
      voice: { languageCode: 'ko-KR', name: env.TTS_VOICE || 'ko-KR-Chirp3-HD-Zephyr' },
      audioConfig: { audioEncoding: 'LINEAR16', sampleRateHertz: RATE, speakingRate: Number(env.TTS_RATE || 1.15) },
    }),
  });
  const json = await res.json();
  if (!res.ok || !json.audioContent) throw new Error(`tts: ${json.error?.message || res.status}`);
  return Buffer.from(json.audioContent, 'base64'); // LINEAR16 은 WAV 헤더 포함
}

// 날 PCM(16bit mono) → WAV
export function wav(pcm, rate) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
