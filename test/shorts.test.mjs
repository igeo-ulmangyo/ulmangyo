import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoPost, saleOn } from '../src/auto.mjs';
import { buildScript, readNum } from '../src/video/script.mjs';
import { clean } from '../src/video/render.mjs';
import { renderPage, linksOf } from '../src/links.mjs';

const at = (d) => new Date(`${d}T20:00:00+09:00`);
const week = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'];
const SALES = { sales: [{ name: '알리 11.11', type: 'fixed', from: '11-08', to: '11-11' }, { name: '블프', type: 'blackfriday' }], dates: [{ name: '특가', from: '2027-03-25', to: '2027-03-27' }] };

test('세일 기간: 11.11, 블프(넷째 금요일 ±3일), 직접 넣은 날짜', () => {
  assert.equal(saleOn(at('2026-11-11'), SALES), '알리 11.11');
  assert.equal(saleOn(at('2026-11-12'), SALES), null);
  assert.equal(saleOn(at('2026-11-24'), SALES), '블프'); // 2026 블프 = 11/27
  assert.equal(saleOn(at('2026-11-30'), SALES), '블프');
  assert.equal(saleOn(at('2026-12-01'), SALES), null);
  assert.equal(saleOn(at('2027-11-23'), SALES), '블프'); // 2027 블프 = 11/26
  assert.equal(saleOn(at('2027-03-26'), SALES), '특가');
});

test('모든 요일 형식이 쇼츠 대본으로 바뀐다 (장면 3개 이상, 제목 90자 이내)', async () => {
  for (const d of week) {
    const r = await autoPost({}, { mock: true, now: at(d), history: [] });
    const s = buildScript(r, { now: at(d) });
    assert.ok(s.scenes.length >= 3, `${r.format} 장면 수`);
    assert.ok([...s.title].length <= 90);
    assert.ok(s.scenes.every((sc) => sc.lines.length && sc.say), `${r.format} 빈 장면`);
  }
});

test('쇼츠 설명: 링크 있으면 대가성 문구가 첫 줄, 퀴즈는 링크·문구 없음', async () => {
  const cmp = buildScript(await autoPost({}, { mock: true, now: at('2026-12-07'), history: [] }), { now: at('2026-12-07') });
  assert.match(cmp.description.split('\n')[0], /^이 포스팅은 .*수수료/);
  assert.ok(cmp.linked);
  const quiz = buildScript(await autoPost({}, { mock: true, now: at('2026-12-09'), history: [] }), { now: at('2026-12-09') });
  assert.ok(!quiz.linked);
  assert.doesNotMatch(quiz.description, /수수료|http/);
});

test('대본에 사용 경험 표현이 없다', async () => {
  for (const d of week) {
    const r = await autoPost({}, { mock: true, now: at(d), history: [] });
    const all = JSON.stringify(buildScript(r, { now: at(d) }).scenes);
    assert.doesNotMatch(all, /써봤|써 봤|사용해 ?보니|직접 써|내돈내산|후기/);
  }
});

test('화면 글자: 폰트에 없는 이모지 제거', () => {
  assert.equal(clean('최저가 링크는 👆'), '최저가 링크는');
  assert.equal(clean('✔ 배송비'), '· 배송비');
});

test('링크 페이지: 대가성 문구, 링크는 sponsored, 퀴즈는 빠짐, HTML 이스케이프', async () => {
  const h = [];
  for (const d of ['2026-12-07', '2026-12-09']) {
    const r = await autoPost({}, { mock: true, now: at(d), history: [] });
    h.push({ at: at(d).toISOString(), format: r.format, keyword: r.keyword, data: r.data });
  }
  h.push({ at: at('2026-12-10').toISOString(), format: 'single', keyword: '<b>x</b>', data: { picks: { aliexpress: { price: 1000, affiliateUrl: 'https://a' } } } });
  const html = renderPage(h);
  assert.match(html, /수수료를 제공받습니다/);
  assert.match(html, /rel="sponsored nofollow noopener"/);
  assert.doesNotMatch(html, /실리콘 냄비받침/); // 퀴즈(링크 없음)
  assert.match(html, /&lt;b&gt;x&lt;\/b&gt;/);
  assert.equal(linksOf(h[1]).length, 0);
});

test('내레이션 숫자는 한글로 읽는다 (쉼표에서 끊어 읽지 않게)', () => {
  assert.equal(readNum(7400), '칠천사백');
  assert.equal(readNum(18900), '만 팔천구백');
  assert.equal(readNum(10000), '만');
  assert.equal(readNum(110000), '십일만');
  assert.equal(readNum(1234567), '백이십삼만 사천오백육십칠');
  assert.equal(readNum(101), '백일');
  assert.equal(readNum(100000000), '일억');
});

test('TikTok 판: 링크 글은 마지막 장면·설명이 인스타·쓰레드 안내, 퀴즈는 판 없음', async () => {
  const cmp = buildScript(await autoPost({}, { mock: true, now: at('2026-12-07'), history: [] }), { now: at('2026-12-07'), handle: 'igeo.ulmangyo' });
  const tk = cmp.variants.tiktok;
  assert.deepEqual(tk.scene.sub, ['@igeo.ulmangyo']);
  assert.match(tk.description, /인스타그램·쓰레드 @igeo\.ulmangyo/);
  assert.match(tk.description.split('\n')[0], /^이 포스팅은 .*수수료/);
  const quiz = buildScript(await autoPost({}, { mock: true, now: at('2026-12-09'), history: [] }), { now: at('2026-12-09') });
  assert.deepEqual(quiz.variants, {});
});

test('splitPcm: 한 번에 읽은 음성을 가장 긴 쉼에서 장면 수만큼 자름', async () => {
  const { splitPcm } = await import('../src/video/tts.mjs');
  const rate = 24000;
  const tone = (s) => { const b = Buffer.alloc(Math.round(rate * s) * 2); for (let i = 0; i < b.length / 2; i++) b.writeInt16LE(Math.round(8000 * Math.sin(i / 5)), i * 2); return b; };
  const gap = (s) => Buffer.alloc(Math.round(rate * s) * 2);
  // 말 1.0s, 짧은 쉼(쉼표) 0.4s, 말 0.8s, 긴 쉼 1.0s, 말 1.2s, 긴 쉼 0.9s, 말 0.6s
  const pcm = Buffer.concat([gap(0.3), tone(1), gap(0.4), tone(0.8), gap(1), tone(1.2), gap(0.9), tone(0.6), gap(0.3)]);
  const parts = splitPcm(pcm, 3);
  assert.equal(parts.length, 3);
  const secs = parts.map((p) => p.length / 2 / rate);
  assert.ok(secs[0] > 2.2 && secs[0] < 2.6, `첫 조각은 쉼표 쉼을 안 자르고 2.2s 정도: ${secs[0]}`);
  assert.ok(secs[2] > 0.6 && secs[2] < 1, `마지막 조각: ${secs[2]}`);
  assert.equal(splitPcm(pcm, 5), null, '쉼이 모자라면 null');
  assert.equal(splitPcm(gap(2), 2), null, '무음이면 null');
});

test('해시태그: 최대 5개, 키워드 공백 제거, 설명 끝에 붙음', async () => {
  const { hashtags, topicTag } = await import('../src/video/script.mjs');
  const r = { format: 'compare', keyword: '휴대용 손난로' };
  const tags = hashtags(r);
  assert.ok(tags.length <= 5 && tags.includes('휴대용손난로') && tags[0] === '이거얼만교');
  assert.equal(topicTag(r), '쇼핑'); // 12/11: 넓은 주제로
  assert.equal(topicTag({ format: 'market', keyword: '장바구니 물가' }), '물가');
});

test('검색용 키워드 페이지: 제휴 표기·sponsored·정규 주소, 퀴즈·투표 기록은 안 나옴', async () => {
  const { keywordPage, sitemap, kwPath } = await import('../src/seo.mjs');
  const history = [
    { at: '2026-12-07T09:30:00Z', format: 'single', keyword: '손난로', data: { picks: { aliexpress: { title: '손난로 A', price: 7400, affiliateUrl: 'https://s.click.aliexpress.com/x' } } } },
    { at: '2026-12-08T03:30:00Z', format: 'poll', keyword: '손난로', data: { picks: { aliexpress: { title: '정답 노출', price: 1, affiliateUrl: 'https://s.click.aliexpress.com/y' } } } },
  ];
  const html = keywordPage('손난로', { category: '생활', siblings: ['모기채'], history, ali: 'https://s.click.aliexpress.com/s' });
  assert.match(html, /알리익스프레스 어필리에이트 활동의 일환/);
  assert.match(html, /rel="sponsored nofollow noopener"/);
  assert.match(html, /7,400원/);
  assert.doesNotMatch(html, /정답 노출/);
  assert.match(html, /<link rel="canonical" href="https:\/\/igeo-ulmangyo\.github\.io\/ulmangyo\/k\/%EC%86%90/);
  assert.equal(kwPath('C타입 고속충전기 20W'), 'k/C타입-고속충전기-20W.html');
  assert.match(sitemap([{ path: '' }, { path: kwPath('손난로') }]), /<loc>https:\/\/igeo-ulmangyo\.github\.io\/ulmangyo\/<\/loc>/);
});

test('블로그: 저녁 글마다 글 1편, 점심 투표 제외, 대가성 문구·sponsored·주간 정리', async () => {
  const { blogPosts, articlePage, weeks, postPath } = await import('../src/blog.mjs');
  const pick = (platform, price, aff) => ({ platform, title: `휴대용 손난로 ${platform}`, price, image: 'x', shipping: '해외배송', sold: 50, affiliateUrl: aff });
  const h = [
    { at: '2026-12-07T09:40:00Z', format: 'compare', keyword: '휴대용 손난로', postId: '1', data: { picks: { aliexpress: pick('aliexpress', 3000, 'https://s.click.aliexpress.com/e/x'), elevenst: pick('elevenst', 9000, null) } } },
    { at: '2026-12-07T03:30:00Z', slot: 'lunch', format: 'poll', keyword: '장패드', postId: '2', data: { picks: {} } },
    { at: '2026-12-08T09:40:00Z', format: 'betrayal', keyword: '크리스마스 트리 장식', postId: '3', data: { picks: { aliexpress: pick('aliexpress', 2400, 'https://s.click.aliexpress.com/e/y') }, stats: {} } },
  ];
  const posts = blogPosts(h);
  assert.equal(posts.length, 2);
  assert.equal(postPath(posts[0]), 'blog/2026-12-07-휴대용-손난로.html');
  const html = articlePage(posts[0]);
  assert.match(html, /<p class="ad">📢 이 글은 알리익스프레스 어필리에이트/);
  assert.match(html, /rel="sponsored nofollow noopener"/);
  assert.match(html, /손 시려서 폰도 못 만지제\?/);
  assert.match(html, /같은 제품이라는 뜻은 아니에요/);
  assert.match(html, /최근 판매 50개/);
  assert.doesNotMatch(html, /써 ?봤|써 ?보니/);
  assert.equal(weeks(posts).length, 1);
});

test('연출: 사진 Ken Burns 는 장면마다 방향이 바뀌고 가장 커져도 원래 칸 안', async () => {
  const { kenBurns } = await import('../src/video/render.mjs');
  const a = kenBurns(860, 0, '3.00', '0:v'), b = kenBurns(860, 1, '3.00', '0:v');
  assert.notEqual(a, b);
  assert.match(a, /scale=729:729/); // 860/1.18 → 최대 860
  assert.match(a, /overlay=.*eval=frame\[bg\]$/);
});

test('splitFits: 조각 길이가 대사 글자 수와 어긋나면(문장 중간에서 잘림) 거른다', async () => {
  const { splitFits } = await import('../src/video/tts.mjs');
  const sec = (s) => Buffer.alloc(Math.round(s * 24000) * 2);
  const texts = ['방 꾸미기 뭐 할지 모르겠제? 아따마, 두 배 차이 난다!', '알리, 만 이천 원.', '11번가, 이만 원.'];
  assert.ok(splitFits([sec(5.0), sec(1.6), sec(1.7)], texts)); // 글자당 0.2초 안팎
  assert.ok(!splitFits([sec(2.3), sec(4.3), sec(1.7)], texts)); // 첫 문장 반이 둘째 장면으로 밀림
});

test('호멍이 표정: 후보 여러 장, 영상(시드)마다 다르게·같은 시드는 같게·같은 영상에서 반복되면 돌아감', async () => {
  const { MOODS, moodPicker } = await import('../src/video/render.mjs');
  const { readdirSync, existsSync } = await import('node:fs');
  const all = Object.values(MOODS).flat();
  if (existsSync('assets/homeong')) { const have = new Set(readdirSync('assets/homeong').map((f) => f.replace(/\.png$/, ''))); for (const n of all) assert.ok(have.has(n), n); }
  assert.ok(new Set(all).size >= 30);
  const a = moodPicker('2026-12-14-single'), b = moodPicker('2026-12-14-single');
  const seqA = ['wow', 'wow', 'wow', 'bye', 'nope'].map(a), seqB = ['wow', 'wow', 'wow', 'bye', 'nope'].map(b);
  assert.deepEqual(seqA, seqB);
  assert.equal(new Set(seqA.slice(0, 3)).size, 3); // wow 3장 돌아감
  assert.equal(seqA[4], null);
  const firsts = new Set(Array.from({ length: 20 }, (_, i) => moodPicker(`2026-12-${i + 1}-single`)('bye')));
  assert.ok(firsts.size >= 3);
});

test('쇼츠 효과음·진행 막대: 공개 장면 쾅, 가격 띵, 표정 바뀌면 뿅, 카운트다운 째깍', async () => {
  const { sceneEffects, progressBar } = await import('../src/video/render.mjs');
  const kinds = (sc, o) => sceneEffects(sc, o).map((e) => e.kind);
  assert.deepEqual(kinds({ lines: ['3배 차이'], sub: ['알리 3,000원'], reveal: true }, { mascotChanged: true }), ['pop', 'boom']);
  assert.deepEqual(kinds({ lines: ['알리 3,000원'] }), ['ding']);
  assert.deepEqual(sceneEffects({ lines: ['어디가?'], countdown: 3 }, { talk: 2 }).map((e) => e.t), [2, 3, 4]);
  assert.deepEqual(kinds({ lines: ['3,000원'], sfx: false }, { mascotChanged: true }), []);
  assert.match(progressBar('tx', 4.5, 30, 3), /\(4\.5\+t\)\/30/);
  const { effects } = await import('../src/video/bgm.mjs');
  assert.equal(effects(1, [{ t: 0, kind: 'boom' }]).length, 44 + 44100 * 2);
});

test('쇼츠 단독: 중간 가격 힌트 → 카운트다운 → 최저가 공개', async () => {
  const { buildScript } = await import('../src/video/script.mjs');
  const r = { format: 'single', keyword: '휴대용 손난로', data: { picks: { aliexpress: { platform: 'aliexpress', price: 7400, image: 'x' } }, stats: { aliexpress: { median: 12800 } } }, post: { body: '광고', linked: ['aliexpress'] } };
  const { scenes } = buildScript(r);
  assert.match(scenes[0].lines[0], /이거 얼마/);
  assert.equal(scenes[1].countdown, 3);
  assert.match(scenes[1].sub.join(' '), /12,800원/);
  assert.ok(scenes[2].reveal);
  assert.equal(scenes[2].lines[0], '7,400원');
  assert.match(scenes[2].sub.join(' '), /42% 싸다/);
});

test('유튜브 시청 유지율: 곡선 10% 간격, 가장 많이 나가는 구간, 구성 전·후 평균', async () => {
  const { retentionCurve, biggestDrop } = await import('../src/upload/youtube.mjs');
  const rows = Array.from({ length: 100 }, (_, i) => [(i + 1) / 100, i < 30 ? 1 - i * 0.005 : 0.6 - (i - 30) * 0.004]);
  const c = retentionCurve(rows);
  assert.equal(c.length, 11);
  assert.equal(c[0], 100);
  assert.deepEqual(biggestDrop([100, 90, 50, 45]), { from: 10, to: 20, drop: 40 });
  assert.equal(biggestDrop([]), null);
  const { retentionCompare } = await import('../src/stats.mjs');
  const st = { posts: {
    a: { at: '2026-12-12T11:00:00Z', youtube: { retention: { avgPct: 40 } } },
    b: { at: '2026-12-13T11:00:00Z', youtube: { retention: { avgPct: 50 } } },
    c: { at: '2026-12-14T11:20:00Z', youtube: { retention: { avgPct: 70 } } },
    d: { at: '2026-12-14T11:20:00Z', youtube: {} },
  } };
  const g = retentionCompare(st);
  assert.deepEqual(g.map((x) => [x.n, x.avgPct]), [[2, 45], [1, 70]]);
});

test('geminiVoices: 영상당 호출 한도 안에서 전체 → 묶음 → 문장별', async () => {
  const { geminiVoices } = await import('../src/video/tts.mjs');
  const rate = 24000;
  const tone = (sec) => { const b = Buffer.alloc(Math.round(rate * sec) * 2); for (let i = 0; i < b.length / 2; i++) b.writeInt16LE(Math.round(8000 * Math.sin(i / 5)), i * 2); return b; };
  const quiet = (sec) => Buffer.alloc(Math.round(rate * sec) * 2);
  // 줄마다 0.2초/글자로 읽고 사이에 1초 쉼. 줄 수가 3 넘으면 쉼 없이 붙여 읽음(=나눌 수 없음)
  const fake = (calls) => async (prompt) => {
    calls.push(prompt);
    const lines = prompt.split('\n\n').pop().split('\n');
    const join = lines.length > 3 ? 0 : 1;
    return Buffer.concat(lines.flatMap((l, i) => [i ? quiet(join) : Buffer.alloc(0), tone(0.2 * l.replace(/\s/g, '').length)]));
  };
  const texts = ['가나다라마', '바사아자차', '카타파하가', '나다라마바', '사아자차카', '타파하가나', '다라마바사', '아자차카타'];
  const quietLog = console.warn; console.warn = () => {};
  try {
    let calls = [];
    const out = await geminiVoices(texts, {}, fake(calls));
    assert.equal(out.length, 8);
    assert.equal(calls.length, 4); // 전체 1 + 묶음 3 (3·3·2)
    calls = [];
    await assert.rejects(geminiVoices(texts, { TTS_GEMINI_BUDGET: 3 }, fake(calls)), /한도/);
    assert.ok(calls.length <= 3); // 한도는 절대 안 넘김 (묶음을 키워 시도, 안 되면 Cloud 로)
    calls = [];
    assert.equal((await geminiVoices(texts.slice(0, 3), {}, fake(calls))).length, 3);
    assert.equal(calls.length, 1);
  } finally { console.warn = quietLog; }
});

test('loudGain: -14 LUFS 로 맞출 dB, ±12 안, 측정 실패·무음은 그대로', async () => {
  const { loudGain } = await import('../src/video/render.mjs');
  assert.equal(loudGain(-18.5), 4.5);
  assert.equal(loudGain(-10), -4);
  assert.equal(loudGain(-40), 12);
  assert.equal(loudGain(null), 0);
  assert.equal(loudGain(-70), 0);
});
