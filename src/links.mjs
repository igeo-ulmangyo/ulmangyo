// 프로필 링크 페이지 (docs/index.html): 최근 게시물의 제휴 링크 모음. 쇼츠·릴스·틱톡 설명란 링크는 안 눌리므로 프로필에 이 주소를 건다.
// GitHub Pages(docs 폴더)로 공개. 가격은 게시 시점 값이라 날짜를 같이 보여 준다.
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './env.mjs';
import { PLATFORM, won, kstStamp } from './compose.mjs';
import { marketMoves, itemLabel } from './formats.mjs';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const TITLE = { compare: '어디가 제일 쌀까', single: '최저가 확인', betrayal: '최저가의 함정', trending: '인기 TOP3', basket: '5만 원 장바구니' };

// 게시 기록 1건 → 링크 목록 [{ platform, label, price, url }]
export function linksOf(rec) {
  if (rec.format === 'quiz') return []; // 퀴즈는 링크 없는 글 (페이지에 올리면 정답도 드러남)
  const d = rec.data || {};
  const out = [];
  for (const [p, it] of Object.entries(d.picks || {})) if (it.affiliateUrl) out.push({ platform: p, label: rec.keyword, price: it.price, url: it.affiliateUrl });
  for (const [i, it] of (d.hot || []).entries()) if (it.affiliateUrl) out.push({ platform: 'aliexpress', label: `${i + 1}위 ${it.title}`, price: it.price, url: it.affiliateUrl });
  for (const [p, b] of Object.entries(d.baskets || {})) for (const c of b.cart) if (c.affiliateUrl) out.push({ platform: p, label: c.keyword, price: c.price, url: c.affiliateUrl });
  return out;
}

const SNS = [
  ['Threads', 'https://www.threads.com/@igeo.ulmangyo', '#000'],
  ['Instagram', 'https://www.instagram.com/igeo.ulmangyo/', '#d62976'],
  ['YouTube', 'https://www.youtube.com/@igeo.ulmangyo', '#ff0000'],
  ['TikTok', 'https://www.tiktok.com/@igeo.ulmangyo', '#111'],
];
const CAT_ICON = { '스마트폰 액세서리': '📱', 'PC 주변기기·데스크테리어': '🖥️', '공산품': '🧰', '자취·생활 꿀템': '🏠', '차량용품': '🚗', 'SNS 유행템': '🔥' };

// 가장 최근 ⑦ 장바구니 물가 (링크 없음) → 요약 상자
function marketBox(history) {
  const r = [...history].reverse().find((x) => x.format === 'market' && x.data?.rows?.length);
  if (!r) return '';
  const { up, down } = marketMoves(r.data.rows);
  const li = (x) => `<li><span>${esc(itemLabel(x))} <small>${esc(x.unit)}</small></span><b class="${x.pct > 0 ? 'up' : 'dn'}">${esc(won(x.price))} ${x.pct > 0 ? '▲' : '▼'}${Math.abs(x.pct)}%</b></li>`;
  return `
  <section class="box">
    <h2>🧺 이번 주 ${esc(r.data.region || '')} 장바구니 물가</h2>
    <p class="when">${esc(kstStamp(new Date(r.at)))} 기준 · 1주 전과 비교 · 출처 한국농수산식품유통공사</p>
    <ul class="mk">${up.map(li).join('')}${down.map(li).join('')}</ul>
  </section>`;
}

// coupang·ali: config/{coupang,ali}-links.json 의 검색 결과 링크 (가격 없음). categories: config/keywords.json
// 링크프라이스 딥링크 (센터의 '딥링크 변환' 결과와 같은 형식)
export const lpLink = (lp, m, kw) =>
  `https://click.linkprice.com/click.php?m=${m.id}&a=${lp.affiliateId}&l=9999&l_cd1=3&l_cd2=0&tu=${encodeURIComponent(m.search + encodeURIComponent(kw))}`;

export function renderPage(history, { limit = 14, handle = '', coupang = [], ali = [], categories = {}, linkprice = null } = {}) {
  const lpm = linkprice?.affiliateId ? linkprice.merchants || [] : [];
  const recent = [...history].reverse().filter((r) => linksOf(r).length).slice(0, limit);
  const cp = new Map(coupang.map((l) => [l.keyword, l.url]));
  const al = new Map(ali.map((l) => [l.keyword, l.url]));
  const programs = [...new Set([...recent.flatMap((r) => linksOf(r).map((l) => PLATFORM[l.platform].program)),
    ...(coupang.length ? [PLATFORM.coupang.program] : []), ...(ali.length ? [PLATFORM.aliexpress.program] : [])])];
  const btn = (url, cls, name) => url ? `<a class="go ${cls}" href="${esc(url)}" rel="sponsored nofollow noopener" target="_blank">${name}</a>` : '';
  const row = (kw) => `<div class="kw"><span>${esc(kw)}</span><span class="bt">${btn(cp.get(kw), 'cp', '쿠팡')}${btn(al.get(kw), 'al', '알리')}${lpm.map((m) => btn(lpLink(linkprice, m, kw), `lp" style="background:${m.color}`, esc(m.name))).join('')}</span></div>`;
  let cats = Object.entries(categories).filter(([k, v]) => !k.startsWith('_') && Array.isArray(v))
    .map(([k, v]) => [k, v.filter((kw) => cp.has(kw) || al.has(kw))]).filter(([, v]) => v.length);
  const listed = new Set(cats.flatMap(([, v]) => v));
  const rest = [...new Set([...cp.keys(), ...al.keys()])].filter((kw) => !listed.has(kw));
  if (rest.length) cats.push(['기타', rest]);
  const shelf = cats.length ? `
  <section>
    <h2>🛒 카테고리별 바로가기 <small>검색 결과로 이동</small></h2>
    ${cats.map(([k, v]) => `<details${k === cats[0][0] ? ' open' : ''}><summary>${CAT_ICON[k] || '📦'} ${esc(k)} <small>${v.length}</small></summary>${v.map(row).join('')}</details>`).join('\n    ')}
  </section>` : '';
  const cards = recent.map((r) => `
  <section>
    <h2>${esc(r.keyword)} <small>${esc(TITLE[r.format] || '')}</small></h2>
    <p class="when">${esc(kstStamp(new Date(r.at)))} 기준 가격 · 지금은 다를 수 있어요</p>
    ${linksOf(r).map((l) => `<a href="${esc(l.url)}" rel="sponsored nofollow noopener" target="_blank">
      <span class="pf">${esc(PLATFORM[l.platform].name)}</span><span class="lb">${esc(l.label)}</span><b>${esc(won(l.price))}</b></a>`).join('\n    ')}
  </section>`).join('\n');
  return `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>이거 얼만교? 최저가 링크</title>
<meta name="description" content="같은 물건, 어디가 제일 쌀까? 알리·쿠팡·11번가 검색 상위 최저가를 매일 비교합니다.">
<style>
body{margin:0;font-family:system-ui,-apple-system,'Malgun Gothic',sans-serif;background:#0f172a;color:#f1f5f9}
main{max-width:560px;margin:0 auto;padding:20px 16px 48px}
header{text-align:center;padding:12px 0 4px}.logo{font-size:44px;line-height:1}
h1{font-size:24px;margin:8px 0 2px}h1 small{display:block;font-size:13px;color:#94a3b8;font-weight:400;margin-top:4px}
.sub{color:#94a3b8;font-size:14px;margin:6px 0 14px}
.sns{display:flex;justify-content:center;flex-wrap:wrap;gap:8px;margin:12px 0 18px}
.sns a{display:inline-block;margin:0;padding:7px 12px;border-radius:16px;font-size:13px;font-weight:600;color:#fff}
.ad{background:#1e293b;border-radius:10px;padding:10px 12px;font-size:12px;color:#cbd5e1;margin-bottom:20px}
section{margin-bottom:24px}h2{font-size:17px;margin:0 0 4px}h2 small{color:#facc15;font-size:13px;font-weight:500;margin-left:6px}
.when{color:#94a3b8;font-size:12px;margin:2px 0 8px}
a{display:flex;gap:8px;align-items:center;background:#1e293b;color:inherit;text-decoration:none;border-radius:10px;padding:12px;margin:6px 0}
.pf{font-size:12px;background:#334155;border-radius:6px;padding:2px 6px;white-space:nowrap}
.lb{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px}b{color:#facc15;white-space:nowrap}
a.f{display:inline;background:none;padding:0;margin:0;color:#94a3b8;text-decoration:underline}
.box{background:#1e293b;border-radius:12px;padding:14px}
.mk{list-style:none;padding:0;margin:0}.mk li{display:flex;justify-content:space-between;gap:8px;padding:7px 0;border-top:1px solid #334155;font-size:14px}
.mk small{color:#94a3b8}.up{color:#f87171}.dn{color:#60a5fa}
details{background:#1e293b;border-radius:10px;margin:8px 0;padding:4px 12px}
summary{cursor:pointer;padding:10px 0;font-weight:600;font-size:15px}summary small{color:#94a3b8;font-weight:400;margin-left:4px}
.kw{display:flex;align-items:center;gap:6px;padding:8px 0;border-top:1px solid #334155;font-size:14px}.kw>span:first-child{flex:1}.bt{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:4px}
a.lp{color:#fff}
a.go{display:inline-block;margin:0;padding:6px 11px;border-radius:14px;font-size:12px;font-weight:700}
a.cp{background:#e11d48;color:#fff}a.al{background:#f97316;color:#fff}
.hint{background:#1e293b;border-radius:10px;padding:14px;font-size:14px;color:#cbd5e1;line-height:1.6}
.yt{background:#ff0000;color:#fff;border-radius:4px;padding:1px 6px;font-weight:700}
</style></head><body><main>
<header>
<div class="logo">💸</div>
<h1>이거 얼만교?${handle ? `<small>@${esc(handle)}</small>` : ''}</h1>
<p class="sub">같은 물건, 어디가 제일 쌀까?<br>알리·쿠팡·11번가 검색 상위 최저가를 매일 비교해요</p>
<div class="sns">${SNS.map(([n, u, c]) => `<a href="${u}" style="background:${c}" target="_blank" rel="noopener">${n}</a>`).join('')}</div>
</header>
${programs.length ? `<p class="ad">이 포스팅은 ${esc(programs.join(", "))} 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.${lpm.length ? ` ${esc(lpm.map((m) => m.name).join('·'))} 링크: ${esc(linkprice.disclosure)}` : ''} 가격은 게시 시점 기준이며 바뀔 수 있어요.</p>` : ''}
${cards ? `<h2 style="margin-bottom:10px">⚡ 최근 최저가</h2>${cards}` : `<section><p class="hint">⚡ 매일 저녁 새 최저가 비교가 올라와요. 영상·글에서 본 상품 링크가 여기에 모입니다.</p></section>`}
${marketBox(history)}
${shelf}
<footer class="sub" style="margin-top:32px;font-size:12px;line-height:1.8">
<span class="yt">▶ YouTube</span> 쇼츠: <a class="f" href="https://www.youtube.com/@igeo.ulmangyo">youtube.com/@igeo.ulmangyo</a><br>
이 서비스는 YouTube API 서비스를 사용합니다 · This service uses YouTube API Services.<br>
<a class="f" href="privacy.html">개인정보처리방침 · Privacy Policy</a> · <a class="f" href="terms.html">이용약관 · Terms</a> · <a class="f" href="https://www.youtube.com/t/terms">YouTube 서비스 약관</a> · <a class="f" href="https://policies.google.com/privacy">Google 개인정보처리방침</a>
</footer>
</main></body></html>
`;
}

export function writePage(history, opts) {
  const dir = join(ROOT, 'docs');
  mkdirSync(dir, { recursive: true });
  const cfg = (f) => { try { return JSON.parse(readFileSync(join(ROOT, 'config', f), 'utf8')); } catch { return {}; } };
  writeFileSync(join(dir, 'index.html'), renderPage(history, {
    coupang: cfg('coupang-links.json').links || [], ali: cfg('ali-links.json').links || [], categories: cfg('keywords.json'), linkprice: cfg('linkprice.json'), ...opts,
  }));
  return join(dir, 'index.html');
}
