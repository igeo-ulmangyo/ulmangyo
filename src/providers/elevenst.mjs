// 11번가 OpenAPI 상품검색 (apiCode=ProductSearch). 키: 셀러오피스 > OPEN API 관리 (180일마다 갱신)
// 응답은 EUC-KR XML. 제휴 링크는 링크프라이스 딥링크(인증키 없음, 12/8 답변). 11번가 승인 전엔 링크프라이스가 '승인되지 않은 링크 [REQ]'
// 오류 페이지로 보내서, 매 실행 1번 확인해 승인됐을 때만 붙인다 (승인되면 자동으로 켜짐)
// ※ 약관 제6조④ "데이터 복제·저장·전송 금지" 소지 있음 — 사용자 결정으로 사용, 막히면 뺀다 (2026-12-05)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../env.mjs';

export const id = 'elevenst';

// 링크프라이스 딥링크 (어필리에이트 센터 '딥링크 변환'과 같은 형식)
export function deepLink(url, lp = loadLp()) {
  if (!url || !lp?.affiliateId || !lp.elevenst?.id) return null;
  return `https://click.linkprice.com/click.php?m=${lp.elevenst.id}&a=${lp.affiliateId}&l=9999&l_cd1=3&l_cd2=0&tu=${encodeURIComponent(url)}`;
}
// 링크프라이스 11번가 승인 여부: 딥링크가 11번가로 가면 승인, error.php 로 가면 아직 (msg 에 [REQ] = 승인 대기)
let approvedCache;
export async function linkApproved(lp = loadLp()) {
  const link = deepLink('https://www.11st.co.kr/', lp);
  if (!link) return { ok: false, why: '설정 없음' };
  const res = await fetch(link, { redirect: 'manual' });
  const to = res.headers.get('location') || '';
  if (!/error\.php/.test(to)) return { ok: Boolean(to), why: to ? '승인됨' : `응답 ${res.status}` };
  const msg = decodeURIComponent((to.split('msg=')[1] || '').replace(/\+/g, ' '));
  return { ok: false, why: /\[REQ\]/.test(msg) ? '승인 대기' : msg || '오류' };
}
function loadLp() {
  try { return JSON.parse(readFileSync(join(ROOT, 'config', 'linkprice.json'), 'utf8')); } catch { return null; }
}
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
  const lp = loadLp();
  approvedCache ??= linkApproved(lp).then((r) => r.ok, () => false);
  const linked = await approvedCache;
  return normalize(xml).map((p) => ({ ...p, affiliateUrl: linked ? deepLink(p.url, lp) : null }));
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
