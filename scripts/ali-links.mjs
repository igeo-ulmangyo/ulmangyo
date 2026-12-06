// 링크 페이지 '카테고리별 바로가기'용 알리 검색 결과 제휴 링크 → config/ali-links.json
// 공식 API(aliexpress.affiliate.link.generate)로 검색 페이지 주소를 짧은 제휴 링크로 바꾼다. 키워드가 바뀌면 다시 실행:
//   node --env-file=.env scripts/ali-links.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { request } from '../src/providers/aliexpress.mjs';

const ROOT = join(import.meta.dirname, '..');
const read = (f) => JSON.parse(readFileSync(join(ROOT, 'config', f), 'utf8'));
const keywords = [...new Set([
  ...Object.entries(read('keywords.json')).filter(([k]) => !k.startsWith('_')).flatMap(([, v]) => v),
  ...read('seasons.json').seasons.flatMap((x) => [...Object.values(x.keywords).flat(), ...(x.basket?.keywords || [])]), // 시즌 키워드도
])];
const queries = read('ali-queries.json');
const searchUrl = (kw) => `https://ko.aliexpress.com/w/wholesale-${encodeURIComponent((queries[kw] || kw).trim().replace(/\s+/g, '-'))}.html`;

const links = [];
for (let i = 0; i < keywords.length; i += 10) {
  const part = keywords.slice(i, i + 10);
  const json = await request('aliexpress.affiliate.link.generate', { promotion_link_type: '0', source_values: part.map(searchUrl).join(',') }, process.env);
  const got = json.aliexpress_affiliate_link_generate_response?.resp_result?.result?.promotion_links?.promotion_link || [];
  const bySrc = new Map(got.map((l) => [l.source_value, l.promotion_link]));
  for (const kw of part) if (bySrc.get(searchUrl(kw))) links.push({ keyword: kw, url: bySrc.get(searchUrl(kw)) });
}
writeFileSync(join(ROOT, 'config', 'ali-links.json'), JSON.stringify({
  _설명: '알리 검색 결과 제휴 링크 (scripts/ali-links.mjs 가 link.generate 로 만듦). 링크 페이지 카테고리별 바로가기용, 가격 없음',
  links,
}, null, 2) + '\n');
console.log(`알리 링크 ${links.length}/${keywords.length}개 → config/ali-links.json`);
