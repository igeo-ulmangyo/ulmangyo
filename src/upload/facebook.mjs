// 페이스북 페이지 릴스 업로드 (12/6 추가, 노출 채널 늘리기). 인스타 연결용 페이지 '이거 얼만교' 에 같은 영상을 올린다.
// 토큰은 인스타와 같은 페이지 토큰(IG_ACCESS_TOKEN, Facebook 로그인 방식)인데 pages_manage_posts 권한이 있어야 함.
// FB_PAGE_ID 가 있을 때만 켜진다 (`token ig-page` 가 권한을 확인하고 넣어 줌).
//   https://developers.facebook.com/docs/video-api/guides/reels-publishing
import { readFileSync, statSync } from 'node:fs';

export const id = 'facebook';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ver = (env) => env.IG_API_VERSION || 'v24.0';

export function enabled(env) {
  return Boolean(env.FB_PAGE_ID && env.IG_ACCESS_TOKEN && !String(env.IG_ACCESS_TOKEN).startsWith('IG'));
}

async function graph(env, path, { method = 'GET', params = {} } = {}) {
  const qs = new URLSearchParams({ ...params, access_token: env.IG_ACCESS_TOKEN });
  const res = await fetch(`https://graph.facebook.com/${ver(env)}/${path}${method === 'GET' ? '?' + qs : ''}`, {
    method, ...(method === 'GET' ? {} : { body: qs }),
  });
  const json = await res.json();
  if (!res.ok || json.error) throw new Error(`facebook ${path}: ${json.error?.message || res.status}`);
  return json;
}

// 설명: 대가성 문구가 첫 줄 (description 이 그렇게 만들어져 있음)
export async function upload(file, meta, env) {
  const page = env.FB_PAGE_ID;
  const { video_id: videoId } = await graph(env, `${page}/video_reels`, { method: 'POST', params: { upload_phase: 'start' } });
  const size = statSync(file).size;
  const up = await fetch(`https://rupload.facebook.com/video-upload/${ver(env)}/${videoId}`, {
    method: 'POST',
    headers: { Authorization: `OAuth ${env.IG_ACCESS_TOKEN}`, offset: '0', file_size: String(size) },
    body: readFileSync(file),
  });
  if (!up.ok) throw new Error(`facebook upload: ${up.status} ${(await up.text()).slice(0, 300)}`);
  await graph(env, `${page}/video_reels`, {
    method: 'POST',
    params: { upload_phase: 'finish', video_id: videoId, video_state: 'PUBLISHED', description: meta.description.slice(0, 2200) },
  });
  // 처리 상태 확인 (최대 약 3분). 오래 걸려도 게시는 페이스북이 마저 하므로 실패로 보지 않는다
  for (let i = 0; i < 18; i++) {
    const { status } = await graph(env, videoId, { params: { fields: 'status' } });
    if (status?.video_status === 'error') throw new Error(`facebook 처리 실패: ${JSON.stringify(status).slice(0, 200)}`);
    if (status?.video_status === 'ready' || status?.publishing_phase?.status === 'complete') break;
    await sleep(10000);
  }
  return { id: videoId, url: `https://www.facebook.com/reel/${videoId}` };
}

// 토큰 권한 확인 (token ig-page 에서 씀)
export async function scopes(env) {
  const t = env.IG_ACCESS_TOKEN;
  const res = await fetch(`https://graph.facebook.com/${ver(env)}/debug_token?${new URLSearchParams({ input_token: t, access_token: t })}`);
  const json = await res.json();
  return json.data?.scopes || [];
}
