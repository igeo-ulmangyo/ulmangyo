// Instagram 릴스 업로드 (resumable 업로드). ※ 실제 키로 첫 호출 때 검증 필요
// 계정은 '프로페셔널(크리에이터/비즈니스)'이어야 한다. 두 방식을 토큰 모양으로 구분한다:
//  - Instagram 로그인(IGAA… 토큰, graph.instagram.com): 60일 토큰, ig-refresh 로 연장. 앱에 비즈니스 포트폴리오가 필요해 못 씀(2026-12-06)
//  - Facebook 로그인(EAA… 페이지 토큰, graph.facebook.com): 인스타를 연결한 페이스북 페이지의 토큰 → 만료 없음.
//    IG_USER_ID(페이지에 연결된 instagram_business_account id) 필수. `token ig-page` 로 둘 다 .env 에 저장
//   https://developers.facebook.com/docs/instagram-platform/content-publishing
import { readFileSync, statSync } from 'node:fs';

export const id = 'instagram';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ver = (env) => env.IG_API_VERSION || 'v24.0';

export function enabled(env) {
  return Boolean(env.IG_ACCESS_TOKEN);
}

export const viaFacebook = (env) => !String(env.IG_ACCESS_TOKEN || '').startsWith('IG');
const host = (env) => (viaFacebook(env) ? 'graph.facebook.com' : 'graph.instagram.com');

async function graph(env, path, { method = 'GET', params = {} } = {}) {
  const qs = new URLSearchParams({ ...params, access_token: env.IG_ACCESS_TOKEN });
  const res = await fetch(`https://${host(env)}/${ver(env)}/${path}${method === 'GET' ? '?' + qs : ''}`, {
    method, ...(method === 'GET' ? {} : { body: qs }),
  });
  const json = await res.json();
  if (!res.ok || json.error) throw new Error(`instagram ${path}: ${json.error?.message || res.status}`);
  return json;
}

// 캡션: 대가성 문구가 첫 줄 (description 이 그렇게 만들어져 있음). 2,200자 제한
export async function upload(file, meta, env) {
  if (viaFacebook(env) && !env.IG_USER_ID) throw new Error('IG_USER_ID 가 없습니다 (token ig-page)');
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

// Facebook 로그인: Graph API 탐색기에서 받은 사용자 토큰 → 장기 사용자 토큰 → 인스타가 연결된 페이지의 토큰(만료 없음)
export async function pageToken(env) {
  const fb = async (path, params) => {
    const res = await fetch(`https://graph.facebook.com/${ver(env)}/${path}?${new URLSearchParams(params)}`);
    const json = await res.json();
    if (!res.ok || json.error) throw new Error(`facebook ${path}: ${json.error?.message || res.status}`);
    return json;
  };
  const long = await fb('oauth/access_token', {
    grant_type: 'fb_exchange_token', client_id: env.IG_APP_ID, client_secret: env.IG_APP_SECRET, fb_exchange_token: env.IG_ACCESS_TOKEN,
  });
  const { data = [] } = await fb('me/accounts', { fields: 'id,name,access_token,instagram_business_account{id,username}', access_token: long.access_token });
  const page = data.find((p) => p.instagram_business_account);
  if (!page) throw new Error(`인스타가 연결된 페이지가 없습니다 (페이지: ${data.map((p) => p.name).join(', ') || '없음'})`);
  return { token: page.access_token, pageId: page.id, userId: page.instagram_business_account.id, username: page.instagram_business_account.username, page: page.name };
}

export async function whoami(env) {
  return graph(env, env.IG_USER_ID || 'me', { params: { fields: 'id,username' } });
}

// 60일 토큰 연장 (Instagram 로그인 토큰만, 발급 24시간 뒤부터). 페이지 토큰은 만료가 없어 연장할 게 없다
export async function refreshToken(env) {
  const res = await fetch(`https://graph.instagram.com/refresh_access_token?${new URLSearchParams({ grant_type: 'ig_refresh_token', access_token: env.IG_ACCESS_TOKEN })}`);
  const json = await res.json();
  if (!json.access_token) throw new Error(`instagram refresh: ${json.error?.message || res.status}`);
  return { token: json.access_token, expiresInDays: Math.floor(json.expires_in / 86400) };
}
