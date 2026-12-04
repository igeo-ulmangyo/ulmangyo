// Instagram 릴스 업로드 (Instagram API with Instagram Login, resumable 업로드). ※ 실제 키로 첫 호출 때 검증 필요
// 계정은 '프로페셔널(크리에이터/비즈니스)'이어야 한다. 토큰은 Threads 와 같은 Meta 앱의 Instagram 사용 사례에서 발급
//   https://developers.facebook.com/docs/instagram-platform/content-publishing
import { readFileSync, statSync } from 'node:fs';

export const id = 'instagram';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ver = (env) => env.IG_API_VERSION || 'v24.0';

export function enabled(env) {
  return Boolean(env.IG_ACCESS_TOKEN);
}

async function graph(env, path, { method = 'GET', params = {} } = {}) {
  const qs = new URLSearchParams({ ...params, access_token: env.IG_ACCESS_TOKEN });
  const res = await fetch(`https://graph.instagram.com/${ver(env)}/${path}${method === 'GET' ? '?' + qs : ''}`, {
    method, ...(method === 'GET' ? {} : { body: qs }),
  });
  const json = await res.json();
  if (!res.ok || json.error) throw new Error(`instagram ${path}: ${json.error?.message || res.status}`);
  return json;
}

// 캡션: 대가성 문구가 첫 줄 (description 이 그렇게 만들어져 있음). 2,200자 제한
export async function upload(file, meta, env) {
  const uid = env.IG_USER_ID || 'me';
  const container = await graph(env, `${uid}/media`, {
    method: 'POST',
    params: { media_type: 'REELS', upload_type: 'resumable', caption: meta.description.slice(0, 2200), share_to_feed: 'true' },
  });
  const size = statSync(file).size;
  const up = await fetch(`https://rupload.facebook.com/ig-api-upload/${ver(env)}/${container.id}`, {
    method: 'POST',
    headers: { Authorization: `OAuth ${env.IG_ACCESS_TOKEN}`, offset: '0', file_size: String(size) },
    body: readFileSync(file),
  });
  if (!up.ok) throw new Error(`instagram upload: ${up.status} ${(await up.text()).slice(0, 300)}`);
  // 처리 완료 대기 (최대 약 5분)
  for (let i = 0; ; i++) {
    const { status_code: st } = await graph(env, container.id, { params: { fields: 'status_code' } });
    if (st === 'FINISHED') break;
    if (st === 'ERROR' || st === 'EXPIRED' || i >= 30) throw new Error(`instagram 처리 실패: ${st}`);
    await sleep(10000);
  }
  const { id: mediaId } = await graph(env, `${uid}/media_publish`, { method: 'POST', params: { creation_id: container.id } });
  return { id: mediaId };
}

// 60일 토큰 연장 (발급 24시간 뒤부터)
export async function refreshToken(env) {
  const res = await fetch(`https://graph.instagram.com/refresh_access_token?${new URLSearchParams({ grant_type: 'ig_refresh_token', access_token: env.IG_ACCESS_TOKEN })}`);
  const json = await res.json();
  if (!json.access_token) throw new Error(`instagram refresh: ${json.error?.message || res.status}`);
  return { token: json.access_token, expiresInDays: Math.floor(json.expires_in / 86400) };
}
