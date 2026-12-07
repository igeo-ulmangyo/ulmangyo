// 가격 기록 (12/7, ⑧ 최저가 갱신용): 매일 키워드마다 알리 검색 상위 상품의 가격을 data/prices.json 에 쌓고,
// 오늘 가격이 최근 기록 중 가장 싼 상품을 찾는다.
// - 알리만 기록한다. 11번가는 약관 6조④(데이터 복제·저장 금지) 소지가 있어 저장하지 않고, 쿠팡은 키가 없다
// - 검색 API 가격(target_sale_price = 가장 싼 옵션 가격)만 쓴다. productdetail.get 은 같은 상품도 다른 옵션 가격을 줘서(12/7 확인)
//   섞으면 '가짜 하락'이 생긴다
// - 같은 상품 번호끼리만 비교한다 (다른 상품과 '같은 제품' 단정 금지 규칙과 같은 취지)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './env.mjs';
import { relevance, proofOf } from './pick.mjs';

export const FILE = join(ROOT, 'data', 'prices.json');
export const KEEP_DAYS = 30; // 이보다 오래된 기록은 버린다
const PER_KEYWORD = 10; // 키워드마다 추적할 상품 수

export const productId = (url) => url?.match(/item\/(\d+)\.html/)?.[1] || null;
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};
const dayDiff = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000);

export function readPrices(file = FILE) {
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { products: {} };
}
export function writePrices(db, file = FILE) {
  writeFileSync(file, JSON.stringify(db) + '\n');
}

// 키워드 검색 결과 → 추적할 상품 (관련 있고, 부품 미끼가 아니고, 많이 팔린 순 10개)
export function trackable(items, keyword) {
  const rel = items.filter((p) => productId(p.url) && p.price > 0 && relevance(p.title, keyword) >= 0.6);
  const mid = median(rel.map((p) => p.price));
  return rel.filter((p) => p.price >= mid * 0.25)
    .sort((a, b) => (proofOf(b) ?? -1) - (proofOf(a) ?? -1))
    .slice(0, PER_KEYWORD);
}

// 하루치 기록을 db 에 넣는다 (같은 날 다시 돌면 덮어씀). 다른 키워드가 먼저 잡은 상품은 그 키워드를 유지
export function record(db, keyword, items, date) {
  db.products ||= {};
  for (const p of items) {
    const id = productId(p.url);
    const cur = db.products[id] || { kw: keyword, hist: {} };
    db.products[id] = { ...cur, title: p.title, image: p.image || cur.image, url: `https://ko.aliexpress.com/item/${id}.html`, sold: p.sold ?? cur.sold ?? null, hist: { ...cur.hist, [date]: p.price } };
  }
  return db;
}

// KEEP_DAYS 넘은 기록·기록이 없어진 상품 정리
export function prune(db, today) {
  for (const [id, p] of Object.entries(db.products || {})) {
    p.hist = Object.fromEntries(Object.entries(p.hist).filter(([d]) => dayDiff(today, d) < KEEP_DAYS));
    if (!Object.keys(p.hist).length) delete db.products[id];
  }
  db.updated = today;
  return db;
}

// 오늘 가격이 지난 기록(minDays 일 이상) 중 가장 낮고, 평소(지난 기록의 중간값)보다 minPct% 이상 싼 상품.
// maxPct 넘게 떨어진 건 옵션 구성이 바뀐 것일 수 있어 뺀다. 키워드마다 1개, 많이 떨어진 순
export function drops(db, today, { minDays = 7, minPct = 15, maxPct = 70, top = 3 } = {}) {
  const out = [];
  for (const [id, p] of Object.entries(db.products || {})) {
    const price = p.hist?.[today];
    if (!price) continue;
    const before = Object.entries(p.hist).filter(([d]) => d < today).map(([, v]) => v);
    if (before.length < minDays) continue;
    const usual = median(before);
    const low = Math.min(...before);
    const pct = Math.round((1 - price / usual) * 100);
    if (price < low && pct >= minPct && pct <= maxPct) {
      out.push({ id, kw: p.kw, title: p.title, image: p.image, url: p.url, sold: p.sold, price, usual, low, pct, days: before.length + 1 });
    }
  }
  const seen = new Set();
  return out.sort((a, b) => b.pct - a.pct).filter((d) => !seen.has(d.kw) && seen.add(d.kw)).slice(0, top);
}
