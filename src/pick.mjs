// 플랫폼별 검색 결과에서 "키워드에 맞는 상품 중 최저가" 하나를 고른다.
// 같은 제품이라고 단정하지 않는다 — 글에도 "검색 상위 상품 최저가"로 표기한다.
const SYNONYMS = {
  맥세이프: ['magsafe'], 거치대: ['홀더', '마운트', 'holder', 'mount', 'stand', '스탠드'],
  충전기: ['charger', '어댑터'], 키보드: ['keyboard'], 허브: ['hub', '멀티포트'],
  차량: ['차량용', '자동차', 'car'], 보조배터리: ['powerbank', '파워뱅크'], 노트북: ['laptop', '랩탑'],
  센서등: ['센서조명', '센서라이트', '센서램프', '센서야간등', '센서led'], 링홀더: ['링거치대', '그립링', '핑거링'],
};

export function tokens(keyword) {
  return keyword.toLowerCase().split(/\s+/).filter(Boolean);
}

// 제목 앞부분(첫 쉼표·괄호 전, 최대 35자)만 본다. 해외 상품 제목은 뒤에 "노트북·태블릿 겸용" 처럼
// 호환 기기를 줄줄이 붙여서, 제목 전체를 보면 휴대폰 거치대가 '노트북 거치대'로 잡힌다 (2026-12-04 실데이터)
export const head = (title) => [...title.split(/[,(\[]/)[0]].slice(0, 35).join('');

// 키워드에 이 단어가 있으면, 제목 앞부분에 오른쪽 단어가 있는 상품은 다른 물건으로 본다
// (예: '노트북 거치대' 검색에 '폰/태블릿/노트북 거치대' = 휴대폰 거치대가 최저가로 뽑힘, 2026-12-04)
// 박스·상자: 'gift box' 검색에 포켓몬 카드 선물 상자(25만 원)가 점심 투표로 나감 (12/11)
const TCG = ['포켓몬', 'pokemon', 'ptcg', 'tcg', '카드', '부스터', '블라인드', '피규어'];
const EXCLUDE = { 노트북: ['폰', 'phone'], 모니터: ['폰', 'phone'], 박스: TCG, 상자: TCG };

export function relevance(title, keyword) {
  const t = head(title).toLowerCase().replace(/\s+/g, '');
  const toks = tokens(keyword);
  if (toks.some((k) => (EXCLUDE[k] || []).some((x) => t.includes(x)))) return 0;
  const hit = toks.filter((k) => t.includes(k) || (SYNONYMS[k] || []).some((s) => t.includes(s)));
  return hit.length / toks.length;
}

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};

export function pickCheapest(items, keyword, opts) {
  return summarize(items, keyword, opts)?.pick || null;
}

// 최저가 + 관련 상품의 중간 가격·개수 (⑥ 최저가의 배신, 단독 글에 쓴다)
// 검증된 상품 (12/6, 쇼핑 쇼츠 참고 영상: '리뷰 많고 꾸준히 팔리는 상품에 연결해야 신뢰·재고가 낫다'):
// 알리는 최근 판매량(sold), 11번가는 리뷰 수(reviews). 값이 없는 플랫폼(쿠팡 등)은 거르지 않는다
export const proofOf = (p) => p.sold ?? p.reviews ?? null;
export function summarize(items, keyword, { minRelevance = 0.6, outlierRatio = 0.25, minProof = 10 } = {}) {
  const relevant = items.filter((p) => relevance(p.title, keyword) >= minRelevance);
  if (!relevant.length) return null;
  const mid = median(relevant.map((p) => p.price));
  // 부품·옵션 미끼 상품(예: 교체용 링 1,200원) 제거: 중앙값의 25% 미만은 버린다
  const sane = relevant.filter((p) => p.price >= mid * outlierRatio);
  // 판매·리뷰가 minProof 이상인 것 중 최저가. 그런 게 하나도 없으면 전체 중 최저가 (글이 아예 안 나가는 것보단 낫다)
  const proven = sane.filter((p) => proofOf(p) === null || proofOf(p) >= minProof);
  const pool = proven.length ? proven : sane;
  return { pick: pool.reduce((a, b) => (b.price < a.price ? b : a)), median: mid, count: relevant.length };
}
