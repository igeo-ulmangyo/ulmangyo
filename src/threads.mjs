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

export async function postText(text, env, replyTo) {
  const uid = env.THREADS_USER_ID || 'me';
  const container = await call(`${uid}/threads`, { media_type: 'TEXT', text, ...(replyTo ? { reply_to_id: replyTo } : {}) }, env);
  for (let i = 0; ; i++) {
    try {
      return (await call(`${uid}/threads_publish`, { creation_id: container.id }, env)).id;
    } catch (e) {
      if (i >= 4) throw e;
      await sleep(3000); // 컨테이너 처리 대기
    }
  }
}
