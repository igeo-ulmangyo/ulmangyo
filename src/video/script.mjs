// 글 결과(autoPost/buildPost 의 r) → 쇼츠 장면 목록 + 제목·설명.
// 글과 같은 API 값만 쓴다. 사용 경험·평가 문구 없음 (큐레이션·비교 입장).
import { readFileSync } from 'node:fs';
import { PLATFORM, ORDER, won, verdict, verdictParts, ga, kstStamp } from '../compose.mjs';
import { CHECKLIST, quizOptions, marketMoves, itemLabel, recallSource } from '../formats.mjs';

const NUM = ['①', '②', '③', '④'];

// 내레이션용 숫자 읽기: 7400 → '칠천사백'. '7,400원' 을 그대로 넘기면 음성이 쉼표에서 끊어 '칠, 사백 원' 으로 읽는다
const DIGIT = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
function readChunk(n) { // 1~9999
  return [[1000, '천'], [100, '백'], [10, '십'], [1, '']].map(([u, name]) => {
    const d = Math.floor(n / u) % 10;
    return d === 0 ? '' : (d === 1 && u > 1 ? '' : DIGIT[d]) + name;
  }).join('');
}
export function readNum(n) {
  n = Math.round(n);
  if (n === 0) return '영';
  const out = [];
  for (const [i, unit] of ['', '만', '억', '조'].entries()) {
    const c = Math.floor(n / 10000 ** i) % 10000;
    if (c) out.unshift((c === 1 && unit === '만' ? '' : readChunk(c)) + unit);
  }
  return out.join(' ');
}
const sayWon = (n) => `${readNum(n)} 원`;
const cut = (s, n) => ([...s].length > n ? [...s].slice(0, n - 1).join('') + '…' : s);
// 화면용 줄바꿈: 한 줄 최대 n 자, 단어 단위
function wrap(text, n = 12) {
  const out = [];
  let cur = '';
  for (const w of text.split(/\s+/)) {
    if (cur && [...(cur + ' ' + w)].length > n) { out.push(cur); cur = w; } else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) out.push(cur);
  return out;
}

// 내레이션(say)은 부산 사투리 — 성격 급하고 툭툭 내뱉는 말투 (표현은 사용자가 직접 고침, 2026-12-04). 목소리는 12/6 부터 아기 호랑이 호멍이.
// 화면 자막(lines/sub)은 짧은 표준어. 모든 영상은 "<주제>, 이거 얼만교!" 로 시작
const hook = (keyword) => `${keyword}, 이거 얼만교!`;
// 키워드별 '고민 한마디'(첫 2초)·'한 줄 결론'(고르는 요령) — config/hooks.json (12/6). 써 본 척 금지, 질문·요령만
const HOOKS = (() => { try { return JSON.parse(readFileSync(new URL('../../config/hooks.json', import.meta.url), 'utf8')); } catch { return {}; } })();
export const hookOf = (keyword) => HOOKS[keyword] || {};
// 검색 최저가 차이: 1.5배 넘으면 '2.2배', 아니면 금액. (같은 제품이라는 뜻 아님 — 자막에 '검색' 기준을 유지)
const NATIVE = { 2: '두', 3: '세', 4: '네', 5: '다섯', 6: '여섯', 7: '일곱', 8: '여덟', 9: '아홉' };
export function gapText(lo, hi) {
  if (!lo || !hi || hi <= lo) return null;
  const r = hi / lo;
  if (r >= 1.5) {
    const x = Math.floor(r * 10) / 10;
    const n = Math.floor(r);
    return { text: `${x}배 차이`, say: n >= 2 && NATIVE[n] ? `${NATIVE[n]} 배 넘게` : `${readNum(Math.floor(r))} 점 ${readNum(Math.floor(r * 10) % 10)} 배` };
  }
  return { text: `${won(hi - lo)} 차이`, say: sayWon(hi - lo) };
}
function verdictSay(picks) {
  const v = verdictParts(picks);
  if (v.fast) return `급하믄 ${PLATFORM[v.fast.platform].name} 가고! 아이믄 알리 가가 사그라!`;
  const c = PLATFORM[v.cheapest.platform].name;
  return `${c}${ga(c)} ${PLATFORM[v.priciest.platform].name}보다 훨 싸다!`;
}

// scene: { lines: string[], sub?: string[], image?: url, say: 내레이션, min?: 최소 초, mood?: 캐릭터 표정(render.mjs MOODS), big?: 첫 장면 훅용 큰 글자 }
// 해시태그 (# 없이): 계정 이름 + 형식 + 키워드. 인스타 권장(3~5개)에 맞춰 최대 5개.
// 쓰레드는 글당 주제 태그 1개만 → topicTag(r)
const FORMAT_TAGS = {
  compare: ['최저가', '가격비교'], single: ['최저가', '알리익스프레스'], betrayal: ['최저가', '실결제금액'],
  quiz: ['가격맞히기', '가성비'], poll: ['가격맞히기', '이거얼마같노'], basket: ['장바구니', '가성비템'], trending: ['유행템', '알리익스프레스'],
  market: ['장바구니물가', '물가', '부산'], recall: ['리콜', '해외직구', '안전'], recallkr: ['리콜', '국내리콜', '안전'], drop: ['최저가갱신', '알리익스프레스', '할인'],
};
const tagify = (s) => String(s || '').replace(/[^가-힣A-Za-z0-9]/g, '');
export function hashtags(r) {
  const kw = r.format === 'market' || r.format === 'drop' ? null : tagify(r.keyword);
  return [...new Set(['이거얼만교', ...(FORMAT_TAGS[r.format] || ['최저가']), kw, r.sale ? '세일' : null].filter(Boolean))].slice(0, 5);
}
// 12/11: 키워드 태그('LED네온사인')는 보는 사람이 거의 없어 조회 0 → 사람 많은 넓은 주제로 (팔로워 0 계정은 주제 태그가 거의 유일한 노출 통로)
const TOPICS = { market: '물가', recall: '해외직구', recallkr: '리콜', single: '알리익스프레스', trending: '알리익스프레스', drop: '알리익스프레스', quiz: '가성비', poll: '가성비', basket: '가성비템' };
export const topicTag = (r) => TOPICS[r.format] || '쇼핑';

export function buildScript(r, { now = new Date(), handle = 'igeo.ulmangyo' } = {}) {
  const { format, keyword, data, post } = r;
  const linked = post.linked?.length > 0;
  const stamp = `${kstStamp(now)} 기준 검색 상위 상품 최저가`;
  const outro = linked
    ? { lines: ['최저가 링크는', '프로필에서 👆'], mood: 'bye', say: '링크? 프로필에 있다. 퍼뜩 가봐라!' }
    : { lines: ['팔로우하고', '내일도 맞혀 보세요'], mood: 'bye', say: '팔로우해 놓고, 내일도 맞혀 봐래이! 또 보재이!' };
  let scenes;
  let title;

  if (format === 'compare' || format === 'single' || format === 'betrayal') {
    const { picks, stats = {} } = data;
    const ps = ORDER.filter((p) => picks[p]);
    // 첫 1~2초 훅 (12/6): 키워드 대신 가격(차이)을 화면 가득 + 가장 싼 상품 사진 + 놀란 호멍이. 말도 숫자부터
    const byPrice = [...ps].sort((a, b) => picks[a].price - picks[b].price);
    const lo = picks[byPrice[0]], hi = picks[byPrice.at(-1)];
    const gap = gapText(lo.price, hi.price);
    // 고민 한마디가 있으면 화면 첫 줄·말 맨 앞에 (12/6)
    const { pain, tip } = hookOf(keyword);
    const pre = pain ? `${pain} ` : '';
    // 12/14 (끝까지 보게): 결론은 끝에. 처음엔 묻고 → 상품만 보여 주고(가격 숨김) → 3초 카운트다운 → 공개(쾅).
    // 비교: '알리 vs 11번가, 어디가 더 쌀까?' → 공개 = 가격 차이. 단독: '이거 얼마?' + 검색 상위 중간 가격 힌트 → 공개 = 최저가.
    // 최저가의 배신: 최저가 공개 뒤 '진짜 이 가격일까?' → 중간 가격 → 결제 전 체크 (배신 자체가 결론이라)
    const names = byPrice.map((p) => PLATFORM[p].name);
    const versus = ps.length >= 2 && format === 'compare';
    const vsLine = ps.map((p) => PLATFORM[p].name).join(' vs ');
    const ask = versus
      ? { lines: [vsLine], sub: [...(pain ? wrap(pain, 12) : []), '어디가 더 쌀까?'], image: lo.image, big: true, mood: 'quiz', say: `${pre}${keyword}, ${ps.map((p) => PLATFORM[p].name).join(', ')}, 어디가 더 싸겠노?`, min: 1.8 }
      : { lines: ['이거 얼마?'], sub: [...(pain ? wrap(pain, 10) : [keyword])], image: lo.image, big: true, mood: 'quiz', say: `${pre}${keyword}, 이거 얼만교?`, min: 1.8 };
    title = `${keyword} ${format === 'betrayal' ? '최저가의 함정' : '어디가 제일 쌀까?'}`;
    const mid = stats[byPrice[0]]?.median;
    let scenes1;
    if (versus) {
      const teasers = ps.map((p) => ({ lines: [PLATFORM[p].name], sub: ['검색 최저가 ???원', picks[p].shipping || ''].filter(Boolean), image: picks[p].image, mood: 'think', say: `${PLATFORM[p].name} 꺼는 이거.` }));
      const count = { lines: ['어디가 더 쌀까?'], sub: ps.map((p, k) => `${NUM[k]} ${PLATFORM[p].name}`), mood: 'think', say: '어디가 쌀 것 같노? 3초 준다!', countdown: 3 };
      const reveal = gap
        ? { lines: [gap.text], sub: [`${names[0]} ${won(lo.price)}`, `vs ${names.at(-1)} ${won(hi.price)}`], image: lo.image, big: true, reveal: true, mood: 'wow', say: `정답은 ${names[0]}! ${gap.say} 차이 난다!` }
        : { lines: [`${names[0]} 승`], sub: byPrice.map((p) => `${PLATFORM[p].name} ${won(picks[p].price)}`), image: lo.image, big: true, reveal: true, mood: 'wow', say: `정답은 ${names[0]}! ${sayWon(lo.price)}.` };
      scenes1 = [ask, ...teasers, count, reveal, { lines: wrap(verdict(picks), 11), mood: 'cool', say: verdictSay(picks) }];
    } else {
      const hint = { lines: [mid ? '중간 가격' : '최저가는?'], sub: [...(mid ? [won(mid), `${names[0]} 검색 상위`] : [`${names[0]} 검색`])], image: lo.image, mood: 'think',
        say: mid ? `검색 상위 중간 가격은 ${sayWon(mid)}. 최저가는 얼마겠노? 3초 준다!` : '최저가 얼마 같노? 3초 준다!', countdown: 3 };
      const cheaper = mid && mid > lo.price ? Math.round((1 - lo.price / mid) * 100) : 0;
      const reveal = { lines: [won(lo.price)], sub: [`${names[0]} 검색 최저가`, ...(cheaper >= 10 ? [`중간 가격보다 ${cheaper}% 싸다`] : [])], image: lo.image, big: true, reveal: true,
        mood: format === 'betrayal' ? 'stop' : 'wow', say: format === 'betrayal' ? `${sayWon(lo.price)}! 근데 진짜 이 가격일까?` : `정답은 ${sayWon(lo.price)}!${cheaper >= 10 ? ` 중간 가격보다 ${readNum(cheaper)} 퍼센트 싸다!` : ''}` };
      const after = format === 'betrayal'
        ? [{ lines: ['결제 전 체크'], sub: CHECKLIST.slice(0, 3).map((c) => `✔ ${c}`), mood: 'strict', say: '최저가만 보고 사믄 클난다이. 옵션 가격, 배송비, 구성, 수량 단디 확인해래이.', min: 4 }]
        : [];
      scenes1 = [ask, hint, reveal, ...after];
    }
    // 한 줄 결론 (고르는 요령): 비교·단독 글 끝, 링크 안내 바로 앞. ⑥ 은 체크리스트가 그 역할이라 생략
    const tipScene = tip && format !== 'betrayal' ? [{ lines: wrap(tip, 11), mood: 'idea', say: `${tip}!` }] : [];
    scenes = [...scenes1, ...tipScene, outro];
  } else if (format === 'quiz' || format === 'poll') {
    // poll: 점심 투표 쇼츠 (12/10, 노출 늘리기) — Threads 투표와 같은 보기·정답, 정답은 영상 끝에
    const p = data.picks.aliexpress ? 'aliexpress' : ORDER.find((x) => data.picks[x]);
    const it = data.picks[p];
    const { opts, answer } = format === 'poll' && data.poll
      ? { opts: data.poll.options.map((o) => Number(String(o).replace(/[^\d]/g, ''))), answer: data.poll.answer }
      : quizOptions(it.price, keyword + kstStamp(now));
    title = format === 'poll' ? `이거 얼마 같노? ${keyword}` : `${keyword} 가격 맞히기`;
    scenes = [
      { lines: ['🤔 가격 맞히기'], sub: [hookOf(keyword).pain, ...wrap(`${PLATFORM[p].name} '${keyword}' 최저가는?`, 14)].filter(Boolean), image: it.image, mood: 'quiz', say: `${hookOf(keyword).pain ? hookOf(keyword).pain + ' ' : ''}${hook(keyword)} ${PLATFORM[p].name}에서 최저가가 얼만지 맞혀 봐래이.` },
      // 12/11: 보기를 줄줄이 읽으면 길고(11초) 음성이 밀리기 쉬워 → 보기는 화면만, 말은 짧게, 빈 시간은 배경음(bgm)
      { lines: opts.map((o, i) => `${NUM[i]} ${won(o)}`), say: '몇 번 같노? 3초 준다!', mood: 'think', countdown: 3 },
      { lines: [`정답은 ${NUM[answer]}`, won(it.price)], sub: [stamp], reveal: true, mood: 'yay', say: `정답은 ${answer + 1}번!`, min: 3 },
      outro,
    ];
  } else if (format === 'drop') {
    // ⑧ 최저가 갱신: 첫 장면 = 가장 많이 떨어진 % (big) + 그 상품 사진. 같은 상품의 지난 기록과만 비교
    const top = data.drops.slice(0, 3);
    const days = Math.max(...top.map((t) => t.days));
    title = `알리 최저가 갱신 TOP${top.length} (최근 ${days}일 중 최저)`;
    scenes = [
      { lines: [`▼${top[0].pct}%`], sub: ['알리 최저가 갱신', `${cut(top[0].kw, 12)} ${won(top[0].price)}`], image: top[0].image, big: true, reveal: true, mood: 'wow', say: `아따마, ${readNum(top[0].pct)} 퍼센트 떨어졌다! 알리 최저가 갱신, 이거 얼만교!` },
      ...top.map((t, i) => ({
        lines: [`${i + 1}. ${won(t.price)}`],
        sub: [cut(t.kw, 14), `평소 ${won(t.usual)} ▼${t.pct}%`],
        image: t.image,
        mood: 'wow',
        say: `${t.kw}, ${sayWon(t.price)}. 평소엔 ${sayWon(t.usual)} 하던 기다.`,
      })),
      { lines: ['매일 기록한 가격', `최근 ${days}일 중 최저`], sub: ['쿠폰·환율 따라 바뀜'], mood: 'cool', say: '매일 적어 둔 가격 중에 오늘이 제일 싸다. 쿠폰이랑 환율 따라 바뀌니까 퍼뜩 봐라.' },
      outro,
    ];
  } else if (format === 'trending') {
    const top = data.hot.slice(0, 3);
    const lead = r.sale ? `${r.sale} 기간` : '요즘';
    title = `${lead} 알리에서 많이 팔리는 ${keyword} TOP${top.length}`;
    scenes = [
      { lines: wrap(keyword), sub: [`${lead} 알리 인기 TOP${top.length}`], mood: 'love', say: `${hook(keyword)} ${lead} 알리 톱 ${top.length}!` },
      ...top.map((t, i) => ({
        lines: [`${i + 1}위 ${won(t.price)}`],
        sub: [cut(t.title, 16), t.sold ? `판매 ${t.sold.toLocaleString('ko-KR')}개` : ''].filter(Boolean),
        image: t.image,
        mood: 'wow',
        say: `${i + 1}위, ${sayWon(t.price)}.${t.sold ? ` 최근에 ${readNum(t.sold)} 개 팔릿다네.` : ''}`,
      })),
      outro,
    ];
  } else if (format === 'basket') {
    const ps = ORDER.filter((p) => data.baskets[p]?.cart.length);
    title = `5만 원으로 ${keyword}, 몇 개 담길까?`;
    scenes = [
      { lines: ['5만 원으로'], sub: [keyword, '몇 개 담길까?'], mood: 'box', say: `${hook(keyword)} 5만 원으로 몇 개나 사것노?` },
      ...ps.map((p) => {
        const b = data.baskets[p];
        return {
          lines: [`${PLATFORM[p].name} ${b.cart.length}개`],
          sub: [...b.cart.slice(0, 5).map((c) => `${c.keyword} ${won(c.price)}`), `합계 ${won(b.total)}`],
          image: b.cart[0]?.image,
          mood: 'happy',
          say: `${PLATFORM[p].name}에선 ${b.cart.length}개, 다 합해가 ${sayWon(b.total)}.`,
          min: 4,
        };
      }),
      outro,
    ];
  } else if (format === 'market') {
    const { region, rows } = data;
    const { up, down } = marketMoves(rows);
    const row = (r) => `${itemLabel(r)} ${won(r.price)} ${r.pct > 0 ? '▲' : '▼'}${Math.abs(r.pct)}%`;
    const say = (list, verb) => list.map((r) => `${r.name} ${sayWon(r.price)}, ${readNum(Math.abs(r.pct))} 퍼센트 ${verb}`).join('. ');
    title = `이번 주 ${region} 장바구니 물가, 뭐가 올랐노?`;
    scenes = [
      { lines: ['이번 주', '장바구니 물가'], sub: [`${region} 소매가격`, '1주 전과 비교'], mood: 'idea', say: `이번 주 ${region} 장바구니, 이거 얼만교! 뭐가 올랐노?` },
      ...(up.length ? [{ lines: ['📈 오른 것'], sub: up.map(row), mood: 'strict', say: `아따마, ${say(up, '올랐다')}!`, min: 4 }] : []),
      ...(down.length ? [{ lines: ['📉 내린 것'], sub: down.map(row), mood: 'happy', say: `${say(down, '내렸다')}. 이거 사라!`, min: 4 }] : []),
      { lines: ['출처', data.source === 'atprice' ? '공공데이터포털' : 'KAMIS'], sub: ['한국농수산식품유통공사'], mood: 'cool', say: '장 보기 전에 함 보고 가래이.' },
      outro,
    ];
  } else if (format === 'recallkr') {
    // 국내 공산품 리콜 (12/23, 토요일 점심): 해외직구 리콜과 같은 구성, 업체명·'국내' 표기
    const top = data.items;
    title = `국내 리콜 TOP${top.length}, 집에 있나 확인!`;
    scenes = [
      { lines: ['리콜 경보'], sub: ['최근 국내', `리콜 TOP${top.length}`], big: true, mood: 'stop', say: `잠깐만! 국내 리콜 톱 ${readNum(top.length)}, 집에 있는지 퍼뜩 봐라!` },
      ...top.map((t, i) => ({
        lines: wrap(`${i + 1}. ${cut(t.desc, 22)}`, 11),
        sub: [...wrap(cut(t.reason, 30), t.image ? 11 : 14), t.company || ''].filter(Boolean),
        mood: 'warn',
        ...(t.image ? { image: t.image } : {}),
        say: `${i + 1}번, ${t.desc}. ${t.reason} 때문에 리콜됐다.`,
        min: 4,
      })),
      { lines: ['집에 있으면'], sub: ['사용 멈추고', '업체·구매처에', '문의하세요'], mood: 'idea', say: '집에 있으믄 쓰지 말고 업체나 산 데 물어봐래이!' },
      { lines: ['출처', '소비자24'], sub: ['한국소비자원 리콜 정보', '(상품 사진 포함)'], mood: 'cool', say: '출처는 소비자24 리콜 정보다.' },
      { lines: ['팔로우하고', '매주 확인하세요'], mood: 'bye', say: '팔로우해 놓고 매주 확인해래이! 또 보재이!' },
    ];
  } else if (format === 'recall') {
    // ⑨ 해외직구 리콜 (12/11, 수요일 점심): 12/16부터 소비자24 가 API 로 주는 상품 사진을 넣음(출처·사진 표기, 사진 없으면 글자·호멍이만). 판매처 단정 없음
    const top = data.items;
    title = `해외직구 리콜 TOP${top.length}, 집에 있나 확인!`;
    scenes = [
      { lines: ['리콜 경보'], sub: ['최근 해외직구', `리콜 TOP${top.length}`], big: true, mood: 'stop', say: `잠깐만! 해외직구 리콜 톱 ${readNum(top.length)}, 집에 있는지 퍼뜩 봐라!` },
      ...top.map((t, i) => ({
        lines: wrap(`${i + 1}. ${cut(t.desc, 22)}`, 11),
        sub: [...wrap(cut(t.reason, 30), t.image ? 11 : 14), [t.country && !/알수없음|선택/.test(t.country) ? `${t.country}산` : '', recallSource(t.source)].filter(Boolean).join(' · ')],
        mood: 'warn',
        ...(t.image ? { image: t.image } : {}),
        say: `${i + 1}번, ${t.desc}. ${t.reason} 때문에 리콜됐다.`,
        min: 4,
      })),
      { lines: ['집에 있으면'], sub: ['사용 멈추고', '구매처에 문의', '직구 전 리콜 검색!'], mood: 'idea', say: '집에 있으믄 쓰지 말고 구매처에 물어봐래이. 직구하기 전에 리콜 이력 함 검색하고!' },
      { lines: ['출처', '소비자24'], sub: ['한국소비자원 해외리콜 정보', '(상품 사진 포함)'], mood: 'cool', say: '출처는 소비자24 해외리콜 정보다.' },
      { lines: ['팔로우하고', '매주 확인하세요'], mood: 'bye', say: '팔로우해 놓고 매주 확인해래이! 또 보재이!' },
    ];
  } else throw new Error(`영상 대본 없음: ${format}`);

  // 설명: 글 본문(대가성 문구가 첫 줄) + 링크 안내. 쇼츠 설명란 링크는 눌리지 않으니 프로필 링크로 안내
  // 퀴즈의 '정답은 답글에' 는 Threads 전용(답글로 정답) — 영상 플랫폼엔 답글이 없고 영상 끝에 정답이 나오니 바꾼다 (12/9 사용자: 인스타에 답글 없음)
  const body = post.body.replace(/\n?링크는 댓글에 👇/, '').replace(/정답은 답글에 👇/, '정답은 영상 끝에 👀')
    .replace(/찍어 보고, 정답은 저녁.*/, '찍어 보고, 정답은 영상 끝에 👀');
  const tags = hashtags(r).map((t) => `#${t}`).join(' ');
  const description = [body, linked ? '\n최저가 링크는 프로필 링크에서 확인하세요.' : null, `\n${tags}`].filter(Boolean).join('\n');
  // TikTok 은 팔로워 1,000명 전엔 프로필 링크가 안 눌림 → 마지막 장면·설명만 바꾼 판을 따로 (render 가 short-tiktok.mp4 로)
  const variants = linked ? {
    tiktok: {
      scene: { lines: ['최저가 링크는', '인스타·쓰레드에'], sub: [`@${handle}`], mood: 'bye', say: '링크는 인스타, 쓰레드 이거얼만교에 있다. 퍼뜩 가봐라!' },
      description: `${body}\n\n최저가 링크는 인스타그램·쓰레드 @${handle} 프로필에 있어요.\n\n${tags}`,
    },
  } : {};
  // 배경음: 가격 맞히기·점심 투표만 (12/11, 보기 화면의 빈 시간)
  return { scenes, title: cut(title, 90), description, linked, variants, bgm: true };
}
