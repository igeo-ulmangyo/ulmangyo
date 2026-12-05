// 프로필 링크 페이지 (docs/index.html): 최근 게시물의 제휴 링크 모음. 쇼츠·릴스·틱톡 설명란 링크는 안 눌리므로 프로필에 이 주소를 건다.
// GitHub Pages(docs 폴더)로 공개. 가격은 게시 시점 값이라 날짜를 같이 보여 준다.
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './env.mjs';
import { PLATFORM, won, kstStamp } from './compose.mjs';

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

// coupang: config/coupang-links.json 의 검색 결과 링크 (쿠팡 API 키 전까지 수동, 가격 없음)
export function renderPage(history, { limit = 14, handle = '', coupang = [] } = {}) {
  const recent = [...history].reverse().filter((r) => linksOf(r).length).slice(0, limit);
  const programs = [...new Set([...recent.flatMap((r) => linksOf(r).map((l) => PLATFORM[l.platform].program)),
    ...(coupang.length ? [PLATFORM.coupang.program] : [])])];
  const coupangCard = coupang.length ? `
  <section>
    <h2>쿠팡에서 찾아보기 <small>검색 결과로 이동</small></h2>
    <div class="chips">${coupang.map((l) => `<a class="chip" href="${esc(l.url)}" rel="sponsored nofollow noopener" target="_blank">${esc(l.keyword)}</a>`).join('')}</div>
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
<style>
body{margin:0;font-family:system-ui,-apple-system,'Malgun Gothic',sans-serif;background:#0f172a;color:#f1f5f9}
main{max-width:560px;margin:0 auto;padding:20px 16px 48px}
h1{font-size:22px;margin:8px 0 4px}.sub{color:#94a3b8;font-size:14px;margin:0 0 16px}
.ad{background:#1e293b;border-radius:10px;padding:10px 12px;font-size:13px;color:#cbd5e1;margin-bottom:20px}
section{margin-bottom:22px}h2{font-size:17px;margin:0}h2 small{color:#facc15;font-size:13px;font-weight:500;margin-left:6px}
.when{color:#94a3b8;font-size:12px;margin:2px 0 8px}
a{display:flex;gap:8px;align-items:center;background:#1e293b;color:inherit;text-decoration:none;border-radius:10px;padding:12px;margin:6px 0}
.pf{font-size:12px;background:#334155;border-radius:6px;padding:2px 6px;white-space:nowrap}
.lb{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px}b{color:#facc15;white-space:nowrap}
a.f{display:inline;background:none;padding:0;margin:0;color:#94a3b8;text-decoration:underline}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}a.chip{display:inline-block;margin:0;padding:9px 12px;font-size:14px;border-radius:18px}
.yt{background:#ff0000;color:#fff;border-radius:4px;padding:1px 6px;font-weight:700}
</style></head><body><main>
<h1>이거 얼만교? ${handle ? `<small style="font-size:14px;color:#94a3b8">@${esc(handle)}</small>` : ''}</h1>
<p class="sub">알리·쿠팡 검색 상위 상품 최저가 모음</p>
${programs.length ? `<p class="ad">이 포스팅은 ${esc(programs.join(", "))} 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.</p>` : ''}
${cards || (coupangCard ? '' : '<p class="sub">아직 게시물이 없어요.</p>')}
${coupangCard}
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
  const coupang = JSON.parse(readFileSync(join(ROOT, 'config', 'coupang-links.json'), 'utf8')).links;
  writeFileSync(join(dir, 'index.html'), renderPage(history, { coupang, ...opts }));
  return join(dir, 'index.html');
}
