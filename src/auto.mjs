// 요일별 편성 → 키워드 고르기 → 데이터 모으기 → 글 만들기. 플랫폼이 부족하면 가능한 형식으로 대체한다.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './env.mjs';
import * as aliexpress from './providers/aliexpress.mjs';
import * as coupang from './providers/coupang.mjs';
import * as kamis from './providers/kamis.mjs';
import * as atprice from './providers/atprice.mjs';
import * as elevenst from './providers/elevenst.mjs';
import * as recall from './providers/recall.mjs';
import { summarize, relevance } from './pick.mjs';
import { composeCompare } from './compose.mjs';
import { composeSingle, composeBetrayal, composeQuiz, composeTrending, composeBasket, fillBasket, composeMarket, composePoll, composeDrop, composeRecall, composeRecallKr } from './formats.mjs';
import { readPrices, writePrices, trackable, record, prune, drops } from './prices.mjs';

// 네이버 쇼핑 검색 API 는 2026-07-31 종료(SE05) → 제외. providers/naver.mjs 는 대체 API 가 생길 때를 위해 남겨 둠
export const PROVIDERS = [coupang, elevenst, aliexpress];
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));

// 0=일 … 6=토 (KST)
export const PLAN = {
  0: { format: 'market' }, // ⑦ 장바구니 물가 (링크 없음). KAMIS 키 없으면 쉰다
  1: { format: 'compare', category: '스마트폰 액세서리' },
  2: { format: 'betrayal', category: '자취·생활 꿀템' },
  3: { format: 'quiz', category: '공산품' },
  4: { format: 'drop', category: 'PC 주변기기·데스크테리어' }, // ⑧ 최저가 갱신 (12/7). 갱신 상품이 2개 미만이면 이 카테고리 ① 비교
  5: { format: 'basket' },
  6: { format: 'trending', category: 'SNS 유행템' },
};

const kst = (d) => new Date(d.getTime() + 9 * 3600 * 1000);

// 11월 넷째 금요일 (UTC 날짜 객체, 연도 y)
function blackFriday(y) {
  const first = new Date(Date.UTC(y, 10, 1)).getUTCDay(); // 0=일
  return new Date(Date.UTC(y, 10, 1 + ((5 - first + 7) % 7) + 21));
}

// 오늘(KST)이 대형 세일 기간이면 세일 이름, 아니면 null
export function saleOn(now, config = readJson(join(ROOT, 'config', 'sales.json'))) {
  const today = kstDate(now);
  const y = Number(today.slice(0, 4));
  const day = (d) => d.toISOString().slice(0, 10);
  for (const s of config.sales || []) {
    let from, to;
    if (s.type === 'fixed') { from = `${y}-${s.from}`; to = `${y}-${s.to}`; }
    else if (s.type === 'blackfriday') {
      const bf = blackFriday(y).getTime();
      from = day(new Date(bf - 3 * 86400000)); to = day(new Date(bf + 3 * 86400000));
    } else continue;
    if (today >= from && today <= to) return s.name;
  }
  for (const d of config.dates || []) if (today >= d.from && today <= d.to) return d.name;
  return null;
}
export const kstDate = (d) => kst(d).toISOString().slice(0, 10);
export const kstDay = (d) => kst(d).getUTCDay();
const weekIndex = (d) => Math.floor((kst(d).getTime() / 86400000 + 3) / 7); // 월요일 시작 주 번호

export function readHistory(file = join(ROOT, 'data', 'posted.jsonl')) {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
}

// 21일 안에 안 쓴 키워드 중 가장 오래전에 쓴 것(안 쓴 것 우선). 전부 최근에 썼으면 그중 가장 오래된 것
export function orderKeywords(list, history, now, avoidDays = 21) {
  const last = new Map();
  for (const h of history) if (h.keyword) last.set(h.keyword, Math.max(last.get(h.keyword) || 0, Date.parse(h.at)));
  const cutoff = now.getTime() - avoidDays * 86400000;
  return [...list]
    .map((k, i) => ({ k, i, t: last.get(k) || 0 }))
    .sort((a, b) => (a.t > cutoff) - (b.t > cutoff) || a.t - b.t || a.i - b.i)
    .map((x) => x.k);
}

export async function gather(keyword, env, { mock = false } = {}) {
  const picks = {};
  const stats = {};
  const notes = [];
  for (const p of PROVIDERS) {
    let items;
    if (mock) {
      const fx = join(ROOT, 'fixtures', `${p.id}.json`);
      if (!existsSync(fx)) continue; // 샘플이 없는 플랫폼(11번가)은 샘플 실행에서 뺀다
      items = p.normalize(readJson(fx));
    }
    else if (!p.enabled(env)) { notes.push(`${p.id}: 키 없음 → 건너뜀`); continue; }
    else {
      try { items = await p.search(keyword, env); }
      catch (e) { notes.push(`${p.id}: 오류 → 건너뜀 (${e.message.slice(0, 200)})`); continue; }
    }
    // 샘플 데이터는 키워드와 상관없는 고정 상품이라 관련도 검사를 끈다
    const s = summarize(items, keyword, mock ? { minRelevance: 0 } : undefined);
    if (s) { picks[p.id] = s.pick; stats[p.id] = { median: s.median, count: s.count }; }
    else notes.push(`${p.id}: '${keyword}'에 맞는 상품 없음`);
  }
  return { picks, stats, notes };
}

// 세일 특집은 요일 카테고리(없으면 전체)에서 키워드를 고른다
// 시즌(크리스마스·새해 준비 등, config/seasons.json): 기간 안이면 { name, keywords, basket }
export function seasonOn(now, config = readJson(join(ROOT, 'config', 'seasons.json'))) {
  const md = kstDate(now).slice(5);
  return (config.seasons || []).find((s) => (s.from <= s.to ? md >= s.from && md <= s.to : md >= s.from || md <= s.to)) || null;
}
// 카테고리 키워드 앞에 시즌 키워드를 붙인다 (안 쓴 키워드끼리는 앞쪽이 먼저 뽑힘)
export function withSeason(category, kwConfig, season) {
  const base = category ? kwConfig[category] || [] : allKeywords(kwConfig);
  const extra = season ? (category ? season.keywords[category] || [] : Object.values(season.keywords).flat()) : [];
  return [...new Set([...extra, ...base])];
}
const allKeywords = (kw) => Object.entries(kw).filter(([k]) => !k.startsWith('_')).flatMap(([, v]) => v);

export const MIN_TRENDING_SOLD = 10;
export const bySold = (a, b) => (b.sold ?? -1) - (a.sold ?? -1);

async function hotItems(keyword, env, { mock }) {
  if (mock) return aliexpress.normalize(readJson(join(ROOT, 'fixtures', 'aliexpress-hot.json')));
  if (!aliexpress.enabled(env)) return [];
  // 알리가 이미 키워드로 걸렀으니 관련도 기준을 조금 낮춘다. sort=LAST_VOLUME_DESC 를 줘도 판매량순이 아니라서(12/7 확인) 직접 판매 많은 순으로
  return (await aliexpress.hot(keyword, env)).filter((it) => relevance(it.title, keyword) >= 0.5).sort(bySold);
}

// 한 키워드로 해당 형식의 글을 만든다. 데이터가 부족하면 { skip }
export async function buildPost(format, keyword, env, { mock = false, now = new Date(), sale = null } = {}) {
  const notes = [];
  if (format === 'trending') {
    let hot = [];
    try { hot = await hotItems(keyword, env, { mock }); } catch (e) { notes.push(`aliexpress 인기상품 오류: ${e.message.slice(0, 200)}`); }
    let picks = {};
    if (coupang.enabled(env) || mock) {
      const g = await gather(keyword, env, { mock });
      notes.push(...g.notes);
      picks = g.picks;
    }
    // 12/23: 판매 4개·2개짜리 두 개로 '많이 팔리는 TOP2' 글이 나감 → 판매 10 이상(값 없으면 통과, pick.mjs 와 같은 기준)만 쓰고, 2개 미만이면 건너뜀(다음 키워드)
    if (hot.length) {
      const good = hot.filter((it) => it.sold == null || it.sold >= MIN_TRENDING_SOLD);
      if (good.length < 2) return { format, keyword, sale, post: { skip: `많이 팔리는 상품이 2개 미만(판매 ${MIN_TRENDING_SOLD}+)` }, notes };
      hot = good;
    }
    if (hot.length) return { format, keyword, sale, post: composeTrending(keyword, hot, picks, { now, sale }), data: { hot: hot.slice(0, 3), picks }, notes };
    notes.push('인기상품 없음 → ① 비교로 대체');
    format = 'compare';
  }

  const { picks, stats, notes: n } = await gather(keyword, env, { mock });
  notes.push(...n);
  const count = Object.keys(picks).length;
  if (!count) return { format, keyword, post: { skip: '상품을 가져온 플랫폼이 없음' }, notes };

  let post;
  if (format === 'compare') {
    if (count >= 2) post = composeCompare(keyword, picks, { now });
    else { format = 'single'; post = composeSingle(keyword, picks, stats, { now }); }
  } else if (format === 'betrayal') post = composeBetrayal(keyword, picks, stats, { now });
  else if (format === 'quiz') post = composeQuiz(keyword, picks, { now });
  else if (format === 'single') post = composeSingle(keyword, picks, stats, { now });
  else throw new Error(`알 수 없는 형식: ${format}`);
  return { format, keyword, post, data: { picks, stats }, notes };
}

export async function buildBasket(theme, env, { mock = false, now = new Date() } = {}) {
  const notes = [];
  const byPlatform = {};
  for (const kw of theme.keywords) {
    const g = await gather(kw, env, { mock });
    notes.push(...g.notes);
    for (const [p, it] of Object.entries(g.picks)) (byPlatform[p] ||= []).push([kw, it]);
  }
  const baskets = Object.fromEntries(Object.entries(byPlatform).map(([p, list]) => [p, fillBasket(list)]));
  return { format: 'basket', keyword: theme.name, post: composeBasket(theme.name, baskets, { now }), data: { baskets }, notes };
}

// ⑦ 장바구니 물가: 부산 소매가격 (링크 없는 글). KAMIS 키 있으면 KAMIS(12/6 사용자 결정), 없으면 공공데이터포털(DATA_GO_KR_KEY)
export async function buildMarket(env, { mock = false, now = new Date() } = {}) {
  let m;
  const notes = [];
  const srcs = [kamis, atprice].filter((s) => s.enabled(env)); // 앞이 실패하면 다음 것
  if (mock) m = { region: '부산', rows: Object.entries(readJson(join(ROOT, 'fixtures', 'kamis.json'))).flatMap(([c, j]) => kamis.normalize(j, c)) };
  else if (!srcs.length) return { format: 'market', keyword: '장바구니 물가', post: { skip: '농수산물 가격 키 없음(DATA_GO_KR_KEY·KAMIS) → 일요일 휴식' }, notes };
  else {
    for (const s of srcs) {
      try { m = await s.market(env, { now }); if (m.rows.length) break; notes.push(`${s.id}: 자료 없음`); }
      catch (e) { notes.push(`${s.id} 오류 (${e.message.slice(0, 200)})`); m = null; }
    }
    if (!m?.rows.length) return { format: 'market', keyword: '장바구니 물가', post: { skip: notes.join(' / ') }, notes };
  }
  const keyword = `${m.region} 장바구니 물가`;
  return { format: 'market', keyword, post: composeMarket(m.region, m.rows, { now, source: m.source }), data: { region: m.region, rows: m.rows, source: m.source }, notes };
}

// 가격 기록 (⑧ 최저가 갱신용): 키워드마다 알리 검색 1번 (짧은 링크 변환 없이) → data/prices.json
export async function collectPrices(env, { now = new Date(), db = readPrices() } = {}) {
  if (!aliexpress.enabled(env)) return { db, notes: ['aliexpress 키 없음 → 가격 기록 안 함'] };
  const today = kstDate(now);
  const notes = [];
  let n = 0;
  for (const kw of withSeason(null, readJson(join(ROOT, 'config', 'keywords.json')), seasonOn(now))) {
    try {
      const items = aliexpress.normalize(await aliexpress.request('aliexpress.affiliate.product.query', { keywords: aliexpress.query(kw) }, env));
      const t = trackable(items, kw);
      record(db, kw, t, today);
      n += t.length;
    } catch (e) { notes.push(`'${kw}' 가격 기록 실패: ${e.message.slice(0, 120)}`); }
  }
  prune(db, today);
  writePrices(db);
  notes.unshift(`가격 기록 ${today}: 상품 ${n}개 (추적 중 ${Object.keys(db.products).length}개)`);
  return { db, notes };
}

// ⑧ 최저가 갱신: 오늘 기록이 최근 기록 중 가장 싼 상품 → 짧은 제휴 링크 붙여 글로
export async function buildDrop(env, { now = new Date(), db = readPrices() } = {}) {
  let items = drops(db, kstDate(now));
  if (items.length >= 2 && aliexpress.enabled(env)) items = await aliexpress.shorten(items, env);
  return { format: 'drop', keyword: '최저가 갱신', post: composeDrop(items, { now }), data: { drops: items }, notes: [] };
}

// 오늘 올릴 글 하나. 이미 오늘 올렸으면 { skip }
export async function autoPost(env, { mock = false, now = new Date(), history = readHistory() } = {}) {
  const today = kstDate(now);
  if (history.some((h) => h.slot !== 'lunch' && kstDate(new Date(h.at)) === today)) return { skip: `오늘(${today}) 이미 게시함` };
  let plan = PLAN[kstDay(now)];
  if (!plan) return { skip: '휴식' };
  if (plan.format === 'market') {
    const r = await buildMarket(env, { mock, now });
    return r.post.skip ? { skip: r.post.skip } : r;
  }
  const sale = saleOn(now);
  if (sale) plan = { format: 'trending', category: plan.category, sale };

  if (plan.format === 'drop') {
    if (!mock) {
      const r = await buildDrop(env, { now });
      if (!r.post.skip) return r;
      r.notes.push(`⑧ ${r.post.skip} → ① 비교로`);
    }
    plan = { format: 'compare', category: plan.category };
  }

  if (plan.format === 'basket') {
    const { themes } = readJson(join(ROOT, 'config', 'baskets.json'));
    const theme = seasonOn(now)?.basket || themes[weekIndex(now) % themes.length];
    return buildBasket(theme, env, { mock, now });
  }

  const kwConfig = readJson(join(ROOT, 'config', 'keywords.json'));
  const keywords = withSeason(plan.category, kwConfig, seasonOn(now));
  const tried = [];
  // 상품을 못 찾으면 다음 키워드로 (최대 3번)
  // 점심 투표(링크 없음)가 쓴 키워드도 저녁 링크 글엔 다시 쓸 수 있게 — 같은 날 것만 피함 (시즌 키워드를 투표가 먼저 써 버리는 걸 막음)
  const evening = history.filter((h) => h.slot !== 'lunch' || kstDate(new Date(h.at)) === today);
  for (const kw of orderKeywords(keywords, evening, now).slice(0, plan.format === 'trending' ? 6 : 3)) {
    const r = await buildPost(plan.format, kw, env, { mock, now, sale: plan.sale || null });
    if (!r.post.skip) return { ...r, notes: [...tried, ...r.notes] };
    tried.push(...r.notes, `'${kw}': ${r.post.skip} → 다음 키워드`);
  }
  // 12/23: 팔 만한 상품이 없는 날(판매 낮음 등)은 쉬지 말고 국내 리콜 글로 대체 (링크 없는 글, 아직 안 쓴 리콜이 있을 때만)
  const fb = await recallKrPost(env, { mock, now, history });
  if (!fb.skip) { const { slot, ...rest } = fb; return { ...rest, notes: [...tried, '쓸 키워드 없음 → 국내 리콜로 대체', ...fb.notes] }; }
  return { skip: '쓸 수 있는 키워드 없음', notes: [...tried, `국내 리콜 대체도 불가: ${fb.skip}`] };
}

// 점심 투표 (Threads 2번째 글, 링크·영상 없음, 12/6): 노출을 늘리려고 하루 1개 더. 수요일은 저녁이 퀴즈라 쉰다
export async function lunchPost(env, { mock = false, now = new Date(), history = readHistory() } = {}) {
  const today = kstDate(now);
  if (history.some((h) => h.slot === 'lunch' && kstDate(new Date(h.at)) === today)) return { skip: `오늘(${today}) 점심 글 이미 게시함` };
  if (kstDay(now) === 3) return recallPost(env, { mock, now, history });
  if (kstDay(now) === 6) return recallKrPost(env, { mock, now, history }); // 토요일 점심은 국내 리콜 (12/23)
  const tried = [];
  for (const kw of orderKeywords(withSeason(null, readJson(join(ROOT, 'config', 'keywords.json')), seasonOn(now)), history, now).slice(0, 3)) {
    const { picks, notes } = await gather(kw, env, { mock });
    const post = Object.keys(picks).length ? composePoll(kw, picks, { now }) : { skip: '상품 없음' };
    if (!post.skip) return { format: 'poll', slot: 'lunch', keyword: kw, post, data: { picks, poll: post.poll }, notes: [...tried, ...notes] };
    tried.push(...notes, `'${kw}': ${post.skip} → 다음 키워드`);
  }
  return { skip: '쓸 수 있는 키워드 없음', notes: tried };
}

// ⑨ 수요일 점심 (12/11): 저녁이 퀴즈라 투표 대신 이번 주 해외직구 리콜 TOP3 — 링크 없음, 투표 없음
export async function recallPost(env, { mock = false, now = new Date(), history = readHistory() } = {}) {
  if (mock) return { skip: '리콜 글은 샘플 데이터가 없음' };
  if (!recall.enabled(env)) return { skip: '수요일 점심: CONSUMER24_FOREIGN_KEY 없음 → 쉼' };
  const used = new Set(history.filter((h) => h.format === 'recall').flatMap((h) => (h.data?.items || []).map((r) => r.sn)));
  let got;
  try { got = await recall.foreign(env, { now }); } catch (e) { return { skip: `소비자24 실패: ${e.message.slice(0, 120)}` }; }
  const top = recall.pickTop(got.items, { used });
  const post = composeRecall(top, { since: got.since, until: got.until });
  if (post.skip) return { skip: post.skip };
  const items = top.slice(0, post.count);
  return { format: 'recall', slot: 'lunch', keyword: '해외직구 리콜', post, data: { since: got.since, until: got.until, total: got.items.length, items }, notes: [`소비자24 해외리콜 ${got.since}~${got.until} ${got.items.length}건 → TOP${items.length}`] };
}

// 토요일 점심 (12/23): 국내 공산품 리콜 TOP3 — 링크 없음, 투표 없음. 중국산·직구 한정이 아니라 국내에서 유통된 제품
export async function recallKrPost(env, { mock = false, now = new Date(), history = readHistory() } = {}) {
  if (mock) return { skip: '리콜 글은 샘플 데이터가 없음' };
  if (!recall.goodsEnabled(env)) return { skip: '토요일 점심: CONSUMER24_GOODS_KEY 없음 → 쉼' };
  const used = new Set(history.filter((h) => h.format === 'recallkr').flatMap((h) => (h.data?.items || []).map((r) => r.sn)));
  let got;
  try { got = await recall.goods(env, { now }); } catch (e) { return { skip: `소비자24 실패: ${e.message.slice(0, 120)}` }; }
  const top = recall.pickGoods(got.items, { used });
  const post = composeRecallKr(top, { since: got.since, until: got.until });
  if (post.skip) return { skip: post.skip };
  const items = top.slice(0, post.count);
  return { format: 'recallkr', slot: 'lunch', keyword: '국내 리콜', post, data: { since: got.since, until: got.until, total: got.items.length, items }, notes: [`소비자24 국내 리콜 ${got.since}~${got.until} ${got.items.length}건 → TOP${items.length}`] };
}

// 오늘 점심 투표 중 정답을 아직 안 알린 것 (저녁 게시 때 댓글로 공개)
export const lunchToReveal = (history, now = new Date()) =>
  history.find((h) => h.slot === 'lunch' && h.postId && !h.revealed && kstDate(new Date(h.at)) === kstDate(now));
