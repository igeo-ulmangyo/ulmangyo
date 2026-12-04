// 네이버 쇼핑 검색 API — 가격 조회 전용 (제휴 링크는 config/naver-links.json 에서 온다)
// https://developers.naver.com/docs/serviceapi/search/shopping/shopping.md
export const id = 'naver';

export function enabled(env) {
  return Boolean(env.NAVER_CLIENT_ID && env.NAVER_CLIENT_SECRET);
}

export async function search(keyword, env) {
  const url = `https://openapi.naver.com/v1/search/shop.json?query=${encodeURIComponent(keyword)}&display=30&sort=sim&exclude=used:rental:cbshop`;
  const res = await fetch(url, {
    headers: { 'X-Naver-Client-Id': env.NAVER_CLIENT_ID, 'X-Naver-Client-Secret': env.NAVER_CLIENT_SECRET },
  });
  if (!res.ok) throw new Error(`naver ${res.status}: ${await res.text()}`);
  return normalize(await res.json());
}

const decode = (s) =>
  s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

export function normalize(raw) {
  return (raw.items || []).map((it) => ({
    platform: id,
    title: decode(it.title),
    price: Number(it.lprice),
    image: it.image,
    url: it.link,          // 일반 링크 — 제휴 링크 아님, 게시글에 쓰지 않는다
    affiliateUrl: null,
    seller: it.mallName,
    shipping: null,
  })).filter((p) => p.price > 0);
}
