// 연결 상태 한 번에 보기 (`node src/cli.mjs check`). 게시·업로드는 하지 않고, 무료이거나 가벼운 읽기 호출만 한다.
// - 키·토큰: 각 서비스에 "나 누구?" 수준의 호출 (Gemini 는 모델 목록만 — 하루 10회 음성 한도를 안 씀)
// - TikTok 은 토큰을 새로 받으면 refresh token 이 바뀔 수 있어(시크릿과 어긋남) 직접 호출하지 않고 최근 업로드 결과로 본다
// - 최근 게시 기록(data/posted.jsonl)의 플랫폼별 결과, GitHub Actions 최근 실행, 링크 페이지·사이트맵 응답, 만료 예정일
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import * as threads from './threads.mjs';
import * as aliexpress from './providers/aliexpress.mjs';
import * as elevenst from './providers/elevenst.mjs';
import * as youtube from './upload/youtube.mjs';
import * as instagram from './upload/instagram.mjs';
import * as facebook from './upload/facebook.mjs';
import * as tiktok from './upload/tiktok.mjs';
import * as coupang from './providers/coupang.mjs';
import * as kamis from './providers/kamis.mjs';
import { existsSync as has } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './env.mjs';
import { SITE } from './seo.mjs';

const REPO = 'igeo-ulmangyo/ulmangyo';
const ICON = { ok: '✅', warn: '⚠️', fail: '❌', off: '➖' };
const day = (ms) => Math.floor(ms / 86400000);
const ymd = (d) => new Date(d).toISOString().slice(0, 10);

// 날짜로만 알 수 있는 만료 (CLAUDE.md 기록 기준)
export const DEADLINES = [
  { name: '구글 클라우드 무료 크레딧', date: '2027-03-05', todo: '크레딧 끝나면 TTS 대체 음성(Cloud TTS) 카드 청구 — 예산 알림 월 5천 원 걸려 있음' },
  { name: '11번가 OpenAPI 키', date: '2027-06-03', todo: '셀러오피스 > OPEN API 관리에서 재발급 → .env·시크릿 ELEVENST_API_KEY' },
];

async function getJson(url, opts) {
  const res = await fetch(url, { signal: AbortSignal.timeout(20000), ...opts });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw new Error(json.error?.message || json.error_description || json.error || `HTTP ${res.status}`);
  return json;
}
const short = (e) => String(e?.message || e).replace(/access_token=[^&\s]+/g, 'access_token=…').slice(0, 140);

// 각 항목: async (env) => [상태, 설명]. 키가 없으면 off
export const CHECKS = {
  async Threads(env) {
    if (!threads.enabled(env)) return ['off', '토큰 없음'];
    const me = await threads.whoami(env);
    return ['ok', `@${me.username} (토큰은 매주 월요일 Actions 가 연장)`];
  },
  async 'Instagram·Facebook 페이지'(env) {
    if (!env.IG_ACCESS_TOKEN) return ['off', '토큰 없음'];
    const me = await instagram.whoami(env);
    if (!instagram.viaFacebook(env)) return ['ok', `@${me.username}`];
    const t = env.IG_ACCESS_TOKEN;
    const { data } = await getJson(`https://graph.facebook.com/${env.IG_API_VERSION || 'v24.0'}/debug_token?${new URLSearchParams({ input_token: t, access_token: t })}`);
    const scopes = data?.scopes || [];
    const need = ['instagram_content_publish', 'instagram_manage_insights', 'pages_manage_posts'].filter((s) => !scopes.includes(s));
    const access = data?.data_access_expires_at ? data.data_access_expires_at * 1000 : 0;
    const left = access ? day(access - Date.now()) : null;
    const parts = [`@${me.username}`, facebook.enabled(env) ? '페이스북 릴스 켜짐' : '페이스북 릴스 꺼짐(FB_PAGE_ID 없음)'];
    if (access) parts.push(`데이터 접근 만료 ${ymd(access)} (${left}일 남음 — 전에 탐색기 토큰 다시 받아 token ig-page)`);
    if (need.length) parts.push(`권한 없음: ${need.join(', ')}`);
    return [!data?.is_valid ? 'fail' : need.length || (left !== null && left < 21) ? 'warn' : 'ok', parts.join(' · ')];
  },
  async YouTube(env) {
    if (!youtube.enabled(env)) return ['off', '키 없음'];
    await getJson('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({ client_id: env.YT_CLIENT_ID, client_secret: env.YT_CLIENT_SECRET, refresh_token: env.YT_REFRESH_TOKEN, grant_type: 'refresh_token' }),
    });
    // 감사 전엔 public 으로 올려도 유튜브가 비공개로 잠근다 → 실제 공개 여부는 '최근 게시'의 업로드 결과로 본다
    return ['ok', '토큰 정상 (실제 공개 여부는 아래 최근 업로드 참고 — API 감사 통과 전엔 비공개)'];
  },
  async TikTok(env) {
    if (/^(off|0|false)$/i.test(env.TIKTOK_API || '')) return ['off', 'API 업로드 끔 (앱 심사 반려 12/17) — 브라우저로 직접 올림'];
    if (!tiktok.enabled(env)) return ['off', '키 없음'];
    const priv = env.TIKTOK_PRIVACY || 'SELF_ONLY';
    return [priv === 'PUBLIC_TO_EVERYONE' ? 'ok' : 'warn', `키 있음 (직접 호출 안 함 — 아래 최근 업로드로 확인) · 공개 범위 ${priv}${priv === 'PUBLIC_TO_EVERYONE' ? '' : ' (앱 심사 통과 전)'}`];
  },
  async 알리익스프레스(env) {
    if (!aliexpress.enabled(env)) return ['off', '키 없음'];
    const json = await aliexpress.request('aliexpress.affiliate.product.query', { keywords: 'phone case', page_size: '1' }, env);
    const n = JSON.stringify(json).match(/"current_record_count":(\d+)/)?.[1];
    let hot = '';
    try { await aliexpress.request('aliexpress.affiliate.hotproduct.query', { keywords: 'phone case', page_size: '1' }, env); hot = ' · 인기상품 API 됨'; }
    catch { hot = ' · 인기상품 API 아직(심사 중)'; }
    return ['ok', `상품 검색 정상${n ? ` (${n}개)` : ''}${hot}`];
  },
  async 쿠팡(env) {
    return env.COUPANG_ACCESS_KEY ? ['ok', '키 있음'] : ['off', '파트너스 최종 승인 전 (API 키 없음)'];
  },
  async '11번가'(env) {
    if (!elevenst.enabled(env)) return ['off', '키 없음'];
    if (env.GITHUB_ACTIONS) return ['off', 'Actions(해외 IP)에선 막혀 안 씀 — 로컬에서만'];
    const items = await elevenst.search('케이블', env);
    const lk = await elevenst.linkApproved().catch((e) => ({ ok: false, why: e.message }));
    return ['ok', `상품 검색 정상 (${items.length}개) · 링크프라이스 제휴 링크: ${lk.ok ? '✅ 승인됨 → 글에 11번가 링크 붙음' : lk.why} · Actions(해외 IP)에선 막힘`];
  },
  async '공공데이터포털(장바구니 물가)'(env) {
    if (!env.DATA_GO_KR_KEY) return ['off', '키 없음'];
    const to = new Date(), from = new Date(Date.now() - 7 * 86400000);
    const d = (x) => ymd(x).replace(/-/g, '');
    const p = new URLSearchParams({ serviceKey: env.DATA_GO_KR_KEY, pageNo: '1', numOfRows: '1', returnType: 'json',
      'cond[exmn_ymd::GTE]': d(from), 'cond[exmn_ymd::LTE]': d(to), 'cond[ctgry_cd::EQ]': '200', 'cond[item_cd::EQ]': '211' });
    const json = await getJson(`https://apis.data.go.kr/B552845/perDay/price?${p}`);
    const h = json?.response?.header;
    if (h?.resultCode !== '0') throw new Error(h?.resultMsg || '응답 이상');
    return ['ok', `정상 (배추 최근 1주 ${json.response.body?.totalCount ?? '?'}건)`];
  },
  async KAMIS(env) {
    if (!kamis.enabled(env)) return ['off', '키 발급 전 (공공데이터포털로 대체 중)'];
    const m = await kamis.market(env, { days: 10 });
    if (!m.rows.length) return ['warn', '최근 10일 자료 부족 → 일요일엔 공공데이터포털로 대체'];
    return ['ok', `정상 (${m.region} ${m.regday} 조사분 ${m.rows.length}개)`];
  },
  async 'AI 음성(Gemini)'(env) {
    if (!env.FREE_GEMINI_API_KEY) return ['off', '키 없음 → Cloud TTS 로'];
    await getJson(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=1&key=${env.FREE_GEMINI_API_KEY}`);
    return ['ok', '키 정상 (무료 하루 10회, 17시 초기화)'];
  },
  async 'AI 음성 대체(Cloud TTS)'(env) {
    if (!env.GOOGLE_TTS_API_KEY) return ['off', '키 없음'];
    await getJson(`https://texttospeech.googleapis.com/v1/voices?languageCode=ko-KR&key=${env.GOOGLE_TTS_API_KEY}`);
    return ['ok', '키 정상'];
  },
  async '호멍이 그림'(env) {
    if (env.GITHUB_ACTIONS) return ['off', 'Actions 는 앞 단계에서 시크릿으로 풂'];
    return env.MASCOT_DIR && existsSync(env.MASCOT_DIR) ? ['ok', env.MASCOT_DIR] : ['warn', 'MASCOT_DIR 없음 (로컬 영상에 호멍이 안 나옴, Actions 는 시크릿으로 풂)'];
  },
  async '링크 페이지·사이트맵'() {
    // market.html 은 ⑦ 글이 한 번이라도 나가야 생김
    const urls = [SITE, `${SITE}sitemap.xml`, ...(has(join(ROOT, 'docs', 'market.html')) ? [`${SITE}market.html`] : []), 'https://igeo-ulmangyo.github.io/robots.txt'];
    const res = await Promise.all(urls.map((u) => fetch(u, { signal: AbortSignal.timeout(15000) }).then((r) => r.status).catch(() => 'ERR')));
    const bad = urls.filter((_, i) => res[i] !== 200);
    return [bad.length ? 'fail' : 'ok', bad.length ? `응답 이상: ${bad.map((u) => `${u} ${res[urls.indexOf(u)]}`).join(', ')}` : `${urls.length}곳 모두 200`];
  },
};

// 최근 게시 기록 → 저녁 글·점심 투표·플랫폼별 마지막 결과
export function fromHistory(history, now = new Date()) {
  const lines = [];
  const evening = history.filter((h) => h.slot !== 'lunch' && h.postId);
  const lunch = history.filter((h) => h.slot === 'lunch' && h.postId);
  const ago = (h) => { const d = day(now - Date.parse(h.at)); return d === 0 ? '오늘' : `${d}일 전`; };
  const last = evening.at(-1);
  lines.push(last ? `${day(now - Date.parse(last.at)) > 1 ? ICON.warn : ICON.ok} 마지막 저녁 글: ${ymd(last.at)} (${ago(last)}) ${last.format} '${last.keyword}'` : `${ICON.warn} 저녁 글 기록 없음`);
  const l = lunch.at(-1);
  lines.push(l ? `${ICON.ok} 마지막 점심 투표: ${ymd(l.at)} '${l.keyword}'${l.revealed ? ' (정답 댓글 달림)' : ' (정답 댓글 아직)'}` : `${ICON.off} 점심 투표 기록 없음 (12/7 부터)`);
  for (const p of ['youtube', 'instagram', 'facebook', 'tiktok']) {
    const h = [...evening].reverse().find((x) => x.shorts?.[p]);
    if (!h) { lines.push(`${ICON.off} ${p}: 올린 기록 없음`); continue; }
    const s = h.shorts[p];
    const err = s.error || s.failed;
    lines.push(`${err ? ICON.fail : ICON.ok} ${p}: ${ymd(h.at)} ${err ? `실패 — ${String(err).slice(0, 100)}` : `${s.privacy ? `(${s.privacy}) ` : ''}${s.url || s.id}`}`);
  }
  return lines;
}

function gh(args) {
  for (const bin of ['gh', 'C:/Program Files/GitHub CLI/gh.exe']) {
    try { return execFileSync(bin, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 30000 }); } catch { /* 다음 */ }
  }
  return null;
}

// GitHub Actions 워크플로별 마지막 실행 + 시크릿·변수 이름 (값은 안 봄)
export function fromGitHub() {
  const runs = gh(['run', 'list', '--repo', REPO, '--limit', '30', '--json', 'workflowName,conclusion,status,createdAt,url']);
  if (!runs) return [`${ICON.off} gh 로 GitHub 을 볼 수 없음 (로그인 필요)`];
  const lines = [];
  const seen = new Set();
  for (const r of JSON.parse(runs)) {
    if (seen.has(r.workflowName)) continue;
    seen.add(r.workflowName);
    const st = r.status !== 'completed' ? `${ICON.warn} 실행 중` : r.conclusion === 'success' ? ICON.ok : `${ICON.fail} ${r.conclusion}`;
    lines.push(`${st} ${r.workflowName}: ${r.createdAt.slice(0, 16).replace('T', ' ')} UTC  ${r.conclusion === 'success' ? '' : r.url}`.trimEnd());
  }
  const vars = gh(['variable', 'list', '--repo', REPO, '--json', 'name,value']);
  if (vars) {
    const v = Object.fromEntries(JSON.parse(vars).map((x) => [x.name, x.value]));
    lines.push(`${v.AUTO_PUBLISH === 'true' ? ICON.ok : ICON.warn} 자동 게시 AUTO_PUBLISH=${v.AUTO_PUBLISH ?? '(없음)'} · 변수 ${Object.keys(v).join(', ')}`);
  }
  const secrets = gh(['secret', 'list', '--repo', REPO, '--json', 'name,updatedAt']);
  if (secrets) {
    const s = JSON.parse(secrets);
    lines.push(`${ICON.ok} 시크릿 ${s.length}개: ${s.map((x) => `${x.name}(${x.updatedAt.slice(5, 10)})`).join(', ')}`);
    const th = s.find((x) => x.name === 'THREADS_ACCESS_TOKEN');
    if (th && day(Date.now() - Date.parse(th.updatedAt)) > 14) lines.push(`${ICON.warn} Threads 토큰 시크릿이 ${day(Date.now() - Date.parse(th.updatedAt))}일째 안 바뀜 — token-refresh 확인`);
  }
  return lines;
}

export function deadlines(now = new Date()) {
  return DEADLINES.map((d) => {
    const left = day(Date.parse(`${d.date}T00:00:00+09:00`) - now);
    return `${left < 30 ? ICON.warn : ICON.ok} ${d.name}: ${d.date} (${left}일 남음)${left < 30 ? ` — ${d.todo}` : ''}`;
  });
}

// PC 재시작 (12/12): 로그인 중 자동 재시작을 꺼 둠(업데이트 정책) → 업데이트가 재시작을 기다리면 아침 현황에 띄운다. Windows 만
export function pcRestart(now = new Date()) {
  if (process.platform !== 'win32') return [];
  const ps = (cmd) => { try { return execFileSync('powershell', ['-NoProfile', '-Command', cmd], { encoding: 'utf8', timeout: 20000 }).trim(); } catch { return ''; } };
  const pending = ps("@('HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\WindowsUpdate\\Auto Update\\RebootRequired','HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Component Based Servicing\\RebootPending') | Where-Object { Test-Path $_ } | Measure-Object | Select-Object -ExpandProperty Count") > '0';
  const boot = Date.parse(ps("(Get-CimInstance Win32_OperatingSystem).LastBootUpTime.ToString('o')"));
  const up = Number.isFinite(boot) ? day(now - boot) : null;
  const since = up === null ? '' : ` (마지막 재시작 ${up}일 전)`;
  return [pending ? `${ICON.warn} 재시작 필요 — 업데이트가 설치돼 재시작을 기다림. 저녁 게시(20:15~20:20) 피해서 직접 재시작${since}`
    : `${up !== null && up >= 7 ? ICON.warn : ICON.ok} 재시작 대기 업데이트 없음${since}`];
}

export async function runChecks(env) {
  const names = Object.keys(CHECKS);
  const results = await Promise.all(names.map(async (n) => {
    try { return [n, ...(await CHECKS[n](env))]; } catch (e) { return [n, 'fail', short(e)]; }
  }));
  return results.map(([n, st, msg]) => ({ name: n, status: st, detail: msg }));
}

export async function healthReport(env, history, { github = true, now = new Date() } = {}) {
  const checks = await runChecks(env);
  const out = ['## 연결 상태', ...checks.map((c) => `${ICON[c.status]} ${c.name}: ${c.detail}`),
    '', '## 최근 게시', ...fromHistory(history, now)];
  if (github) out.push('', '## GitHub Actions', ...fromGitHub());
  const [posts, accounts, money, visits] = await Promise.all([postNumbers(history, env, { now }), accountNumbers(env), revenue(env, { now }), siteVisits(env, { now })]);
  out.push('', '## 계정', ...accounts.map((x) => `- ${x}`), '', '## 링크 페이지·블로그 방문', ...visits.map((x) => `- ${x}`), '', '## 최근 7일 글 반응', ...(posts.length ? posts : ['- 없음']), '', '## 수익', ...money.map((x) => `- ${x}`));
  const pc = pcRestart(now);
  if (pc.length) out.push('', '## PC', ...pc);
  out.push('', '## 만료 예정', ...deadlines(now));
  const bad = checks.filter((c) => c.status === 'fail').length;
  return { text: out.join('\n'), failed: bad };
}

// ───────── 숫자: 조회수·팔로워·수익 ─────────
const n = (x) => (x === undefined || x === null ? '-' : Number(x).toLocaleString('ko-KR'));
const yyyymmdd = (d) => ymd(d).replace(/-/g, '');

async function threadsNums(id, env) {
  const { data = [] } = await getJson(`https://graph.threads.net/v1.0/${id}/insights?${new URLSearchParams({ metric: 'views,likes,replies,reposts,shares', access_token: env.THREADS_ACCESS_TOKEN })}`);
  return Object.fromEntries(data.map((m) => [m.name, m.values?.[0]?.value ?? m.total_value?.value ?? 0]));
}
async function igNums(id, env) {
  const v = env.IG_API_VERSION || 'v24.0';
  const host = instagram.viaFacebook(env) ? 'graph.facebook.com' : 'graph.instagram.com';
  const base = await getJson(`https://${host}/${v}/${id}?${new URLSearchParams({ fields: 'like_count,comments_count', access_token: env.IG_ACCESS_TOKEN })}`);
  const out = { likes: base.like_count, comments: base.comments_count };
  try {
    const { data = [] } = await getJson(`https://${host}/${v}/${id}/insights?${new URLSearchParams({ metric: 'views,reach,saved,shares', access_token: env.IG_ACCESS_TOKEN })}`);
    for (const m of data) out[m.name] = m.values?.[0]?.value;
  } catch { /* 권한 없음 */ }
  return out;
}
// 릴스 재생 수: video_insights 는 read_insights 권한이 필요해 영상의 views 필드로 (12/6 확인)
async function fbNums(id, env) {
  const r = await getJson(`https://graph.facebook.com/${env.IG_API_VERSION || 'v24.0'}/${id}?${new URLSearchParams({ fields: 'views', access_token: env.IG_ACCESS_TOKEN })}`);
  return { views: r.views };
}

// 최근 글마다 플랫폼별 조회수 (Threads·인스타·페이스북·유튜브(youtube.readonly 권한 있을 때, 12/10)). TikTok 은 나만 보기라 없음
export async function postNumbers(history, env, { now = new Date(), days = 7 } = {}) {
  const posts = history.filter((h) => h.postId && now - Date.parse(h.at) <= days * 86400000).reverse();
  let yt = {}, ytErr = null, ret = {}, retErr = null;
  if (youtube.enabled(env)) {
    try { yt = await youtube.videoStats(posts.map((h) => h.shorts?.youtube?.id), env); } catch (e) { ytErr = /insufficient|scope|403/i.test(e.message) ? '권한 없음' : '오류'; }
    try { ret = await youtube.retention(posts.map((h) => h.shorts?.youtube?.id), env, { now }); } catch (e) { retErr = /insufficient|scope|403|disabled|not been used/i.test(e.message) ? '권한 없음' : '오류'; }
  }
  const rows = await Promise.all(posts.map(async (h) => {
    const safe = (p) => p.catch(() => null);
    const [th, ig, fb] = await Promise.all([
      env.THREADS_ACCESS_TOKEN ? safe(threadsNums(h.postId, env)) : null,
      h.shorts?.instagram?.id && env.IG_ACCESS_TOKEN ? safe(igNums(h.shorts.instagram.id, env)) : null,
      h.shorts?.facebook?.id && env.IG_ACCESS_TOKEN ? safe(fbNums(h.shorts.facebook.id, env)) : null,
    ]);
    if (th) th.replies = Math.max(0, (th.replies || 0) - (h.replyIds?.length || 0));
    return { h, th, ig, fb };
  }));
  const fmt = { poll: '점심 투표', compare: '비교', single: '단독', quiz: '퀴즈', basket: '장바구니', trending: '유행템', betrayal: '최저가의 배신', market: '장바구니 물가' };
  const lines = rows.map(({ h, th, ig, fb }) => {
    const parts = [`Threads 조회 ${n(th?.views)}·좋아요 ${n(th?.likes)}·댓글 ${n(th?.replies)}`];
    if (h.shorts?.instagram) parts.push(`인스타 릴스 조회 ${n(ig?.views)}·도달 ${n(ig?.reach)}·좋아요 ${n(ig?.likes)}`);
    if (h.shorts?.facebook) parts.push(`페북 릴스 조회 ${n(fb?.views)}`);
    const y = yt[h.shorts?.youtube?.id];
    const rt = ret[h.shorts?.youtube?.id], drop = youtube.biggestDrop(rt?.curve);
    const rtText = rt ? `·평균 시청 ${rt.avgPct}%(${rt.avgSec}초)${drop ? `·가장 많이 나감 ${drop.from}~${drop.to}% 지점` : ''}` : '';
    if (h.shorts?.youtube) parts.push(y ? `유튜브 조회 ${n(y.views)}·좋아요 ${n(y.likes)}${rtText}` : `유튜브 ${h.shorts.youtube.privacy === 'private' ? '비공개' : '공개'}${ytErr ? ` (조회수 ${ytErr} — node src/cli.mjs auth youtube)` : ''}`);
    if (h.shorts?.tiktok) parts.push(`틱톡 ${h.shorts.tiktok.privacy === 'SELF_ONLY' ? '나만 보기' : '공개'}`);
    return `- ${ymd(h.at)} ${fmt[h.format] || h.format} '${h.keyword}': ${parts.join(' / ')}`;
  });
  // 유튜브 시청 유지율 (12/14): 권한 없으면 안내, 있으면 data/stats.json 으로 영상 구성 전·후 평균 시청 비율
  if (retErr) lines.push(`- 유튜브 시청 유지율: ${retErr} — Cloud 에서 YouTube Analytics API 사용 설정 + node src/cli.mjs auth youtube 다시, 시크릿 YT_REFRESH_TOKEN 갱신`);
  else if (youtube.enabled(env)) {
    try {
      const { retentionCompare } = await import('./stats.mjs');
      const st = JSON.parse(readFileSync(new URL('../data/stats.json', import.meta.url), 'utf8'));
      const g = retentionCompare(st).filter((x) => x.n);
      if (g.length) lines.push(`- 유튜브 평균 시청 비율(구성 전·후): ${g.map((x) => `${x.label} ${x.avgPct}%(${x.n}개)`).join(' → ')}`);
    } catch { /* stats.json 없음 */ }
  }
  return lines;
}

// 링크 페이지·블로그 방문 (Cloudflare Web Analytics, 12/7): 어제·최근 7일 방문·페이지뷰, 어제 많이 본 페이지
export async function siteVisits(env, { now = new Date() } = {}) {
  if (!env.CF_API_TOKEN || !env.CF_ACCOUNT_ID || !env.CF_SITE_TAG) return ['Cloudflare 읽기 토큰 없음 (CF_API_TOKEN) — 대시보드 Web Analytics 에서 확인'];
  const day = (k) => ymd(new Date(now.getTime() - k * 86400000));
  const y = day(1);
  const query = `query($a:String!,$s:String!,$from:Date!,$to:Date!,$y:Date!){viewer{accounts(filter:{accountTag:$a}){
    days: rumPageloadEventsAdaptiveGroups(limit:31, filter:{siteTag:$s, date_geq:$from, date_leq:$to}, orderBy:[date_ASC]){count sum{visits} dimensions{date}}
    paths: rumPageloadEventsAdaptiveGroups(limit:5, filter:{siteTag:$s, date_geq:$y, date_leq:$y}, orderBy:[count_DESC]){count dimensions{requestPath}}}}}`;
  try {
    const res = await fetch('https://api.cloudflare.com/client/v4/graphql', {
      method: 'POST', headers: { authorization: `Bearer ${env.CF_API_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ query, variables: { a: env.CF_ACCOUNT_ID, s: env.CF_SITE_TAG, from: day(7), to: y, y } }),
    });
    const j = await res.json();
    if (j.errors?.length) throw new Error(j.errors[0].message);
    const acc = j.data?.viewer?.accounts?.[0] || {};
    const days = acc.days || [];
    const sum = (rows, f) => rows.reduce((t, r) => t + f(r), 0);
    const yd = days.filter((r) => r.dimensions.date === y);
    const out = [
      `어제(${y.slice(5)}) 방문 ${n(sum(yd, (r) => r.sum.visits))} · 페이지뷰 ${n(sum(yd, (r) => r.count))}`,
      `최근 7일 방문 ${n(sum(days, (r) => r.sum.visits))} · 페이지뷰 ${n(sum(days, (r) => r.count))}`,
    ];
    const paths = (acc.paths || []).map((r) => `${decodeURIComponent(r.dimensions.requestPath).replace('/ulmangyo/', '/') || '/'} ${r.count}`);
    if (paths.length) out.push(`어제 많이 본 페이지: ${paths.join(', ')}`);
    return out;
  } catch (e) { return [`방문 수 ? (${short(e)})`]; }
}

export async function accountNumbers(env) {
  const out = [];
  if (env.THREADS_ACCESS_TOKEN) {
    try {
      const { data = [] } = await getJson(`https://graph.threads.net/v1.0/me/threads_insights?${new URLSearchParams({ metric: 'followers_count', access_token: env.THREADS_ACCESS_TOKEN })}`);
      out.push(`Threads 팔로워 ${n(data[0]?.total_value?.value)}`);
    } catch (e) { out.push(`Threads 팔로워 ? (${short(e)})`); }
  }
  if (env.IG_ACCESS_TOKEN && env.IG_USER_ID) {
    try {
      const host = instagram.viaFacebook(env) ? 'graph.facebook.com' : 'graph.instagram.com';
      const me = await getJson(`https://${host}/${env.IG_API_VERSION || 'v24.0'}/${env.IG_USER_ID}?${new URLSearchParams({ fields: 'followers_count,media_count', access_token: env.IG_ACCESS_TOKEN })}`);
      out.push(`인스타 팔로워 ${n(me.followers_count)} (게시물 ${n(me.media_count)})`);
    } catch (e) { out.push(`인스타 팔로워 ? (${short(e)})`); }
  }
  if (facebook.enabled(env)) {
    try {
      const p = await getJson(`https://graph.facebook.com/${env.IG_API_VERSION || 'v24.0'}/${env.FB_PAGE_ID}?${new URLSearchParams({ fields: 'followers_count,fan_count', access_token: env.IG_ACCESS_TOKEN })}`);
      out.push(`페북 페이지 팔로워 ${n(p.followers_count ?? p.fan_count)}`);
    } catch (e) { out.push(`페북 페이지 팔로워 ? (${short(e)})`); }
  }
  out.push('유튜브·틱톡: 감사·심사 통과 전이라 비공개 업로드 — 조회수 없음');
  return out;
}

// 수익 (최근 30일): 알리 주문·예상 수수료, 쿠팡(키 나오면), 링크프라이스는 API 가 없어 사이트에서 직접
export async function revenue(env, { now = new Date(), days = 30 } = {}) {
  const out = [];
  const from = new Date(now - days * 86400000);
  if (aliexpress.enabled(env)) {
    try {
      const f = (d) => new Date(d.getTime() + 8 * 3600000).toISOString().slice(0, 19).replace('T', ' '); // 알리 서버 시간(UTC+8)
      const orders = [];
      for (const status of ['Payment Completed', 'Buyer Confirmed Receipt']) {
        const j = await aliexpress.request('aliexpress.affiliate.order.list', { start_time: f(from), end_time: f(now), status, page_size: '50',
          fields: 'order_id,paid_amount,estimated_paid_commission,estimated_finished_commission,order_status,product_title' }, env);
        const r = j.aliexpress_affiliate_order_list_response?.resp_result;
        const list = r?.result?.orders?.order || [];
        orders.push(...(Array.isArray(list) ? list : [list]));
      }
      const sum = orders.reduce((s, o) => s + Number(o.estimated_paid_commission || o.estimated_finished_commission || 0), 0);
      out.push(`알리: 최근 ${days}일 주문 ${orders.length}건${orders.length ? ` · 예상 수수료 ${sum.toFixed(2)} (달러)` : ''}`);
    } catch (e) { out.push(`알리: 확인 실패 (${short(e)})`); }
  }
  if (coupang.enabled(env)) {
    try {
      const [clicks, comm] = await Promise.all(['clicks', 'commission'].map((k) => coupang.report(k, yyyymmdd(from), yyyymmdd(now), env)));
      const s = (a, k) => a.reduce((t, x) => t + Number(x[k] || 0), 0);
      out.push(`쿠팡: 최근 ${days}일 클릭 ${n(s(clicks, 'click'))} · 수수료 ${n(s(comm, 'commission'))}원`);
    } catch (e) { out.push(`쿠팡: 확인 실패 (${short(e)})`); }
  } else out.push('쿠팡: API 키 나오기 전 — partners.coupang.com 리포트에서 확인 (첫 판매가 있어야 최종 승인)');
  out.push('링크프라이스(G마켓·옥션): 실적 API 없음 — linkprice.com 로그인해 실적 조회');
  return out;
}
