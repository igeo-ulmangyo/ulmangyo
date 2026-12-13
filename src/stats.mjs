// 게시 반응 기록: 최근 글의 Threads 인사이트·Instagram 좋아요/댓글을 data/stats.json 에 모으고 형식별로 요약한다.
// 매일 Actions 가 게시 전에 돌린다 (`node src/cli.mjs stats`). 어떤 형식·키워드가 먹히는지 보고 편성을 고치기 위함.
// - Threads: /{id}/insights (views·likes·replies·reposts·quotes·shares) — 지금 토큰으로 동작 (12/6 확인)
// - Instagram: 조회수·도달·저장은 instagram_manage_insights 권한이 필요해 지금은 like_count·comments_count 만. 권한이 생기면 자동으로 같이 모은다
// - YouTube·TikTok: 감사 전 비공개라 조회수 0 → 안 모음 (YouTube 는 토큰 권한도 upload 뿐)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './env.mjs';

export const FILE = join(ROOT, 'data', 'stats.json');
const TH_METRICS = ['views', 'likes', 'replies', 'reposts', 'quotes', 'shares'];

export function readStats(file = FILE) {
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { updated: null, posts: {} };
}

async function getJson(url) {
  const res = await fetch(url);
  const json = await res.json();
  if (!res.ok || json.error) throw new Error(json.error?.message || String(res.status));
  return json;
}

async function threadsStats(id, env) {
  const qs = new URLSearchParams({ metric: TH_METRICS.join(','), access_token: env.THREADS_ACCESS_TOKEN });
  const { data = [] } = await getJson(`https://graph.threads.net/v1.0/${id}/insights?${qs}`);
  return Object.fromEntries(data.map((m) => [m.name, m.values?.[0]?.value ?? m.total_value?.value ?? 0]));
}

async function instagramStats(id, env) {
  const ver = env.IG_API_VERSION || 'v24.0';
  const host = String(env.IG_ACCESS_TOKEN).startsWith('IG') ? 'graph.instagram.com' : 'graph.facebook.com';
  const base = await getJson(`https://${host}/${ver}/${id}?${new URLSearchParams({ fields: 'like_count,comments_count', access_token: env.IG_ACCESS_TOKEN })}`);
  const out = { likes: base.like_count ?? 0, comments: base.comments_count ?? 0 };
  try { // 권한(instagram_manage_insights) 있을 때만 됨
    const { data = [] } = await getJson(`https://${host}/${ver}/${id}/insights?${new URLSearchParams({ metric: 'views,reach,saved,shares', access_token: env.IG_ACCESS_TOKEN })}`);
    for (const m of data) out[m.name] = m.values?.[0]?.value ?? 0;
  } catch { /* 권한 없음 → 좋아요·댓글만 */ }
  return out;
}

// 최근 days 일 안의 글만 새로 가져오고, 그 전 글은 마지막 값을 그대로 둔다
export async function collect(history, env, { now = new Date(), days = 30, prev = readStats() } = {}) {
  const posts = { ...prev.posts };
  const notes = [];
  for (const h of history) {
    if (!h.postId || now - Date.parse(h.at) > days * 86400000) continue;
    const rec = { at: h.at, format: h.format, keyword: h.keyword, ...(posts[h.postId] || {}) };
    if (env.THREADS_ACCESS_TOKEN) {
      try {
        const t = await threadsStats(h.postId, env);
        t.replies = Math.max(0, (t.replies || 0) - (h.replyIds?.length || 0)); // 내가 단 링크 댓글은 빼고 남이 단 댓글만
        rec.threads = t;
      } catch (e) { notes.push(`threads ${h.postId}: ${e.message.slice(0, 120)}`); }
    }
    const ig = h.shorts?.instagram?.id;
    if (ig && env.IG_ACCESS_TOKEN) {
      try { rec.instagram = await instagramStats(ig, env); } catch (e) { notes.push(`instagram ${ig}: ${e.message.slice(0, 120)}`); }
    }
    // 페이스북 릴스 조회 (12/14 — 아침 현황만 읽고 여기엔 빠져 있었음). 페이지 토큰 = IG_ACCESS_TOKEN
    const fb = h.shorts?.facebook?.id;
    if (fb && env.IG_ACCESS_TOKEN) {
      try {
        const r = await getJson(`https://graph.facebook.com/${env.IG_API_VERSION || 'v24.0'}/${fb}?${new URLSearchParams({ fields: 'views', access_token: env.IG_ACCESS_TOKEN })}`);
        rec.facebook = { views: r.views ?? 0 };
      } catch (e) { notes.push(`facebook ${fb}: ${e.message.slice(0, 120)}`); }
    }
    posts[h.postId] = rec;
  }
  // YouTube 조회수 (12/10, youtube.readonly 권한 있을 때만) — 한 번에 묶어서
  const yt = history.filter((h) => h.postId && posts[h.postId] && h.shorts?.youtube?.id && now - Date.parse(h.at) <= days * 86400000);
  if (yt.length && env.YT_REFRESH_TOKEN) {
    try {
      const { videoStats } = await import('./upload/youtube.mjs');
      const s = await videoStats(yt.map((h) => h.shorts.youtube.id), env);
      for (const h of yt) if (s[h.shorts.youtube.id]) posts[h.postId].youtube = s[h.shorts.youtube.id];
    } catch (e) { notes.push(`youtube: ${e.message.slice(0, 120)}`); }
    // 시청 유지율 (12/14, yt-analytics.readonly 권한 있을 때만)
    try {
      const { retention } = await import('./upload/youtube.mjs');
      const ret = await retention(yt.map((h) => h.shorts.youtube.id), env, { now });
      for (const h of yt) if (ret[h.shorts.youtube.id]) posts[h.postId].youtube = { ...posts[h.postId].youtube, retention: ret[h.shorts.youtube.id] };
    } catch (e) { notes.push(`youtube retention: ${e.message.slice(0, 120)}`); }
  }
  return { stats: { updated: now.toISOString(), posts }, notes };
}

export function saveStats(stats, file = FILE) {
  writeFileSync(file, JSON.stringify(stats, null, 1) + '\n');
}

// 반응 점수: 조회수보다 대화(댓글·공유)를 무겁게 — Threads 알고리즘이 대화를 밀어줌
export const score = (p) => {
  const t = p.threads || {}, i = p.instagram || {};
  return (t.likes || 0) + 3 * (t.replies || 0) + 4 * ((t.reposts || 0) + (t.quotes || 0) + (t.shares || 0))
    + (i.likes || 0) + 3 * (i.comments || 0) + 4 * ((i.shares || 0) + (i.saved || 0));
};

// 영상 구성 바뀐 날 (개선 전·후 시청 비율 비교용). 그날(KST) 저녁 글부터 새 구성
export const VIDEO_CHANGES = [{ date: '2026-12-14', what: '결론 끝 공개·카운트다운·효과음·진행 막대' }];
const kstDay = (iso) => new Date(Date.parse(iso) + 9 * 3600e3).toISOString().slice(0, 10);
// 유튜브 평균 시청 비율(%)을 바뀐 날 기준 전·후로 — [{ label, n, avgPct }]
export function retentionCompare(stats, changes = VIDEO_CHANGES) {
  const list = Object.values(stats.posts || {}).filter((p) => p.youtube?.retention?.avgPct != null);
  const edges = changes.map((c) => c.date);
  const groups = [{ label: '처음 구성', items: [] }, ...changes.map((c) => ({ label: `${c.date.slice(5).replace('-', '/')}~ ${c.what}`, items: [] }))];
  for (const p of list) groups[edges.filter((d) => kstDay(p.at) >= d).length].items.push(p.youtube.retention.avgPct);
  return groups.map((g) => ({ label: g.label, n: g.items.length, avgPct: g.items.length ? Math.round(g.items.reduce((a, b) => a + b, 0) / g.items.length) : null }));
}

const NAMES = { poll: '점심 투표', compare: '① 비교', single: '① 단독', quiz: '② 퀴즈', basket: '④ 장바구니', trending: '⑤ 유행템', betrayal: '⑥ 최저가의 배신', market: '⑦ 장바구니 물가' };

// 형식별 평균 + 반응 좋은 글 TOP3 (마크다운, Actions 요약에도 씀)
export function report(stats) {
  const list = Object.values(stats.posts || {});
  if (!list.length) return '아직 기록된 글이 없습니다.';
  const by = {};
  for (const p of list) (by[p.format] ||= []).push(p);
  const avg = (a, f) => Math.round(a.reduce((s, p) => s + (f(p) || 0), 0) / a.length);
  const rows = Object.entries(by)
    .map(([f, a]) => ({ f, n: a.length, views: avg(a, (p) => p.threads?.views), replies: avg(a, (p) => p.threads?.replies), igLikes: avg(a, (p) => p.instagram?.likes), ytViews: avg(a, (p) => p.youtube?.views), fbViews: avg(a, (p) => p.facebook?.views), score: avg(a, score) }))
    .sort((a, b) => b.score - a.score);
  const top = [...list].sort((a, b) => score(b) - score(a) || (b.threads?.views || 0) - (a.threads?.views || 0)).slice(0, 3);
  return [
    `## 반응 요약 (${list.length}개 글, ${stats.updated?.slice(0, 10) || ''} 기준)`,
    '| 형식 | 글 수 | Threads 조회(평균) | 남의 댓글(평균) | 인스타 좋아요(평균) | 유튜브 조회(평균) | 페북 릴스 조회(평균) | 반응 점수(평균) |',
    '|---|---|---|---|---|---|---|---|',
    ...rows.map((r) => `| ${NAMES[r.f] || r.f} | ${r.n} | ${r.views} | ${r.replies} | ${r.igLikes} | ${r.ytViews} | ${r.fbViews} | ${r.score} |`),
    '',
    '### 반응 좋은 글 TOP3',
    ...top.map((p, i) => `${i + 1}. ${p.at.slice(0, 10)} ${NAMES[p.format] || p.format} '${p.keyword}' — 조회 ${p.threads?.views ?? '-'}, 점수 ${score(p)}`),
    '',
    '### 유튜브 평균 시청 비율 (영상 구성 전·후)',
    ...retentionCompare(stats).map((g) => `- ${g.label}: ${g.avgPct == null ? '아직 없음' : `${g.avgPct}%`} (${g.n}개)`),
  ].join('\n');
}
