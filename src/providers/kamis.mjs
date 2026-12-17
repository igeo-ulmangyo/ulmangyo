// KAMIS 농수산물 가격정보 Open API (한국농수산식품유통공사) — 일별 부류별 소매가격 (action=dailyPriceByCategoryList)
// 키: kamis.or.kr 사용신청 → p_cert_key(인증Key), p_cert_id(요청자 id). 제휴 링크 없음 → 링크 없는 글(⑦ 장바구니 물가)용
// dpr1 조회일, dpr2 1일 전, dpr3 1주일 전, dpr4 2주일 전, dpr5 1개월 전, dpr6 1년 전, dpr7 평년. 값은 "4,500" 같은 문자열, 없으면 "-"
export const id = 'kamis';
const ENDPOINT = 'https://www.kamis.or.kr/service/price/xml.do';
export const CATEGORIES = { 200: '채소', 400: '과일', 500: '축산', 600: '수산' };
export const REGIONS = { 2100: '부산', 1101: '서울' };

export const enabled = (env) => Boolean(env.KAMIS_CERT_KEY && env.KAMIS_CERT_ID);

const num = (s) => {
  const n = Number(String(s ?? '').replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
};

// 응답 JSON → [{ category, name, kind, rank, unit, price, day, week, month, year }]. 같은 품목·품종은 '상품' 등급 우선
export function normalize(json, category, regday) {
  const items = Array.isArray(json?.data?.item) ? json.data.item : [];
  const best = new Map();
  for (const it of items) {
    const row = {
      category: CATEGORIES[category] || String(category),
      name: String(it.item_name || '').trim(),
      kind: String(it.kind_name || '').replace(/\([^()]*\)\s*$/, '').trim(), // '국산(1kg)' → '국산' (단위는 unit 에 따로 있음)
      rank: String(it.rank || '').trim(),
      unit: String(it.unit || '').trim(),
      price: num(it.dpr1), day: regday || it.day1,
      week: num(it.dpr3), month: num(it.dpr5), year: num(it.dpr6),
    };
    if (!row.name || !row.price) continue;
    const key = `${row.name}/${row.kind}`;
    const prev = best.get(key);
    if (!prev || (row.rank === '상품' && prev.rank !== '상품')) best.set(key, row);
  }
  return [...best.values()];
}

// 12/17 확인: KAMIS 서버가 같은 요청에도 가끔 HTTP 500 을 주고(24번 중 5번, 조합 무작위), 몰아서 부르면 연결을 끊음(ECONNRESET).
// → 5xx·연결 오류는 쉬었다가 다시(최대 4번), 부류끼리는 한 번에 하나씩 조금 띄워서. 그래도 안 되는 부류만 빼고 진행
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function retry(fn, { tries = 4, wait = 1500 } = {}) {
  for (let a = 1; ; a++) {
    try { return await fn(); } catch (e) {
      const again = e.retry ?? (e.name === 'TypeError' || e.name === 'TimeoutError'); // fetch 연결 실패·시간 초과
      if (!again || a >= tries) throw e;
      await sleep(wait * a);
    }
  }
}
// 부류마다 차례로. 실패한 부류는 빈 값(경고만), 전부 실패면 오류 → 공공데이터포털로 대체
export async function eachCategory(cats, get, { gap = 300 } = {}) {
  const out = []; let fail = 0, last;
  for (const [k, cat] of cats.entries()) {
    if (k && gap) await sleep(gap);
    try { out.push(...(await get(cat))); } catch (e) { fail++; last = e; console.warn(`kamis: 부류 ${CATEGORIES[cat] || cat} 건너뜀 (${e.message})`); }
  }
  if (fail === cats.length) throw last;
  return out;
}

async function daily(category, env, country, regday) {
  const params = new URLSearchParams({
    action: 'dailyPriceByCategoryList',
    p_cert_key: env.KAMIS_CERT_KEY, p_cert_id: env.KAMIS_CERT_ID, p_returntype: 'json',
    p_product_cls_code: '01', // 소매
    p_item_category_code: String(category),
    p_convert_kg_yn: 'N',
    p_regday: regday, // 12/7 실키 확인: 날짜를 안 주면 error_code 200(자료 없음), 주말·공휴일은 001
  });
  if (country) params.set('p_country_code', String(country));
  const json = await retry(async () => {
    const res = await fetch(`${ENDPOINT}?${params}`, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw Object.assign(new Error(`kamis: HTTP ${res.status}`), { retry: res.status >= 500 });
    return res.json();
  });
  const code = json?.data?.error_code ?? (Array.isArray(json?.data) ? json.data[0] : undefined);
  if (code && code !== '000' && code !== '001') throw new Error(`kamis: error_code ${code}`); // 001 = 데이터 없음
  return normalize(json, category, regday);
}

// 부산 소매가격. 오늘부터 하루씩 거슬러 자료가 갖춰진 가장 최근 조사일. 12/7 실키 확인: 축산은 매일 차지만 채소·과일·수산은
// 며칠 늦게 채워져(월요일에 12/4 금요일분이 '-') 부류 3개 이상에 값이 있는 날을 쓴다. 부산 자료가 너무 적으면 그날 전국으로
const kstDay = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
const enough = (rows) => rows.length >= 10 && new Set(rows.map((r) => r.category)).size >= 3;
// 12/13 실제: 채소·과일·수산은 dpr3(1주 전)이 전부 '-' 라 축산만 글에 나옴 → 1주 전 날짜(없으면 하루씩 앞으로 3일)를
// 직접 조회해 그날 가격을 week 로 채운다. 이미 week 가 있으면 그대로
export async function fillWeek(rows, regday, fetchDay) {
  let missing = rows.filter((r) => !r.week);
  const base = new Date(`${regday}T00:00:00Z`).getTime();
  for (let back = 7; back <= 10 && missing.length; back++) {
    const day = new Date(base - back * 86400e3).toISOString().slice(0, 10);
    let old;
    try { old = await fetchDay(day); } catch { continue; }
    const m = new Map(old.map((o) => [`${o.category}/${o.name}/${o.kind}/${o.unit}`, o.price]));
    for (const r of missing) { const p = m.get(`${r.category}/${r.name}/${r.kind}/${r.unit}`); if (p) r.week = p; }
    missing = missing.filter((r) => !r.week);
  }
  return rows;
}

export async function market(env, { country = 2100, now = new Date(), days = 10 } = {}) {
  const cats = Object.keys(CATEGORIES);
  const all = (regday, c) => eachCategory(cats, (cat) => daily(cat, env, c, regday));
  for (let back = 0; back < days; back++) {
    const regday = kstDay(new Date(now.getTime() - back * 86400e3));
    let rows = await all(regday, country);
    if (enough(rows)) return { region: REGIONS[country] || '', rows: await fillWeek(rows, regday, (d) => all(d, country)), source: 'kamis', regday };
    rows = await all(regday);
    if (enough(rows)) return { region: '전국', rows: await fillWeek(rows, regday, (d) => all(d)), source: 'kamis', regday };
  }
  return { region: REGIONS[country] || '', rows: [], source: 'kamis' };
}
