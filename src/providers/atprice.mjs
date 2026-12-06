// 공공데이터포털 '한국농수산식품유통공사_일별 도,소매 가격정보 조회' (data.go.kr/data/15156057) — KAMIS 와 같은 원자료
// 키: data.go.kr 활용신청(자동승인) → 일반 인증키(Decoding) = DATA_GO_KR_KEY. ⑦ 장바구니 물가(링크 없는 글)용
// 품목코드(item_cd)가 필수라 품목마다 1번씩 부른다. 부산(sgg 2100) 소매(se 01)는 시장(유통업체)별로 여러 값 → 날짜별 평균
// 품목 목록은 2026-12-06 실호출로 부산 소매 자료가 있는 것만 골랐다
export const id = 'atprice';
const ENDPOINT = 'https://apis.data.go.kr/B552845/perDay/price';
export const CATEGORIES = { 200: '채소', 400: '과일', 500: '축산', 600: '수산' };
export const ITEMS = {
  200: [211, 212, 213, 214, 215, 223, 224, 225, 226, 231, 232, 242, 243, 245, 246, 247, 252, 253, 256, 258, 279, 280],
  400: [411, 412, 414, 415, 416, 418, 420, 424, 428, 429],
  500: [4301, 4304, 9901, 9903, 4401],
  600: [611, 612, 613, 614, 615, 619, 638, 641, 642, 644, 650],
};
const GRADE_PREF = ['상품', '1등급', '일반란', '中', '-'];

export const enabled = (env) => Boolean(env.DATA_GO_KR_KEY);

const ymd = (d) => d.toISOString().slice(0, 10).replace(/-/g, '');
const dash = (s) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
const daysBetween = (a, b) => Math.round((Date.parse(dash(a)) - Date.parse(dash(b))) / 86400000);

// API 행들(한 품목) → [{ category, name, kind, rank, unit, price, day, week }]. 품종마다 등급 하나(상품 우선)
export function normalize(items, category) {
  const byKind = new Map();
  for (const it of items) {
    const price = Number(it.exmn_dd_prc);
    if (!(price > 0)) continue;
    const kind = String(it.vrty_nm || '').trim().replace(/\((.+?)\)/g, ' $1'); // '국산(냉장)' → '국산 냉장' (괄호 겹침 방지)
    const g = byKind.get(kind) || new Map();
    const key = `${it.grd_nm}|${it.unit_sz}${it.unit}`;
    const e = g.get(key) || { name: String(it.item_nm || '').trim(), kind, rank: String(it.grd_nm || '').trim(), unit: `${it.unit_sz}${it.unit}`, days: {} };
    (e.days[it.exmn_ymd] ||= new Map()).set(it.mrkt_cd, price); // 날짜 → 시장별 가격
    g.set(key, e);
    byKind.set(kind, g);
  }
  const rows = [];
  for (const g of byKind.values()) {
    const cands = [...g.values()];
    const rankOf = (e) => { const i = GRADE_PREF.indexOf(e.rank); return i < 0 ? 99 : i; };
    const e = cands.sort((a, b) => rankOf(a) - rankOf(b))[0];
    const days = Object.keys(e.days).sort();
    const last = days.at(-1);
    // 평균은 두 날 모두 조사된 시장끼리만 (조사 시장이 바뀌어 생기는 가짜 등락 방지)
    const avg = (d, only) => {
      const v = [...e.days[d]].filter(([m]) => !only || only.has(m)).map(([, x]) => x);
      return v.length ? Math.round(v.reduce((s, x) => s + x, 0) / v.length / 10) * 10 : null;
    };
    // 1주 전: 정확히 7일 전, 없으면 5~9일 전 중 7일에 가까운 날
    const prev = days.filter((d) => { const n = daysBetween(last, d); return n >= 5 && n <= 9; })
      .sort((a, b) => Math.abs(daysBetween(last, a) - 7) - Math.abs(daysBetween(last, b) - 7))[0];
    const common = prev ? new Set([...e.days[last].keys()].filter((m) => e.days[prev].has(m))) : null;
    const both = common?.size ? { price: avg(last, common), week: avg(prev, common) } : { price: avg(last), week: null };
    rows.push({ category: CATEGORIES[category] || String(category), name: e.name, kind: e.kind === e.name ? '' : e.kind,
      rank: e.rank, unit: e.unit, ...both, day: dash(last) });
  }
  return rows;
}

async function item(category, code, env, { from, to, region }) {
  const p = new URLSearchParams({
    serviceKey: env.DATA_GO_KR_KEY, pageNo: '1', numOfRows: '1000', returnType: 'json',
    'cond[exmn_ymd::GTE]': from, 'cond[exmn_ymd::LTE]': to,
    'cond[ctgry_cd::EQ]': String(category), 'cond[item_cd::EQ]': String(code), 'cond[se_cd::EQ]': '01', // 소매
  });
  if (region) p.set('cond[sgg_cd::EQ]', String(region));
  const res = await fetch(`${ENDPOINT}?${p}`);
  const json = await res.json().catch(() => null);
  const h = json?.response?.header;
  if (!res.ok || !h || h.resultCode !== '0') throw new Error(`atprice: ${h?.resultMsg || `HTTP ${res.status}`}`);
  const items = json.response.body?.items?.item || [];
  return normalize(Array.isArray(items) ? items : [items], category);
}

// 부산 소매가격 (최근 2주). 부산 자료가 너무 적으면 전국 평균으로
export async function market(env, { now = new Date(), region = 2100 } = {}) {
  const range = { from: ymd(new Date(now.getTime() - 14 * 86400000)), to: ymd(now) };
  const jobs = Object.entries(ITEMS).flatMap(([c, codes]) => codes.map((code) => [c, code]));
  const run = async (reg) => {
    const out = [];
    for (let i = 0; i < jobs.length; i += 6) { // 6개씩 동시에
      const part = await Promise.all(jobs.slice(i, i + 6).map(([c, code]) => item(c, code, env, { ...range, region: reg })));
      out.push(...part.flat());
    }
    return out;
  };
  let rows = await run(region);
  if (rows.filter((r) => r.week).length >= 10) return { region: '부산', rows, source: 'atprice' };
  rows = await run(null);
  return { region: '전국', rows, source: 'atprice' };
}
