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
export function normalize(json, category) {
  const items = Array.isArray(json?.data?.item) ? json.data.item : [];
  const best = new Map();
  for (const it of items) {
    const row = {
      category: CATEGORIES[category] || String(category),
      name: String(it.item_name || '').trim(),
      kind: String(it.kind_name || '').trim(),
      rank: String(it.rank || '').trim(),
      unit: String(it.unit || '').trim(),
      price: num(it.dpr1), day: it.day1,
      week: num(it.dpr3), month: num(it.dpr5), year: num(it.dpr6),
    };
    if (!row.name || !row.price) continue;
    const key = `${row.name}/${row.kind}`;
    const prev = best.get(key);
    if (!prev || (row.rank === '상품' && prev.rank !== '상품')) best.set(key, row);
  }
  return [...best.values()];
}

async function daily(category, env, country) {
  const params = new URLSearchParams({
    action: 'dailyPriceByCategoryList',
    p_cert_key: env.KAMIS_CERT_KEY, p_cert_id: env.KAMIS_CERT_ID, p_returntype: 'json',
    p_product_cls_code: '01', // 소매
    p_item_category_code: String(category),
    p_convert_kg_yn: 'N',
  });
  if (country) params.set('p_country_code', String(country));
  const res = await fetch(`${ENDPOINT}?${params}`);
  if (!res.ok) throw new Error(`kamis: HTTP ${res.status}`);
  const json = await res.json();
  const code = json?.data?.error_code ?? (Array.isArray(json?.data) ? json.data[0] : undefined);
  if (code && code !== '000' && code !== '001') throw new Error(`kamis: error_code ${code}`); // 001 = 데이터 없음
  return normalize(json, category);
}

// 부산 소매가격. 부산 자료가 너무 적으면 전국으로
export async function market(env, { country = 2100 } = {}) {
  const cats = Object.keys(CATEGORIES);
  let rows = (await Promise.all(cats.map((c) => daily(c, env, country)))).flat();
  let region = REGIONS[country] || '';
  if (rows.length < 10) { rows = (await Promise.all(cats.map((c) => daily(c, env)))).flat(); region = '전국'; }
  return { region, rows };
}
