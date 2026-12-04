// 알리익스프레스 Affiliate API (aliexpress.affiliate.product.query)
// 서명: 정렬한 key+value 연결 → HMAC-SHA256(app secret) → 대문자 hex.  ※ 실제 키로 첫 호출 때 검증 필요
import { createHmac } from 'node:crypto';

export const id = 'aliexpress';
const ENDPOINT = 'https://api-sg.aliexpress.com/sync';

export function enabled(env) {
  return Boolean(env.ALI_APP_KEY && env.ALI_APP_SECRET && env.ALI_TRACKING_ID);
}

export function sign(params, secret) {
  const base = Object.keys(params).sort().map((k) => k + params[k]).join('');
  return createHmac('sha256', secret).update(base, 'utf8').digest('hex').toUpperCase();
}

export async function search(keyword, env) {
  const params = {
    app_key: env.ALI_APP_KEY,
    method: 'aliexpress.affiliate.product.query',
    sign_method: 'sha256',
    timestamp: String(Date.now()),
    keywords: keyword,
    target_currency: 'KRW',
    target_language: 'KO',
    ship_to_country: 'KR',
    tracking_id: env.ALI_TRACKING_ID,
    page_size: '30',
  };
  params.sign = sign(params, env.ALI_APP_SECRET);
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' },
    body: new URLSearchParams(params),
  });
  const json = await res.json();
  if (json.error_response) throw new Error(`aliexpress: ${JSON.stringify(json.error_response)}`);
  return normalize(json);
}

export function normalize(raw) {
  const list = raw?.aliexpress_affiliate_product_query_response?.resp_result?.result?.products?.product || [];
  return list.map((it) => ({
    platform: id,
    title: it.product_title,
    price: Math.round(Number(it.target_sale_price)),
    image: it.product_main_image_url,
    url: it.product_detail_url,
    affiliateUrl: it.promotion_link || null,
    seller: it.shop_name || null,
    shipping: '해외배송',
    sold: it.lastest_volume ? Number(it.lastest_volume) : null,
  })).filter((p) => p.price > 0);
}
