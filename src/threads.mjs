// Threads API 텍스트 게시: 컨테이너 생성 → publish. 댓글은 reply_to_id.
// https://developers.facebook.com/docs/threads/posts
const API = 'https://graph.threads.net/v1.0';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function enabled(env) {
  return Boolean(env.THREADS_ACCESS_TOKEN);
}

async function call(path, params, env) {
  const res = await fetch(`${API}/${path}`, {
    method: 'POST',
    body: new URLSearchParams({ ...params, access_token: env.THREADS_ACCESS_TOKEN }),
  });
  const json = await res.json();
  if (!res.ok || json.error) throw new Error(`threads ${path}: ${JSON.stringify(json.error || json)}`);
  return json;
}

// topic: 주제 태그 1개 (# 없이, 글자 수에 안 들어감). 거절되면 태그 없이 다시
// poll: 보기 2~4개 문자열 배열 → Threads 투표 (poll_attachment, 12/6 컨테이너 생성 확인)
export async function postText(text, env, replyTo, { topic, poll } = {}) {
  const uid = env.THREADS_USER_ID || 'me';
  const keys = ['option_a', 'option_b', 'option_c', 'option_d'];
  const params = {
    media_type: 'TEXT', text, ...(replyTo ? { reply_to_id: replyTo } : {}),
    ...(poll ? { poll_attachment: JSON.stringify(Object.fromEntries(poll.slice(0, 4).map((o, i) => [keys[i], o]))) } : {}),
  };
  let container;
  try {
    container = await call(`${uid}/threads`, { ...params, ...(topic ? { topic_tag: topic } : {}) }, env);
  } catch (e) {
    if (!topic) throw e;
    console.warn(`threads: 주제 태그 거절 → 태그 없이 (${e.message.slice(0, 150)})`);
    container = await call(`${uid}/threads`, params, env);
  }
  for (let i = 0; ; i++) {
    try {
      return (await call(`${uid}/threads_publish`, { creation_id: container.id }, env)).id;
    } catch (e) {
      if (i >= 4) throw e;
      await sleep(3000); // 컨테이너 처리 대기
    }
  }
}

// 토큰: 단기(1시간) → 장기(60일) 교환, 장기 토큰 연장(발급 24시간 뒤부터 가능, 만료 전이어야 함)
// https://developers.facebook.com/docs/threads/get-started/long-lived-tokens
async function tokenCall(path, params) {
  const res = await fetch(`https://graph.threads.net/${path}?${new URLSearchParams(params)}`);
  const json = await res.json();
  if (!res.ok || json.error) throw new Error(`threads ${path}: ${json.error?.message || res.status}`);
  return { token: json.access_token, expiresInDays: Math.floor(json.expires_in / 86400) };
}

export const exchangeToken = (env) =>
  tokenCall('access_token', { grant_type: 'th_exchange_token', client_secret: env.THREADS_APP_SECRET, access_token: env.THREADS_ACCESS_TOKEN });

export const refreshToken = (env) =>
  tokenCall('refresh_access_token', { grant_type: 'th_refresh_token', access_token: env.THREADS_ACCESS_TOKEN });

// 게시하지 않고 토큰이 맞는지만 확인
export async function whoami(env) {
  const uid = env.THREADS_USER_ID || 'me';
  const res = await fetch(`${API}/${uid}?${new URLSearchParams({ fields: 'id,username', access_token: env.THREADS_ACCESS_TOKEN })}`);
  const json = await res.json();
  if (!res.ok || json.error) throw new Error(`threads whoami: ${json.error?.message || res.status}`);
  return json;
}
