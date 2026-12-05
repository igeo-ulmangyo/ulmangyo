// ① "같은 물건 어디가 이득?" 가격 비교 글 생성 (본문 + 링크 댓글)
export const PLATFORM = {
  coupang: { mark: '🟦', name: '쿠팡', program: '쿠팡 파트너스' },
  aliexpress: { mark: '🟥', name: '알리', program: '알리익스프레스 어필리에이트' },
  elevenst: { mark: '🟧', name: '11번가', program: '링크프라이스' },
  naver: { mark: '🟩', name: '네이버', program: '네이버 쇼핑 커넥트' },
};
export const ORDER = ['coupang', 'elevenst', 'aliexpress', 'naver'];
export const THREADS_LIMIT = 500;

export const won = (n) => n.toLocaleString('ko-KR') + '원';
// 받침 유무로 이/가
export const ga = (word) => {
  const c = word.charCodeAt(word.length - 1);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? '이' : '가';
};

export function kstStamp(now = new Date()) {
  const k = new Date(now.getTime() + 9 * 3600 * 1000);
  return `${k.getUTCMonth() + 1}/${k.getUTCDate()} ${k.getUTCHours()}시`;
}

export function disclosure(platforms) {
  if (!platforms.length) return null;
  const names = ORDER.filter((p) => platforms.includes(p)).map((p) => PLATFORM[p].program);
  return `이 포스팅은 ${names.join(', ')} 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.`;
}

// 결론 계산. 알리가 제일 싸고 국내도 있으면 { fast, pct } ("급하면 국내, 아니면 알리"), 아니면 { cheapest, priciest }
export function verdictParts(picks) {
  const list = Object.values(picks);
  const cheapest = list.reduce((a, b) => (b.price < a.price ? b : a));
  const priciest = list.reduce((a, b) => (b.price > a.price ? b : a));
  const domestic = list.filter((p) => p.platform !== 'aliexpress');
  if (cheapest.platform === 'aliexpress' && domestic.length) {
    // "급하면" 은 배송이 빠른 쪽: 로켓배송 상품이 있으면 그것, 없으면 국내 최저가
    const fast = domestic.find((p) => p.shipping === '로켓배송') || domestic.reduce((a, b) => (b.price < a.price ? b : a));
    return { fast, pct: Math.round((1 - cheapest.price / fast.price) * 100) };
  }
  return { cheapest, priciest };
}

export function verdict(picks) {
  const v = verdictParts(picks);
  if (v.fast) {
    const tag = v.fast.shipping === '로켓배송' ? '(로켓배송)' : '';
    return `급하면 ${PLATFORM[v.fast.platform].name}${tag}, 기다릴 수 있으면 알리가 ${v.pct}% 저렴`;
  }
  const c = PLATFORM[v.cheapest.platform].name;
  return `${c}${ga(c)} ${PLATFORM[v.priciest.platform].name}보다 ${won(v.priciest.price - v.cheapest.price)} 저렴`;
}

export const len = (s) => [...s].length;

// 본문·댓글 500자 검사 (넘으면 게시하지 않도록 예외)
export function checkLimit(name, text) {
  if (text && len(text) > THREADS_LIMIT) throw new Error(`${name}이 ${len(text)}자로 Threads 한도(${THREADS_LIMIT})를 넘음`);
}

// null/false/undefined 줄을 빼고 합친다
export const lines = (...ls) => ls.filter((l) => l !== null && l !== false && l !== undefined).join('\n');

export function composeCompare(keyword, picks, { now = new Date() } = {}) {
  const present = ORDER.filter((p) => picks[p]);
  if (present.length < 2) return { skip: `비교할 플랫폼이 ${present.length}곳뿐이라 건너뜀` };

  const linked = present.filter((p) => picks[p].affiliateUrl);
  const disc = disclosure(linked);
  const rows = present.map((p) => {
    const it = picks[p];
    const extra = [it.shipping].filter(Boolean).join(' · ');
    return `${PLATFORM[p].mark} ${PLATFORM[p].name} ${won(it.price)}${extra ? ' · ' + extra : ''}`;
  });

  const body = [
    disc,
    disc && '',
    `${keyword}, 어디서 사는 게 이득?`,
    `(${kstStamp(now)} 기준 · 검색 상위 상품 최저가 · 배송비·쿠폰 제외)`,
    '',
    ...rows,
    '',
    `👉 ${verdict(picks)}`,
    linked.length ? '링크는 댓글에 👇' : null,
  ].filter((l) => l !== null && l !== false && l !== undefined).join('\n');

  const reply = linked.length
    ? linked.map((p) => `${PLATFORM[p].mark} ${PLATFORM[p].name} ${won(picks[p].price)}\n${picks[p].affiliateUrl}`).join('\n\n')
    : null;

  checkLimit('본문', body);
  checkLimit('댓글', reply);
  return { body, reply, replies: reply ? [reply] : [], linked };
}
