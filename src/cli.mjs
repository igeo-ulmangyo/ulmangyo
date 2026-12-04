#!/usr/bin/env node
// 사용법:
//   node src/cli.mjs auto [--mock] [--publish] [--date 2026-12-07]   오늘(또는 그 날짜) 요일 편성대로 1개
//   node src/cli.mjs preview "<키워드>" [--format compare|single|betrayal|quiz|trending] [--mock]
//   node src/cli.mjs preview "<테마 이름>" --format basket [--mock]   (config/baskets.json 의 테마)
//   node src/cli.mjs post    "<키워드>" [--format …] [--publish]
//   node src/cli.mjs token check|exchange|refresh [--update-env | --stdout]
// --publish 가 없으면 미리보기만 한다. --mock(샘플 데이터)은 게시할 수 없다.
import { readFileSync, writeFileSync, appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, loadEnv } from './env.mjs';
import { autoPost, buildPost, buildBasket, readHistory } from './auto.mjs';
import * as threads from './threads.mjs';

const FORMATS = ['compare', 'single', 'betrayal', 'quiz', 'trending', 'basket'];
const flagValue = (flags, name) => {
  const i = flags.indexOf(name);
  return i >= 0 ? flags[i + 1] : undefined;
};

function show(r, mock) {
  (r.notes || []).forEach((n) => console.error(`· ${n}`));
  if (r.skip || r.post?.skip) { console.error(`· 건너뜀: ${r.skip || r.post.skip}`); return false; }
  if (mock) console.log('==================== [샘플 데이터 — 실제 가격 아님, 게시 불가] ====================');
  console.log(`[${r.format}] ${r.keyword}`);
  console.log('---------- 본문 ----------\n' + r.post.body);
  r.post.replies.forEach((t, i) => console.log(`---------- 댓글 ${i + 1} ----------\n${t}`));
  return true;
}

async function publish(r, mock) {
  if (mock) throw new Error('샘플 데이터는 게시할 수 없습니다');
  if (!threads.enabled(process.env)) throw new Error('THREADS_ACCESS_TOKEN 이 없습니다');
  const postId = await threads.postText(r.post.body, process.env);
  // 댓글은 줄줄이 답글로 (첫 댓글은 본문에, 다음 댓글은 앞 댓글에)
  const replyIds = [];
  for (const text of r.post.replies) replyIds.push(await threads.postText(text, process.env, replyIds.at(-1) || postId));
  mkdirSync(join(ROOT, 'data'), { recursive: true });
  const rec = { at: new Date().toISOString(), format: r.format, keyword: r.keyword, postId, replyIds, data: r.data };
  appendFileSync(join(ROOT, 'data', 'posted.jsonl'), JSON.stringify(rec) + '\n');
  console.log(`\n✅ 게시 완료: ${postId}${replyIds.length ? ` (댓글 ${replyIds.length}개)` : ''}`);
}

function updateEnvToken(token) {
  const file = join(ROOT, '.env');
  const src = readFileSync(file, 'utf8');
  const next = /^THREADS_ACCESS_TOKEN=.*$/m.test(src)
    ? src.replace(/^THREADS_ACCESS_TOKEN=.*$/m, `THREADS_ACCESS_TOKEN=${token}`)
    : `${src.trimEnd()}\nTHREADS_ACCESS_TOKEN=${token}\n`;
  writeFileSync(file, next);
}

async function token(sub, flags) {
  if (!threads.enabled(process.env)) throw new Error('THREADS_ACCESS_TOKEN 이 없습니다');
  if (sub === 'check') {
    const me = await threads.whoami(process.env);
    console.log(`✅ 토큰 정상: @${me.username} (id ${me.id})`);
    return;
  }
  if (sub === 'exchange' && !process.env.THREADS_APP_SECRET) throw new Error('THREADS_APP_SECRET 이 없습니다');
  const fn = { exchange: threads.exchangeToken, refresh: threads.refreshToken }[sub];
  if (!fn) throw new Error('token check|exchange|refresh');
  const { token: t, expiresInDays } = await fn(process.env);
  // 토큰 값은 화면에 찍지 않는다. --stdout 은 파이프(gh secret set)용
  if (flags.includes('--stdout')) process.stdout.write(t);
  else if (flags.includes('--update-env')) { updateEnvToken(t); console.log(`✅ 새 토큰을 .env 에 저장 (${expiresInDays}일 유효)`); }
  else console.log(`✅ 새 토큰 발급됨 (${expiresInDays}일 유효). 저장하려면 --update-env`);
}

async function main() {
  const [cmd, arg, ...rest] = process.argv.slice(2);
  const flags = cmd === 'auto' ? [arg, ...rest].filter(Boolean) : rest;
  const mock = flags.includes('--mock');
  loadEnv();

  if (cmd === 'token') return token(arg, rest);

  let r;
  if (cmd === 'auto') {
    const date = flagValue(flags, '--date');
    // --date 는 그날 20시(KST)로 가정해 편성 확인용
    const now = date ? new Date(`${date}T20:00:00+09:00`) : new Date();
    r = await autoPost(process.env, { mock, now, history: date ? readHistory().filter((h) => !h.at.startsWith(date)) : readHistory() });
  } else if (['preview', 'post'].includes(cmd) && arg) {
    const format = flagValue(flags, '--format') || 'compare';
    if (!FORMATS.includes(format)) throw new Error(`--format 은 ${FORMATS.join('|')}`);
    if (format === 'basket') {
      const { themes } = JSON.parse(readFileSync(join(ROOT, 'config', 'baskets.json'), 'utf8'));
      const theme = themes.find((t) => t.name === arg);
      if (!theme) throw new Error(`테마 없음. 가능한 테마: ${themes.map((t) => t.name).join(', ')}`);
      r = await buildBasket(theme, process.env, { mock });
    } else r = await buildPost(format, arg, process.env, { mock });
  } else {
    console.error('사용법: node src/cli.mjs auto [--publish] | <preview|post> "<키워드>" [--format …] [--mock] [--publish] | token check|exchange|refresh');
    process.exit(2);
  }

  if (!show(r, mock)) process.exit(cmd === 'auto' ? 0 : 1); // 자동 실행에서 "건너뜀"은 정상 종료
  if (flags.includes('--publish') && cmd !== 'preview') await publish(r, mock);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(`✗ ${e.message}`); process.exit(1); });
}
