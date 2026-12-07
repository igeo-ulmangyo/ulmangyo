// 검색 유입용 페이지 (2026-12-06): 키워드마다 docs/k/<키워드>.html, 장바구니 물가 docs/market.html, sitemap.xml (robots.txt 는 저장소 하위 경로라 검색엔진이 안 읽어 생략 — 사이트맵은 서치 콘솔에 직접 제출).
// 구글·네이버 검색에 "○○ 최저가" 로 걸리게. 가격은 게시 때 API 값 그대로(날짜 표기), 같은 제품 단정 금지, 제휴 링크는 rel=sponsored.
// 서치 콘솔(구글)·서치어드바이저(네이버) 소유 확인 파일은 docs/ 에 직접 둔다 (사용자가 받은 파일).
import { mkdirSync, writeFileSync, readdirSync, unlinkSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { PLATFORM, won, kstStamp } from './compose.mjs';
import { itemLabel } from './formats.mjs';
import { CSS, esc, img, lpLink, BEACON } from './links.mjs';
import { writeBlog, postsFor, postPath, headline } from './blog.mjs';

export const SITE = 'https://igeo-ulmangyo.github.io/ulmangyo/';
export const slug = (kw) => kw.trim().replace(/[\s/]+/g, '-');
export const kwPath = (kw) => `k/${slug(kw)}.html`;
const day = (d) => new Date(d).toISOString().slice(0, 10);

export const shell = ({ title, desc, path, body, extraCss = '' }) => `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<base href="${path.includes('/') ? '../' : './'}">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${SITE}${encodeURI(path)}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:image" content="${SITE}img/hello.webp">
<style>${CSS}
.crumb{font-size:12.5px;color:#9a3412;margin:4px 0 10px}.crumb a{text-decoration:underline}
.note{font-size:13px;color:#57534e;line-height:1.7}.note li{margin:2px 0}
.rel a{display:inline-block;margin:3px 4px 3px 0;padding:6px 11px;border-radius:999px;background:#fff;font-size:12.5px;box-shadow:0 1px 4px rgba(0,0,0,.06)}
table{width:100%;border-collapse:collapse;font-size:13.5px}td,th{padding:7px 4px;border-top:1px solid #f5f5f4;text-align:left}th{color:#a8a29e;font-weight:600;font-size:12px}
td.n{text-align:right;white-space:nowrap}${extraCss}
</style></head><body><main>
<p class="crumb"><a href="./">🏠 이거 얼만교?</a> › ${esc(title.split(' | ')[0])}</p>
${body}
<footer>${img('peek', '빼꼼 호멍이')}<a href="./">최저가 링크 모음으로</a> · <a href="blog/">블로그</a> · 캐릭터 호멍이 그림의 저작권은 원작자에게 있습니다.</footer>
</main>${BEACON}</body></html>
`;

const btn = (url, cls, name, style = '') => url ? `<a class="go ${cls}"${style ? ` style="${style}"` : ''} href="${esc(url)}" rel="sponsored nofollow noopener" target="_blank">${name}</a>` : '';

// 키워드 하나의 페이지: 쇼핑몰 검색 버튼 + 지금까지 비교한 기록 + 같은 카테고리 키워드
export function keywordPage(kw, { category = '', siblings = [], history = [], coupang, ali, linkprice } = {}) {
  const lpm = linkprice?.affiliateId ? linkprice.merchants || [] : [];
  const recs = history.filter((h) => h.keyword === kw && h.data?.picks && h.format !== 'quiz' && h.format !== 'poll').reverse();
  const programs = [...new Set([
    ...(coupang ? [PLATFORM.coupang.program] : []), ...(ali ? [PLATFORM.aliexpress.program] : []),
    ...recs.flatMap((r) => Object.entries(r.data.picks).filter(([, it]) => it.affiliateUrl).map(([p]) => PLATFORM[p].program)),
  ])];
  const ad = programs.length || lpm.length
    ? `<p class="ad">📢 이 페이지는 ${esc(programs.join(', '))} 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.${lpm.length ? ` ${esc(lpm.map((m) => m.name).join('·'))} 링크: ${esc(linkprice.disclosure)}` : ''}</p>` : '';
  const history_ = recs.length ? `
  <section class="card">
    <div class="head">${img('cool', '엄지척 호멍이', 'sm')}<div><h2>호멍이가 비교한 기록</h2><p class="when">검색 상위 상품 최저가 · 배송비·쿠폰 제외 · 같은 제품이라는 뜻은 아니에요</p></div></div>
    ${recs.map((r) => `<p class="when" style="margin-top:10px">${esc(kstStamp(new Date(r.at)))} 기준</p>
    ${Object.entries(r.data.picks).sort(([, a], [, b]) => a.price - b.price).map(([p, it]) => {
      const inner = `${it.image ? `<img src="${esc(it.image)}" alt="" width="52" height="52" loading="lazy" onerror="this.remove()">` : ''}<span class="pf">${esc(PLATFORM[p]?.name || p)}</span><span class="lb">${esc(it.title)}</span><b>${esc(won(it.price))}</b>`;
      return it.affiliateUrl ? `<a class="item" href="${esc(it.affiliateUrl)}" rel="sponsored nofollow noopener" target="_blank">${inner}<span class="arr">›</span></a>` : `<div class="item">${inner}</div>`;
    }).join('\n    ')}`).join('\n    ')}
  </section>` : '';
  const shops = [btn(coupang, 'cp', '쿠팡에서 보기'), btn(ali, 'al', '알리에서 보기'), ...lpm.map((m) => btn(lpLink(linkprice, m, kw), 'lp', `${esc(m.name)}에서 보기`, `background:${m.color}`))].filter(Boolean);
  const body = `
<header class="hero">
<div class="bubble">${esc(kw)}, 어디가 제일 싸노?</div>
${img('hello', '손 흔드는 호멍이')}
<h1>${esc(kw)} 최저가 비교</h1>
<p class="sub">쿠팡·알리익스프레스·G마켓·옥션 검색 결과를 한 번에.<br>${recs.length ? `마지막 비교 ${esc(day(recs[0].at))}` : '가격 비교 글이 올라오면 여기 기록이 쌓여요'}</p>
</header>
${ad}
${shops.length ? `<section class="card"><div class="head">${img('parcel', '택배 든 호멍이', 'sm')}<div><h2>쇼핑몰별 검색 결과</h2><p class="when">누르면 각 쇼핑몰에서 '${esc(kw)}' 검색 결과가 열려요</p></div></div><div class="bt">${shops.join('')}</div></section>` : ''}
${history_}
<section class="card note"><div class="head">${img('think', '고민하는 호멍이', 'sm')}<div><h2>사기 전에 한 번 더</h2></div></div>
<ul><li>최저가는 <b style="font-size:13px">배송비·쿠폰·카드 할인</b>에 따라 바뀌어요. 결제 직전 금액으로 비교하이소.</li>
<li>알리는 해외 배송이라 보통 1~2주 걸려요. 급하믄 쿠팡, 아이믄 알리.</li>
<li>이름이 같아도 사양·구성이 다를 수 있어요. 상세 페이지에서 확인!</li></ul></section>
${postsFor(history, kw).length ? `<section><h2 style="font-size:15px">📝 ${esc(kw)} 비교 글</h2><p class="rel">${postsFor(history, kw).map((h) => `<a href="${esc(postPath(h))}">${esc(headline(h).title)}</a>`).join('')}</p></section>` : ''}
${siblings.length ? `<section><h2 style="font-size:15px">${esc(category)} 다른 물건</h2><p class="rel">${siblings.map((s) => `<a href="${esc(kwPath(s))}">${esc(s)}</a>`).join('')}</p></section>` : ''}`;
  return shell({
    title: `${kw} 최저가 비교 — 쿠팡·알리·G마켓·옥션 | 이거 얼만교?`,
    desc: `${kw}, 어디가 제일 쌀까? 쿠팡·알리익스프레스·G마켓·옥션 검색 결과와 지금까지 비교한 최저가 기록을 한 번에 봅니다.`,
    path: kwPath(kw), body,
  });
}

// 장바구니 물가: 최근 ⑦ 글의 전체 품목표
export function marketPage(history) {
  const r = [...history].reverse().find((x) => x.format === 'market' && x.data?.rows?.length);
  if (!r) return null;
  const rows = r.data.rows.map((x) => ({ ...x, pct: x.week ? Math.round((x.price / x.week - 1) * 100) : null }))
    .sort((a, b) => (b.pct ?? -999) - (a.pct ?? -999));
  const region = r.data.region || '부산';
  const src = r.data.source === 'atprice' ? '한국농수산식품유통공사 (공공데이터포털)' : '한국농수산식품유통공사 KAMIS';
  const body = `
<header class="hero">
<div class="bubble">이번 주 장보기, 뭐가 올랐노?</div>
${img('idea', '아이디어 호멍이')}
<h1>${esc(region)} 장바구니 물가</h1>
<p class="sub">채소·과일·축산·수산 소매가격, 1주 전과 비교<br>${esc(kstStamp(new Date(r.at)))} 기준 · 매주 일요일 갱신</p>
</header>
<section class="card"><table><tr><th>품목</th><th>단위</th><th class="n">가격</th><th class="n">1주 전 대비</th></tr>
${rows.map((x) => `<tr><td>${esc(itemLabel(x))}</td><td>${esc(x.unit || '')}</td><td class="n">${esc(won(x.price))}</td><td class="n ${x.pct > 0 ? 'up' : x.pct < 0 ? 'dn' : ''}">${x.pct == null ? '-' : `${x.pct > 0 ? '▲' : x.pct < 0 ? '▼' : ''}${Math.abs(x.pct)}%`}</td></tr>`).join('\n')}
</table><p class="when">출처: ${esc(src)} · 소매가격, 시장별 평균</p></section>`;
  return shell({
    title: `${region} 장바구니 물가 — 이번 주 오른 것·내린 것 | 이거 얼만교?`,
    desc: `${region} 채소·과일·고기·생선 소매가격을 1주 전과 비교했습니다. ${kstStamp(new Date(r.at))} 기준, 한국농수산식품유통공사 자료.`,
    path: 'market.html', body,
  });
}

export function sitemap(urls) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(({ path, lastmod }) => `<url><loc>${SITE}${encodeURI(path)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`).join('\n')}
</urlset>
`;
}

// docs/ 에 키워드 페이지·물가 페이지·sitemap 을 쓴다. 키워드가 빠지면 그 페이지도 지운다
export function writeSeo(dir, history, { coupang = [], ali = [], categories = {}, linkprice = null } = {}) {
  const cp = new Map(coupang.map((l) => [l.keyword, l.url]));
  const al = new Map(ali.map((l) => [l.keyword, l.url]));
  const cats = Object.entries(categories).filter(([k, v]) => !k.startsWith('_') && Array.isArray(v));
  const kdir = join(dir, 'k');
  mkdirSync(kdir, { recursive: true });
  const urls = [{ path: '', lastmod: history.length ? day(history.at(-1).at) : undefined }];
  const keep = new Set();
  for (const [category, kws] of cats) for (const kw of kws) {
    const file = `${slug(kw)}.html`;
    if (keep.has(file)) continue;
    keep.add(file);
    writeFileSync(join(kdir, file), keywordPage(kw, { category, siblings: kws.filter((s) => s !== kw), history, coupang: cp.get(kw), ali: al.get(kw), linkprice }));
    const last = history.filter((h) => h.keyword === kw).at(-1);
    urls.push({ path: kwPath(kw), lastmod: last ? day(last.at) : undefined });
  }
  for (const f of readdirSync(kdir)) if (f.endsWith('.html') && !keep.has(f)) unlinkSync(join(kdir, f));
  const market = marketPage(history);
  if (market) {
    writeFileSync(join(dir, 'market.html'), market);
    urls.push({ path: 'market.html', lastmod: day([...history].reverse().find((x) => x.format === 'market').at) });
  } else if (existsSync(join(dir, 'market.html'))) unlinkSync(join(dir, 'market.html'));
  urls.push(...writeBlog(dir, history));
  writeFileSync(join(dir, 'sitemap.xml'), sitemap(urls));
  return urls.length;
}
