#!/usr/bin/env node
// 사용법:
//   node src/cli.mjs preview "맥세이프 차량 거치대" [--mock]
//   node src/cli.mjs post    "맥세이프 차량 거치대" [--publish]
// post 는 --publish 가 없으면 미리보기만 한다. --mock(샘플 데이터)은 게시할 수 없다.
import { readFileSync, appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, loadEnv } from './env.mjs';
import * as aliexpress from './providers/aliexpress.mjs';
import * as coupang from './providers/coupang.mjs';
import { pickCheapest } from './pick.mjs';
import { composeCompare } from './compose.mjs';
import * as threads from './threads.mjs';

// 네이버 쇼핑 검색 API 는 2026-07-31 종료(SE05) → 가격 비교에서 제외. providers/naver.mjs 는 대체 API 가 생길 때를 위해 남겨 둠
const PROVIDERS = [coupang, aliexpress];
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));

export async function gather(keyword, env, { mock = false } = {}) {
  const picks = {};
  const notes = [];
  for (const p of PROVIDERS) {
    let items;
    if (mock) items = p.normalize(readJson(join(ROOT, 'fixtures', `${p.id}.json`)));
    else if (!p.enabled(env)) { notes.push(`${p.id}: 키 없음 → 건너뜀`); continue; }
    else {
      try { items = await p.search(keyword, env); }
      catch (e) { notes.push(`${p.id}: 오류 → 건너뜀 (${e.message.slice(0, 200)})`); continue; }
    }
    const pick = pickCheapest(items, keyword);
    if (pick) picks[p.id] = pick;
    else notes.push(`${p.id}: 키워드에 맞는 상품 없음`);
  }
  return { picks, notes };
}

async function main() {
  const [cmd, keyword, ...flags] = process.argv.slice(2);
  if (!['preview', 'post'].includes(cmd) || !keyword) {
    console.error('사용법: node src/cli.mjs <preview|post> "<키워드>" [--mock] [--publish]');
    process.exit(2);
  }
  const mock = flags.includes('--mock');
  const publish = cmd === 'post' && flags.includes('--publish');
  loadEnv();

  const { picks, notes } = await gather(keyword, process.env, { mock });
  notes.forEach((n) => console.error(`· ${n}`));
  const post = composeCompare(keyword, picks);
  if (post.skip) { console.error(`· ${post.skip}`); process.exit(1); }

  if (mock) console.log('==================== [샘플 데이터 — 실제 가격 아님, 게시 불가] ====================');
  console.log('---------- 본문 ----------\n' + post.body);
  if (post.reply) console.log('---------- 댓글 ----------\n' + post.reply);
  console.log('\n· 고른 상품:');
  for (const [k, v] of Object.entries(picks)) console.log(`  ${k}: ${v.title} (${v.price.toLocaleString()}원)`);

  if (!publish) return;
  if (mock) throw new Error('샘플 데이터는 게시할 수 없습니다');
  if (!threads.enabled(process.env)) throw new Error('THREADS_ACCESS_TOKEN 이 없습니다');
  const postId = await threads.postText(post.body, process.env);
  const replyId = post.reply ? await threads.postText(post.reply, process.env, postId) : null;
  mkdirSync(join(ROOT, 'data'), { recursive: true });
  appendFileSync(join(ROOT, 'data', 'posted.jsonl'), JSON.stringify({ at: new Date().toISOString(), format: 'compare', keyword, postId, replyId, picks }) + '\n');
  console.log(`\n✅ 게시 완료: ${postId}${replyId ? ` (댓글 ${replyId})` : ''}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(`✗ ${e.message}`); process.exit(1); });
}
