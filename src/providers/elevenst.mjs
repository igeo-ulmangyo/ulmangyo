// 11번가 OpenAPI 상품검색 (apiCode=ProductSearch). 키: 셀러오피스 > OPEN API 관리 (180일마다 갱신)
// 응답은 EUC-KR XML. 제휴 링크는 링크프라이스 딥링크가 생기면 붙인다 — 그전엔 가격 비교만(링크 없음)
// ※ 약관 제6조④ "데이터 복제·저장·전송 금지" 소지 있음 — 사용자 결정으로 사용, 막히면 뺀다 (2026-12-05)
export const id = 'elevenst';
const ENDPOINT = 'http://openapi.11st.co.kr/openapi/OpenApiService.tmall';

export const enabled = (env) => Boolean(env.ELEVENST_API_KEY);

const decode = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').trim();
const tag = (xml, name) => {
  const m = xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
  return m ? decode(m[1]) : '';
};
const num = (s) => Number(String(s).replace(/[^\d]/g, '')) || 0;

export async function search(keyword, env) {
  const params = new URLSearchParams({ key: env.ELEVENST_API_KEY, apiCode: 'ProductSearch', keyword, pageNum: '1', pageSize: '50' });
  const res = await fetch(`${ENDPOINT}?${params}`);
  const xml = new TextDecoder('euc-kr').decode(await res.arrayBuffer());
  const err = xml.match(/<ErrorCode>(.*?)<\/ErrorCode>[\s\S]*?<ErrorMessage>([\s\S]*?)<\/ErrorMessage>/i);
  if (err) throw new Error(`elevenst: ${err[1]} ${decode(err[2])}`);
  if (!res.ok) throw new Error(`elevenst: HTTP ${res.status}`);
  return normalize(xml);
}

export function normalize(xml) {
  return [...String(xml).matchAll(/<Product>([\s\S]*?)<\/Product>/g)].map(([, p]) => {
    const sale = num(tag(p, 'SalePrice'));
    const price = num(tag(p, 'ProductPrice'));
    return {
      platform: id,
      title: tag(p, 'ProductName'),
      price: sale && sale < price ? sale : price, // SalePrice = ProductPrice - Discount (2026-12-05 실키 확인)
      image: tag(p, 'ProductImage300') || tag(p, 'ProductImage') || tag(p, 'ImageUrl') || null,
      url: tag(p, 'DetailPageUrl') || tag(p, 'ProductDetailUrl'),
      affiliateUrl: null,
      seller: tag(p, 'Seller') || null,
      reviews: num(tag(p, 'ReviewCount')), // 리뷰 수 — '검증된 상품' 고르기용 (pick.mjs)
      shipping: { '무료': '무료배송', '조건부무료': '조건부 무료배송' }[tag(p, 'Delivery')] || tag(p, 'Delivery') || null,
    };
  }).filter((p) => p.price > 0 && p.title);
}
