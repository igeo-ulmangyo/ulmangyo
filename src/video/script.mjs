// 글 결과(autoPost/buildPost 의 r) → 쇼츠 장면 목록 + 제목·설명.
// 글과 같은 API 값만 쓴다. 사용 경험·평가 문구 없음 (큐레이션·비교 입장).
import { PLATFORM, ORDER, won, verdict, kstStamp } from '../compose.mjs';
import { CHECKLIST, quizOptions } from '../formats.mjs';

const NUM = ['①', '②', '③', '④'];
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

// scene: { lines: string[], sub?: string[], image?: url, say: 내레이션, min?: 최소 초 }
export function buildScript(r, { now = new Date() } = {}) {
  const { format, keyword, data, post } = r;
  const linked = post.linked?.length > 0;
  const stamp = `${kstStamp(now)} 기준 검색 상위 상품 최저가`;
  const outro = linked
    ? { lines: ['최저가 링크는', '프로필에서 👆'], say: '링크는 프로필에서 확인하세요.' }
    : { lines: ['팔로우하고', '내일도 맞혀 보세요'], say: '팔로우하고 내일 퀴즈도 맞혀 보세요.' };
  let scenes;
  let title;

  if (format === 'compare' || format === 'single' || format === 'betrayal') {
    const { picks, stats = {} } = data;
    const ps = ORDER.filter((p) => picks[p]);
    const head = format === 'betrayal'
      ? { lines: wrap(keyword), sub: ['최저가만 보고 사면', '안 되는 이유'], say: `${keyword}, 최저가만 보고 사면 안 되는 이유.` }
      : format === 'single'
        ? { lines: wrap(keyword), sub: [`${PLATFORM[ps[0]].name}에선 얼마?`], say: `${keyword}, ${PLATFORM[ps[0]].name}에선 얼마일까요?` }
        : { lines: wrap(keyword), sub: ['어디가 제일 쌀까?'], say: `${keyword}, 어디서 사는 게 제일 쌀까요?` };
    title = `${keyword} ${format === 'betrayal' ? '최저가의 함정' : '어디가 제일 쌀까?'}`;
    const items = ps.map((p) => {
      const it = picks[p];
      const mid = stats[p]?.median;
      const showMid = (format !== 'compare') && mid;
      return {
        lines: [`${PLATFORM[p].name} ${won(it.price)}`],
        sub: [showMid ? `중간 가격 ${won(mid)}` : it.shipping || ''].filter(Boolean),
        image: it.image,
        say: `${PLATFORM[p].name} 최저가는 ${won(it.price)}${showMid ? `, 검색 상위 중간 가격은 ${won(mid)}` : ''}.`,
      };
    });
    const end = format === 'compare' && ps.length >= 2
      ? [{ lines: wrap(verdict(picks), 11), say: verdict(picks) + '.' }]
      : format === 'betrayal'
        ? [{ lines: ['결제 전 체크'], sub: CHECKLIST.slice(0, 3).map((c) => `✔ ${c}`), say: '결제 전에 옵션 가격, 배송비, 구성 수량을 꼭 확인하세요.', min: 4 }]
        : [];
    scenes = [head, ...items, ...end, outro];
  } else if (format === 'quiz') {
    const p = data.picks.aliexpress ? 'aliexpress' : ORDER.find((x) => data.picks[x]);
    const it = data.picks[p];
    const { opts, answer } = quizOptions(it.price, keyword + kstStamp(now));
    title = `${keyword} 가격 맞히기`;
    scenes = [
      { lines: ['🤔 가격 맞히기'], sub: wrap(`${PLATFORM[p].name} '${keyword}' 최저가는?`, 14), image: it.image, say: `${PLATFORM[p].name}에서 ${keyword} 최저가는 얼마일까요?` },
      { lines: opts.map((o, i) => `${NUM[i]} ${won(o)}`), say: opts.map((o, i) => `${i + 1}번 ${won(o)}`).join(', ') + '.', min: 5 },
      { lines: [`정답은 ${NUM[answer]}`, won(it.price)], sub: [stamp], say: `정답은 ${answer + 1}번, ${won(it.price)}입니다.` },
      outro,
    ];
  } else if (format === 'trending') {
    const top = data.hot.slice(0, 3);
    const lead = r.sale ? `${r.sale} 기간` : '요즘';
    title = `${lead} 알리에서 많이 팔리는 ${keyword} TOP${top.length}`;
    scenes = [
      { lines: wrap(keyword), sub: [`${lead} 알리 인기 TOP${top.length}`], say: `${lead} 알리에서 많이 팔리는 ${keyword}, 톱 ${top.length}.` },
      ...top.map((t, i) => ({
        lines: [`${i + 1}위 ${won(t.price)}`],
        sub: [cut(t.title, 16), t.sold ? `판매 ${t.sold.toLocaleString('ko-KR')}개` : ''].filter(Boolean),
        image: t.image,
        say: `${i + 1}위는 ${won(t.price)}${t.sold ? `, 최근 ${t.sold.toLocaleString('ko-KR')}개 팔렸어요` : ''}.`,
      })),
      outro,
    ];
  } else if (format === 'basket') {
    const ps = ORDER.filter((p) => data.baskets[p]?.cart.length);
    title = `5만 원으로 ${keyword}, 몇 개 담길까?`;
    scenes = [
      { lines: ['5만 원으로'], sub: [keyword, '몇 개 담길까?'], say: `5만 원으로 ${keyword}, 몇 개나 담길까요?` },
      ...ps.map((p) => {
        const b = data.baskets[p];
        return {
          lines: [`${PLATFORM[p].name} ${b.cart.length}개`],
          sub: [...b.cart.slice(0, 5).map((c) => `${c.keyword} ${won(c.price)}`), `합계 ${won(b.total)}`],
          image: b.cart[0]?.image,
          say: `${PLATFORM[p].name}에선 ${b.cart.length}개, 합계 ${won(b.total)}.`,
          min: 4,
        };
      }),
      outro,
    ];
  } else throw new Error(`영상 대본 없음: ${format}`);

  // 설명: 글 본문(대가성 문구가 첫 줄) + 링크 안내. 쇼츠 설명란 링크는 눌리지 않으니 프로필 링크로 안내
  const description = [post.body.replace(/\n?링크는 댓글에 👇/, ''), linked ? '\n최저가 링크는 프로필 링크에서 확인하세요.' : null]
    .filter(Boolean).join('\n');
  return { scenes, title: cut(title, 90), description, linked };
}
