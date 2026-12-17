// TikTok 업로드 (Content Posting API, Direct Post, FILE_UPLOAD). ※ 실제 키로 첫 호출 때 검증 필요
// 주의: 감사(audit) 전 앱은 '비공개 계정 + 나만 보기(SELF_ONLY)'로만 게시 가능 → 감사 통과 후 TIKTOK_PRIVACY=PUBLIC_TO_EVERYONE
//   https://developers.tiktok.com/doc/content-posting-api-reference-direct-post
//   https://developers.tiktok.com/doc/content-sharing-guidelines
import { readFileSync, statSync } from 'node:fs';

export const id = 'tiktok';
const API = 'https://open.tiktokapis.com/v2';

// TIKTOK_API=off: API 업로드를 끔 (12/17 앱 심사 반려 → 계정을 공개로 두고 브라우저로 올림. 공개 계정엔 API 가 안 올라감)
export function enabled(env) {
  if (/^(off|0|false)$/i.test(env.TIKTOK_API || '')) return false;
  return Boolean(env.TIKTOK_CLIENT_KEY && env.TIKTOK_CLIENT_SECRET && env.TIKTOK_REFRESH_TOKEN);
}

// access token 은 24시간짜리라 매번 refresh token 으로 새로 받는다. 새 refresh token 이 오면 저장해야 함
export async function accessToken(env) {
  const res = await fetch(`${API}/oauth/token/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_key: env.TIKTOK_CLIENT_KEY, client_secret: env.TIKTOK_CLIENT_SECRET,
      grant_type: 'refresh_token', refresh_token: env.TIKTOK_REFRESH_TOKEN,
    }),
  });
  const json = await res.json();
  if (!json.access_token) throw new Error(`tiktok token: ${json.error_description || json.error || res.status}`);
  return { access: json.access_token, refresh: json.refresh_token };
}

async function api(path, token, body) {
  const res = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify(body || {}),
  });
  const json = await res.json();
  if (json.error?.code && json.error.code !== 'ok') throw new Error(`tiktok ${path}: ${json.error.code} ${json.error.message || ''}`);
  return json.data;
}

export async function upload(file, meta, env) {
  const { access, refresh } = await accessToken(env);
  const creator = await api('/post/publish/creator_info/query/', access);
  const privacy = env.TIKTOK_PRIVACY || 'SELF_ONLY';
  if (!creator.privacy_level_options?.includes(privacy)) throw new Error(`tiktok: 이 계정에서 ${privacy} 불가 (${creator.privacy_level_options})`);
  const size = statSync(file).size;
  const init = await api('/post/publish/video/init/', access, {
    post_info: {
      title: `${meta.title}\n${meta.description}`.slice(0, 2200),
      privacy_level: privacy,
      disable_comment: false, disable_duet: false, disable_stitch: false,
      // 제휴(타사 상품 홍보) = 브랜디드 콘텐츠. 나만 보기에서는 브랜디드 표시가 허용되지 않아 공개일 때만 켠다
      brand_content_toggle: Boolean(meta.linked) && privacy !== 'SELF_ONLY',
      brand_organic_toggle: false,
    },
    source_info: { source: 'FILE_UPLOAD', video_size: size, chunk_size: size, total_chunk_count: 1 },
  });
  const put = await fetch(init.upload_url, {
    method: 'PUT',
    headers: { 'Content-Type': 'video/mp4', 'Content-Range': `bytes 0-${size - 1}/${size}`, 'Content-Length': String(size) },
    body: readFileSync(file),
  });
  if (!put.ok) throw new Error(`tiktok upload: ${put.status}`);
  return { id: init.publish_id, privacy, newRefreshToken: refresh && refresh !== env.TIKTOK_REFRESH_TOKEN ? refresh : null };
}

// 최초 1회: 로그인 → refresh token. TikTok 은 https 리디렉션만 허용해서 GitHub Pages 의 콜백 페이지가 코드를 보여 주고,
// 사용자가 그 코드를 터미널에 붙여 넣는다. (개발자 포털 Login Kit 의 Redirect URI 에 같은 주소를 등록)
export const REDIRECT = 'https://igeo-ulmangyo.github.io/ulmangyo/tiktok-callback.html';
const SCOPES = 'user.info.basic,video.publish,video.upload';

export function authUrl(env, state) {
  return 'https://www.tiktok.com/v2/auth/authorize/?' + new URLSearchParams({
    client_key: env.TIKTOK_CLIENT_KEY, scope: SCOPES, response_type: 'code',
    redirect_uri: env.TIKTOK_REDIRECT_URI || REDIRECT, state,
    disable_auto_auth: '1', // 이미 허용한 계정도 허용 화면을 다시 보여 줌
  });
}

export async function exchangeCode(code, env) {
  const res = await fetch(`${API}/oauth/token/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_key: env.TIKTOK_CLIENT_KEY, client_secret: env.TIKTOK_CLIENT_SECRET,
      code: decodeURIComponent(code.trim()), grant_type: 'authorization_code',
      redirect_uri: env.TIKTOK_REDIRECT_URI || REDIRECT,
    }),
  });
  const json = await res.json();
  if (!json.refresh_token) throw new Error(`tiktok auth: ${json.error_description || json.error || res.status}`);
  return { refresh: json.refresh_token, scope: json.scope, openId: json.open_id };
}
