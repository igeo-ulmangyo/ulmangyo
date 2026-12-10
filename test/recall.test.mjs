import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as recall from '../src/providers/recall.mjs';
import { composeRecall } from '../src/formats.mjs';
import { buildScript, topicTag } from '../src/video/script.mjs';
import { THREADS_LIMIT } from '../src/compose.mjs';

// 소비자24 응답 모양 (12/11 실호출에서 필드만 본뜬 가짜 값)
const item = (sn, kind, desc, country, reason, day, src = 'Safety Gate') => `<content><recallSn>${sn}</recallSn><cntntsId>${kind}</cntntsId>
<productNm><![CDATA[Toy ${sn}]]></productNm><makr><![CDATA[${country}]]></makr><aditfield13><![CDATA[${desc}\r\n - 상세]]></aditfield13>
<shrtcomCn><![CDATA[${reason}\r\n - 작은 부품이 떨어짐]]></shrtcomCn><cnsmrGhvrTips><![CDATA[사용 중단]]></cnsmrGhvrTips>
<infoCreatInstt><![CDATA[${src}]]></infoCreatInstt><recallPublictBgnde><![CDATA[${day}]]></recallPublictBgnde></content>`;
const XML = `<return><code>00</code>${[
  item('A', '0501', '해달 인형 키링', '중국', '부품탈락에 의한 영유아 질식 위험으로 리콜', '20261118'),
  item('B', '0504', '영문판', '', 'English', '20261119'),
  item('C', '0501', '레몬향 디퓨저', '알수없음', '화학물질 과다검출되어 리콜', '20261119', 'Rappel Consommateur'),
  item('D', '0501', 'LED 유아용 운동화', '중국', '납과프탈레이트 과다검출되어 리콜', '20261117', 'CPSC'),
  item('E', '0501', '해달 인형 키링', '중국', '같은 설명', '20261116'),
].join('')}</return>`;

test('리콜: 0501 만, 사유 정리, 중국산·위험 우선, 같은 설명 하나만, 쓴 것 제외', () => {
  const rows = recall.normalize(XML);
  assert.deepEqual(rows.map((r) => r.sn), ['A', 'C', 'D', 'E']);
  assert.equal(rows[0].reason, '부품탈락에 의한 영유아 질식 위험');
  assert.equal(rows[1].reason, '화학물질 과다검출');
  assert.equal(rows[0].day, '2026-11-18');
  assert.deepEqual(recall.pickTop(rows).map((r) => r.sn), ['A', 'D', 'C']);
  assert.deepEqual(recall.pickTop(rows, { used: new Set(['A']) }).map((r) => r.sn), ['D', 'E', 'C']);
});

test('리콜 글: 링크 없음·출처 표기·500자 이내, 영상 대본은 사진 없이', () => {
  const top = recall.pickTop(recall.normalize(XML));
  const post = composeRecall(top, { since: '2026-11-13', until: '2026-11-19' });
  assert.equal(post.linked.length, 0);
  assert.match(post.body, /11\/13~11\/19 공개분/);
  assert.match(post.body, /출처: 소비자24/);
  assert.match(post.body, /유럽 Safety Gate/);
  assert.ok([...post.body].length <= THREADS_LIMIT);
  assert.equal(composeRecall(top.slice(0, 1), {}).skip, '이번 주 해외리콜 2건 미만');
  const r = { format: 'recall', keyword: '해외직구 리콜', post, data: { items: top.slice(0, post.count) } };
  const s = buildScript(r);
  assert.equal(s.linked, false);
  assert.ok(s.scenes.every((x) => !x.image));
  assert.match(s.scenes[1].say, /때문에 리콜됐다/);
  assert.equal(topicTag(r), '해외직구리콜');
});
