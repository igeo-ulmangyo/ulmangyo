import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trackable, record, prune, drops, productId } from '../src/prices.mjs';
import { composeDrop } from '../src/formats.mjs';
import { buildScript } from '../src/video/script.mjs';
import { linksOf } from '../src/links.mjs';
import { headline } from '../src/blog.mjs';
import { THREADS_LIMIT, len } from '../src/compose.mjs';

const item = (id, price, title = '케이블 정리 클립 10개', sold = 50) =>
  ({ platform: 'aliexpress', title, price, url: `https://ko.aliexpress.com/item/${id}.html?x=1`, image: `https://img/${id}.jpg`, sold });
const day = (n) => new Date(Date.UTC(2026, 11, 1 + n)).toISOString().slice(0, 10);

// 같은 상품을 n일 동안 prices 로 기록한 db
function dbWith(series) {
  const db = { products: {} };
  for (const [id, kw, prices] of series) prices.forEach((p, i) => record(db, kw, [item(id, p)], day(i)));
  return db;
}

test('productId: 알리 상품 주소에서 번호', () => {
  assert.equal(productId('https://ko.aliexpress.com/item/1005013676650430.html?pdp=1'), '1005013676650430');
  assert.equal(productId('https://example.com'), null);
});

test('trackable: 관련 없는 것·부품 미끼 빼고 많이 팔린 순', () => {
  const items = [item(1, 3000, '케이블 정리 클립', 5), item(2, 200, '케이블 정리 클립 교체용', 999), item(3, 2500, '마이크 스탠드', 900), item(4, 2800, '케이블 정리 클립 20개', 80)];
  assert.deepEqual(trackable(items, '케이블 정리 클립').map((p) => productId(p.url)), ['4', '1']);
});

test('drops: 7일 넘게 기록됐고 오늘이 가장 싸며 평소보다 15% 이상 싼 것만', () => {
  const db = dbWith([
    ['1', '케이블 정리 클립', [1000, 1000, 1000, 1000, 1000, 1000, 1000, 800]], // ▼20% → O
    ['2', '모니터암', [5000, 5000, 5000, 5000, 5000, 5000, 5000, 4600]], // ▼8% → X (15% 미만)
    ['3', '마우스패드', [2000, 2000, 2000, 2000, 2000, 1500, 2000, 1600]], // 지난 최저 1500 보다 비쌈 → X
    ['4', '보조배터리', [9000, 9000, 9000, 7000]], // 기록 4일 → X
    ['5', '멀티탭', [3000, 3000, 3000, 3000, 3000, 3000, 3000, 600]], // ▼80% → 옵션 바뀐 것 의심 → X
  ]);
  const d = drops(db, day(7));
  assert.deepEqual(d.map((x) => x.id), ['1']);
  assert.equal(d[0].pct, 20);
  assert.equal(d[0].usual, 1000);
  assert.equal(d[0].days, 8);
});

test('drops: 키워드마다 1개, 많이 떨어진 순', () => {
  const s = [1000, 1000, 1000, 1000, 1000, 1000, 1000];
  const db = dbWith([['1', 'A', [...s, 800]], ['2', 'A', [...s, 700]], ['3', 'B', [...s, 750]]]);
  assert.deepEqual(drops(db, day(7)).map((x) => x.id), ['2', '3']);
});

test('prune: 30일 넘은 기록 정리, 기록 없는 상품 삭제', () => {
  const db = { products: { a: { kw: 'x', hist: { '2026-10-01': 1, '2026-12-01': 2 } }, b: { kw: 'y', hist: { '2026-10-01': 1 } } } };
  prune(db, '2026-12-07');
  assert.deepEqual(Object.keys(db.products), ['a']);
  assert.deepEqual(db.products.a.hist, { '2026-12-01': 2 });
});

test('⑧ 최저가 갱신 글·영상·링크·블로그', () => {
  const ds = [
    { id: '1', kw: '케이블 정리 클립', title: '케이블 정리 클립 10개 세트 실리콘', image: 'i', price: 800, usual: 1000, low: 950, pct: 20, days: 8, affiliateUrl: 'https://s.click.aliexpress.com/e/_a' },
    { id: '2', kw: '모니터암', title: '모니터암 싱글 가스 스프링', image: 'j', price: 30000, usual: 40000, low: 35000, pct: 25, days: 10, affiliateUrl: 'https://s.click.aliexpress.com/e/_b' },
  ];
  const now = new Date('2026-12-17T10:00:00Z');
  const post = composeDrop(ds, { now });
  assert.match(post.body.split('\n')[0], /알리익스프레스/); // 대가성 문구 첫 줄
  assert.match(post.body, /평소 1,000원 ▼20%/);
  assert.match(post.body, /최근 10일 가격 중 오늘이 제일 쌈/);
  assert.ok(len(post.body) <= THREADS_LIMIT);
  assert.deepEqual(post.linked, ['aliexpress']);
  assert.match(post.replies[0], /_a[\s\S]*_b/);
  assert.equal(composeDrop(ds.slice(0, 1), { now }).skip, '최저가 갱신 상품 2개 미만');

  const r = { format: 'drop', keyword: '최저가 갱신', post, data: { drops: ds } };
  const sc = buildScript(r, { now });
  assert.equal(sc.scenes[0].lines[0], '▼20%');
  assert.match(sc.title, /최저가 갱신/);
  assert.equal(linksOf({ ...r, at: now.toISOString() }).length, 2);
  assert.match(headline({ ...r, at: now.toISOString() }).title, /최저가 갱신 TOP2/);
});
