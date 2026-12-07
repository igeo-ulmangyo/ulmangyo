// 프로필 링크 페이지 (docs/index.html): 최근 게시물의 제휴 링크 모음. 쇼츠·릴스·틱톡 설명란 링크는 안 눌리므로 프로필에 이 주소를 건다.
// GitHub Pages(docs 폴더)로 공개. 가격은 게시 시점 값이라 날짜를 같이 보여 준다.
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './env.mjs';
import { PLATFORM, won, kstStamp } from './compose.mjs';
import { marketMoves, itemLabel } from './formats.mjs';
import { writeSeo, kwPath } from './seo.mjs';
import { seasonOn } from './auto.mjs';

// 방문 통계 (12/7): Cloudflare Web Analytics — 쿠키 없음·개인 추적 없음, 토큰은 페이지에 공개되는 값. 모든 생성 페이지 끝에 붙인다
export const BEACON = `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "d1d2b0a8109041559f27d4a95f9175dd"}'></script>`;
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const TITLE = { compare: '어디가 제일 쌀까', single: '최저가 확인', betrayal: '최저가의 함정', trending: '인기 TOP3', basket: '5만 원 장바구니', drop: '최저가 갱신' };

// 게시 기록 1건 → 링크 목록 [{ platform, label, price, url }]
export function linksOf(rec) {
  if (rec.format === 'quiz' || rec.format === 'poll') return []; // 퀴즈는 링크 없는 글 (페이지에 올리면 정답도 드러남)
  const d = rec.data || {};
  const out = [];
  for (const [p, it] of Object.entries(d.picks || {})) if (it.affiliateUrl) out.push({ platform: p, label: rec.keyword, price: it.price, url: it.affiliateUrl, image: it.image });
  for (const [i, it] of (d.hot || []).entries()) if (it.affiliateUrl) out.push({ platform: 'aliexpress', label: `${i + 1}위 ${it.title}`, price: it.price, url: it.affiliateUrl, image: it.image });
  for (const t of d.drops || []) if (t.affiliateUrl) out.push({ platform: 'aliexpress', label: `${t.kw} (평소 ${won(t.usual)} ▼${t.pct}%)`, price: t.price, url: t.affiliateUrl, image: t.image });
  for (const [p, b] of Object.entries(d.baskets || {})) for (const c of b.cart) if (c.affiliateUrl) out.push({ platform: p, label: c.keyword, price: c.price, url: c.affiliateUrl });
  return out;
}

const SNS = [
  ['Threads', 'https://www.threads.com/@igeo.ulmangyo', '#111'],
  ['Instagram', 'https://www.instagram.com/igeo.ulmangyo/', '#d62976'],
  ['YouTube', 'https://www.youtube.com/@igeo.ulmangyo', '#ff0033'],
  ['TikTok', 'https://www.tiktok.com/@igeo.ulmangyo', '#111'],
];
const CAT_ICON = { '스마트폰 액세서리': '📱', 'PC 주변기기·데스크테리어': '🖥️', '공산품': '🧰', '자취·생활 꿀템': '🏠', '차량용품': '🚗', 'SNS 유행템': '🔥' };
// 호멍이 그림: docs/img/*.webp (assets/homeong 원본을 240px 로 줄인 것, 사용자 허락 2026-12-06)
export const img = (name, alt, cls = '') => `<img class="mascot ${cls}" src="img/${name}.webp" alt="${alt}" width="120" loading="lazy">`;

// 가장 최근 ⑦ 장바구니 물가 (링크 없음) → 요약 상자
function marketBox(history) {
  const r = [...history].reverse().find((x) => x.format === 'market' && x.data?.rows?.length);
  if (!r) return '';
  const { up, down } = marketMoves(r.data.rows);
  const li = (x) => `<li><span>${esc(itemLabel(x))} <small>${esc(x.unit)}</small></span><b class="${x.pct > 0 ? 'up' : 'dn'}">${esc(won(x.price))} ${x.pct > 0 ? '▲' : '▼'}${Math.abs(x.pct)}%</b></li>`;
  return `
  <section class="card">
    <div class="head">${img('idea', '호멍이 아이디어', 'sm')}<div><h2>이번 주 ${esc(r.data.region || '')} 장바구니 물가</h2>
    <p class="when">${esc(kstStamp(new Date(r.at)))} 기준 · 1주 전과 비교 · 출처 한국농수산식품유통공사</p></div></div>
    <ul class="mk">${up.map(li).join('')}${down.map(li).join('')}</ul>
    <p class="when" style="text-align:right;margin-top:6px"><a href="market.html" style="color:#ea580c;font-weight:700">전체 품목 보기 ›</a></p>
  </section>`;
}

// 링크 페이지·키워드 페이지(seo.mjs) 공용 스타일
export const CSS = `*{box-sizing:border-box}
body{margin:0;font-family:'Pretendard',system-ui,-apple-system,'Malgun Gothic',sans-serif;background:#fff7ed;color:#1f2937;-webkit-font-smoothing:antialiased}
main{max-width:520px;margin:0 auto;padding:16px 14px 40px}
a{color:inherit;text-decoration:none}
.hero{text-align:center;padding:10px 0 6px}
.hero .mascot{width:132px;height:auto;display:block;margin:0 auto -6px}
.bubble{display:inline-block;position:relative;background:#fff;border:2px solid #fdba74;border-radius:16px;padding:7px 14px;font-size:14px;font-weight:700;color:#c2410c;margin-bottom:6px}
.bubble:after{content:'';position:absolute;left:50%;bottom:-8px;margin-left:-7px;border:7px solid transparent;border-top-color:#fdba74;border-bottom:0}
h1{font-size:28px;margin:6px 0 2px;letter-spacing:-.5px}h1 small{display:block;font-size:13px;color:#9a3412;font-weight:500;margin-top:2px}
.sub{color:#78716c;font-size:14px;margin:6px 0 12px;line-height:1.5}
.sns{display:flex;justify-content:center;flex-wrap:wrap;gap:6px;margin:0 0 14px}
.sns a{padding:7px 13px;border-radius:999px;font-size:12px;font-weight:700;color:#fff}
.ad{background:#fff;border:1px dashed #fdba74;border-radius:12px;padding:9px 12px;font-size:11.5px;color:#78716c;margin:0 0 16px;line-height:1.5}
section{margin-bottom:16px}
.card{background:#fff;border-radius:18px;padding:14px;box-shadow:0 2px 10px rgba(194,65,12,.08);position:relative}
.head{display:flex;align-items:center;gap:10px;margin-bottom:8px}.head h2{font-size:17px;margin:0}
.mascot.sm{width:56px;height:auto;flex:none}
.when{color:#a8a29e;font-size:12px;margin:2px 0 0}
h3{font-size:16px;margin:0}h3 small{color:#ea580c;font-size:12px;font-weight:600;margin-left:4px}
.badge{position:absolute;top:12px;right:12px;background:#ef4444;color:#fff;font-size:11px;font-weight:800;border-radius:999px;padding:2px 8px}
.item{display:flex;align-items:center;gap:8px;background:#fff7ed;border-radius:12px;padding:9px;margin-top:8px;transition:transform .1s}
.item:active{transform:scale(.98)}.item img{border-radius:8px;object-fit:cover;flex:none}
.pf{font-size:11px;background:#fed7aa;color:#9a3412;border-radius:6px;padding:2px 6px;white-space:nowrap;font-weight:700}
.lb{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px}
b{color:#dc2626;white-space:nowrap;font-size:15px}.arr{color:#fb923c;font-size:20px;font-weight:700}
.empty{display:flex;align-items:center;gap:12px;font-size:14px;line-height:1.6;color:#57534e}
.mk{list-style:none;padding:0;margin:0}.mk li{display:flex;justify-content:space-between;gap:8px;padding:8px 2px;border-top:1px solid #f5f5f4;font-size:14px}
.mk small{color:#a8a29e}.mk b{font-size:14px}.up{color:#dc2626}.dn{color:#2563eb}
.search form{display:flex;flex-direction:column;gap:8px}
.search input{width:100%;padding:12px 14px;border:2px solid #fed7aa;border-radius:12px;font-size:15px;outline:none;background:#fffbf5}
.search input:focus{border-color:#fb923c}
.search .bt{display:flex;gap:8px}.search button{flex:1;border:0;border-radius:12px;padding:11px;color:#fff;font-weight:800;font-size:14px;cursor:pointer}
.tabs{display:flex;gap:6px;overflow-x:auto;padding:2px 0 8px;scrollbar-width:none}.tabs::-webkit-scrollbar{display:none}
.tab{flex:none;border:0;background:#fff;color:#57534e;border-radius:999px;padding:8px 12px;font-size:13px;font-weight:700;cursor:pointer;box-shadow:0 1px 4px rgba(0,0,0,.06)}
.tab.on{background:#f97316;color:#fff}
.panel{display:none;background:#fff;border-radius:18px;padding:4px 12px;box-shadow:0 2px 10px rgba(194,65,12,.08)}.panel.on{display:block}
.kw{padding:10px 0;border-top:1px solid #f5f5f4}.kw:first-child{border-top:0}
.nm{display:block;font-size:14.5px;font-weight:600;margin-bottom:6px}
.bt{display:flex;flex-wrap:wrap;gap:5px}
a.go{padding:6px 11px;border-radius:999px;font-size:12px;font-weight:800;color:#fff}
a.cp{background:#e11d48}a.al{background:#f97316}
footer{text-align:center;color:#a8a29e;font-size:11.5px;line-height:1.8;margin-top:28px}
footer .mascot{width:96px;height:auto;display:block;margin:0 auto}
footer a{text-decoration:underline}
`;

// 링크프라이스 딥링크 (센터의 '딥링크 변환' 결과와 같은 형식)
export const lpLink = (lp, m, kw) =>
  `https://click.linkprice.com/click.php?m=${m.id}&a=${lp.affiliateId}&l=9999&l_cd1=3&l_cd2=0&tu=${encodeURIComponent(m.search + encodeURIComponent(kw))}`;

// coupang·ali: config/{coupang,ali}-links.json 의 검색 결과 링크 (가격 없음). categories: config/keywords.json. linkprice: config/linkprice.json
export function renderPage(history, { limit = 14, handle = '', coupang = [], ali = [], categories = {}, linkprice = null } = {}) {
  const lpm = linkprice?.affiliateId ? linkprice.merchants || [] : [];
  const recent = [...history].reverse().filter((r) => linksOf(r).length).slice(0, limit);
  const cp = new Map(coupang.map((l) => [l.keyword, l.url]));
  const al = new Map(ali.map((l) => [l.keyword, l.url]));
  const programs = [...new Set([...recent.flatMap((r) => linksOf(r).map((l) => PLATFORM[l.platform].program)),
    ...(coupang.length ? [PLATFORM.coupang.program] : []), ...(ali.length ? [PLATFORM.aliexpress.program] : [])])];
  const btn = (url, cls, name, style = '') => url ? `<a class="go ${cls}"${style ? ` style="${style}"` : ''} href="${esc(url)}" rel="sponsored nofollow noopener" target="_blank">${name}</a>` : '';
  const row = (kw) => `<div class="kw"><a class="nm" href="${esc(kwPath(kw))}">${esc(kw)} <small style="color:#fb923c">비교 기록 ›</small></a><span class="bt">${btn(cp.get(kw), 'cp', '쿠팡')}${btn(al.get(kw), 'al', '알리')}${lpm.map((m) => btn(lpLink(linkprice, m, kw), 'lp', esc(m.name), `background:${m.color}`)).join('')}</span></div>`;
  const cats = Object.entries(categories).filter(([k, v]) => !k.startsWith('_') && Array.isArray(v))
    .map(([k, v]) => [k, v.filter((kw) => cp.has(kw) || al.has(kw))]).filter(([, v]) => v.length);
  const listed = new Set(cats.flatMap(([, v]) => v));
  const rest = [...new Set([...cp.keys(), ...al.keys()])].filter((kw) => !listed.has(kw));
  if (rest.length) cats.push(['기타', rest]);
  const shelf = cats.length ? `
  <section>
    <div class="head">${img('parcel', '택배 든 호멍이', 'sm')}<div><h2>카테고리별 바로가기</h2><p class="when">누르면 각 쇼핑몰 검색 결과로 가요 · 가격 비교해 보고 사이소</p></div></div>
    <div class="tabs">${cats.map(([k], i) => `<button class="tab${i ? '' : ' on'}" data-i="${i}">${CAT_ICON[k] || '📦'} ${esc(k)}</button>`).join('')}</div>
    ${cats.map(([, v], i) => `<div class="panel${i ? '' : ' on'}" data-i="${i}">${v.map(row).join('')}</div>`).join('\n    ')}
  </section>` : '';
  const search = lpm.length ? `
  <section class="card search">
    <div class="head">${img('think', '고민하는 호멍이', 'sm')}<div><h2>찾는 물건 따로 있나?</h2><p class="when">검색어 넣고 쇼핑몰 골라 보이소</p></div></div>
    <form id="q" autocomplete="off"><input name="q" placeholder="예: 블루투스 스피커" required>
    <div class="bt">${lpm.map((m) => `<button type="submit" data-m="${m.id}" style="background:${m.color}">${esc(m.name)}에서 찾기</button>`).join('')}</div></form>
  </section>` : '';
  const cards = recent.map((r, i) => `
  <section class="card deal">
    ${i === 0 ? `<span class="badge">NEW</span>` : ''}
    <h3>${esc(r.keyword)} <small>${esc(TITLE[r.format] || '')}</small></h3>
    <p class="when">${esc(kstStamp(new Date(r.at)))} 기준 가격 · 지금은 다를 수 있어요</p>
    ${linksOf(r).map((l) => `<a class="item" href="${esc(l.url)}" rel="sponsored nofollow noopener" target="_blank">
      ${l.image ? `<img src="${esc(l.image)}" alt="" width="52" height="52" loading="lazy" onerror="this.remove()">` : ''}<span class="pf">${esc(PLATFORM[l.platform].name)}</span><span class="lb">${esc(l.label)}</span><b>${esc(won(l.price))}</b><span class="arr">›</span></a>`).join('\n    ')}
  </section>`).join('\n');
  const lpJson = lpm.length ? JSON.stringify({ a: linkprice.affiliateId, m: Object.fromEntries(lpm.map((m) => [m.id, m.search])) }).replace(/</g, '\\u003c') : 'null';
  return `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>이거 얼만교? 최저가 링크</title>
<meta name="description" content="같은 물건, 어디가 제일 쌀까? 알리·쿠팡·11번가 검색 상위 최저가를 매일 비교합니다.">
<meta property="og:title" content="이거 얼만교? 최저가 링크"><meta property="og:image" content="img/hello.webp">
<style>
${CSS}</style></head><body><main>
<header class="hero">
<div class="bubble">어서 온나~ 오늘 뭐 사러 왔노?</div>
${img('hello', '손 흔드는 호멍이')}
<h1>이거 얼만교?${handle ? `<small>@${esc(handle)}</small>` : ''}</h1>
<p class="sub">같은 물건, 어디가 제일 쌀까?<br>알리·쿠팡·11번가 검색 상위 최저가를 매일 비교해요</p>
<nav class="sns">${SNS.map(([n, u, c]) => `<a href="${u}" style="background:${c}" target="_blank" rel="noopener">${n}</a>`).join('')}<a href="blog/" style="background:#ea580c">📝 블로그</a></nav>
</header>
${programs.length || lpm.length ? `<p class="ad">📢 이 페이지는 ${esc(programs.join(', '))} 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.${lpm.length ? ` ${esc(lpm.map((m) => m.name).join('·'))} 링크: ${esc(linkprice.disclosure)}` : ''} 가격은 게시 시점 기준이며 바뀔 수 있어요.</p>` : ''}
${cards ? `<div class="head">${img('cool', '엄지척 호멍이', 'sm')}<div><h2>호멍이가 찾은 최저가</h2><p class="when">영상·글에 나온 상품 링크예요</p></div></div>${cards}`
    : `<section class="card"><div class="empty">${img('cool', '엄지척 호멍이', 'sm')}<span><b style="color:#ea580c;font-size:14px">매일 저녁 새 최저가!</b><br>영상·글에서 본 상품 링크가 여기 모여요.</span></div></section>`}
${marketBox(history)}
${shelf}
${search}
<footer>
${img('peek', '빼꼼 호멍이')}
<a href="https://www.youtube.com/@igeo.ulmangyo">YouTube 쇼츠</a> · 이 서비스는 YouTube API 서비스를 사용합니다 · This service uses YouTube API Services.<br>
<a href="privacy.html">개인정보처리방침 · Privacy Policy</a> · <a href="terms.html">이용약관 · Terms</a> · <a href="https://www.youtube.com/t/terms">YouTube 서비스 약관</a> · <a href="https://policies.google.com/privacy">Google 개인정보처리방침</a><br>
캐릭터 호멍이 그림의 저작권은 원작자에게 있습니다.
</footer>
</main>
<script>
document.querySelectorAll('.tab').forEach((t) => t.onclick = () => {
  document.querySelectorAll('.tab,.panel').forEach((e) => e.classList.toggle('on', e.dataset.i === t.dataset.i));
});
const LP = ${lpJson}, f = document.getElementById('q');
if (f && LP) f.onsubmit = (e) => {
  e.preventDefault();
  const q = f.q.value.trim(), m = (e.submitter || f.querySelector('button')).dataset.m;
  if (q) window.open('https://click.linkprice.com/click.php?m=' + m + '&a=' + LP.a + '&l=9999&l_cd1=3&l_cd2=0&tu=' + encodeURIComponent(LP.m[m] + encodeURIComponent(q)), '_blank', 'noopener');
};
</script>
${BEACON}
</body></html>
`;
}

export function writePage(history, opts) {
  const dir = join(ROOT, 'docs');
  mkdirSync(dir, { recursive: true });
  const cfg = (f) => { try { return JSON.parse(readFileSync(join(ROOT, 'config', f), 'utf8')); } catch { return {}; } };
  const conf = { coupang: cfg('coupang-links.json').links || [], ali: cfg('ali-links.json').links || [], categories: cfg('keywords.json'), linkprice: cfg('linkprice.json') };
  // 시즌 특집: 링크 페이지엔 지금 시즌만 맨 앞 탭으로, 검색용 페이지는 모든 시즌 키워드를 늘 유지 (내년에도 검색 유입)
  const seasons = cfg('seasons.json');
  const seasonCat = (x) => [`${x.name} 특집`, [...new Set([...Object.values(x.keywords).flat(), ...(x.basket?.keywords || [])])]];
  const now = seasonOn(opts?.now || new Date(), seasons);
  const page = { ...conf, categories: now ? Object.fromEntries([seasonCat(now), ...Object.entries(conf.categories)]) : conf.categories };
  writeFileSync(join(dir, 'index.html'), renderPage(history, { ...page, ...opts }));
  writeSeo(dir, history, { ...conf, categories: { ...conf.categories, ...Object.fromEntries((seasons.seasons || []).map(seasonCat)) } });
  return join(dir, 'index.html');
}
