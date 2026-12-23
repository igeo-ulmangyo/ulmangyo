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
  assert.equal(topicTag(r), '해외직구');
});

import { goodsReason, goodsName, pickGoods, normalizeGoods } from '../src/providers/recall.mjs';
import { composeRecallKr } from '../src/formats.mjs';

test('국내 리콜: 사유·제품명 정리', () => {
  assert.equal(goodsReason('', 'ㅇ 총 납 기준치 1.4배 초과 - 부위: 연결 고리 - 측정값: 127 mg/kg'), '총 납 기준치 1.4배 초과');
  assert.equal(goodsReason('적합성평가 취소 처분 (적합성평가번호: PZr-AIRPRO01)', ''), '적합성평가 취소 처분');
  assert.equal(goodsReason('', 'ㅇ 기준치 ① 317.4배, ② 228.8배 초과'), '기준치 317.4배, 228.8배 초과');
  assert.equal(goodsName('중의류(아섬)(아동용 섬유제품)'), '아동용 중의류');
  assert.equal(goodsName('기타완구(완구)'), '기타완구');
  assert.equal(goodsName('전기요'), '전기요');
});

test('국내 리콜: 아이용은 최대 2개, 같은 제품명 하나만, 사진 URL 은 첫 장', () => {
  const xml = (sn, nm, inj, day) => `<content><recallSn>${sn}</recallSn><cntntsId>0101</cntntsId><productNm>${nm}</productNm><bsnmNm>업체</bsnmNm><shrtcomCn></shrtcomCn><injryCauseResult>${inj}</injryCauseResult><recallPublictBgnde>${day}</recallPublictBgnde><recallImgUrls><![CDATA[http://x/recallApiImage.do?atchmnflId=1,http://x/recallApiImage.do?atchmnflId=2]]></recallImgUrls></content>`;
  const rows = normalizeGoods([
    xml('a', '기타완구(완구)', '납 초과', '20261210'), xml('b', '어린이용 장신구', '납 초과', '20261210'),
    xml('c', '기타완구(완구)', '납 초과', '20261211'), xml('d', '아동용 가방', '프탈레이트 초과', '20261212'), xml('e', '전기요', '과열 화재 위험', '20261201'),
  ].join(''));
  assert.equal(rows[0].image, 'https://x/recallApiImage.do?atchmnflId=1');
  const top = pickGoods(rows, { n: 3 });
  assert.equal(top.length, 3);
  assert.ok(top.some((r) => r.desc === '전기요'));
  assert.equal(new Set(top.map((r) => r.desc)).size, 3);
  assert.equal(pickGoods(rows, { n: 3, used: new Set(['e']) }).some((r) => r.sn === 'e'), false);
});

test('국내 리콜 글: 출처·500자 이하, 2건 미만이면 건너뜀', () => {
  const it = (d) => ({ desc: d, company: '업체', reason: '납 기준치 초과' });
  const p = composeRecallKr([it('가'), it('나'), it('다')], { since: '2026-12-01', until: '2026-12-14' });
  assert.match(p.body, /국내 리콜 TOP3/);
  assert.match(p.body, /출처: 소비자24/);
  assert.ok(!p.linked?.length);
  assert.ok(composeRecallKr([it('가')]).skip);
});
