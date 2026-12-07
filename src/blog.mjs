// 블로그 (2026-12-06): 매일 저녁 글을 검색용 글 1편으로 (docs/blog/<날짜>-<키워드>.html), 주마다 정리글 1편, 목록 docs/blog/index.html.
// 네이버 블로그·티스토리는 자동 글쓰기 API 가 없어서(네이버 2020 종료, 티스토리 2024 종료) 이미 검색엔진에 등록된 GitHub Pages 에 둔다.
// 규칙은 글과 같다: 가격·판매량·리뷰 수는 API 값만 + 기준 시각, 같은 제품 단정 금지, 써 본 척 금지, 대가성 문구 맨 위, 제휴 링크 rel=sponsored.
import { mkdirSync, writeFileSync, readdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { PLATFORM, won, kstStamp, verdict } from './compose.mjs';
import { CHECKLIST, marketMoves, itemLabel } from './formats.mjs';
import { esc, img } from './links.mjs';
import { shell, slug, kwPath } from './seo.mjs';
import { hookOf, gapText } from './video/script.mjs';

const kst = (d) => new Date(new Date(d).getTime() + 9 * 3600000);
const ymd = (d) => kst(d).toISOString().slice(0, 10);
const md = (d) => { const k = kst(d); return `${k.getUTCMonth() + 1}/${k.getUTCDate()}`; };
const FORMAT_NAME = { compare: '가격 비교', single: '최저가 확인', betrayal: '최저가의 함정', quiz: '가격 맞히기', basket: '5만 원 장바구니', trending: '인기 TOP', market: '장바구니 물가' };

// 블로그에 올릴 글: 저녁 글만 (점심 투표 제외), 내용 있는 것
export const blogPosts = (history) => history.filter((h) => h.postId && h.slot !== 'lunch' && h.format !== 'poll' && h.data);
export const postPath = (h) => `blog/${ymd(h.at)}-${slug(h.keyword)}.html`;

const sponsoredA = (url, inner, cls = 'item') => `<a class="${cls}" href="${esc(url)}" rel="sponsored nofollow noopener" target="_blank">${inner}</a>`;
const proofText = (it) => (it.sold ? `최근 판매 ${it.sold.toLocaleString('ko-KR')}개` : it.reviews ? `리뷰 ${it.reviews.toLocaleString('ko-KR')}개` : '');
function programsOf(h) {
  const d = h.data || {};
  const ps = [
    ...Object.entries(d.picks || {}).filter(([, it]) => it.affiliateUrl).map(([p]) => p),
    ...(d.hot || []).filter((x) => x.affiliateUrl).map(() => 'aliexpress'),
    ...Object.entries(d.baskets || {}).filter(([, b]) => b.cart?.some((c) => c.affiliateUrl)).map(([p]) => p),
  ];
  return [...new Set(ps)].map((p) => PLATFORM[p]?.program).filter(Boolean);
}
const adLine = (programs) => programs.length ? `<p class="ad">📢 이 글은 ${esc(programs.join(', '))} 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다. 가격은 글을 쓴 시점 기준이며 바뀔 수 있어요.</p>` : '';
const itemRow = (p, it) => {
  const inner = `${it.image ? `<img src="${esc(it.image)}" alt="" width="52" height="52" loading="lazy" onerror="this.remove()">` : ''}<span class="pf">${esc(PLATFORM[p]?.name || p)}</span><span class="lb">${esc(it.title)}${proofText(it) ? `<br><small style="color:#a8a29e">${esc(proofText(it))} · ${esc(it.shipping || '')}</small>` : ''}</span><b>${esc(won(it.price))}</b>`;
  return it.affiliateUrl ? sponsoredA(it.affiliateUrl, `${inner}<span class="arr">›</span>`) : `<div class="item">${inner}</div>`;
};

// 글 제목·요약 (목록·주간 정리·meta 에 같이 씀)
export function headline(h) {
  const d = h.data || {};
  const kw = h.keyword;
  if (h.format === 'market') return { title: `${md(h.at)} ${kw} — 이번 주 오른 것·내린 것`, desc: `${kw}: 채소·과일·고기·생선 소매가격을 1주 전과 비교했어요.` };
  if (h.format === 'basket') return { title: `5만 원으로 ${kw}, 몇 개 담길까? (${md(h.at)})`, desc: `${kw} 테마로 쇼핑몰별 5만 원 장바구니를 채워 봤어요.` };
  if (h.format === 'drop') return { title: `알리 최저가 갱신 TOP${(d.drops || []).length} (${md(h.at)})`, desc: `매일 기록한 알리익스프레스 가격 중 오늘이 가장 싼 상품: ${(d.drops || []).map((t) => t.kw).join(', ')}.` };
  if (h.format === 'trending') return { title: `${kw} 알리 인기 TOP${(d.hot || []).slice(0, 3).length} (${md(h.at)})`, desc: `요즘 알리익스프레스에서 인기상품으로 꼽힌 ${kw}를 모았어요.` };
  const ps = Object.entries(d.picks || {}).sort(([, a], [, b]) => a.price - b.price);
  const lo = ps[0];
  if (h.format === 'quiz') return { title: `${kw} 최저가 맞히기 정답 (${md(h.at)})`, desc: lo ? `${kw}, ${PLATFORM[lo[0]].name} 검색 최저가는 얼마였을까? 정답과 고르는 요령.` : kw };
  const gap = ps.length >= 2 ? gapText(lo[1].price, ps.at(-1)[1].price) : null;
  return {
    title: `${kw} 최저가 비교 (${md(h.at)}) — ${ps.map(([p]) => PLATFORM[p].name).join(' vs ')}${gap ? `, ${gap.text}` : ''}`,
    desc: lo ? `${kw}, 어디가 제일 쌀까? ${kstStamp(new Date(h.at))} 기준 검색 상위 상품 최저가는 ${PLATFORM[lo[0]].name} ${won(lo[1].price)}. 고르는 요령과 결제 전 체크까지.` : kw,
  };
}

function bodyOf(h) {
  const d = h.data || {};
  const kw = h.keyword;
  const { pain, tip } = hookOf(kw);
  const stamp = `${kstStamp(new Date(h.at))} 기준`;
  const tipBox = tip ? `<section class="card note"><div class="head">${img('idea', '아이디어 호멍이', 'sm')}<div><h2>고르는 요령</h2></div></div><p>${esc(tip)}! 상세 페이지에서 사양·구성을 꼭 확인하이소.</p></section>` : '';
  const check = `<section class="card note"><div class="head">${img('think', '고민하는 호멍이', 'sm')}<div><h2>결제 전 체크리스트</h2></div></div><ul>${CHECKLIST.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></section>`;
  if (['compare', 'single', 'betrayal', 'quiz'].includes(h.format)) {
    const ps = Object.entries(d.picks || {}).sort(([, a], [, b]) => a.price - b.price);
    const mids = Object.entries(d.stats || {}).filter(([, s]) => s?.median);
    return `
${pain ? `<p class="lead">${esc(pain)}</p>` : ''}
<p>호멍이가 ${esc(stamp)}으로 쇼핑몰마다 '${esc(kw)}'를 검색해서, 검색 상위 상품 중 <b>최저가</b>를 골라 봤어요. 판매량이나 리뷰가 너무 적은 상품은 빼고 골랐어요. 이름이 비슷해도 <b>같은 제품이라는 뜻은 아니에요</b>.</p>
<section class="card"><div class="head">${img('cool', '엄지척 호멍이', 'sm')}<div><h2>${h.format === 'quiz' ? '정답 공개' : '쇼핑몰별 최저가'}</h2><p class="when">${esc(stamp)} · 배송비·쿠폰 제외</p></div></div>
${ps.map(([p, it]) => itemRow(p, it)).join('\n')}
${ps.length >= 2 && h.format === 'compare' ? `<p style="margin-top:10px;font-weight:700">👉 ${esc(verdict(d.picks))}</p>` : ''}
${mids.length ? `<p class="when" style="margin-top:8px">검색 상위 상품 중간 가격: ${mids.map(([p, s]) => `${esc(PLATFORM[p]?.name || p)} ${esc(won(s.median))}`).join(' · ')} — 최저가만 보고 사면 구성·옵션이 다를 수 있어요</p>` : ''}
</section>
${tipBox}${check}`;
  }
  if (h.format === 'basket') {
    return `
<p>${esc(stamp)}, 5만 원 안에서 '${esc(kw)}'에 필요한 물건을 쇼핑몰별로 검색 최저가로 담아 봤어요.</p>
${Object.entries(d.baskets || {}).filter(([, b]) => b.cart?.length).map(([p, b]) => `<section class="card"><h2>${esc(PLATFORM[p]?.name || p)} — ${b.cart.length}개, 합계 ${esc(won(b.total))}</h2>
${b.cart.map((c) => { const inner = `<span class="lb">${esc(c.keyword)}</span><b>${esc(won(c.price))}</b>`; return c.affiliateUrl ? sponsoredA(c.affiliateUrl, `${inner}<span class="arr">›</span>`) : `<div class="item">${inner}</div>`; }).join('\n')}</section>`).join('\n')}
${check}`;
  }
  if (h.format === 'drop') {
    const days = Math.max(0, ...(d.drops || []).map((t) => t.days));
    return `
<p>이 계정이 매일 같은 시간대에 기록한 알리익스프레스 검색 가격(가장 싼 옵션 기준)이에요. 같은 상품 번호의 최근 ${days}일 기록 중 ${esc(stamp)} 가격이 가장 낮은 상품만 모았어요. 쿠폰·환율·시간대에 따라 바뀔 수 있어요.</p>
<section class="card">${(d.drops || []).map((t, i) => itemRow('aliexpress', { ...t, title: `${i + 1}. ${t.title} — 평소 ${won(t.usual)}, ▼${t.pct}%` })).join('\n')}</section>
${check}`;
  }
  if (h.format === 'trending') {
    return `
<p>${esc(stamp)} 알리익스프레스에서 '${esc(kw)}'로 많이 팔리는 상품이에요 (판매량은 알리 API 값).</p>
<section class="card">${(d.hot || []).slice(0, 3).map((t, i) => itemRow('aliexpress', { ...t, title: `${i + 1}위 ${t.title}` })).join('\n')}</section>
${tipBox}${check}`;
  }
  if (h.format === 'market') {
    const { up, down } = marketMoves(d.rows || []);
    const li = (x) => `<li>${esc(itemLabel(x))} ${esc(x.unit || '')} — <b>${esc(won(x.price))}</b> ${x.pct > 0 ? '▲' : '▼'}${Math.abs(x.pct)}%</li>`;
    return `
<p>${esc(d.region || '')} 소매가격(${esc(stamp)} 조회)을 1주 전과 비교했어요. 출처: 한국농수산식품유통공사${d.source === 'atprice' ? ' (공공데이터포털)' : ' KAMIS'}.</p>
<section class="card"><h2>📈 오른 것</h2><ul>${up.map(li).join('')}</ul><h2>📉 내린 것</h2><ul>${down.map(li).join('')}</ul>
<p class="when" style="text-align:right"><a href="market.html" style="color:#ea580c;font-weight:700">전체 품목 보기 ›</a></p></section>`;
  }
  return '';
}

export function articlePage(h, { prev, next } = {}) {
  const { title, desc } = headline(h);
  const kwLink = h.format === 'market' || h.format === 'drop' ? '' : `<a href="${esc(kwPath(h.keyword))}">'${esc(h.keyword)}' 쇼핑몰별 검색·지난 비교 기록 ›</a>`;
  const nav = [prev ? `<a href="${esc(postPath(prev))}">‹ ${esc(prev.keyword)}</a>` : '', '<a href="blog/">글 목록</a>', next ? `<a href="${esc(postPath(next))}">${esc(next.keyword)} ›</a>` : ''].filter(Boolean);
  const body = `
<header class="hero">
<div class="bubble">${esc(FORMAT_NAME[h.format] || '최저가')} · ${esc(ymd(h.at))}</div>
<h1 style="font-size:21px">${esc(title)}</h1>
</header>
${adLine(programsOf(h))}
<article>${bodyOf(h)}</article>
${kwLink ? `<p class="rel">${kwLink}</p>` : ''}
<p class="rel">${nav.join(' ')}</p>`;
  return shell({ title: `${title} | 이거 얼만교?`, desc, path: postPath(h), body, extraCss: BLOG_CSS });
}

// 주간 정리: 월~일(KST) 묶음, 글 2개 이상인 주만
const monday = (d) => { const k = kst(d); const dow = (k.getUTCDay() + 6) % 7; return new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate() - dow)); };
export function weeks(posts) {
  const m = new Map();
  for (const h of posts) { const key = monday(h.at).toISOString().slice(0, 10); (m.get(key) || m.set(key, []).get(key)).push(h); }
  return [...m].filter(([, a]) => a.length >= 2).map(([start, list]) => ({ start, list, path: `blog/week-${start}.html` }));
}
const weekLabel = (start) => { const s = new Date(`${start}T00:00:00Z`), e = new Date(s.getTime() + 6 * 86400000); return `${s.getUTCMonth() + 1}월 ${s.getUTCDate()}일~${e.getUTCMonth() + 1 === s.getUTCMonth() + 1 ? '' : `${e.getUTCMonth() + 1}월 `}${e.getUTCDate()}일`; };
export function weekPage(w) {
  const title = `${weekLabel(w.start)} 최저가 모음`;
  const kws = w.list.filter((h) => h.format !== 'market').map((h) => h.keyword);
  const rows = w.list.map((h) => {
    const ps = Object.entries(h.data?.picks || {}).sort(([, a], [, b]) => a.price - b.price);
    const best = ps[0] ? `${PLATFORM[ps[0][0]].name} ${won(ps[0][1].price)}` : '';
    return `<a class="item" href="${esc(postPath(h))}"><span class="pf">${esc(md(h.at))}</span><span class="lb">${esc(h.keyword)} <small style="color:#a8a29e">${esc(FORMAT_NAME[h.format] || '')}</small></span><b>${esc(best)}</b><span class="arr">›</span></a>`;
  }).join('\n');
  const body = `
<header class="hero"><div class="bubble">이번 주 뭐 쌌노?</div>${img('cool', '엄지척 호멍이')}<h1 style="font-size:21px">${esc(title)}</h1>
<p class="sub">${esc(kws.slice(0, 6).join(' · '))}</p></header>
<p>${esc(weekLabel(w.start))} 동안 호멍이가 비교한 물건을 한 번에 모았어요. 가격은 글마다 적힌 시각 기준이에요. 누르면 자세한 비교와 링크로 가요.</p>
<section class="card">${rows}</section>
<p class="rel"><a href="blog/">글 목록 ›</a></p>`;
  return shell({ title: `${title} — ${kws.slice(0, 3).join('·')} | 이거 얼만교?`, desc: `${weekLabel(w.start)} 비교한 물건: ${kws.join(', ')}. 쇼핑몰별 검색 최저가 모음.`, path: w.path, body, extraCss: BLOG_CSS });
}

export function indexPage(posts, wks) {
  const list = [...posts].reverse().map((h) => { const { title, desc } = headline(h); return `<a class="post" href="${esc(postPath(h))}"><small>${esc(ymd(h.at))} · ${esc(FORMAT_NAME[h.format] || '')}</small><b>${esc(title)}</b><span>${esc(desc)}</span></a>`; }).join('\n');
  const wl = [...wks].reverse().map((w) => `<a href="${esc(w.path)}">📅 ${esc(weekLabel(w.start))} 모음</a>`).join('');
  const body = `
<header class="hero"><div class="bubble">호멍이 비교 일기</div>${img('hello', '손 흔드는 호멍이')}<h1>이거 얼만교? 블로그</h1>
<p class="sub">매일 저녁 한 가지 물건, 쇼핑몰별 검색 최저가를 비교해요</p></header>
${wl ? `<p class="rel">${wl}</p>` : ''}
<section class="posts">${list || '<p>아직 글이 없어요.</p>'}</section>`;
  return shell({ title: '이거 얼만교? 블로그 — 매일 최저가 비교', desc: '같은 물건, 어디가 제일 쌀까? 알리·쿠팡·11번가 검색 최저가를 매일 비교한 기록.', path: 'blog/index.html', body, extraCss: BLOG_CSS });
}

const BLOG_CSS = `
article p,main>p{font-size:14.5px;line-height:1.8;color:#292524;margin:10px 2px}
.lead{font-size:18px!important;font-weight:800;color:#c2410c!important}
.posts .post{display:block;background:#fff;border-radius:14px;padding:12px 14px;margin:8px 0;box-shadow:0 1px 4px rgba(0,0,0,.06)}
.posts .post small{color:#a8a29e;font-size:12px}.posts .post b{display:block;margin:3px 0;font-size:15px}.posts .post span{font-size:13px;color:#57534e}
`;

// docs/blog 에 쓰고 사이트맵용 [{path,lastmod}] 를 돌려준다. 기록에서 빠진 글은 지운다
export function writeBlog(dir, history) {
  const posts = blogPosts(history);
  const bdir = join(dir, 'blog');
  mkdirSync(bdir, { recursive: true });
  const keep = new Set(['index.html']);
  const urls = [];
  posts.forEach((h, i) => {
    const p = postPath(h);
    keep.add(p.slice(5));
    writeFileSync(join(dir, p), articlePage(h, { prev: posts[i - 1], next: posts[i + 1] }));
    urls.push({ path: p, lastmod: ymd(h.at) });
  });
  const wks = weeks(posts);
  for (const w of wks) {
    keep.add(w.path.slice(5));
    writeFileSync(join(dir, w.path), weekPage(w));
    urls.push({ path: w.path, lastmod: ymd(w.list.at(-1).at) });
  }
  writeFileSync(join(bdir, 'index.html'), indexPage(posts, wks));
  urls.unshift({ path: 'blog/', lastmod: posts.length ? ymd(posts.at(-1).at) : undefined });
  for (const f of readdirSync(bdir)) if (f.endsWith('.html') && !keep.has(f)) unlinkSync(join(bdir, f));
  return urls;
}

// 키워드 페이지용: 그 키워드의 블로그 글
export const postsFor = (history, kw) => blogPosts(history).filter((h) => h.keyword === kw).reverse();
