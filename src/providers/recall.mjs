// 소비자24 리콜정보 Open API (공정거래위원회 소비자24, 12/11 자동 승인) — 해외리콜(cntntsId 0501)
// 서비스마다 키가 다름: 해외리콜 CONSUMER24_FOREIGN_KEY, 공산품(0101) CONSUMER24_GOODS_KEY. 제휴 링크 없음 → 링크 없는 글
// 해외리콜은 한국소비자원이 한글로 요약: aditfield13 제품 설명, shrtcomCn 사유, cnsmrGhvrTips 조치, makr 제조국, infoCreatInstt 원출처
// 응답에 0504(국내 리콜 영문판)가 섞여 와서 0501 만 거른다. 판매처(mainSleoffic)는 대부분 N/A → 특정 쇼핑몰 제품이라 단정하지 않는다
export const id = 'recall';
const ENDPOINT = 'https://www.consumer.go.kr/openapi/recall/contents/index.do';
export const enabled = (env) => Boolean(env.CONSUMER24_FOREIGN_KEY);

const field = (xml, name) => {
  const m = xml.match(new RegExp(`<${name}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${name}>`));
  return m ? m[1].trim() : '';
};
const ymd = (s) => (/^\d{8}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}` : '');
// '부품탈락에 의한 질식 위험으로 리콜\r\n - 상세' → 첫 줄, 끝의 '(으)로 리콜'·'되어 리콜' 정리
export const reasonOf = (s) => String(s || '').split(/\r?\n/)[0].replace(/\s*(?:으로|로|되어|돼)?\s*리콜\s*$/, '').replace(/^ㅇ\s*/, '').trim();
const descOf = (s) => String(s || '').split(/\r?\n/)[0].replace(/^-\s*/, '').trim();

export function normalize(xml) {
  return String(xml).split('<content>').slice(1).map((c) => ({
    sn: field(c, 'recallSn'),
    kind: field(c, 'cntntsId'),
    name: field(c, 'productNm'),
    desc: descOf(field(c, 'aditfield13')),
    country: field(c, 'makr'),
    reason: reasonOf(field(c, 'shrtcomCn')),
    detail: field(c, 'shrtcomCn').split(/\r?\n/).slice(1).map((l) => l.replace(/^\s*-\s*/, '').trim()).filter(Boolean)[0] || '',
    tips: field(c, 'cnsmrGhvrTips'),
    source: field(c, 'infoCreatInstt'),
    day: ymd(field(c, 'recallPublictBgnde')),
    // 상품 사진 (12/16 사용자 결정: 소비자24 가 API 로 주는 사진을 출처 표기와 함께 씀). recallImgUrls 안에 여러 겹으로 옴 → 첫 장
    image: (/https?:[^<\s,]*recallApiImage\.do\?atchmnflId=\d+/.exec(c) || [''])[0].replace(/^http:/, 'https:'),
  })).filter((r) => r.kind === '0501' && r.desc && r.reason);
}

// 가장 최근 공개일부터 days 일치 (소비자원 번역·게시가 2~3주 늦어서 '오늘부터 1주'로 잡으면 비어 있음).
// 최근 공개일이 maxAge 일보다 오래됐으면 빈 결과. 최신순으로 오니 기간을 넘으면 멈춤
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
// 12/16: cntntsId=0501 을 줘도 0502·0503·0504 가 섞여 오고, 첫 쪽이 통째로 다른 종류일 때가 있음(첫 리콜 글이 '2건 미만'으로 건너뜀)
//   → 거른 뒤 빈 쪽이어도 멈추지 않고, 응답 자체가 비거나 기간을 넘을 때까지 넘김
export async function foreign(env, { now = new Date(), days = 7, maxPages = 10, maxAge = 45 } = {}) {
  if (!enabled(env)) throw new Error('CONSUMER24_FOREIGN_KEY 가 없습니다');
  const today = new Date(now.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
  const all = [];
  let since = null;
  for (let page = 1; page <= maxPages; page++) {
    const q = new URLSearchParams({ serviceKey: env.CONSUMER24_FOREIGN_KEY, pageNo: page, cntPerPage: 100, cntntsId: '0501' });
    const res = await fetch(`${ENDPOINT}?${q}`, { signal: AbortSignal.timeout(30000) });
    const xml = await res.text();
    if (!res.ok || field(xml, 'code') !== '00') throw new Error(`소비자24 ${res.status} ${field(xml, 'codeMsg') || xml.slice(0, 100)}`);
    const rows = normalize(xml).filter((r) => r.day && r.day <= today);
    all.push(...rows);
    if (!since && all.length) {
      const newest = all.map((r) => r.day).sort().at(-1);
      if (newest < addDays(today, -maxAge)) return { since: null, until: newest, items: [] };
      since = addDays(newest, -(days - 1));
    }
    if (!xml.includes('<content>') || (since && rows.some((r) => r.day < since))) break;
  }
  const items = all.filter((r) => r.day >= since);
  return { since, until: items.map((r) => r.day).sort().at(-1), items };
}

// 글에 올릴 TOP: 중국산(알리·테무 직구와 겹치는 물건) > 아이·화재·유해물질 위험 > 최신. 같은 설명은 하나만, 예전에 쓴 sn 제외
const RISK = /질식|영유아|어린이|유아|화재|화상|감전|폭발|납|프탈레이트|카드뮴|발암|과다검출/;
export function pickTop(items, { n = 3, used = new Set() } = {}) {
  const score = (r) => (r.country === '중국' ? 4 : 0) + (RISK.test(r.reason + r.desc) ? 2 : 0) + (/알수없음|선택|^$/.test(r.country) ? -1 : 0);
  const seen = new Set();
  return [...items]
    .filter((r) => !used.has(r.sn))
    .sort((a, b) => score(b) - score(a) || b.day.localeCompare(a.day))
    .filter((r) => { const k = r.desc.replace(/\s/g, ''); if (seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, n);
}

// ── 국내 공산품 리콜 (cntntsId 0101, 12/23 추가: 토요일 점심) ──────────────────────────────────────────
// 필드가 해외리콜과 다름: productNm 제품명, bsnmNm 업체, shrtcomCn(비는 일이 많음)·injryCauseResult 사유, infoCreatInstt 출처 기관
export const goodsEnabled = (env) => Boolean(env.CONSUMER24_GOODS_KEY);

// 'ㅇ 총 납 기준치 1.4배 초과 - 부위: 연결 고리 ... - 측정값: ...' → '총 납 기준치 1.4배 초과'
export function goodsReason(shrt, inj) {
  const src = String(shrt || '').trim() || String(inj || '');
  const first = src.split(/\r?\n/).map((l) => l.trim()).find((l) => l && !/^[-\d.\s]*$/.test(l)) || '';
  return first.replace(/^ㅇ\s*/, '').replace(/\s+-\s*(부위|측정값|시험|기준).*$/, '').replace(/\s*\([^)]*번호[^)]*\)/g, '').replace(/\s*[①-⑩]\s*/g, ' ').replace(/\s+/g, ' ').trim().replace(/[.。]$/, '');
}
// '중의류(아섬)(아동용 섬유제품)' → '아동용 중의류', '기타완구(완구)' → '기타완구'
export function goodsName(s) {
  const name = String(s || '').replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
  return /아동용|어린이용/.test(s) && !/^(아동|어린이)/.test(name) ? `아동용 ${name}` : name;
}
const IMG = /https?:[^<\s,]*recallApiImage\.do\?atchmnflId=\d+/;

export function normalizeGoods(xml) {
  return String(xml).split('<content>').slice(1).map((c) => ({
    sn: field(c, 'recallSn'),
    kind: field(c, 'cntntsId'),
    name: field(c, 'productNm'),
    desc: goodsName(field(c, 'productNm')),
    company: field(c, 'bsnmNm').replace(/^\s*(주\)|\(주\)|㈜|주식회사)\s*/, '').replace(/\s*(주식회사|㈜)\s*$/, '').trim(),
    reason: goodsReason(field(c, 'shrtcomCn'), field(c, 'injryCauseResult')),
    tips: field(c, 'cnsmrGhvrTips'),
    source: field(c, 'infoCreatInstt'),
    day: ymd(field(c, 'recallPublictBgnde')),
    image: (IMG.exec(c) || [''])[0].replace(/^http:/, 'https:'),
  })).filter((r) => r.kind === '0101' && r.desc && r.reason && r.day);
}

// 가장 최근 공개일부터 days 일치. 국내 리콜은 한 주에 수십 건이라 3쪽(300건)이면 충분
export async function goods(env, { now = new Date(), days = 14, maxPages = 4, maxAge = 45 } = {}) {
  if (!goodsEnabled(env)) throw new Error('CONSUMER24_GOODS_KEY 가 없습니다');
  const today = new Date(now.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
  const all = [];
  let since = null;
  for (let page = 1; page <= maxPages; page++) {
    const q = new URLSearchParams({ serviceKey: env.CONSUMER24_GOODS_KEY, pageNo: page, cntPerPage: 100, cntntsId: '0101' });
    const res = await fetch(`${ENDPOINT}?${q}`, { signal: AbortSignal.timeout(30000) });
    const xml = await res.text();
    if (!res.ok || field(xml, 'code') !== '00') throw new Error(`소비자24 ${res.status} ${field(xml, 'codeMsg') || xml.slice(0, 100)}`);
    const rows = normalizeGoods(xml).filter((r) => r.day <= today);
    all.push(...rows);
    if (!since && all.length) {
      const newest = all.map((r) => r.day).sort().at(-1);
      if (newest < addDays(today, -maxAge)) return { since: null, until: newest, items: [] };
      since = addDays(newest, -(days - 1));
    }
    if (!xml.includes('<content>') || (since && rows.length && rows.every((r) => r.day < since))) break;
  }
  const items = all.filter((r) => r.day >= since);
  return { since, until: items.map((r) => r.day).sort().at(-1), items };
}

// 글에 올릴 TOP: 아이용·화재·유해물질 위험 > 사진 있음 > 최신. 같은 제품명은 하나만, 예전에 쓴 sn 제외
const GOODS_RISK = /질식|영유아|어린이|아동|유아|완구|화재|화상|감전|폭발|과열|발화|납|프탈레이트|카드뮴|발암|붕소|방부제|포름알데히드|기준치/;
export function pickGoods(items, { n = 3, used = new Set() } = {}) {
  const score = (r) => (GOODS_RISK.test(r.reason) ? 3 : 0) + (/아동|어린이|완구|유아/.test(r.name + r.reason) ? 1 : 0) + (r.image ? 1 : 0);
  const seen = new Set();
  return [...items]
    .filter((r) => !used.has(r.sn))
    .sort((a, b) => score(b) - score(a) || b.day.localeCompare(a.day))
    .filter((r) => { const k = r.desc.replace(/\s/g, ''); if (seen.has(k)) return false; seen.add(k); return true; })
    .reduce((acc, r) => { // 아이용 제품만 3개가 되지 않게 최대 2개 (전기·화재 등 다른 위험이 하나는 들어가게)
      const kid = /아동|어린이|완구|유아/.test(r.name + r.reason);
      if (acc.length < n && !(kid && acc.filter((x) => /아동|어린이|완구|유아/.test(x.name + x.reason)).length >= 2)) acc.push(r);
      return acc;
    }, []);
}
