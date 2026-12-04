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
const COLORS = { bg: '0x0f172a', main: 'white', sub: '0xfacc15', dim: '0x94a3b8', banner: '0xf1f5f9' };

const ffmpegBin = (env) => env.FFMPEG_PATH || 'ffmpeg';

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
  const mainSize = main.length > 3 ? 78 : 100;
  const subSize = sub.length > 4 ? 46 : 56;
  if (hasImage) {
    main.forEach((l, k) => draw(l, mainSize, COLORS.main, 250 + k * (mainSize + 22)));
    const top = IMG_Y + imgSize(scene) + 70;
    sub.forEach((l, k) => draw(l, subSize, COLORS.sub, top + k * (subSize + 18)));
  } else {
    const blockH = main.length * (mainSize + 22) + (sub.length ? 60 : 0) + sub.length * (subSize + 18);
    let y = Math.round((H - blockH) / 2);
    main.forEach((l) => { draw(l, mainSize, COLORS.main, y); y += mainSize + 22; });
    y += sub.length ? 60 : 0;
    sub.forEach((l) => { draw(l, subSize, COLORS.sub, y); y += subSize + 18; });
  }
  if (footer) draw(footer, 34, COLORS.dim, H - 150);
  return fs;
}

// script: buildScript() 결과. 반환: 만들어진 mp4 경로
export async function render(script, outDir, env, { footer } = {}) {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  copyFileSync(findFont(env), join(outDir, 'font'));
  const banner = script.linked ? '광고 · 제휴 링크로 수수료를 받습니다' : null;
  const list = [];

  // 내레이션은 영상 전체를 한 번에 (한 영상 안에서 목소리가 섞이지 않게)
  const spokenScenes = tts.enabled(env) ? script.scenes.filter((s) => s.say) : [];
  const voices = new Map();
  (await tts.synthesizeAll(spokenScenes.map((s) => s.say), env)).forEach((buf, k) => voices.set(spokenScenes[k], buf));

  for (const [i, scene] of script.scenes.entries()) {
    let audio = null;
    if (voices.has(scene)) {
      audio = `a${i}.wav`;
      writeFileSync(join(outDir, audio), voices.get(scene));
    }
    const img = scene.image && (await download(scene.image, join(outDir, `img${i}`))) ? `img${i}` : null;
    const spoken = audio ? duration(env, audio, outDir) + 0.4 : 0;
    const dur = Math.max(scene.min || 2.5, spoken, audio ? 0 : [...(scene.say || '')].length / 7).toFixed(2);

    const inputs = ['-f', 'lavfi', '-i', `color=c=${COLORS.bg}:s=${W}x${H}:r=30:d=${dur}`];
    if (img) inputs.push('-i', img);
    inputs.push(...(audio ? ['-i', audio] : ['-f', 'lavfi', '-t', dur, '-i', 'anullsrc=r=44100:cl=stereo']));
    const audioIdx = img ? 2 : 1;

    const texts = textFilters(scene, i, { hasImage: Boolean(img), banner, footer, dir: outDir }).join(',');
    const graph = img
      ? `[1:v]scale=${imgSize(scene)}:${imgSize(scene)}:force_original_aspect_ratio=decrease[im];[0:v][im]overlay=(W-w)/2:${IMG_Y}[bg];[bg]${texts}[v]`
      : `[0:v]${texts}[v]`;
    const seg = `s${i}.mp4`;
    ff(env, [...inputs, '-filter_complex', graph, '-map', '[v]', '-map', `${audioIdx}:a`,
      '-t', dur, '-r', '30', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-ar', '44100', '-ac', '2', '-af', 'apad', seg], outDir);
    list.push(`file '${seg}'`);
  }

  writeFileSync(join(outDir, 'list.txt'), list.join('\n'));
  ff(env, ['-f', 'concat', '-safe', '0', '-i', 'list.txt', '-c', 'copy', '-movflags', '+faststart', 'short.mp4'], outDir);
  return join(outDir, 'short.mp4');
}
