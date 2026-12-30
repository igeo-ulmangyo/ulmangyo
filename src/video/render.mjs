// 장면 목록 → 1080x1920 세로 mp4 (ffmpeg). 장면마다 조각 영상을 만들고 이어 붙인다.
// 경로 이스케이프 문제를 피하려고 ffmpeg 를 작업 폴더에서 돌리고 파일은 상대 경로로 쓴다.
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, copyFileSync, existsSync, rmSync } from 'node:fs';
import { join, basename, resolve } from 'node:path';
import * as tts from './tts.mjs';
import { bgm, effects } from './bgm.mjs';

const W = 1080, H = 1920;
const FONTS = [
  'C:/Windows/Fonts/malgunbd.ttf',
  '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc',
  '/usr/share/fonts/truetype/nanum/NanumGothicBold.ttf',
  '/System/Library/Fonts/AppleSDGothicNeo.ttc',
];
// 밝은 주황 테마 (12/6, 링크 페이지·호멍이와 맞춤 — 이전 남색은 칙칙하다는 의견). hot: 첫 장면 훅 숫자
const COLORS = { bg: '0xffedd5', main: '0x1c1917', sub: '0xc2410c', dim: '0x78716c', banner: '0xffffff', hot: '0xdc2626' };

const ffmpegBin = (env) => env.FFMPEG_PATH || 'ffmpeg';

// 캐릭터(호멍이): MASCOT_DIR 에 표정 그림이 있을 때만 오른쪽 아래에 통통 튀며 나온다.
// 그림은 지인 소유라 git 에 없음(assets/homeong, .gitignore) → Actions 에선 자동으로 빠짐
// 12/14: 표정마다 후보 여러 장(원본 43장을 직접 보고 고름) → 영상마다 시드(출력 폴더 이름 = 날짜·형식)로 다르게,
// 같은 영상 안에서 같은 표정이 또 나오면 다음 후보로 돌아간다. 글자가 든 그림(가자·잠깐만·으샤 등)은 뜻이 맞는 표정에만
export const MOODS = {
  wow: ['깜짝_느낌표', '감동_별눈', '신남_양손번쩍'],
  quiz: ['갸웃_물음표', '빼꼼_벽뒤', '빼꼼_아래에서'],
  think: ['음_고민', '갸웃_물음표'],
  stop: ['잠깐만', '깜짝_느낌표'],
  strict: ['화남_팔짱', '짜증_엎드림'],
  warn: ['부탁_두손모음', '깜짝_느낌표', '잠깐만'], // 리콜 품목 — 걱정·경고
  cool: ['선글라스_엄지척', '으샤_불꽃', '나는호랑이다'],
  idea: ['전구_아이디어', '가자'],
  yay: ['축하_고깔', '응원_폼폼', '감동_별눈'],
  happy: ['신남_양손번쩍', '뒹굴_신남', '아이콘_78', '설렘_두손'],
  love: ['반함_하트눈', '하트_안고윙크', '애교_꼬리흔들기', '애교_엎드려하트'],
  box: ['택배왔다멍'],
  bye: ['인사_손흔들기', '뒷모습_하트', '후다닥_달리기', '뒷모습_걸어가기'],
};
const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0; return h; };
// 영상 하나 동안 쓰는 고르개: pick(mood) → 그림 이름. 같은 시드면 늘 같은 결과
export function moodPicker(seed) {
  const seen = {};
  return (mood) => {
    const list = MOODS[mood];
    if (!list) return null;
    const k = (seen[mood] = (seen[mood] ?? -1) + 1);
    return list[(hash(`${seed}/${mood}`) + k) % list.length];
  };
}
const MASCOT = 300; // 상품 사진이 있는 장면: 오른쪽 아래 구석
function mascotFile(env, name) {
  if (!env.MASCOT_DIR || !name) return null;
  const f = join(env.MASCOT_DIR, `${name}.png`);
  return existsSync(f) ? f : null;
}

function ff(env, args, cwd) {
  const r = spawnSync(ffmpegBin(env), ['-y', '-hide_banner', '-loglevel', 'error', ...args], { cwd, encoding: 'utf8' });
  if (r.error) throw new Error(`ffmpeg 실행 실패 (${r.error.message}). FFMPEG_PATH 확인`);
  if (r.status || r.signal) throw new Error(`ffmpeg: ${r.signal ? '시그널 ' + r.signal + ' 로 끊김 ' : ''}${(r.stderr || '').slice(-800)} [명령: ${args.filter((a, k) => a.length > 40 || /^-i$/.test(args[k - 1] || '')).join(' ').slice(0, 1500)}]`);
}

// 통합 음량(LUFS). 못 재면 null
function lufs(env, file, cwd) {
  const r = spawnSync(ffmpegBin(env), ['-hide_banner', '-i', file, '-af', 'ebur128', '-f', 'null', '-'], { cwd, encoding: 'utf8' });
  const m = /I:\s+(-?[\d.]+) LUFS\s+Threshold/.exec(r.stderr || '');
  return m ? Number(m[1]) : null;
}
// 목표 음량까지 올리거나 내릴 dB (±12 안, 무음·측정 실패는 0). 넘치는 꼭대기는 리미터가 -1.5dB 에서 누름
export function loudGain(measured, target = -14) {
  if (measured == null || !Number.isFinite(measured) || measured < -60) return 0;
  return Math.max(-12, Math.min(12, target - measured));
}

// 오디오 길이(초): ffprobe 없이 ffmpeg 출력의 Duration 을 읽는다
function duration(env, file, cwd) {
  const r = spawnSync(ffmpegBin(env), ['-hide_banner', '-i', file], { cwd, encoding: 'utf8' });
  const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(r.stderr || '');
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0;
}

// 폰트에 없는 이모지는 지운다 (네모 깨짐 방지). 체크 표시는 가운뎃점으로
export const clean = (s) => s.replace(/✔/g, '·').replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '').trim();

function findFont(env) {
  const f = [env.FONT_PATH, ...FONTS].find((p) => p && existsSync(p));
  if (!f) throw new Error('한글 폰트가 없습니다. FONT_PATH 를 지정하세요 (Ubuntu: fonts-noto-cjk)');
  return f;
}

async function download(url, file) {
  if (!/^https?:/.test(url)) { // 로컬 파일 (테스트용)
    if (!existsSync(url)) return false;
    copyFileSync(url, file);
    return true;
  }
  try {
    const res = await fetch(url);
    // 12/16: 소비자24 리콜 사진은 4할쯤이 200 + 오류 HTML 페이지 → 사진이 아니면 사진 없이
    if (!res.ok || !/^image\//i.test(res.headers.get('content-type') || 'image/')) return false;
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    return true;
  } catch { return false; }
}

// 아래 글줄이 많으면(장바구니 5개+합계) 사진을 줄여 하단 기준 시각 문구와 겹치지 않게
const IMG_Y = 560;
const imgSize = (scene) => ((scene.sub || []).length > 3 ? 620 : 860);

const sizes = (scene) => {
  const main = scene.lines.map(clean).filter(Boolean);
  const sub = (scene.sub || []).map(clean).filter(Boolean);
  return { main, sub, mainSize: scene.big ? 150 : main.length > 3 ? 78 : 100, subSize: sub.length > 4 ? 46 : 56 };
};
const textBlockH = (nMain, nSub, mainSize, subSize) => nMain * (mainSize + 22) + (nSub ? 60 : 0) + nSub * (subSize + 18);

// 사진 없는 장면의 캐릭터 자리: 가운데 글 덩어리 아래, 하단 기준 시각(H-150) 위로 들어가게 크기를 줄인다
function mascotSpot(scene) {
  const { main, sub, mainSize, subSize } = sizes(scene);
  const top = Math.round((H + textBlockH(main.length, sub.length, mainSize, subSize)) / 2) + 50;
  return { top, size: Math.max(240, Math.min(480, H - 190 - top)) };
}

// 상품 사진 움직이기 (Ken Burns, 12/9 연출 — 1차 8% 는 '별로 안 바뀐다'는 의견이라 키움): 정사각형 칸에 맞춘 뒤
// 장면 동안 1.0↔1.18배 확대/축소 + 좌우 120px 이동. 장면마다 방향을 바꿈(확대·축소 × 왼쪽·오른쪽). 칸 가운데 기준
const KB_ZOOM = 0.18, KB_PAN = 120;
export function kenBurns(size, i, dur, bg) {
  const p = `(t/${dur})`;
  const z = i % 2 ? `(${1 + KB_ZOOM}-${KB_ZOOM}*${p})` : `(1+${KB_ZOOM}*${p})`;
  const dx = (i % 4 < 2 ? 1 : -1) * KB_PAN;
  const base = Math.round(size / (1 + KB_ZOOM)); // 가장 커졌을 때 원래 칸(size)에 맞게 → 아래 글과 안 겹침
  return `[1:v]scale=${base}:${base}:force_original_aspect_ratio=decrease,format=rgba,pad=${base}:${base}:(ow-iw)/2:(oh-ih)/2:color=0x00000000,` +
    `scale=w='trunc(${base}*${z}/2)*2':h=-2:eval=frame[im];` +
    `[${bg}][im]overlay=x='(W-w)/2+${dx}*(${p}-0.5)':y='${IMG_Y}+(${size}-h)/2':eval=frame[bg]`;
}

// 글 등장 (12/9 연출): pop = 큰 숫자가 40%→112%(0.25초)→100%(0.4초) 로 튀어나옴, 그 밖의 줄은 0.12초 간격으로
// 차례로 아래에서 50px 올라오며 0.25초 페이드. 광고 표시·하단 기준 시각은 처음부터 고정
const POP = (sz) => `${sz}*if(lt(t,0.25),0.4+2.88*t,max(1,1.12-0.8*(t-0.25)))`;
const rise = (d) => `max(0,1-max(0,t-${d})/0.25)`; // 1→0

// 한 장면의 drawtext 필터들
function textFilters(scene, i, { hasImage, banner, footer, dir, countFrom = 0 }) {
  const fs = [];
  let n = 0;
  let order = 0; // 등장 순서
  const draw = (text, size, color, y, box = false, anim = null, enable = '') => {
    const tf = `t${i}_${n++}.txt`;
    writeFileSync(join(dir, tf), clean(text));
    let fsz = size, yy = y, alpha = '';
    if (anim === 'pop') {
      fsz = `'${POP(size)}'`;
      yy = `'${y}+(${size}-${POP(size)})/2'`;
      alpha = `:alpha='min(1,t/0.15)'`;
    } else if (anim === 'rise') {
      const d = (order++ * 0.12).toFixed(2);
      yy = `'${y}+50*${rise(d)}'`;
      alpha = `:alpha='if(lt(t,${d}),0,min(1,(t-${d})/0.25))'`;
    }
    fs.push(`drawtext=fontfile=font:expansion=none:textfile=${tf}:fontsize=${fsz}:fontcolor=${color}:x=(w-text_w)/2:y=${yy}` +
      alpha + (box ? ':box=1:boxcolor=black@0.55:boxborderw=18' : '') + enable);
  };
  const mainAnim = scene.big ? 'pop' : 'rise';
  if (banner) draw(banner, 38, COLORS.banner, 110, true);
  const main = scene.lines.map(clean).filter(Boolean);
  const sub = (scene.sub || []).map(clean).filter(Boolean);
  const mainSize = scene.big ? 150 : main.length > 3 ? 78 : 100; // big: 첫 장면 훅(가격 차이)
  const subSize = sub.length > 4 ? 46 : 56;
  if (hasImage) {
    main.forEach((l, k) => draw(l, mainSize, scene.big ? COLORS.hot : COLORS.main, 250 + k * (mainSize + 22), false, mainAnim));
    const top = IMG_Y + imgSize(scene) + 70;
    sub.forEach((l, k) => draw(l, subSize, COLORS.sub, top + k * (subSize + 18), false, 'rise'));
  } else {
    const blockH = textBlockH(main.length, sub.length, mainSize, subSize);
    let y = Math.round((H - blockH) / 2);
    main.forEach((l) => { draw(l, mainSize, scene.big ? COLORS.hot : COLORS.main, y, false, mainAnim); y += mainSize + 22; });
    y += sub.length ? 60 : 0;
    sub.forEach((l) => { draw(l, subSize, COLORS.sub, y, false, 'rise'); y += subSize + 18; });
  }
  if (footer) draw(footer, 34, COLORS.dim, H - 150);
  // 카운트다운 (12/11, 가격 맞히기): 말이 끝난 뒤 3 → 2 → 1 을 1초씩 화면 위쪽에 크게
  for (let k = 0; k < (scene.countdown || 0); k++) {
    const a = (countFrom + k).toFixed(2), b = (countFrom + k + 1).toFixed(2);
    draw(String(scene.countdown - k), 220, COLORS.hot, 230, false, null, `:enable='between(t,${a},${b})'`);
  }
  return fs;
}

// 진행 막대 (12/14, 끝까지 보게): 맨 위 얇은 막대가 영상 전체 길이에 맞춰 왼쪽→오른쪽으로 찬다.
// 장면마다 따로 렌더하므로 장면 시작 시각(off)·전체 길이(total)로 이어지게 계산
const BAR_H = 12, JUMP = 60;
export function progressBar(src, off, total, dur) {
  return `color=c=${COLORS.hot}:s=${W}x${BAR_H}:r=30:d=${dur}[pb];[${src}]drawbox=x=0:y=0:w=${W}:h=${BAR_H}:color=white@0.6:t=fill[tr];` +
    `[tr][pb]overlay=x='-W+W*(${off}+t)/${total}':y=0:eval=frame[v]`;
}
// 장면 효과음: 카운트다운 째깍(말 끝난 뒤 1초마다), 공개 장면(reveal) 쾅, 그 밖에 가격 글자(…원)가 뜨면 띵, 호멍이 그림이 바뀌면 뿅
export function sceneEffects(scene, { talk = 0, mascotChanged = false } = {}) {
  if (scene.sfx === false) return [];
  const ev = [];
  if (mascotChanged) ev.push({ t: 0.02, kind: 'pop' });
  if (scene.reveal) ev.push({ t: 0.05, kind: 'boom' });
  else if (/\d원/.test([...scene.lines, ...(scene.sub || [])].join(' '))) ev.push({ t: 0.15, kind: 'ding' });
  for (let k = 0; k < (scene.countdown || 0); k++) ev.push({ t: talk + k, kind: 'tick' });
  return ev;
}

// script: buildScript() 결과. 반환: 만들어진 mp4 경로 (script.variants 가 있으면 같은 폴더에 short-<판>.mp4 도)
export const variantFile = (file, name) => file.replace(/short\.mp4$/, `short-${name}.mp4`);
export async function render(script, outDir, env, { footer } = {}) {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  copyFileSync(findFont(env), join(outDir, 'font'));
  const banner = script.linked ? '광고 · 제휴 링크로 수수료를 받습니다' : null;

  // 내레이션은 영상 전체를 한 번에 (한 영상 안에서 목소리가 섞이지 않게)
  // 플랫폼별 판(variants: 마지막 장면만 다름)의 장면도 같은 목소리로 한 번에 만든다
  const variantNames = Object.keys(script.variants || {});
  const allScenes = [...script.scenes, ...variantNames.map((v) => script.variants[v].scene)];
  const spokenScenes = tts.enabled(env) ? allScenes.filter((s) => s.say) : [];
  const voices = new Map();
  (await tts.synthesizeAll(spokenScenes.map((s) => s.say), env)).forEach((buf, k) => voices.set(spokenScenes[k], buf));

  const pick = moodPicker(script.seed ?? basename(resolve(outDir)));
  // 1단계: 장면마다 목소리·사진·호멍이·길이를 먼저 정한다 (진행 막대가 영상 전체 길이를 알아야 해서)
  const prep = [];
  let prevMascot = null;
  for (const [i, scene] of allScenes.entries()) {
    let audio = null;
    if (voices.has(scene)) {
      audio = `a${i}.wav`;
      writeFileSync(join(outDir, audio), voices.get(scene));
    }
    const img = scene.image && (await download(scene.image, join(outDir, `img${i}`))) ? `img${i}` : null;
    const mName = pick(scene.mood);
    const mFile = mascotFile(env, mName);
    const mascot = mFile ? `m${i}.png` : null;
    if (mFile) copyFileSync(mFile, join(outDir, mascot));
    const spoken = audio ? duration(env, audio, outDir) + 0.4 : 0;
    const talk = Math.max(spoken, audio ? 0 : [...(scene.say || '')].length / 7);
    const dur = Number(Math.max(scene.min || 2.5, talk + (scene.countdown || 0)).toFixed(2));
    const fxs = sceneEffects(scene, { talk, mascotChanged: Boolean(mascot) && mName !== prevMascot });
    if (i < script.scenes.length) prevMascot = mascot ? mName : prevMascot;
    prep.push({ scene, audio, img, mascot, talk, dur, fxs });
  }
  // 진행 막대용: 장면 시작 시각과 영상 전체 길이. 판별 마지막 장면은 본편 outro 자리에 들어간다
  const n = script.scenes.length;
  const offsets = [], totals = [];
  let acc = 0;
  prep.forEach((p, i) => {
    if (i < n) { offsets.push(acc); acc += p.dur; } else offsets.push(offsets[n - 1]);
  });
  prep.forEach((p, i) => totals.push(i < n ? acc : offsets[n - 1] + p.dur));

  const segs = [];
  for (const [i, { scene, audio, img, mascot, talk, dur, fxs }] of prep.entries()) {
    const inputs = ['-f', 'lavfi', '-i', `color=c=${COLORS.bg}:s=${W}x${H}:r=30:d=${dur}`];
    if (img) inputs.push('-i', img);
    if (mascot) inputs.push('-i', mascot);
    inputs.push(...(audio ? ['-i', audio] : ['-f', 'lavfi', '-t', String(dur), '-i', 'anullsrc=r=44100:cl=stereo']));
    const audioIdx = 1 + (img ? 1 : 0) + (mascot ? 1 : 0);
    // 효과음(째깍·띵·쾅·뿅)은 장면마다 목소리에 섞는다
    if (fxs.length) {
      writeFileSync(join(outDir, `fx${i}.wav`), effects(dur, fxs));
      inputs.push('-i', `fx${i}.wav`);
    }

    const texts = textFilters(scene, i, { hasImage: Boolean(img), banner, footer, dir: outDir, countFrom: talk }).join(',');
    const parts = [];
    let bg = '0:v';
    if (img) {
      parts.push(kenBurns(imgSize(scene), i, dur, bg));
      bg = 'bg';
    }
    if (mascot) { // 장면 시작에 한 번 폴짝(0.45초) + 위아래로 살짝 통통. 사진 있으면 오른쪽 아래 구석, 없으면 글 아래 가운데 크게
      const bounce = `+14*sin(2*PI*t*1.4)-${JUMP}*sin(PI*min(1,t/0.45))`;
      const spot = img ? null : mascotSpot(scene);
      const pos = img ? `x=W-w-20:y='H-h-200${bounce}'` : `x=(W-w)/2:y='${spot.top}${bounce}'`;
      parts.push(`[${img ? 2 : 1}:v]scale=${img ? MASCOT : spot.size}:-1[ms];[${bg}][ms]overlay=${pos}:eval=frame[mb]`);
      bg = 'mb';
    }
    parts.push(`[${bg}]${texts}[tx]`);
    parts.push(progressBar('tx', offsets[i], totals[i], dur));
    if (fxs.length) parts.push(`[${audioIdx}:a]apad[av];[av][${audioIdx + 1}:a]amix=inputs=2:duration=shortest:normalize=0[a]`);
    const graph = parts.join(';');
    const seg = `s${i}.mp4`;
    ff(env, [...inputs, '-filter_complex', graph, '-map', '[v]', '-map', fxs.length ? '[a]' : `${audioIdx}:a`,
      '-t', String(dur), '-r', '30', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-ar', '44100', '-ac', '2', ...(fxs.length ? [] : ['-af', 'apad']), seg], outDir);
    segs.push(seg);
  }

  // 배경음: 이어 붙인 뒤 영상 전체에 작게 깐다 — 장면마다 넣으면 장면이 바뀔 때 처음부터 다시 나옴.
  // 12/14: 퀴즈·투표에만 깔았더니 비교·단독 영상의 카운트다운·말 끝 빈 시간이 완전 무음 → 모든 영상에 (script.bgm === false 면 끔)
  // 끝으로 음량을 쇼츠 보통 크기(-14 LUFS)에 맞춤 — 12/14 저녁 영상이 -18.5 LUFS 로 다른 쇼츠보다 작게 들림
  const withBgm = script.bgm !== false;
  if (withBgm) writeFileSync(join(outDir, 'bgm.wav'), bgm(segs.reduce((t, f) => t + duration(env, f, outDir), 0) + 2));
  const concat = (parts, name) => {
    writeFileSync(join(outDir, `${name}.txt`), parts.map((f) => `file '${f}'`).join('\n'));
    const raw = `${name}-raw.mp4`;
    ff(env, ['-f', 'concat', '-safe', '0', '-i', `${name}.txt`, '-c', 'copy', raw], outDir);
    const mix = `${name}-mix.wav`;
    ff(env, ['-i', raw, ...(withBgm ? ['-i', 'bgm.wav', '-filter_complex', `[1:a]volume=${env.BGM_VOLUME || 0.22}[b];[0:a][b]amix=inputs=2:duration=first:normalize=0[a]`, '-map', '[a]'] : ['-map', '0:a']),
      '-ar', '44100', '-ac', '2', mix], outDir);
    const gain = loudGain(lufs(env, mix, outDir), Number(env.TARGET_LUFS || -14));
    ff(env, ['-i', raw, '-i', mix, '-filter_complex', `[1:a]volume=${gain.toFixed(1)}dB,alimiter=limit=0.84:level=false[a]`,
      '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '44100', '-ac', '2', '-movflags', '+faststart', `${name}.mp4`], outDir);
    for (const t of [raw, mix]) rmSync(join(outDir, t), { force: true });
  };
  concat(segs.slice(0, n), 'short');
  // 판별 영상: 마지막(outro) 장면을 바꿔 끼운다 → short-<이름>.mp4
  variantNames.forEach((v, k) => concat([...segs.slice(0, n - 1), segs[n + k]], `short-${v}`));
  return join(outDir, 'short.mp4');
}
