// 쿠팡 파트너스 Open API — 상품 검색 (productUrl 이 곧 제휴 링크)
// 인증: CEA HmacSHA256, message = signedDate + method + path + query.  ※ 실제 키로 첫 호출 때 검증 필요
import { createHmac } from 'node:crypto';

export const id = 'coupang';
const HOST = 'https://api-gateway.coupang.com';
const PATH = '/v2/providers/affiliate_open_api/apis/openapi/products/search';

export function enabled(env) {
  return Boolean(env.COUPANG_ACCESS_KEY && env.COUPANG_SECRET_KEY);
}

export function authHeader(method, path, query, accessKey, secretKey, now = new Date()) {
  const iso = now.toISOString(); // 2026-12-04T06:00:00.000Z → 261204T060000Z
  const signedDate = iso.slice(2, 4) + iso.slice(5, 7) + iso.slice(8, 10) + 'T' + iso.slice(11, 13) + iso.slice(14, 16) + iso.slice(17, 19) + 'Z';
  const signature = createHmac('sha256', secretKey).update(signedDate + method + path + query).digest('hex');
  return `CEA algorithm=HmacSHA256, access-key=${accessKey}, signed-date=${signedDate}, signature=${signature}`;
}

export async function search(keyword, env) {
  const query = `keyword=${encodeURIComponent(keyword)}&limit=10`;
  const res = await fetch(`${HOST}${PATH}?${query}`, {
    headers: { Authorization: authHeader('GET', PATH, query, env.COUPANG_ACCESS_KEY, env.COUPANG_SECRET_KEY) },
  });
  const json = await res.json();
  if (json.rCode !== '0') throw new Error(`coupang: ${JSON.stringify(json)}`);
  return normalize(json);
}

export function normalize(raw) {
  return (raw?.data?.productData || []).map((it) => ({
    platform: id,
    title: it.productName,
    price: Number(it.productPrice),
    image: it.productImage,
    url: it.productUrl,
    affiliateUrl: it.productUrl,
    seller: null,
    shipping: it.isRocket ? '로켓배송' : it.isFreeShipping ? '무료배송' : null,
  })).filter((p) => p.price > 0);
}

// 파트너스 실적 (일별 클릭·수수료). 문서 기준 — 키 나오면 첫 호출 때 검증 필요
//   GET /v2/providers/affiliate_open_api/apis/openapi/v1/reports/{clicks|commission}?startDate=yyyyMMdd&endDate=yyyyMMdd
export async function report(kind, from, to, env) {
  const path = `/v2/providers/affiliate_open_api/apis/openapi/v1/reports/${kind}`;
  const query = `startDate=${from}&endDate=${to}`;
  const res = await fetch(`${HOST}${path}?${query}`, {
    headers: { Authorization: authHeader('GET', path, query, env.COUPANG_ACCESS_KEY, env.COUPANG_SECRET_KEY) },
  });
  const json = await res.json();
  if (json.rCode !== '0') throw new Error(`coupang ${kind}: ${json.rMessage || JSON.stringify(json).slice(0, 200)}`);
  return json.data || [];
}
