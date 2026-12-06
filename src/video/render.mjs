// 장면 목록 → 1080x1920 세로 mp4 (ffmpeg). 장면마다 조각 영상을 만들고 이어 붙인다.
// 경로 이스케이프 문제를 피하려고 ffmpeg 를 작업 폴더에서 돌리고 파일은 상대 경로로 쓴다.
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, copyFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import * as tts from './tts.mjs';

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
const MOODS = {
  idea: '전구_아이디어', stop: '잠깐만', wow: '깜짝_느낌표', cool: '선글라스_엄지척', strict: '화남_팔짱',
  quiz: '갸웃_물음표', think: '음_고민', yay: '감동_별눈', love: '반함_하트눈', box: '택배왔다멍',
  happy: '신남_양손번쩍', bye: '인사_손흔들기',
};
const MASCOT = 300; // 상품 사진이 있는 장면: 오른쪽 아래 구석
function mascotFile(env, mood) {
  if (!env.MASCOT_DIR || !MOODS[mood]) return null;
  const f = join(env.MASCOT_DIR, `${MOODS[mood]}.png`);
  return existsSync(f) ? f : null;
}

function ff(env, args, cwd) {
  const r = spawnSync(ffmpegBin(env), ['-y', '-hide_banner', '-loglevel', 'error', ...args], { cwd, encoding: 'utf8' });
  if (r.error) throw new Error(`ffmpeg 실행 실패 (${r.error.message}). FFMPEG_PATH 확인`);
  if (r.status) throw new Error(`ffmpeg: ${r.stderr.slice(-800)}`);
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
    if (!res.ok) return false;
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

// 한 장면의 drawtext 필터들
function textFilters(scene, i, { hasImage, banner, footer, dir }) {
  const fs = [];
  let n = 0;
  const draw = (text, size, color, y, box = false) => {
    const tf = `t${i}_${n++}.txt`;
    writeFileSync(join(dir, tf), clean(text));
    fs.push(`drawtext=fontfile=font:expansion=none:textfile=${tf}:fontsize=${size}:fontcolor=${color}:x=(w-text_w)/2:y=${y}` +
      (box ? ':box=1:boxcolor=black@0.55:boxborderw=18' : ''));
  };
  if (banner) draw(banner, 38, COLORS.banner, 110, true);
  const main = scene.lines.map(clean).filter(Boolean);
  const sub = (scene.sub || []).map(clean).filter(Boolean);
  const mainSize = scene.big ? 150 : main.length > 3 ? 78 : 100; // big: 첫 장면 훅(가격 차이)
  const subSize = sub.length > 4 ? 46 : 56;
  if (hasImage) {
    main.forEach((l, k) => draw(l, mainSize, scene.big ? COLORS.hot : COLORS.main, 250 + k * (mainSize + 22)));
    const top = IMG_Y + imgSize(scene) + 70;
    sub.forEach((l, k) => draw(l, subSize, COLORS.sub, top + k * (subSize + 18)));
  } else {
    const blockH = textBlockH(main.length, sub.length, mainSize, subSize);
    let y = Math.round((H - blockH) / 2);
    main.forEach((l) => { draw(l, mainSize, scene.big ? COLORS.hot : COLORS.main, y); y += mainSize + 22; });
    y += sub.length ? 60 : 0;
    sub.forEach((l) => { draw(l, subSize, COLORS.sub, y); y += subSize + 18; });
  }
  if (footer) draw(footer, 34, COLORS.dim, H - 150);
  return fs;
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

  const segs = [];
  for (const [i, scene] of allScenes.entries()) {
    let audio = null;
    if (voices.has(scene)) {
      audio = `a${i}.wav`;
      writeFileSync(join(outDir, audio), voices.get(scene));
    }
    const img = scene.image && (await download(scene.image, join(outDir, `img${i}`))) ? `img${i}` : null;
    const mFile = mascotFile(env, scene.mood);
    const mascot = mFile ? `m${i}.png` : null;
    if (mFile) copyFileSync(mFile, join(outDir, mascot));
    const spoken = audio ? duration(env, audio, outDir) + 0.4 : 0;
    const dur = Math.max(scene.min || 2.5, spoken, audio ? 0 : [...(scene.say || '')].length / 7).toFixed(2);

    const inputs = ['-f', 'lavfi', '-i', `color=c=${COLORS.bg}:s=${W}x${H}:r=30:d=${dur}`];
    if (img) inputs.push('-i', img);
    if (mascot) inputs.push('-i', mascot);
    inputs.push(...(audio ? ['-i', audio] : ['-f', 'lavfi', '-t', dur, '-i', 'anullsrc=r=44100:cl=stereo']));
    const audioIdx = 1 + (img ? 1 : 0) + (mascot ? 1 : 0);

    const texts = textFilters(scene, i, { hasImage: Boolean(img), banner, footer, dir: outDir }).join(',');
    const parts = [];
    let bg = '0:v';
    if (img) {
      parts.push(`[1:v]scale=${imgSize(scene)}:${imgSize(scene)}:force_original_aspect_ratio=decrease[im];[${bg}][im]overlay=(W-w)/2:${IMG_Y}[bg]`);
      bg = 'bg';
    }
    if (mascot) { // 위아래로 살짝 통통. 사진 있으면 오른쪽 아래 구석, 없으면 글 아래 가운데 크게
      const bounce = '+14*sin(2*PI*t*1.4)';
      const spot = img ? null : mascotSpot(scene);
      const pos = img ? `x=W-w-20:y=H-h-200${bounce}` : `x=(W-w)/2:y=${spot.top}${bounce}`;
      parts.push(`[${img ? 2 : 1}:v]scale=${img ? MASCOT : spot.size}:-1[ms];[${bg}][ms]overlay=${pos}:eval=frame[mb]`);
      bg = 'mb';
    }
    parts.push(`[${bg}]${texts}[v]`);
    const graph = parts.join(';');
    const seg = `s${i}.mp4`;
    ff(env, [...inputs, '-filter_complex', graph, '-map', '[v]', '-map', `${audioIdx}:a`,
      '-t', dur, '-r', '30', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-ar', '44100', '-ac', '2', '-af', 'apad', seg], outDir);
    segs.push(seg);
  }

  const n = script.scenes.length;
  const concat = (parts, name) => {
    writeFileSync(join(outDir, `${name}.txt`), parts.map((f) => `file '${f}'`).join('\n'));
    ff(env, ['-f', 'concat', '-safe', '0', '-i', `${name}.txt`, '-c', 'copy', '-movflags', '+faststart', `${name}.mp4`], outDir);
  };
  concat(segs.slice(0, n), 'short');
  // 판별 영상: 마지막(outro) 장면을 바꿔 끼운다 → short-<이름>.mp4
  variantNames.forEach((v, k) => concat([...segs.slice(0, n - 1), segs[n + k]], `short-${v}`));
  return join(outDir, 'short.mp4');
}
