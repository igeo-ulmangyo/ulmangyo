import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as ali from '../src/providers/aliexpress.mjs';
import * as coupang from '../src/providers/coupang.mjs';
import { summarize } from '../src/pick.mjs';
import { THREADS_LIMIT } from '../src/compose.mjs';
import { composeSingle, composeBetrayal, composeQuiz, composeTrending, composeBasket, fillBasket, quizOptions } from '../src/formats.mjs';
import { orderKeywords, kstDay, kstDate, PLAN, autoPost, buildPost } from '../src/auto.mjs';

const fx = (n) => JSON.parse(readFileSync(new URL(`../fixtures/${n}.json`, import.meta.url)));
const KW = '맥세이프 차량 거치대';
const NOW = new Date('2026-12-07T11:00:00Z'); // 월 20시 KST
const s = (items) => summarize(items, KW);
const aliOnly = () => {
  const r = s(ali.normalize(fx('aliexpress')));
  return { picks: { aliexpress: r.pick }, stats: { aliexpress: { median: r.median, count: r.count } } };
};
const within = (post) => [post.body, ...post.replies].every((t) => [...t].length <= THREADS_LIMIT);

test('알리만 있어도 단독 글: 대가성 문구 첫 줄, 중간 가격 표시', () => {
  const { picks, stats } = aliOnly();
  const p = composeSingle(KW, picks, stats, { now: NOW });
  assert.match(p.body.split('\n')[0], /^이 포스팅은 알리익스프레스 어필리에이트 활동/);
  assert.doesNotMatch(p.body, /쿠팡/);
  assert.match(p.body, /중간 가격은/);
  assert.equal(p.replies.length, 1);
  assert.ok(within(p));
});

test('⑥ 최저가의 배신: 체크리스트 포함, 500자 이내', () => {
  const { picks, stats } = aliOnly();
  const p = composeBetrayal(KW, picks, stats, { now: NOW });
  assert.match(p.body, /결제 전 체크/);
  assert.match(p.body, /✔ 배송비/);
  assert.ok(within(p));
});

test('② 퀴즈: 링크·대가성 문구 없음, 정답은 실제 가격', async () => {
  const { picks } = aliOnly();
  const p = composeQuiz(KW, picks, { now: NOW });
  assert.doesNotMatch(p.body + p.replies.join(''), /http|수수료/);
  assert.equal(p.linked.length, 0);
  assert.match(p.replies[0], new RegExp(`${picks.aliexpress.price.toLocaleString('ko-KR')}원`));
  // 영상 설명(인스타·유튜브·틱톡·페북)엔 답글이 없으니 '영상 끝에'로
  const { buildScript } = await import('../src/video/script.mjs');
  const sc = buildScript({ format: 'quiz', keyword: KW, post: p, data: { picks } }, { now: NOW });
  assert.doesNotMatch(sc.description, /답글에/);
  assert.match(sc.description, /정답은 영상 끝에/);
});

test('퀴즈 보기: 4개, 서로 다름, 양수, 정답 포함, 같은 입력이면 같은 결과', () => {
  for (const price of [900, 7400, 18900, 123000]) {
    const { opts, answer } = quizOptions(price, 'seed');
    assert.equal(opts.length, 4);
    assert.equal(new Set(opts).size, 4);
    assert.ok(opts.every((o) => o > 0));
    assert.equal(opts[answer], price);
    assert.deepEqual(quizOptions(price, 'seed'), { opts, answer });
    if (price < 50000) assert.ok(new Set(opts.map((o) => o % 1000)).size > 1, `끝자리가 모두 같음: ${opts}`);
  }
});

test('⑤ 유행템: TOP3, 쿠팡 없으면 쿠팡 줄 없음', () => {
  const hot = ali.normalize(fx('aliexpress-hot'));
  const p = composeTrending('휴대용 손난로', hot, {}, { now: NOW });
  assert.match(p.body, /TOP3/);
  assert.doesNotMatch(p.body, /쿠팡/);
  assert.match(p.body.split('\n')[0], /알리익스프레스 어필리에이트/);
  assert.ok(within(p));
});

test('④ 장바구니: 5만 원 넘지 않게 담는다', () => {
  const it = (price) => ({ price, affiliateUrl: 'https://x' });
  const b = fillBasket([['a', it(30000)], ['b', it(25000)], ['c', it(15000)], ['d', it(6000)]]);
  assert.deepEqual(b.cart.map((c) => c.keyword), ['a', 'c']);
  assert.equal(b.total, 45000);
  const p = composeBasket('책상', { aliexpress: b }, { now: NOW });
  assert.ok(within(p));
});

test('링크 댓글이 길면 여러 댓글로 나뉘고 각각 500자 이내', () => {
  const long = 'https://s.click.aliexpress.com/e/_' + 'x'.repeat(60);
  const cart = Array.from({ length: 12 }, (_, i) => ({ keyword: `상품${i}`, price: 1000, affiliateUrl: long }));
  const p = composeBasket('테스트', { aliexpress: { cart, total: 12000 } }, { now: NOW });
  assert.ok(p.replies.length >= 2);
  assert.ok(within(p));
});

test('편성: 월=비교, 수=퀴즈, 일=휴식 (KST 기준)', () => {
  assert.equal(kstDay(NOW), 1);
  assert.equal(PLAN[1].format, 'compare');
  assert.equal(PLAN[3].format, 'quiz');
  assert.equal(PLAN[0].format, 'market');
  assert.equal(kstDate(new Date('2026-12-06T16:00:00Z')), '2026-12-07'); // UTC 일요일 16시 = KST 월요일 1시
});

test('키워드: 안 쓴 것 먼저, 21일 안에 쓴 건 뒤로', () => {
  const history = [
    { at: '2026-12-01T11:00:00Z', keyword: 'a' }, // 6일 전
    { at: '2026-11-01T11:00:00Z', keyword: 'b' }, // 36일 전
  ];
  assert.deepEqual(orderKeywords(['a', 'b', 'c'], history, NOW), ['c', 'b', 'a']);
});

test('같은 날 두 번 게시하지 않는다', async () => {
  const r = await autoPost({}, { mock: true, now: NOW, history: [{ at: '2026-12-07T01:00:00Z', keyword: 'x' }] });
  assert.match(r.skip, /이미 게시/);
});

test('쿠팡 키가 없으면 ①은 단독 글로 대체 (실제 호출 없이 확인)', async () => {
  // 알리 키만 있는 척 + 응답은 샘플: 플랫폼 1곳이면 single 로 바뀌는지 본다
  const env = { ALI_APP_KEY: 'k', ALI_APP_SECRET: 's', ALI_TRACKING_ID: 't' };
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ json: async () => fx('aliexpress') });
  try {
    const r = await buildPost('compare', KW, env, { now: NOW });
    assert.equal(r.format, 'single');
    assert.ok(r.notes.some((n) => /coupang: 키 없음/.test(n)));
  } finally {
    globalThis.fetch = origFetch;
  }
  assert.ok(!coupang.enabled(env));
});

test('⑦ 장바구니 물가: 링크·대가성 문구 없음, 출처 표기, 상품 등급 우선, KAMIS 키 없으면 쉼', async () => {
  const SUN = new Date('2026-12-13T11:00:00Z');
  const r = await autoPost({}, { mock: true, now: SUN, history: [] });
  assert.equal(r.format, 'market');
  assert.deepEqual(r.post.linked, []);
  assert.equal(r.post.replies.length, 0);
  assert.doesNotMatch(r.post.body, /수수료|http/);
  assert.match(r.post.body, /출처: 한국농수산식품유통공사 KAMIS/);
  assert.match(r.post.body, /배추\(봄\) 1포기 4,980원 ▲16%/); // 중품(3,980원)이 아닌 상품
  assert.ok(within(r.post));
  assert.match((await autoPost({}, { now: SUN, history: [] })).skip, /가격 키 없음/);
});

test('11번가 응답(XML) 정규화: 할인가, 무료배송, 링크 없음', async () => {
  const { normalize } = await import('../src/providers/elevenst.mjs');
  const xml = '<Products><Product><ProductName><![CDATA[고타야 맥세이프 차량용 거치대]]></ProductName><ProductPrice>35000</ProductPrice><SalePrice>34900</SalePrice><ProductImage300>http://i/1.jpg</ProductImage300><DetailPageUrl><![CDATA[http://www.11st.co.kr/p/1]]></DetailPageUrl><Delivery>무료</Delivery></Product></Products>';
  const [it] = normalize(xml);
  assert.equal(it.price, 34900);
  assert.equal(it.shipping, '무료배송');
  assert.equal(it.affiliateUrl, null);
  assert.equal(it.title, '고타야 맥세이프 차량용 거치대');
});

test('공공데이터포털 소매가격: 같은 시장끼리 1주 전과 비교, 상품 등급 우선', async () => {
  const { normalize } = await import('../src/providers/atprice.mjs');
  const r = (d, m, p, grd = '상품') => ({ exmn_ymd: d, mrkt_cd: m, exmn_dd_prc: String(p), item_nm: '갈치', vrty_nm: '국산(냉장)', grd_nm: grd, unit_sz: '1', unit: '마리' });
  const rows = normalize([r('20261126', 'A', 8000), r('20261203', 'A', 7000), r('20261203', 'B', 99999), r('20261203', 'A', 1, '중품')], 600);
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].kind, rows[0].rank, rows[0].price, rows[0].week, rows[0].day], ['국산 냉장', '상품', 7000, 8000, '2026-12-03']);
});

test('점심 투표: 링크 없음, 보기 4개에 정답 포함, 저녁 글 중복 방지와 분리', async () => {
  const { composePoll, pollAnswer } = await import('../src/formats.mjs');
  const { lunchToReveal } = await import('../src/auto.mjs');
  const { linksOf } = await import('../src/links.mjs');
  const now = new Date('2026-12-07T03:30:00Z');
  const picks = { aliexpress: { platform: 'aliexpress', title: 't', price: 7400, url: 'u', affiliateUrl: 'https://s.click.aliexpress.com/x' } };
  const p = composePoll('손난로', picks, { now });
  assert.equal(p.poll.options.length, 4);
  assert.equal(p.poll.options[p.poll.answer], '7,400원');
  assert.ok(!/https?:/.test(p.body) && p.replies.length === 0);
  assert.match(pollAnswer(p.poll), /정답은 7,400원/);
  const rec = { at: now.toISOString(), slot: 'lunch', format: 'poll', keyword: '손난로', postId: '1', data: { picks, poll: p.poll } };
  assert.deepEqual(linksOf(rec), []);
  assert.equal(lunchToReveal([rec], new Date('2026-12-07T09:40:00Z')), rec);
  assert.equal(lunchToReveal([{ ...rec, revealed: '9' }], new Date('2026-12-07T09:40:00Z')), undefined);
});

test('11번가 딥링크: 링크프라이스 click.php 형식', async () => {
  const { deepLink } = await import('../src/providers/elevenst.mjs');
  assert.equal(deepLink('https://www.11st.co.kr/products/123', { affiliateId: 'A1', elevenst: { id: '11st' } }),
    'https://click.linkprice.com/click.php?m=11st&a=A1&l=9999&l_cd1=3&l_cd2=0&tu=https%3A%2F%2Fwww.11st.co.kr%2Fproducts%2F123');
  assert.equal(deepLink('https://x', { affiliateId: 'A1' }), null);
});

test('kamis fillWeek: 1주 전 값이 빈 품목을 7일 전(없으면 그 전날) 조회로 채움', async () => {
  const { fillWeek } = await import('../src/providers/kamis.mjs');
  const rows = [
    { category: '채소', name: '배추', kind: '가을', unit: '1포기', price: 3000, week: null },
    { category: '축산', name: '소', kind: '등심', unit: '100g', price: 16000, week: 15000 },
    { category: '수산', name: '갈치', kind: '국산', unit: '1마리', price: 12000, week: null },
  ];
  const asked = [];
  const old = { '2026-12-04': [], '2026-12-03': [{ category: '채소', name: '배추', kind: '가을', unit: '1포기', price: 2500 }, { category: '수산', name: '갈치', kind: '국산', unit: '1마리', price: 9000 }] };
  await fillWeek(rows, '2026-12-11', async (d) => { asked.push(d); return old[d] || []; });
  assert.deepEqual(asked, ['2026-12-04', '2026-12-03']);
  assert.deepEqual(rows.map((r) => r.week), [2500, 15000, 9000]);
});

test('recall.foreign: 첫 쪽이 다른 종류(0502·0504)만이어도 다음 쪽에서 해외리콜을 찾는다', async () => {
  const { foreign } = await import('../src/providers/recall.mjs');
  const item = (kind, day, n) => `<content><recallSn>S${n}</recallSn><cntntsId>${kind}</cntntsId><productNm>P</productNm><aditfield13>어린이 장난감 ${n}</aditfield13><makr>중국</makr><shrtcomCn>질식 위험으로 리콜</shrtcomCn><infoCreatInstt>CPSC</infoCreatInstt><recallPublictBgnde>${day}</recallPublictBgnde></content>`;
  const page = (body) => `<?xml version="1.0"?><r><code>00</code><codeMsg>정상</codeMsg>${body}</r>`;
  const pages = [
    page(item('0504', '20261210', 1) + item('0502', '20261210', 2)),
    page(item('0501', '20261119', 3) + item('0501', '20261118', 4)),
    page(item('0501', '20261101', 5)),
  ];
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => { const p = Number(new URL(url).searchParams.get('pageNo')); return { ok: true, status: 200, text: async () => pages[p - 1] || page('') }; };
  try {
    const r = await foreign({ CONSUMER24_FOREIGN_KEY: 'k' }, { now: new Date('2026-12-16T03:00:00Z') });
    assert.deepEqual(r.items.map((x) => x.sn), ['S3', 'S4']);
    assert.equal(r.until, '2026-11-19');
  } finally { globalThis.fetch = real; }
});

test('recall.normalize: 여러 겹 recallImgUrls 에서 첫 사진 주소를 https 로', async () => {
  const { normalize } = await import('../src/providers/recall.mjs');
  const xml = `<content><recallSn>S1</recallSn><cntntsId>0501</cntntsId><aditfield13>오븐</aditfield13><shrtcomCn>화상 위험으로 리콜</shrtcomCn><recallPublictBgnde>20261119</recallPublictBgnde>
    <recallImgUrls>
      <recallImgUrls>http://www.consumer.go.kr/openapi/recall/contents/recallApiImage.do?atchmnflId=111</recallImgUrls>
      <recallImgUrls>http://www.consumer.go.kr/openapi/recall/contents/recallApiImage.do?atchmnflId=222</recallImgUrls>
    </recallImgUrls></content>`;
  assert.equal(normalize(xml)[0].image, 'https://www.consumer.go.kr/openapi/recall/contents/recallApiImage.do?atchmnflId=111');
  assert.equal(normalize(xml.replace(/<recallImgUrls>[\s\S]*<\/recallImgUrls>/, ''))[0].image, '');
});

test('kamis retry·eachCategory: 5xx 는 다시, 안 되는 부류만 빼고, 전부 실패면 오류', async () => {
  const { retry, eachCategory } = await import('../src/providers/kamis.mjs');
  let n = 0;
  assert.equal(await retry(async () => { if (++n < 3) throw Object.assign(new Error('HTTP 500'), { retry: true }); return 'ok'; }, { wait: 1 }), 'ok');
  n = 0;
  await assert.rejects(retry(async () => { n++; throw Object.assign(new Error('HTTP 401'), { retry: false }); }, { wait: 1 }), /401/);
  assert.equal(n, 1);
  const warn = console.warn; console.warn = () => {};
  try {
    const rows = await eachCategory(['200', '400', '500'], async (c) => { if (c === '400') throw new Error('HTTP 500'); return [{ category: c }]; }, { gap: 0 });
    assert.deepEqual(rows.map((r) => r.category), ['200', '500']);
    await assert.rejects(eachCategory(['200', '400'], async () => { throw new Error('HTTP 500'); }, { gap: 0 }), /500/);
  } finally { console.warn = warn; }
});

test('tiktok.enabled: TIKTOK_API=off 면 키가 있어도 끔', async () => {
  const { enabled } = await import('../src/upload/tiktok.mjs');
  const keys = { TIKTOK_CLIENT_KEY: 'a', TIKTOK_CLIENT_SECRET: 'b', TIKTOK_REFRESH_TOKEN: 'c' };
  assert.equal(enabled(keys), true);
  assert.equal(enabled({ ...keys, TIKTOK_API: 'off' }), false);
});
