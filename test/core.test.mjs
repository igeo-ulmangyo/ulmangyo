import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as naver from '../src/providers/naver.mjs';
import * as ali from '../src/providers/aliexpress.mjs';
import * as coupang from '../src/providers/coupang.mjs';
import { pickCheapest, relevance } from '../src/pick.mjs';
import { composeCompare, disclosure, THREADS_LIMIT } from '../src/compose.mjs';

const fx = (n) => JSON.parse(readFileSync(new URL(`../fixtures/${n}.json`, import.meta.url)));
const KW = '맥세이프 차량 거치대';
const picks = () => ({
  coupang: pickCheapest(coupang.normalize(fx('coupang')), KW),
  aliexpress: pickCheapest(ali.normalize(fx('aliexpress')), KW),
  naver: pickCheapest(naver.normalize(fx('naver')), KW),
});
const NOW = new Date('2026-12-04T06:00:00Z');

test('부품 미끼 상품(1,200원)은 최저가에서 빠진다', () => {
  assert.equal(picks().naver.price, 15500);
});

test('영문 동의어(MagSafe)도 관련 상품으로 본다', () => {
  assert.ok(relevance('MagSafe 자석 차량 거치대', KW) >= 0.99);
});

test('A 모드: 대가성 문구가 첫 줄, 네이버는 문구·댓글에 없다', () => {
  const p = composeCompare(KW, picks(), { now: NOW });
  const first = p.body.split('\n')[0];
  assert.match(first, /^이 포스팅은 쿠팡 파트너스, 알리익스프레스 어필리에이트 활동/);
  assert.doesNotMatch(first, /네이버/);
  assert.doesNotMatch(p.reply, /네이버/);
  assert.match(p.body, /12\/4 15시 기준/);
  assert.match(p.body, /급하면 쿠팡\(로켓배송\), 기다릴 수 있으면 알리가 61% 저렴/);
});

test('B 모드: 네이버 링크가 있으면 문구·댓글에 자동 추가', () => {
  const pk = picks();
  pk.naver.affiliateUrl = 'https://naver.me/sample';
  const p = composeCompare(KW, pk, { now: NOW });
  assert.match(p.body.split('\n')[0], /네이버 쇼핑 커넥트/);
  assert.match(p.reply, /naver\.me\/sample/);
});

test('제휴 링크가 하나도 없으면 문구·댓글 없음', () => {
  const pk = picks();
  for (const k of Object.keys(pk)) pk[k].affiliateUrl = null;
  const p = composeCompare(KW, pk, { now: NOW });
  assert.equal(p.reply, null);
  assert.doesNotMatch(p.body, /수수료/);
});

test('플랫폼이 1곳뿐이면 글을 만들지 않는다', () => {
  assert.ok(composeCompare(KW, { naver: picks().naver }).skip);
});

test('본문·댓글은 Threads 500자 이내', () => {
  const p = composeCompare(KW, picks(), { now: NOW });
  assert.ok([...p.body].length <= THREADS_LIMIT && [...p.reply].length <= THREADS_LIMIT);
});

test('disclosure 순서는 쿠팡·알리·네이버', () => {
  assert.match(disclosure(['naver', 'coupang']), /쿠팡 파트너스, 네이버 쇼핑 커넥트/);
});

test('알리 서명: 대문자 hex 64자, 결정적', () => {
  const s = ali.sign({ b: '2', a: '1' }, 'secret');
  assert.match(s, /^[0-9A-F]{64}$/);
  assert.equal(s, ali.sign({ a: '1', b: '2' }, 'secret'));
});

test('쿠팡 signed-date 형식 yyMMddTHHmmssZ', () => {
  const h = coupang.authHeader('GET', '/p', 'q=1', 'AK', 'SK', NOW);
  assert.match(h, /^CEA algorithm=HmacSHA256, access-key=AK, signed-date=261204T060000Z, signature=[0-9a-f]{64}$/);
});

test('반응 요약: 댓글·공유를 무겁게, 형식별 평균과 TOP3', async () => {
  const { report, score } = await import('../src/stats.mjs');
  const stats = { updated: '2026-12-10T00:00:00Z', posts: {
    a: { at: '2026-12-07T09:30:00Z', format: 'compare', keyword: 'A', threads: { views: 100, likes: 2, replies: 1 } },
    b: { at: '2026-12-09T09:30:00Z', format: 'quiz', keyword: 'B', threads: { views: 50, likes: 1, replies: 4 }, instagram: { likes: 3, comments: 1 } },
  } };
  assert.equal(score(stats.posts.a), 5);
  assert.equal(score(stats.posts.b), 1 + 12 + 3 + 3);
  const md = report(stats);
  assert.match(md, /② 퀴즈 \| 1 \| 50/);
  assert.ok(md.indexOf('② 퀴즈') < md.indexOf('① 비교'));
  assert.match(md, /1\. 2026-12-09 ② 퀴즈 'B'/);
});

test('check: 최근 게시 기록에서 플랫폼별 결과와 만료일을 보여 준다', async () => {
  const { fromHistory, deadlines } = await import('../src/health.mjs');
  const now = new Date('2026-12-07T10:00:00Z');
  const lines = fromHistory([
    { at: '2026-12-06T10:00:00Z', format: 'quiz', keyword: '케이블', postId: '1', shorts: { youtube: { url: 'u', privacy: 'private' }, facebook: { error: '권한' } } },
    { at: '2026-12-07T03:30:00Z', slot: 'lunch', format: 'poll', keyword: '마우스', postId: '2', revealed: '3' },
  ], now).join('\n');
  assert.match(lines, /마지막 저녁 글: 2026-12-06 \(1일 전\)/);
  assert.match(lines, /점심 투표: 2026-12-07 '마우스' \(정답 댓글 달림\)/);
  assert.match(lines, /youtube: 2026-12-06 \(private\) u/);
  assert.match(lines, /❌ facebook: 2026-12-06 실패 — 권한/);
  assert.match(lines, /➖ tiktok: 올린 기록 없음/);
  assert.match(deadlines(new Date('2027-05-20T00:00:00+09:00')).join('\n'), /⚠️ 11번가 OpenAPI 키: 2027-06-03 \(14일 남음\) — 셀러오피스/);
});

test('시즌: 기간 안이면 시즌 키워드가 먼저, 해 넘김 기간도', async () => {
  const { seasonOn, withSeason, orderKeywords } = await import('../src/auto.mjs');
  const conf = { seasons: [
    { name: '크리스마스', from: '12-01', to: '12-25', keywords: { A: ['트리'] }, basket: { name: '파티', keywords: [] } },
    { name: '새해', from: '12-26', to: '01-20', keywords: { A: ['달력'] } },
  ] };
  assert.equal(seasonOn(new Date('2026-12-07T09:00:00+09:00'), conf).name, '크리스마스');
  assert.equal(seasonOn(new Date('2027-01-05T09:00:00+09:00'), conf).name, '새해');
  assert.equal(seasonOn(new Date('2027-02-05T09:00:00+09:00'), conf), null);
  const kw = { A: ['충전기', '케이블'], B: ['마우스'] };
  const list = withSeason('A', kw, seasonOn(new Date('2026-12-07T09:00:00+09:00'), conf));
  assert.deepEqual(list, ['트리', '충전기', '케이블']);
  assert.equal(orderKeywords(list, [], new Date())[0], '트리');
  assert.deepEqual(withSeason('A', kw, null), ['충전기', '케이블']);
});

test('최저가: 판매·리뷰 10개 미만은 빼고 고른다 (없으면 전체에서)', async () => {
  const { summarize } = await import('../src/pick.mjs');
  const items = [
    { title: '휴대용 손난로 충전식', price: 3000, sold: 2 },
    { title: '휴대용 손난로 보조배터리', price: 4000, sold: 120 },
    { title: '휴대용 손난로 미니', price: 5000, reviews: 30 },
  ];
  assert.equal(summarize(items, '휴대용 손난로').pick.price, 4000);
  assert.equal(summarize(items.map((x) => ({ ...x, sold: 1, reviews: undefined })), '휴대용 손난로').pick.price, 3000);
  assert.equal(summarize([{ title: '휴대용 손난로', price: 3000 }, { title: '휴대용 손난로 대', price: 3500, sold: 50 }], '휴대용 손난로').pick.price, 3000); // 쿠팡처럼 값 없으면 안 거름
});

test('쇼츠: 고민 한마디로 시작하고 한 줄 결론으로 끝난다', async () => {
  const { buildScript } = await import('../src/video/script.mjs');
  const pick = (platform, price) => ({ platform, title: '휴대용 손난로', price, image: 'x', shipping: '해외배송' });
  const r = { format: 'compare', keyword: '휴대용 손난로', data: { picks: { aliexpress: pick('aliexpress', 3000), elevenst: pick('elevenst', 9000) } }, post: { body: '광고\n본문', linked: ['aliexpress'] } };
  const { scenes } = buildScript(r);
  assert.match(scenes[0].say, /^손 시려서 폰도 못 만지제\? 휴대용 손난로, 11번가, 알리, 어디가 더 싸겠노\?/);
  // 12/14: 묻고 → 상품(가격 숨김) → 3초 카운트다운 → 공개(쾅). 공개 전엔 가격 글자가 안 나온다
  const ri = scenes.findIndex((x) => x.reveal);
  assert.ok(ri > 0 && scenes[ri - 1].countdown === 3);
  assert.match(scenes[ri].lines[0], /3배 차이/);
  assert.match(scenes[ri].say, /^정답은 알리/);
  assert.doesNotMatch(JSON.stringify(scenes.slice(0, ri)), /[\d,]+원/);
  assert.match(scenes[0].sub.slice(0, 2).join(' '), /손 시려서 폰도 못 만지제\?/);
  assert.match(scenes.at(-2).say, /충전식이믄 용량부터 보래이/);
  assert.doesNotMatch(JSON.stringify(scenes), /써 ?봤|써 ?보니|내 거/);
});
