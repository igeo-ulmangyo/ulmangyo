#!/usr/bin/env node
// 사용법:
//   node src/cli.mjs auto [--mock] [--publish] [--no-shorts] [--date 2026-12-07]   오늘(또는 그 날짜) 요일 편성대로 1개
//   node src/cli.mjs shorts [--mock] [--date …]        오늘 글을 쇼츠 영상으로만 만들어 본다 (업로드 안 함)
//   node src/cli.mjs preview "<키워드>" [--format compare|single|betrayal|quiz|trending] [--mock] [--video]
//   node src/cli.mjs preview "<테마 이름>" --format basket [--mock]   (config/baskets.json 의 테마)
//   node src/cli.mjs preview 물가 --format market [--mock]   (⑦ KAMIS 부산 장바구니 물가, 키워드는 무시)
//   node src/cli.mjs post    "<키워드>" [--format …] [--publish]
//   node src/cli.mjs links                              프로필 링크 페이지(docs/index.html) 다시 만들기
//   node src/cli.mjs token check|exchange|refresh|ig-refresh|ig-page|ig-check [--update-env | --stdout]
//   node src/cli.mjs lunch [--publish]                  점심 투표 (Threads 2번째 글, 링크 없음, 정답은 저녁 게시 때 댓글)
//   node src/cli.mjs check                              연결 상태 한 번에 보기 (키·토큰·최근 업로드·Actions·만료일, 게시 안 함)
//   node src/cli.mjs stats                              최근 글 반응(Threads 인사이트·인스타 좋아요) → data/stats.json + 형식별 요약
//   node src/cli.mjs auth youtube                       YouTube refresh token 받기 (최초 1회)
//   node src/cli.mjs auth tiktok                        TikTok refresh token 받기 (최초 1회, 코드 붙여 넣기)
//   node src/cli.mjs upload-test tiktok|youtube         가장 최근 쇼츠 영상을 비공개로 올려 연결 확인
// --publish 가 없으면 미리보기만 한다. --mock(샘플 데이터)은 게시할 수 없다.
// 게시 순서: Threads → 쇼츠 렌더 → 키가 있는 플랫폼(YouTube·Instagram·Facebook·TikTok)에 업로드 → 기록 → 링크 페이지 갱신
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, loadEnv } from './env.mjs';
import { autoPost, buildPost, buildBasket, buildMarket, buildDrop, collectPrices, readHistory, kstDate, lunchPost, lunchToReveal } from './auto.mjs';
import { pollAnswer } from './formats.mjs';
import { kstStamp } from './compose.mjs';
import * as threads from './threads.mjs';
import { buildScript, hashtags, topicTag } from './video/script.mjs';
import { render, variantFile } from './video/render.mjs';
import * as youtube from './upload/youtube.mjs';
import * as instagram from './upload/instagram.mjs';
import * as tiktok from './upload/tiktok.mjs';
import * as facebook from './upload/facebook.mjs';
import { writePage } from './links.mjs';

const FORMATS = ['compare', 'single', 'betrayal', 'quiz', 'trending', 'basket', 'market', 'drop'];
const UPLOADERS = [youtube, instagram, facebook, tiktok];
const flagValue = (flags, name) => {
  const i = flags.indexOf(name);
  return i >= 0 ? flags[i + 1] : undefined;
};

function show(r, mock) {
  (r.notes || []).forEach((n) => console.error(`· ${n}`));
  if (r.skip || r.post?.skip) { console.error(`· 건너뜀: ${r.skip || r.post.skip}`); return false; }
  if (mock) console.log('==================== [샘플 데이터 — 실제 가격 아님, 게시 불가] ====================');
  console.log(`[${r.format}${r.sale ? ` · ${r.sale}` : ''}] ${r.keyword}`);
  console.log('---------- 본문 ----------\n' + r.post.body);
  if (r.post.poll) console.log(`---------- 투표 ----------\n${r.post.poll.options.map((o, i) => `${i === r.post.poll.answer ? '✔' : ' '} ${o}`).join('\n')}\n(저녁 정답 댓글) ${pollAnswer(r.post.poll)}`);
  r.post.replies.forEach((t, i) => console.log(`---------- 댓글 ${i + 1} ----------\n${t}`));
  console.log(`---------- 태그 ----------\n쓰레드 주제: ${topicTag(r)} · 쇼츠: ${hashtags(r).map((t) => `#${t}`).join(' ')}`);
  return true;
}

// .env 의 한 줄을 바꾼다 (없으면 추가)
function setEnv(name, value) {
  const file = join(ROOT, '.env');
  const src = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const re = new RegExp(`^${name}=.*$`, 'm');
  writeFileSync(file, re.test(src) ? src.replace(re, `${name}=${value}`) : `${src.trimEnd()}\n${name}=${value}\n`);
}

async function makeVideo(r, mock, now = new Date()) {
  const script = buildScript(r, { now, handle: process.env.THREADS_HANDLE || undefined });
  const dir = join(ROOT, 'data', 'shorts', `${kstDate(now)}-${r.format}`);
  const file = await render(script, dir, process.env, {
    footer: mock ? '샘플 데이터 · 실제 가격 아님' : r.format === 'recall' ? '출처·사진: 소비자24 해외리콜 정보 (한국소비자원)' : r.format === 'recallkr' ? '출처·사진: 소비자24 리콜 정보 (한국소비자원)' : `${kstStamp(now)} 기준 · 가격은 바뀔 수 있어요`,
  });
  return { script, file };
}

// 플랫폼별로 따로 시도: 하나가 실패해도 나머지는 올린다
async function uploadShorts(r, { only } = {}) {
  const targets = UPLOADERS.filter((u) => u.enabled(process.env) && (!only || only.includes(u.id)));
  if (!targets.length) return { skipped: '쇼츠 업로드 키 없음' };
  let video;
  try { video = await makeVideo(r, false); } catch (e) { return { error: `렌더 실패: ${e.message.slice(0, 300)}` }; }
  console.log(`🎬 쇼츠: ${video.file}`);
  const results = {};
  for (const u of targets) {
    try {
      // 그 플랫폼용 판(마지막 장면·설명이 다름)이 있으면 그걸 올린다 (TikTok: 프로필 링크 안 눌림)
      const v = video.script.variants?.[u.id];
      const file = v && existsSync(variantFile(video.file, u.id)) ? variantFile(video.file, u.id) : video.file;
      const meta = v ? { ...video.script, description: v.description } : video.script;
      // 인스타·페북은 가끔 'ProcessingFailedError' 같은 일시 오류 → 30초 뒤 한 번 더 (12/6 인스타가 재시도로 성공). 유튜브·틱톡은 중복 업로드 위험이라 안 함
      const res = await u.upload(file, meta, process.env).catch(async (e) => {
        if (!['instagram', 'facebook'].includes(u.id)) throw e;
        console.warn(`  ↻ ${u.id} 다시 시도: ${e.message.slice(0, 120)}`);
        await new Promise((ok) => setTimeout(ok, 30000));
        return u.upload(file, meta, process.env);
      });
      if (res.newRefreshToken) saveRotatedToken('TIKTOK_REFRESH_TOKEN', res.newRefreshToken);
      delete res.newRefreshToken;
      results[u.id] = res;
      console.log(`  ✅ ${u.id}: ${res.url || res.id}${res.privacy ? ` (${res.privacy})` : ''}`);
    } catch (e) {
      results[u.id] = { error: e.message.slice(0, 300) };
      console.error(`  ✗ ${u.id}: ${e.message.slice(0, 300)}`);
    }
  }
  return results;
}

// 바뀐 토큰 저장: Actions 에서는 TOKEN_OUT_DIR 파일로(다음 단계가 시크릿 갱신), 로컬에서는 .env
function saveRotatedToken(name, value) {
  if (process.env.TOKEN_OUT_DIR) writeFileSync(join(process.env.TOKEN_OUT_DIR, name), value);
  else setEnv(name, value);
}

async function publish(r, mock, { shorts = true } = {}) {
  if (mock) throw new Error('샘플 데이터는 게시할 수 없습니다');
  if (!threads.enabled(process.env)) throw new Error('THREADS_ACCESS_TOKEN 이 없습니다');
  const postId = await threads.postText(r.post.body, process.env, undefined, { topic: topicTag(r) });
  // 댓글은 줄줄이 답글로 (첫 댓글은 본문에, 다음 댓글은 앞 댓글에)
  const replyIds = [];
  for (const text of r.post.replies) replyIds.push(await threads.postText(text, process.env, replyIds.at(-1) || postId));
  console.log(`\n✅ Threads 게시 완료: ${postId}${replyIds.length ? ` (댓글 ${replyIds.length}개)` : ''}`);

  const shortsResult = shorts ? await uploadShorts(r) : { skipped: '--no-shorts' };
  mkdirSync(join(ROOT, 'data'), { recursive: true });
  const rec = { at: new Date().toISOString(), format: r.format, keyword: r.keyword, sale: r.sale || undefined, postId, replyIds, shorts: shortsResult, data: r.data };
  appendFileSync(join(ROOT, 'data', 'posted.jsonl'), JSON.stringify(rec) + '\n');
  writePage(readHistory(), { handle: process.env.THREADS_HANDLE });
  await revealLunch();
}

// 점심 투표 글: 링크 없음. 쇼츠는 유튜브·인스타·페북에 (12/10, 노출 늘리기)
async function publishLunch(r, mock, { shorts = true } = {}) {
  if (mock) throw new Error('샘플 데이터는 게시할 수 없습니다');
  if (!threads.enabled(process.env)) throw new Error('THREADS_ACCESS_TOKEN 이 없습니다');
  const postId = await threads.postText(r.post.body, process.env, undefined, { topic: topicTag(r), poll: r.post.poll?.options }); // 수요일 리콜 글은 투표 없음
  console.log(`\n✅ Threads 점심 ${r.post.poll ? '투표' : `글(${r.format})`} 게시 완료: ${postId}`);
  // 틱톡은 나만 보기인 데다 refresh token 이 바뀌어 저녁(PC)과 엇갈릴 수 있어 뺀다
  const shortsResult = shorts ? await uploadShorts(r, { only: ['youtube', 'instagram', 'facebook'] }) : { skipped: '--no-shorts' };
  mkdirSync(join(ROOT, 'data'), { recursive: true });
  const rec = { at: new Date().toISOString(), slot: 'lunch', format: r.format, keyword: r.keyword, postId, replyIds: [], shorts: shortsResult, data: r.data };
  appendFileSync(join(ROOT, 'data', 'posted.jsonl'), JSON.stringify(rec) + '\n');
}

// 저녁 게시 뒤: 오늘 점심 투표의 정답을 그 글 댓글로. 실패해도 저녁 글엔 영향 없음
async function revealLunch(now = new Date()) {
  const file = join(ROOT, 'data', 'posted.jsonl');
  const h = lunchToReveal(readHistory(), now);
  if (!h?.data?.poll) return;
  try {
    const id = await threads.postText(pollAnswer(h.data.poll), process.env, h.postId);
    const lines = readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean)
      .map((l) => { const x = JSON.parse(l); return x.postId === h.postId ? JSON.stringify({ ...x, revealed: id }) : l; });
    writeFileSync(file, lines.join('\n') + '\n');
    console.log(`✅ 점심 투표 정답 댓글: ${id}`);
  } catch (e) { console.error(`✗ 점심 투표 정답 댓글 실패: ${e.message.slice(0, 200)}`); }
}

async function token(sub, flags) {
  if (sub === 'ig-page') {
    for (const k of ['IG_ACCESS_TOKEN', 'IG_APP_ID', 'IG_APP_SECRET']) if (!process.env[k]) throw new Error(`${k} 가 없습니다`);
    const r = await instagram.pageToken(process.env);
    setEnv('IG_ACCESS_TOKEN', r.token);
    setEnv('IG_USER_ID', r.userId);
    console.log(`✅ 페이지 '${r.page}' → 인스타 @${r.username} (id ${r.userId}). 만료 없는 페이지 토큰을 .env 에 저장`);
    const sc = await facebook.scopes({ ...process.env, IG_ACCESS_TOKEN: r.token });
    console.log(`   권한: ${sc.join(', ')}`);
    if (sc.includes('pages_manage_posts')) { setEnv('FB_PAGE_ID', r.pageId); console.log(`✅ 페이스북 페이지 릴스 켬 (FB_PAGE_ID ${r.pageId})`); }
    else console.log('   ※ pages_manage_posts 가 없어 페이스북 릴스는 꺼 둡니다');
    if (!sc.includes('instagram_manage_insights')) console.log('   ※ instagram_manage_insights 가 없어 인스타 조회수는 못 모읍니다');
    return;
  }
  if (sub === 'ig-check') {
    const me = await instagram.whoami(process.env);
    console.log(`✅ 인스타 토큰 정상: @${me.username} (id ${me.id})`);
    return;
  }
  if (sub === 'ig-refresh') {
    if (!instagram.enabled(process.env)) throw new Error('IG_ACCESS_TOKEN 이 없습니다');
    return emitToken('IG_ACCESS_TOKEN', await instagram.refreshToken(process.env), flags);
  }
  if (!threads.enabled(process.env)) throw new Error('THREADS_ACCESS_TOKEN 이 없습니다');
  if (sub === 'check') {
    const me = await threads.whoami(process.env);
    console.log(`✅ 토큰 정상: @${me.username} (id ${me.id})`);
    return;
  }
  if (sub === 'exchange' && !process.env.THREADS_APP_SECRET) throw new Error('THREADS_APP_SECRET 이 없습니다');
  const fn = { exchange: threads.exchangeToken, refresh: threads.refreshToken }[sub];
  if (!fn) throw new Error('token check|exchange|refresh|ig-refresh');
  return emitToken('THREADS_ACCESS_TOKEN', await fn(process.env), flags);
}

// 토큰 값은 화면에 찍지 않는다. --stdout 은 파이프(gh secret set)용
function emitToken(name, { token: t, expiresInDays }, flags) {
  if (flags.includes('--stdout')) process.stdout.write(t);
  else if (flags.includes('--update-env')) { setEnv(name, t); console.log(`✅ 새 ${name} 를 .env 에 저장 (${expiresInDays}일 유효)`); }
  else console.log(`✅ 새 토큰 발급됨 (${expiresInDays}일 유효). 저장하려면 --update-env`);
}

async function main() {
  const [cmd, arg, ...rest] = process.argv.slice(2);
  const noArg = ['auto', 'shorts', 'links', 'stats', 'lunch', 'check', 'prices'].includes(cmd);
  const flags = noArg ? [arg, ...rest].filter(Boolean) : rest;
  const mock = flags.includes('--mock');
  loadEnv();

  if (cmd === 'token') return token(arg, rest);
  if (cmd === 'auth' && arg === 'youtube') {
    setEnv('YT_REFRESH_TOKEN', await youtube.authorize(process.env));
    console.log('✅ YT_REFRESH_TOKEN 을 .env 에 저장했습니다');
    return;
  }
  if (cmd === 'auth' && arg === 'tiktok') {
    const env = process.env;
    if (!env.TIKTOK_CLIENT_KEY || !env.TIKTOK_CLIENT_SECRET) throw new Error('TIKTOK_CLIENT_KEY / TIKTOK_CLIENT_SECRET 이 없습니다');
    const state = Math.random().toString(36).slice(2, 10);
    console.log(`아래 주소를 브라우저에서 열고 영상을 올릴 TikTok 계정으로 로그인·허용하세요:
${tiktok.authUrl(env, state)}
`);
    const { createInterface } = await import('node:readline/promises');
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const code = await rl.question('완료 페이지에 나온 코드를 붙여 넣으세요: ');
    rl.close();
    const t = await tiktok.exchangeCode(code, env);
    setEnv('TIKTOK_REFRESH_TOKEN', t.refresh);
    console.log(`✅ TIKTOK_REFRESH_TOKEN 을 .env 에 저장했습니다 (권한: ${t.scope})`);
    return;
  }
  if (cmd === 'upload-test' && ['tiktok', 'youtube'].includes(arg)) {
    const env = { ...process.env, TIKTOK_PRIVACY: 'SELF_ONLY', YT_PRIVACY: 'private' }; // 테스트는 항상 비공개
    const dir = join(ROOT, 'data', 'shorts');
    const { readdirSync, statSync } = await import('node:fs');
    const file = readdirSync(dir).map((d) => join(dir, d, 'short.mp4')).filter(existsSync)
      .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
    if (!file) throw new Error('data/shorts 에 영상이 없습니다. 먼저 node src/cli.mjs shorts --mock');
    const up = arg === 'tiktok' ? tiktok : youtube;
    console.log(`업로드: ${file} → ${arg} (비공개)`);
    const res = await up.upload(file, { title: '[테스트] 업로드 연결 확인', description: '자동 업로드 연결 테스트입니다.', linked: false }, env);
    if (res.newRefreshToken) saveRotatedToken('TIKTOK_REFRESH_TOKEN', res.newRefreshToken);
    console.log(`✅ 업로드 완료: ${res.url || res.id} (${res.privacy})`);
    return;
  }
  if (cmd === 'stats') {
    const { collect, saveStats, report } = await import('./stats.mjs');
    const { stats, notes } = await collect(readHistory(), process.env);
    saveStats(stats);
    for (const n of notes) console.warn(`⚠️ ${n}`);
    const md = report(stats);
    console.log(md);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${md}\n`);
    return;
  }
  if (cmd === 'check') {
    const { healthReport } = await import('./health.mjs');
    const { text, failed } = await healthReport(process.env, readHistory(), { github: !process.env.GITHUB_ACTIONS });
    console.log(text);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}
`);
    if (failed) process.exitCode = 1;
    return;
  }
  // 가격 기록 (⑧ 최저가 갱신용): 저녁 게시 전에 매일 (Actions·PC 둘 다, 같은 날 다시 돌면 덮어씀)
  if (cmd === 'prices') { (await collectPrices(process.env)).notes.forEach((n) => console.log(n)); return; }
  if (cmd === 'links') { console.log(`✅ ${writePage(readHistory(), { handle: process.env.THREADS_HANDLE })}`); return; }

  let r;
  const date = flagValue(flags, '--date');
  // --date 는 그날 20시(KST)로 가정해 편성 확인용
  const now = date ? new Date(`${date}T20:00:00+09:00`) : new Date();
  if (cmd === 'lunch') {
    r = await lunchPost(process.env, { mock, now, history: date ? readHistory().filter((h) => h.slot !== 'lunch' || kstDate(new Date(h.at)) !== kstDate(now)) : readHistory() });
    if (!show(r, mock)) process.exit(0);
    if (flags.includes('--publish')) await publishLunch(r, mock, { shorts: !flags.includes('--no-shorts') });
    else if (flags.includes('--video')) console.log(`🎬 ${(await makeVideo(r, mock, now)).file}`);
    return;
  }
  if (cmd === 'auto' || cmd === 'shorts') {
    r = await autoPost(process.env, { mock, now, history: date || cmd === 'shorts' ? readHistory().filter((h) => kstDate(new Date(h.at)) !== kstDate(now)) : readHistory() });
  } else if (['preview', 'post'].includes(cmd) && arg) {
    const format = flagValue(flags, '--format') || 'compare';
    if (!FORMATS.includes(format)) throw new Error(`--format 은 ${FORMATS.join('|')}`);
    if (format === 'market') r = await buildMarket(process.env, { mock });
    else if (format === 'drop') r = await buildDrop(process.env);
    else if (format === 'basket') {
      const { themes } = JSON.parse(readFileSync(join(ROOT, 'config', 'baskets.json'), 'utf8'));
      const theme = themes.find((t) => t.name === arg);
      if (!theme) throw new Error(`테마 없음. 가능한 테마: ${themes.map((t) => t.name).join(', ')}`);
      r = await buildBasket(theme, process.env, { mock });
    } else r = await buildPost(format, arg, process.env, { mock });
  } else {
    console.error('사용법: node src/cli.mjs auto [--publish] | shorts | <preview|post> "<키워드>" [--format …] [--mock] [--publish] | lunch [--publish] | prices | links | stats | token … | auth youtube|tiktok');
    process.exit(2);
  }

  if (!show(r, mock)) process.exit(noArg ? 0 : 1); // 자동 실행에서 "건너뜀"은 정상 종료
  if (cmd === 'shorts' || flags.includes('--video')) {
    const { file, script } = await makeVideo(r, mock, now);
    console.log(`\n🎬 ${script.title}\n${file}`);
    return;
  }
  if (flags.includes('--publish') && cmd !== 'preview') await publish(r, mock, { shorts: !flags.includes('--no-shorts') });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(`✗ ${e.message}`); process.exit(1); });
}
