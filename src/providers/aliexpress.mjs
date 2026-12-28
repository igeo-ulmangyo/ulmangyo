// 알리익스프레스 Affiliate API (aliexpress.affiliate.product.query)
// 서명: 정렬한 key+value 연결 → HMAC-SHA256(app secret) → 대문자 hex.  (2026-12-04 실키로 검증됨)
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const id = 'aliexpress';
const ENDPOINT = 'https://api-sg.aliexpress.com/sync';

export function enabled(env) {
  return Boolean(env.ALI_APP_KEY && env.ALI_APP_SECRET && env.ALI_TRACKING_ID);
}

export function sign(params, secret) {
  const base = Object.keys(params).sort().map((k) => k + params[k]).join('');
  return createHmac('sha256', secret).update(base, 'utf8').digest('hex').toUpperCase();
}

export async function request(method, extra, env) {
  const params = {
    app_key: env.ALI_APP_KEY,
    method,
    sign_method: 'sha256',
    timestamp: String(Date.now()),
    target_currency: 'KRW',
    target_language: 'KO',
    ship_to_country: 'KR',
    tracking_id: env.ALI_TRACKING_ID,
    page_size: '30',
    ...extra,
  };
  params.sign = sign(params, env.ALI_APP_SECRET);
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' },
    body: new URLSearchParams(params),
  });
  const json = await res.json();
  if (json.error_response) throw new Error(`aliexpress: ${JSON.stringify(json.error_response)}`);
  return json;
}

async function call(method, extra, env) {
  return shorten(normalize(await request(method, extra, env)), env);
}

// 검색 응답의 promotion_link 는 1000자 넘게 길어 Threads 댓글(500자)에 안 들어감
// → link.generate 로 한 번에 짧은 링크(s.click.aliexpress.com/e/_…)로 바꾼다. 실패하면 긴 링크 그대로
const itemId = (url) => url?.match(/item\/(\d+)\.html/)?.[1];
export async function shorten(items, env) {
  const sources = [...new Set(items.map((it) => itemId(it.url)).filter(Boolean))]
    .map((id) => `https://www.aliexpress.com/item/${id}.html`);
  if (!sources.length) return items;
  try {
    // 호출 빈도 제한(ApiCallLimit, 1초 차단)에 걸리면 잠깐 쉬고 다시 — 못 줄이면 1000자 넘는 긴 링크가 들어가 글이 500자 한도에 막힘 (12/28)
    let json;
    for (let i = 0; ; i++) {
      try {
        json = await request('aliexpress.affiliate.link.generate',
          { promotion_link_type: '0', source_values: sources.join(',') }, env);
        break;
      } catch (e) {
        if (i >= 3 || !/ApiCallLimit|frequency/i.test(e.message)) throw e;
        await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
      }
    }
    const links = json.aliexpress_affiliate_link_generate_response?.resp_result?.result?.promotion_links?.promotion_link || [];
    const byId = new Map(links.map((l) => [itemId(l.source_value), l.promotion_link]));
    return items.map((it) => ({ ...it, affiliateUrl: byId.get(itemId(it.url)) || it.affiliateUrl }));
  } catch (e) {
    console.warn(`aliexpress 짧은 링크 실패: ${e.message}`);
    return items;
  }
}

// 검색어: config/ali-queries.json 의 영어 검색어 (한국어 검색은 엉뚱한 상품이 많음). 없으면 한국어 그대로
const QUERIES = JSON.parse(readFileSync(new URL('../../config/ali-queries.json', import.meta.url), 'utf8'));
export const query = (keyword) => QUERIES[keyword] || keyword;

export const search = (keyword, env) => call('aliexpress.affiliate.product.query', { keywords: query(keyword) }, env);

// 인기 상품 (토요일 ⑤ 유행템). 판매량 많은 순
export const hot = (keyword, env) =>
  call('aliexpress.affiliate.hotproduct.query', { keywords: query(keyword), sort: 'LAST_VOLUME_DESC' }, env);

export function normalize(raw) {
  // product.query / hotproduct.query 응답 모두 "<메서드>_response" 아래 같은 구조
  const key = Object.keys(raw || {}).find((k) => k.endsWith('_response'));
  const list = raw?.[key]?.resp_result?.result?.products?.product || [];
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
