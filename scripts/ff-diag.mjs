// 진단용: Actions ffmpeg 크래시 재현 (12/30). 오늘 점심 리콜 기록으로 렌더만 해 보고, 터지면 어느 장면·명령인지 출력
import { readHistory } from '../src/auto.mjs';
import { composeRecall } from '../src/formats.mjs';
import { buildScript } from '../src/video/script.mjs';
import { render } from '../src/video/render.mjs';
const rec = readHistory().filter((h) => h.format === 'recall').at(-1);
const post = composeRecall(rec.data.items, { since: rec.data.since, until: rec.data.until });
const script = buildScript({ format: 'recall', slot: 'lunch', keyword: rec.keyword, post, data: rec.data }, { now: new Date(rec.at) });
for (let k = 0; k < (Number(process.env.TRIES) || 3); k++) {
  try { console.log('OK', await render(script, `data/shorts/diag-${k}`, process.env, { footer: 'diag' })); }
  catch (e) { console.log('FAIL', k, e.message.slice(0, 1500)); }
}
