// AI 음성: Google Cloud Text-to-Speech (REST, API 키). 키가 없으면 null → 자막만 있는 무음 영상
// https://cloud.google.com/text-to-speech/docs/reference/rest/v1/text/synthesize
export function enabled(env) {
  return Boolean(env.GOOGLE_TTS_API_KEY);
}

export async function synthesize(text, env) {
  const res = await fetch(`https://texttospeech.googleapis.com/v1/text:synthesize?key=${env.GOOGLE_TTS_API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      input: { text },
      voice: { languageCode: 'ko-KR', name: env.TTS_VOICE || 'ko-KR-Neural2-C' },
      audioConfig: { audioEncoding: 'MP3', speakingRate: Number(env.TTS_RATE || 1.15) },
    }),
  });
  const json = await res.json();
  if (!res.ok || !json.audioContent) throw new Error(`tts: ${json.error?.message || res.status}`);
  return Buffer.from(json.audioContent, 'base64');
}
