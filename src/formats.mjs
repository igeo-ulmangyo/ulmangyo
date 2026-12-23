// ① 외 글 형식: 단독(①의 1곳 대체), ② 퀴즈, ④ 5만 원 장바구니, ⑤ 유행템, ⑥ 최저가의 배신
// 모두 { body, replies: string[], linked: string[] } 를 돌려준다. 가격·판매량은 API 값만 쓴다.
import { PLATFORM, ORDER, won, len, lines, checkLimit, disclosure, kstStamp, THREADS_LIMIT } from './compose.mjs';

const present = (picks) => ORDER.filter((p) => picks[p]);
const linkedOf = (picks) => present(picks).filter((p) => picks[p].affiliateUrl);
const short = (s, n = 22) => ([...s].length > n ? [...s].slice(0, n - 1).join('') + '…' : s);
const pct = (a, b) => Math.round((1 - a / b) * 100);

function finish(body, replies, linked) {
  checkLimit('본문', body);
  replies.forEach((r, i) => checkLimit(`댓글${i + 1}`, r));
  return { body, replies, linked };
}

// 링크 댓글: 한 댓글이 500자를 넘으면 여러 개로 나눈다
function packReplies(blocks) {
  const out = [];
  let cur = '';
  for (const b of blocks) {
    const next = cur ? `${cur}\n\n${b}` : b;
    if (len(next) > THREADS_LIMIT && cur) { out.push(cur); cur = b; } else cur = next;
  }
  if (cur) out.push(cur);
  return out;
}

const linkReplies = (picks, linked) =>
  packReplies(linked.map((p) => `${PLATFORM[p].mark} ${PLATFORM[p].name} ${won(picks[p].price)}\n${picks[p].affiliateUrl}`));

// ①을 2곳 비교할 수 없을 때(예: 쿠팡 키 없음): 한 플랫폼 최저가 vs 검색 상위 중간 가격
export function composeSingle(keyword, picks, stats, { now = new Date() } = {}) {
  const [p] = present(picks);
  if (!p) return { skip: '상품 없음' };
  const it = picks[p];
  const mid = stats[p]?.median;
  const linked = linkedOf(picks);
  const cheaper = mid && it.price < mid ? pct(it.price, mid) : 0;
  const body = lines(
    disclosure(linked), linked.length ? '' : null,
    `${keyword}, ${PLATFORM[p].name}에선 얼마?`,
    `(${kstStamp(now)} 기준 · 검색 상위 상품 최저가 · 배송비·쿠폰 제외)`,
    '',
    `${PLATFORM[p].mark} ${PLATFORM[p].name} 최저 ${won(it.price)}${it.shipping ? ' · ' + it.shipping : ''}`,
    mid ? `검색 상위 ${stats[p].count}개 중간 가격은 ${won(mid)}` : null,
    '',
    cheaper >= 10 ? `👉 중간 가격보다 ${cheaper}% 저렴 (구성·옵션은 꼭 확인)` : '👉 구성·옵션은 꼭 확인',
    linked.length ? '링크는 댓글에 👇' : null,
  );
  return finish(body, linkReplies(picks, linked), linked);
}

// ⑥ 최저가의 배신: 최저가 vs 중간 가격 + 결제 전 체크리스트
export const CHECKLIST = [
  '옵션 고르면 가격이 바뀌지 않는지',
  '배송비 포함 금액 (무료배송 조건)',
  '구성·수량이 같은지 (1개 vs 세트)',
  '쿠폰 조건 (최소 금액·결제 수단)',
  '해외배송은 반품 배송비가 비쌈',
];

export function composeBetrayal(keyword, picks, stats, { now = new Date() } = {}) {
  const ps = present(picks);
  if (!ps.length) return { skip: '상품 없음' };
  const linked = linkedOf(picks);
  const rows = ps.map((p) => {
    const mid = stats[p]?.median;
    return `${PLATFORM[p].mark} ${PLATFORM[p].name} 최저 ${won(picks[p].price)}${mid ? ` (중간 가격 ${won(mid)})` : ''}`;
  });
  const gaps = ps.filter((p) => stats[p]?.median).map((p) => pct(picks[p].price, stats[p].median));
  const maxGap = gaps.length ? Math.max(...gaps) : 0;
  const body = lines(
    disclosure(linked), linked.length ? '' : null,
    `${keyword}, 최저가만 보고 사면 안 되는 이유`,
    `(${kstStamp(now)} 기준 · 검색 상위 상품 기준)`,
    '',
    ...rows,
    '',
    maxGap >= 30 ? `최저가가 중간 가격보다 ${maxGap}% 싸면 일단 의심 ✋` : '싸 보여도 결제 직전 금액은 다를 수 있어요 ✋',
    '결제 전 체크',
    ...CHECKLIST.map((c) => `✔ ${c}`),
    linked.length ? '\n링크는 댓글에 👇' : null,
  );
  return finish(body, linkReplies(picks, linked), linked);
}

// ② 가격 맞히기 퀴즈 (링크·대가성 문구 없음). 정답은 댓글
function rng(seedText) {
  let h = 2166136261;
  for (const c of seedText) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

// 오답은 정답과 끝자리를 맞춰 티가 덜 나게 한다
// 보기: 정답과 거리가 있는 그럴듯한 가격 3개. 정답보다 싼 보기도 섞는다.
// 끝자리로 정답이 티 나지 않게: 같은 끝자리 반복(778·1,778·2,778) 금지, 단위는 정답과 맞춘다(778 이면 보기도 1원 단위, 7,400 이면 100원 단위)
export function quizOptions(price, seedText) {
  const rand = rng(seedText);
  let g = 1;
  while (price % (g * 10) === 0 && g < 1000) g *= 10;
  const mults = [0.45, 0.65, 1.5, 1.9, 2.6].sort(() => rand() - 0.5).slice(0, 3);
  const set = new Set([price]);
  for (const m of mults) {
    let d = Math.max(g, Math.round((price * m * (0.95 + rand() * 0.1)) / g) * g);
    if ((d / g) % 10 === 0) d += g * (1 + Math.floor(rand() * 9)); // 정답이 778 처럼 안 둥글면 보기도 안 둥글게
    while ([...set].some((x) => Math.abs(x - d) < price * 0.15)) d += Math.max(g, Math.round((price * 0.2) / g) * g);
    set.add(d);
  }
  const opts = [...set].sort((a, b) => a - b);
  return { opts, answer: opts.indexOf(price) };
}

const NUM = ['①', '②', '③', '④'];

export function composeQuiz(keyword, picks, { now = new Date() } = {}) {
  // 알리가 있으면 알리(가격 차이가 커서 퀴즈가 재밌음), 없으면 아무 플랫폼
  const p = picks.aliexpress ? 'aliexpress' : present(picks)[0];
  if (!p) return { skip: '상품 없음' };
  const price = picks[p].price;
  const { opts, answer } = quizOptions(price, keyword + kstStamp(now));
  const body = lines(
    `🤔 가격 맞히기`,
    `${PLATFORM[p].name}에서 '${keyword}' 검색하면 최저가는 얼마일까?`,
    '',
    opts.map((o, i) => `${NUM[i]} ${won(o)}`).join('\n'),
    '',
    '댓글로 번호 남겨 주세요. 정답은 답글에 👇',
  );
  const reply = lines(
    `정답은 ${NUM[answer]} ${won(price)}`,
    `(${kstStamp(now)} 기준 ${PLATFORM[p].name} 검색 상위 상품 최저가 · 배송비·쿠폰 제외)`,
  );
  return finish(body, [reply], []);
}

// 점심 투표 (Threads 2번째 글, 링크 없음): 가격 맞히기를 Threads 투표로. 정답은 저녁 게시 때 댓글로 (pollAnswer)
export function composePoll(keyword, picks, { now = new Date() } = {}) {
  const p = picks.aliexpress ? 'aliexpress' : present(picks)[0];
  if (!p) return { skip: '상품 없음' };
  const price = picks[p].price;
  const { opts, answer } = quizOptions(price, 'poll' + keyword + kstStamp(now));
  const body = lines(
    `🤔 이거 얼마 같노?`,
    `${PLATFORM[p].name}에서 '${keyword}' 검색하면 최저가가 얼마게?`,
    '',
    '찍어 보고, 정답은 저녁 6시 반쯤 댓글로 알려 줄게 👇',
  );
  const post = finish(body, [], []);
  return { ...post, poll: { options: opts.map(won), answer, price, platform: PLATFORM[p].name, stamp: kstStamp(now) } };
}

export function pollAnswer(poll) {
  return lines(
    `정답은 ${poll.options[poll.answer]}! 맞힌 사람 손 🙋`,
    `(${poll.stamp} 기준 ${poll.platform} 검색 상위 상품 최저가 · 배송비·쿠폰 제외)`,
  );
}

// ⑤ 유행템: 알리 인기 상품 TOP3 (+ 쿠팡에 비슷한 상품이 있으면 최저가)
export function composeTrending(keyword, hotItems, picks, { now = new Date(), sale = null } = {}) {
  const top = hotItems.slice(0, 3);
  if (!top.length) return { skip: '인기 상품 없음' };
  const coupang = picks.coupang;
  const linkedPlatforms = [
    ...(coupang?.affiliateUrl ? ['coupang'] : []),
    ...(top.some((t) => t.affiliateUrl) ? ['aliexpress'] : []),
  ];
  const body = lines(
    disclosure(linkedPlatforms), linkedPlatforms.length ? '' : null,
    sale ? `🔥 ${sale} 기간, 알리에서 많이 팔리는 '${keyword}' TOP${top.length}` : `요즘 알리에서 많이 팔리는 '${keyword}' TOP${top.length}`,
    `(${kstStamp(now)} 기준 · ${top.some((t) => t.sold) ? '최근 판매 많은 순' : '알리 인기상품'}${sale ? ' · 세일가는 시간대별로 바뀔 수 있어요' : ''})`,
    '',
    ...top.map((t, i) => `${i + 1}. ${short(t.title)}\n   ${won(t.price)}${t.sold ? ` · 판매 ${t.sold.toLocaleString('ko-KR')}개` : ''}`),
    coupang ? `\n🟦 쿠팡 비슷한 상품 최저 ${won(coupang.price)}${coupang.shipping ? ' · ' + coupang.shipping : ''}` : null,
    coupang ? '※ 같은 제품이라는 뜻은 아니에요. 사양·구성은 링크에서 확인' : null,
    linkedPlatforms.length ? '\n링크는 댓글에 👇' : null,
  );
  const blocks = top.filter((t) => t.affiliateUrl).map((t, i) => `${i + 1}. ${won(t.price)}\n${t.affiliateUrl}`);
  if (coupang?.affiliateUrl) blocks.push(`🟦 쿠팡 ${won(coupang.price)}\n${coupang.affiliateUrl}`);
  return finish(body, packReplies(blocks), linkedPlatforms);
}

// ⑧ 최저가 갱신 (12/7): 이 계정이 매일 기록한 알리 검색 가격(data/prices.json) 중 오늘이 가장 싼 상품. 같은 상품 번호끼리만 비교
export function composeDrop(items, { now = new Date() } = {}) {
  if (items.length < 2) return { skip: '최저가 갱신 상품 2개 미만' };
  const linked = items.some((t) => t.affiliateUrl) ? ['aliexpress'] : [];
  const days = Math.max(...items.map((t) => t.days));
  const body = lines(
    disclosure(linked), linked.length ? '' : null,
    `🔻 알리 최저가 갱신 TOP${items.length}`,
    `(${kstStamp(now)} 기준 · 이 계정이 매일 기록한 최근 ${days}일 가격 중 오늘이 제일 쌈)`,
    '',
    ...items.map((t, i) => `${i + 1}. ${short(t.title)} (${t.kw})\n   ${won(t.price)} ← 평소 ${won(t.usual)} ▼${t.pct}%`),
    '',
    '※ 알리 검색 가격(가장 싼 옵션) 기준 · 쿠폰·환율·시간대에 따라 바뀔 수 있어요',
    linked.length ? '\n링크는 댓글에 👇' : null,
  );
  const blocks = items.filter((t) => t.affiliateUrl).map((t, i) => `${i + 1}. ${t.kw} ${won(t.price)}\n${t.affiliateUrl}`);
  return finish(body, packReplies(blocks), linked);
}

// ④ 5만 원 장바구니: 테마 키워드를 순서대로 담아 5만 원 안에서 몇 개 담기나
export const BUDGET = 50000;

export function fillBasket(itemsByKeyword, budget = BUDGET) {
  const cart = [];
  let total = 0;
  for (const [keyword, it] of itemsByKeyword) {
    if (it && total + it.price <= budget) { cart.push({ keyword, ...it }); total += it.price; }
  }
  return { cart, total };
}

// baskets: { coupang: {cart,total}, aliexpress: {cart,total} }
export function composeBasket(theme, baskets, { now = new Date() } = {}) {
  const ps = ORDER.filter((p) => baskets[p]?.cart.length);
  if (!ps.length) return { skip: '담을 상품 없음' };
  const linked = ps.filter((p) => baskets[p].cart.some((c) => c.affiliateUrl));
  const rows = ps.flatMap((p) => [
    `${PLATFORM[p].mark} ${PLATFORM[p].name} ${baskets[p].cart.length}개 · ${won(baskets[p].total)}`,
    ...baskets[p].cart.map((c) => `  ${c.keyword} ${won(c.price)}`),
  ]);
  let verdict = null;
  if (ps.length >= 2) {
    const [a, b] = [...ps].sort((x, y) => baskets[y].cart.length - baskets[x].cart.length);
    const diff = baskets[a].cart.length - baskets[b].cart.length;
    verdict = diff > 0 ? `👉 같은 5만 원이면 ${PLATFORM[a].name}에서 ${diff}개 더` : '👉 담기는 개수는 같아요. 배송 속도로 고르기';
  }
  const body = lines(
    disclosure(linked), linked.length ? '' : null,
    `5만 원으로 ${theme} 채우기, 몇 개 담길까?`,
    `(${kstStamp(now)} 기준 · 검색 상위 상품 최저가 · 배송비 제외)`,
    '',
    ...rows,
    verdict ? '' : null,
    verdict,
    linked.length ? '링크는 댓글에 👇' : null,
  );
  const blocks = linked.flatMap((p) =>
    baskets[p].cart.filter((c) => c.affiliateUrl).map((c) => `${PLATFORM[p].mark} ${c.keyword}\n${c.affiliateUrl}`));
  return finish(body, packReplies(blocks), linked);
}

// ⑦ 장바구니 물가 (일요일, 링크 없음): KAMIS 소매가격의 1주 전 대비 오른 것·내린 것 TOP3. 출처 표기
export const itemLabel = (r) => (r.kind && r.kind !== r.name ? `${r.name}(${r.kind})` : r.name);
export function marketMoves(rows, { top = 3, min = 3 } = {}) {
  const moved = rows.filter((r) => r.week).map((r) => ({ ...r, pct: Math.round((r.price / r.week - 1) * 100) }));
  return {
    up: moved.filter((r) => r.pct >= min).sort((a, b) => b.pct - a.pct).slice(0, top),
    down: moved.filter((r) => r.pct <= -min).sort((a, b) => a.pct - b.pct).slice(0, top),
  };
}

export function composeMarket(region, rows, { now = new Date(), source } = {}) {
  const { up, down } = marketMoves(rows);
  if (up.length + down.length < 3) return { skip: '1주 전과 비교해 크게 바뀐 품목이 3개 미만' };
  const day = rows.find((r) => r.day)?.day;
  const row = (r) => `${itemLabel(r)} ${r.unit} ${won(r.price)} ${r.pct > 0 ? '▲' : '▼'}${Math.abs(r.pct)}%`;
  const body = lines(
    `이번 주 ${region} 장바구니, 뭐가 올랐노?`,
    `(${day ? day.replace(/^\d{4}-0?(\d+)-0?(\d+)$/, '$1/$2') + ' 조사' : kstStamp(now) + ' 기준'} · ${region} 소매가격 · 1주 전과 비교)`,
    up.length ? '' : null, up.length ? '📈 오른 것' : null, ...up.map(row),
    down.length ? '' : null, down.length ? '📉 내린 것' : null, ...down.map(row),
    '',
    down.length ? `👉 이번 주 장보기는 ${itemLabel(down[0])} 쪽이 이득` : '👉 이번 주는 오른 품목 위주라 장보기 전 한 번 더 비교',
    source === 'atprice' ? '출처: 한국농수산식품유통공사 (공공데이터포털)' : '출처: 한국농수산식품유통공사 KAMIS',
  );
  return finish(body, [], []);
}

// ⑨ 해외직구 리콜 TOP3 (12/11, 수요일 점심 — 링크 없음). 소비자24(한국소비자원) 해외리콜 요약을 그대로, 판매처 단정 없이
const RECALL_SOURCE = { CPSC: '미국 CPSC', 'Safety Gate': '유럽 Safety Gate', ACCC: '호주 ACCC', TGA: '호주 TGA', MBIE: '뉴질랜드 MBIE', 'Health Canada': '캐나다 보건부', CTSI: '영국 CTSI', OPSS: '영국 OPSS', 'Rappel Consommateur': '프랑스 Rappel Conso' };
export const recallSource = (s) => RECALL_SOURCE[s] || s || '해외 기관';
const recallLine = (r, i) => lines(
  `${['1️⃣', '2️⃣', '3️⃣'][i]} ${r.desc}${r.country && !/알수없음|선택/.test(r.country) ? ` (${r.country}산)` : ''}`,
  `→ ${r.reason} (${recallSource(r.source)})`,
);
export function composeRecall(items, { since, until } = {}) {
  if (items.length < 2) return { skip: '이번 주 해외리콜 2건 미만' };
  const md = (d) => d.replace(/^\d{4}-0?(\d+)-0?(\d+)$/, '$1/$2');
  const build = (list) => lines(
    `🚨 해외직구 리콜 TOP${list.length}`,
    `(소비자원 ${since ? md(since) + '~' : ''}${until ? md(until) : ''} 공개분 · 해외에서 리콜된 제품)`,
    '',
    ...list.flatMap((r, i) => [recallLine(r, i), '']),
    '집에 비슷한 게 있으면 사용을 멈추고 구매처에 문의하세요.',
    '직구할 땐 제품명·모델명으로 리콜 이력 한 번 검색!',
    '출처: 소비자24 해외리콜 정보 (한국소비자원)',
  );
  // 500자 넘으면 개수를 줄인다
  for (let n = items.length; n >= 2; n--) {
    const body = build(items.slice(0, n));
    if (len(body) <= THREADS_LIMIT) return { ...finish(body, [], []), count: n };
  }
  return { skip: '리콜 글이 500자를 넘음' };
}

// 국내 리콜 TOP3 (12/23, 토요일 점심 — 링크 없음). 소비자24 공산품 리콜 정보를 그대로, 업체명은 공개된 리콜 공지 그대로
const recallKrLine = (r, i) => lines(
  `${['1️⃣', '2️⃣', '3️⃣'][i]} ${r.desc}${r.company ? ` (${r.company})` : ''}`,
  `→ ${r.reason}`,
);
export function composeRecallKr(items, { since, until } = {}) {
  if (items.length < 2) return { skip: '국내 리콜 2건 미만' };
  const md = (d) => d.replace(/^\d{4}-0?(\d+)-0?(\d+)$/, '$1/$2');
  const build = (list) => lines(
    `🚨 국내 리콜 TOP${list.length}`,
    `(소비자24 ${since ? md(since) + '~' : ''}${until ? md(until) : ''} 공개분 · 국내에서 리콜된 제품)`,
    '',
    ...list.flatMap((r, i) => [recallKrLine(r, i), '']),
    '집에 같은 제품이 있으면 사용을 멈추고 업체·구매처에 문의하세요.',
    '출처: 소비자24 리콜정보 (한국소비자원)',
  );
  for (let n = items.length; n >= 2; n--) {
    const body = build(items.slice(0, n));
    if (len(body) <= THREADS_LIMIT) return { ...finish(body, [], []), count: n };
  }
  return { skip: '국내 리콜 글이 500자를 넘음' };
}
