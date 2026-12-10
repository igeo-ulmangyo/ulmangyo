// YouTube Shorts 업로드 (Data API v3 videos.insert, resumable). ※ 실제 키로 첫 호출 때 검증 필요
// 주의: 감사(audit)를 안 받은 API 프로젝트로 올린 영상은 '비공개'로 잠긴다 → 감사 신청 필요
//   https://developers.google.com/youtube/v3/docs/videos/insert
//   https://support.google.com/youtube/contact/yt_api_form
// OAuth 앱을 '테스트' 상태로 두면 refresh token 이 7일 뒤 만료 → '프로덕션'으로 게시해 둘 것
import { readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';

export const id = 'youtube';
// youtube.readonly: 올린 쇼츠의 조회·좋아요·댓글 수 (12/10 추가 — 그전 토큰은 upload 만이라 다시 auth youtube 필요)
const SCOPE = 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly';

export function enabled(env) {
  return Boolean(env.YT_CLIENT_ID && env.YT_CLIENT_SECRET && env.YT_REFRESH_TOKEN);
}

async function accessToken(env) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      client_id: env.YT_CLIENT_ID, client_secret: env.YT_CLIENT_SECRET,
      refresh_token: env.YT_REFRESH_TOKEN, grant_type: 'refresh_token',
    }),
  });
  const json = await res.json();
  if (!json.access_token) throw new Error(`youtube token: ${json.error_description || json.error || res.status}`);
  return json.access_token;
}

// meta: { title, description, linked }
export async function upload(file, meta, env) {
  const token = await accessToken(env);
  const size = statSync(file).size;
  const body = {
    snippet: {
      title: `${meta.title} #Shorts`.slice(0, 100),
      description: meta.description.slice(0, 4900),
      categoryId: '26', // Howto & Style
      defaultLanguage: 'ko',
    },
    status: { privacyStatus: env.YT_PRIVACY || 'public', selfDeclaredMadeForKids: false },
    // 제휴 링크가 있는 영상은 '유료 PPL 포함' 표시
    paidProductPlacementDetails: { hasPaidProductPlacement: Boolean(meta.linked) },
  };
  const init = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status,paidProductPlacementDetails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': 'video/mp4', 'X-Upload-Content-Length': String(size),
    },
    body: JSON.stringify(body),
  });
  const location = init.headers.get('location');
  if (!location) throw new Error(`youtube init: ${init.status} ${(await init.text()).slice(0, 300)}`);
  const put = await fetch(location, { method: 'PUT', headers: { 'Content-Type': 'video/mp4' }, body: readFileSync(file) });
  const json = await put.json();
  if (!put.ok || !json.id) throw new Error(`youtube upload: ${put.status} ${JSON.stringify(json.error || json).slice(0, 300)}`);
  return { id: json.id, url: `https://youtube.com/shorts/${json.id}`, privacy: json.status?.privacyStatus };
}

// 영상 통계 (videos.list part=statistics, 50개씩). 반환 { id: { views, likes, comments } }. 권한(readonly) 없으면 throw
export async function videoStats(ids, env) {
  const out = {};
  const list = [...new Set(ids.filter(Boolean))];
  if (!list.length) return out;
  const token = await accessToken(env);
  for (let i = 0; i < list.length; i += 50) {
    const res = await fetch('https://www.googleapis.com/youtube/v3/videos?' + new URLSearchParams({ part: 'statistics', id: list.slice(i, i + 50).join(',') }), { headers: { authorization: `Bearer ${token}` } });
    const json = await res.json();
    if (!res.ok) throw new Error(`youtube stats: ${res.status} ${json.error?.message || ''}`.trim());
    for (const v of json.items || []) {
      const s = v.statistics || {};
      out[v.id] = { views: Number(s.viewCount ?? 0), likes: s.likeCount == null ? null : Number(s.likeCount), comments: s.commentCount == null ? null : Number(s.commentCount) };
    }
  }
  return out;
}

// 최초 1회: 브라우저로 로그인 → refresh token 받기 (로컬 PC 에서 실행)
export async function authorize(env, { port = 53682 } = {}) {
  if (!env.YT_CLIENT_ID || !env.YT_CLIENT_SECRET) throw new Error('YT_CLIENT_ID / YT_CLIENT_SECRET 이 없습니다');
  const redirect = `http://127.0.0.1:${port}`;
  const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: env.YT_CLIENT_ID, redirect_uri: redirect, response_type: 'code',
    scope: SCOPE, access_type: 'offline', prompt: 'consent',
  });
  console.log(`아래 주소를 브라우저에서 열고 쇼츠를 올릴 채널 계정으로 로그인하세요:\n${url}\n`);
  const code = await new Promise((resolve, reject) => {
    const srv = createServer((req, res) => {
      const q = new URL(req.url, redirect).searchParams;
      res.end(q.get('code') ? '완료! 이 창을 닫아도 됩니다.' : `실패: ${q.get('error')}`);
      srv.close();
      q.get('code') ? resolve(q.get('code')) : reject(new Error(q.get('error') || 'no code'));
    }).listen(port, '127.0.0.1');
  });
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      code, client_id: env.YT_CLIENT_ID, client_secret: env.YT_CLIENT_SECRET,
      redirect_uri: redirect, grant_type: 'authorization_code',
    }),
  });
  const json = await res.json();
  if (!json.refresh_token) throw new Error(`youtube auth: ${json.error_description || json.error || 'refresh_token 없음'}`);
  return json.refresh_token;
}
