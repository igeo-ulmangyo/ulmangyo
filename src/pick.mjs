// 플랫폼별 검색 결과에서 "키워드에 맞는 상품 중 최저가" 하나를 고른다.
// 같은 제품이라고 단정하지 않는다 — 글에도 "검색 상위 상품 최저가"로 표기한다.
const SYNONYMS = {
  맥세이프: ['magsafe'], 거치대: ['홀더', '마운트', 'holder', 'mount', 'stand', '스탠드'],
  충전기: ['charger', '어댑터'], 키보드: ['keyboard'], 허브: ['hub', '멀티포트'],
  차량: ['차량용', '자동차', 'car'], 보조배터리: ['powerbank', '파워뱅크'], 노트북: ['laptop', '랩탑'],
};

export function tokens(keyword) {
  return keyword.toLowerCase().split(/\s+/).filter(Boolean);
}

export function relevance(title, keyword) {
  const t = title.toLowerCase().replace(/\s+/g, '');
  const toks = tokens(keyword);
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
export function summarize(items, keyword, { minRelevance = 0.6, outlierRatio = 0.25 } = {}) {
  const relevant = items.filter((p) => relevance(p.title, keyword) >= minRelevance);
  if (!relevant.length) return null;
  const mid = median(relevant.map((p) => p.price));
  // 부품·옵션 미끼 상품(예: 교체용 링 1,200원) 제거: 중앙값의 25% 미만은 버린다
  const sane = relevant.filter((p) => p.price >= mid * outlierRatio);
  return { pick: sane.reduce((a, b) => (b.price < a.price ? b : a)), median: mid, count: relevant.length };
}
