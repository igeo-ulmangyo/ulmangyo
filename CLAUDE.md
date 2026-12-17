# price-compare — 부업: 가격 비교 쓰레드 계정 자동 운영

## 목표·결정 사항 (2026-12-04 확정)
- 목표: 용돈벌이, **직접 할 일 0** (초기 세팅만 사람이 함)
- 컨셉: "같은 물건, 어디가 제일 쌀까" — 알리·쿠팡 가격 비교 쓰레드 계정 (부계정)
- 타깃: 20~40대 가성비 소비자, IT·생활용품 관심층
- 카테고리 우선순위: 스마트폰 액세서리 = PC 주변기기·데스크테리어 > 공산품 = 자취·생활 꿀템 > 차량용품 = SNS 유행템(알리 인기상품 API 로 발굴)
- 수익: 제휴 링크(쿠팡 파트너스, 알리 어필리에이트)
- **네이버 제외 (2026-12-04)**: 네이버 검색 API 의 쇼핑 검색(shop.json)이 2026-07-31 종료(모든 키 SE05), 데이터랩도 신규 등록 불가(API HUB 이관 중). 가격 비교·트렌드 모두 네이버 없이 간다. `providers/naver.mjs`·`config/naver-links.json` 은 대체 API 가 생길 때를 위해 남겨 두되 CLI 에선 안 씀. 네이버 키는 `.env` 에 있음(블로그 검색 등은 동작)
- 쇼츠(이미지+자막+AI 음성): 매일 글을 영상으로 만들어 **YouTube Shorts·Instagram 릴스·TikTok** 에 올림 (2026-12-04 결정). **네이버 클립은 공식 업로드 API 가 없어 제외** (앱 자동화는 공식 API 규칙 위반)
- 쇼츠 설명란 링크는 안 눌림 → 프로필에 **링크 페이지**(`docs/index.html`, GitHub Pages)를 건다
- 대형 세일 기간(`config/sales.json`: 알리 11.11, 블프 ±3일, 연말)엔 그날 글이 세일 특집(알리 인기 TOP3)으로 바뀜

## 편성 (하루 1개)
| 요일 | 형식 | 카테고리 |
|---|---|---|
| 월 | ① 가격 비교 | 스마트폰 액세서리 |
| 화 | ⑥ 최저가의 배신 (실결제 금액 + 결제 전 체크리스트) | 생활 꿀템 |
| 수 | ② 가격 맞히기 퀴즈 (링크 없음, 참여 유도) | 공산품 |
| 목 | ⑧ 최저가 갱신 (12/7) — 매일 기록한 알리 가격 중 오늘이 최저인 상품 TOP3. 2개 미만이면 ① 가격 비교 | 전체 / PC 주변기기·데스크테리어 |
| 금 | ④ 5만 원 장바구니 (플랫폼별 구성표) | 데스크테리어/자취방/차량 순환 |
| 토 | ⑤ 비슷한 제품 찾기 ("원본/짝퉁" 단정 금지) | 유행템 (알리 hotproduct API) |
| 일 | ⑦ 장바구니 물가 (링크 없음, aT 부산 소매가격(KAMIS, 키 없으면 공공데이터포털) 1주 전 대비 오른/내린 TOP3, 출처 표기) — 키 없으면 휴식, 세일 특집 영향 안 받음 (2026-12-05) | 채소·과일·축산·수산 |
- **점심 투표 (12/6 추가, 노출 늘리기)**: 매일 11:10 예약(12/11 당김, Actions 가 50~90분 늦어 실제 12시~12시 반) Threads 2번째 글 — '이거 얼마 같노?' 가격 맞히기를 Threads 투표(`poll_attachment`)로, 링크 없음. **12/10부터 같은 문제를 쇼츠로 유튜브·인스타·페북에도**(노출 늘리기, 형식 `poll`, 정답은 영상 끝, 틱톡은 나만 보기·토큰 엇갈림 때문에 제외) — Actions 가 렌더. 정답은 저녁 게시 직후 그 글에 댓글. **수요일 점심은 투표 대신 ⑨ 해외직구 리콜 TOP3**(12/11, 아래 리콜 정보). `.github/workflows/lunch.yml`, `node src/cli.mjs lunch [--publish]`, 기록은 `posted.jsonl` 에 `slot:'lunch'`(저녁 중복 방지와 분리)
- **⑨ 해외직구 리콜 (12/11)**: 수요일 점심 Threads 글(링크·투표 없음) + 쇼츠(유튜브·인스타·페북, 12/16부터 소비자24 API 상품 사진(`recallImgUrls`, 4할쯤은 오류 페이지라 사진 아니면 빼고 글자·호멍이만)을 넣고 하단에 '출처·사진: 소비자24' 표기 — 사용자 결정, 전엔 해외 기관 사진이라 안 씀). `src/providers/recall.mjs` `foreign()` 은 **가장 최근 공개일부터 7일치**(소비자원 게시가 2~3주 늦어 '오늘부터 1주'면 빔, 45일 넘게 새 글 없으면 쉼), `pickTop` 중국산 > 아이·화재·유해물질 위험 > 최신, 같은 설명 하나만, 지난 리콜 글에 쓴 sn 제외. 글 `composeRecall`(formats), 출처 '소비자24 해외리콜 정보 (한국소비자원)'·원출처 기관명, 판매처 단정 금지("알리 제품" X). Actions(해외 IP) 동작은 첫 수요일(12/16)에 확인. API: 소비자24 Open API `https://www.consumer.go.kr/openapi/recall/contents/index.do?serviceKey=&pageNo=&cntPerPage=(≤100)&cntntsId=` (XML). 서비스마다 키가 다름 — `.env` `CONSUMER24_FOREIGN_KEY`(해외리콜, cntntsId 0501 — 응답에 0502~0504 도 섞이고 첫 쪽이 통째로 다른 종류일 때도 있어(12/16 첫 리콜 글이 '2건 미만'으로 건너뜀) 0501 만 거르며 빈 쪽도 계속 넘김)·`CONSUMER24_GOODS_KEY`(공산품 0101). 해외리콜은 한국소비자원이 한글 요약(`aditfield13` 제품 설명, `shrtcomCn` 사유, `cnsmrGhvrTips` 조치, `makr` 제조국, `infoCreatInstt` 원출처 CPSC·Safety Gate 등) — 한 주 60여 건 중 절반이 중국산, 판매처(`mainSleoffic`)는 대부분 N/A. 시크릿 두 개 모두 등록(12/11, 공산품은 아직 안 씀)
- ③ 동시 주문 배송 경쟁은 실제 구매가 필요해 자동화 대상 아님

## 절대 규칙
- **가짜 사용 경험 금지** ("써봤는데", AI 인증샷 등) — 공정위 추천·보증 심사지침. 큐레이션·비교 입장으로만 쓴다
- **대가성 문구는 본문 첫 줄**, 실제 링크가 걸린 프로그램만 나열 (`compose.mjs` 의 `disclosure`)
- **가격·리뷰 수는 API 값만**, 글에 "○/○ ○시 기준" 자동 표기. 같은 제품이라 단정하지 않고 "검색 상위 상품 최저가"
- **공식 API만** 사용. 쿠팡 등 사이트 크롤링 금지 (약관 위반)
- 샘플(`--mock`) 데이터는 게시 불가 — CLI 가 막는다
- 링크 글은 하루 1개 이하, 링크 없는 글을 섞어 스팸 분류 회피

## 구조
- `src/providers/elevenst.mjs` — 11번가 OpenAPI 상품검색(EUC-KR XML, 가격만·링크 없음). 키 `ELEVENST_API_KEY`(셀러오피스 > OPEN API 관리, **180일마다 갱신 — 2026-12-05 발급 → 2027-06 초 만료**). 셀링툴 업체 필수라 '링크프라이스' 선택. 약관 6조④(데이터 복제·저장 금지) 소지 있으나 사용자 결정으로 사용, 막히면 뺀다
- `src/providers/atprice.mjs` — 공공데이터포털 aT 일별 도·소매 가격(data.go.kr/data/15156057, 자동승인, 키 `DATA_GO_KR_KEY` 12/6 발급·실호출 검증). 품목코드 필수라 48품목 각 1회, 부산(sgg 2100) 소매(se 01), 시장별 값은 두 날 모두 조사된 시장끼리 평균. ⑦ 은 KAMIS 키 없을 때 이걸 씀
- `src/providers/kamis.mjs` — KAMIS 일별 부류별 소매가격(`dailyPriceByCategoryList`, 부산 2100, 적으면 전국). 키 `KAMIS_CERT_KEY`·`KAMIS_CERT_ID`(12/7 발급, `.env`·시크릿 등록, 실키 검증). **`p_regday` 필수**(없으면 error_code 200), 주말 001. 축산은 매일 차지만 채소·과일·수산은 며칠 늦게 채워져 부류 3개 이상 값 있는 가장 최근 날(최대 10일 전)을 씀 → 일요일 글은 보통 수·목 조사분. 채소·과일·수산은 1주 전 값(dpr3)이 비어 와서(12/13 글이 고기만 나옴) `fillWeek` 가 7~10일 전 날짜를 직접 조회해 채움. 품종명 끝 '(1kg)' 는 떼어 냄. 서버가 같은 요청에도 가끔 HTTP 500·연결 끊김(12/17 확인) → 5xx 는 최대 4번 다시, 부류는 차례로, 안 되는 부류만 빼고(전부 실패면 공공데이터포털). 해외 IP(Actions) 동작은 12/13(일) 첫 실행에서 확인 — 실패하면 공공데이터포털로 자동 대체
- `src/providers/{coupang,aliexpress}.mjs` — 검색 + `normalize()` 로 공통 형식 `{platform,title,price,url,affiliateUrl,seller,shipping}`. 알리는 `hot()`(인기상품)도. naver 는 미사용
- `src/pick.mjs` — 키워드 관련도(동의어 포함) 필터 → 중앙값 25% 미만(부품 미끼) 제거 → **판매·리뷰 10 이상(알리 `sold`, 11번가 `reviews`, 값 없으면 통과)** 중 최저가, 없으면 전체 최저가 (12/6, 참고 영상: 리뷰 많고 꾸준히 팔리는 상품에 연결). `summarize()` 는 중간 가격·개수도
- `src/prices.mjs` — ⑧ 최저가 갱신용 가격 기록(12/7): 매일 저녁 게시 전 `node src/cli.mjs prices` 가 키워드마다 알리 검색 1번 → 관련·많이 팔린 상품 10개의 가격을 `data/prices.json`(30일 보관, 하루 ~90KB)에. **알리 검색 가격(가장 싼 옵션)만** — productdetail.get 은 같은 상품도 다른 옵션 가격이라 섞지 않음. 11번가는 약관(저장 금지) 때문에 기록 안 함. `drops()`: 같은 상품 번호의 지난 기록 7일 이상, 오늘이 지난 최저보다 싸고 평소(중간값)보다 15~70% 싼 것, 키워드당 1개. 12/7 첫 기록 → 12/14 이후 목요일부터 실제로 나감
- `src/compose.mjs` — ① 비교 + 공통 도우미(`disclosure`, `checkLimit` 500자, `kstStamp`)
- `src/formats.mjs` — 단독(①을 1곳만 있을 때), ② 퀴즈, ④ 장바구니, ⑤ 유행템, ⑥ 최저가의 배신. 모두 `{body, replies[], linked}`. 긴 링크 댓글은 여러 개로 나눔
- `src/auto.mjs` — 요일 편성 `PLAN`, 키워드 고르기(21일 안 쓴 것·가장 오래된 것), 플랫폼 부족 시 대체(①→단독, ⑤→①), 같은 날 중복 게시 방지
- `src/threads.mjs` — 텍스트 게시(컨테이너 → publish, 댓글은 reply_to_id 로 줄줄이), 토큰 교환·연장·확인
- `src/cli.mjs` — `auto [--date]`, `preview|post "<키워드>" --format …`, `token check|exchange|refresh`. 게시 기록 `data/posted.jsonl`(git 에 저장 — Actions 가 이어서 씀)
- `config/seasons.json` 시즌 키워드(12/6): 크리스마스 12/1~25·새해 준비 12/26~1/20 — 기간 안엔 카테고리마다 시즌 키워드 먼저(`seasonOn`·`withSeason`), 금요일 장바구니도 시즌 테마, 링크 페이지 맨 앞 '○○ 특집' 탭, 검색용 페이지는 모든 시즌 유지. 알리·11번가 실검색으로 관련 상품 나오는 것만 넣음. 저녁 글은 점심 투표가 쓴 키워드를 다시 쓸 수 있음(같은 날만 피함). 시즌 키워드 쿠팡 링크는 아직 없음(파트너스 사이트에서 만들어야)
- `config/keywords.json` 카테고리별 키워드, `config/baskets.json` 금요일 테마(주마다 순환)
- `src/video/{script,render,tts}.mjs` — 글 결과 → 장면(문구·상품 이미지·내레이션) → ffmpeg 1080x1920 mp4. 제휴 글은 화면 상단에 '광고 · 제휴 링크로 수수료' 상시 표시, 하단에 가격 기준 시각. 음성은 Gemini TTS(부산 사투리 아기 호랑이 호멍이 말투 — 밝고 앳되게·빠르고 툭툭·말끝 안 끌기, 목소리 **Laomedeia** 12/6 사용자 선택, 전엔 Gacrux 자갈치 아지매) → 실패 시 영상 전체를 Cloud TTS(Chirp3 HD) 로, 키 둘 다 없으면 무음. 내레이션의 가격은 한글로 풀어 읽힘(`readNum`, '7,400원'을 쉼표에서 끊어 읽는 문제). 캐릭터 **호멍이**(지인 그림, 사용자가 써도 된다고 함 2026-12-04) 원본은 `assets/homeong/`(git 제외), `MASCOT_DIR` 지정 시 장면별 표정(`mood`)으로 나옴. 공개 저장소라 원본 대신 암호화 묶음 `assets/homeong.tar.enc` 만 커밋 → Actions 가 시크릿 `MASCOT_KEY` 로 풀어 씀. 그림 바꾸면 `bash scripts/pack-mascot.sh` 후 커밋 (비밀번호는 .env 의 MASCOT_KEY)
- `config/hooks.json`(12/6, 유튜브 쇼핑 쇼츠 강의 영상에서 배운 것): 키워드마다 첫 2초 **고민 한마디**(pain — 화면 가격 아래·말 맨 앞)와 끝 **한 줄 결론**(tip — 고르는 요령, 링크 안내 앞). 써 본 척 금지(질문·요령만). 키워드 추가 시 같이 넣을 것. 참고 영상의 '친구에게 써 본 것처럼' 대본·AI 사용 장면은 규칙 위반이라 안 씀
- **퀴즈·점심 투표 영상 (12/11)**: 보기를 읽지 않음(말은 '몇 번 같노? 3초 준다!' → 말 끝나면 화면 위에 3·2·1 카운트다운(scene.countdown, 숫자마다 째깍 소리 `bgm.ticks`) → 정답, 정답은 '정답은 N번!'만) — 길고(11초) TTS 한 번에 읽기 자르기가 보기 중간에서 잘려 정답 화면에 보기 음성이 나간 일(12/11 점심). 빈 시간엔 `src/video/bgm.mjs` 코드로 합성한 마림바풍 배경음(저작권 없음, 목소리보다 ~14dB 작게, `BGM_VOLUME` 기본 0.22)을 영상 전체에 — 12/14부터 **모든 쇼츠**에(비교·단독 카운트다운이 무음이었음), 마지막에 음량을 -14 LUFS 로 맞춤(`loudGain`, 리미터 -1.5dB, 12/14 저녁 영상이 -18.5 로 작았음). `tts.splitFits` 가 자른 조각 길이를 글자 수와 비교해 어긋나면 3문장씩 묶어 다시(그래도 안 되면 그 묶음만 문장별로). Gemini 무료 하루 10회를 점심·저녁이 나눠 써서 영상당 4회(`GEMINI_BUDGET`) 안에 못 끝내면 영상 전체를 Cloud TTS 로 (12/14 저녁 문장별 읽기로 한도 소진)
- 영상 12/6 개편: 첫 장면 = 가격 차이('2.1배 차이', 빨간 큰 글자 `big`)·가장 싼 상품 사진·놀란 호멍이, 말도 숫자부터('아따마, 두 배 넘게 차이 난다! ○○, 이거 얼만교!'). 배경은 남색 → 밝은 주황(#ffedd5, 사용자: 칙칙하다). 12/9 연출(`render.mjs`): 상품 사진 Ken Burns(1.0↔1.18배·좌우 120px, 장면마다 방향 바꿈, 최대일 때 원래 칸), 큰 숫자 pop(40%→112%→100%), 다른 글줄은 0.12초 간격으로 아래에서 올라오며 페이드. 장면 전환(xfade)은 재인코딩·싱크 문제로 안 함. **12/11 조회 부진 대응**: ①⑥단독 영상 맨 앞에 질문 장면 '이거 얼마?'(고민 한마디·사진·quiz 표정, 말 '○○, 이거 얼만교?') → 다음 장면에서 가격 차이 공개. Threads 주제 태그는 키워드 대신 넓은 주제(TOPICS: 쇼핑·가성비·알리익스프레스·물가·해외직구 — 팔로워 0 계정은 태그가 유일한 노출 통로)
- **12/14 끝까지 보게 (영상 구성)**: ① 비교는 '쿠팡 vs 알리 / 어디가 더 쌀까?' → 플랫폼별 상품(가격 ???원) → 3·2·1 카운트다운 → 공개(가격 차이 big, `reveal`) → 결론·요령. 단독·⑥ 은 '이거 얼마?' → 중간 가격 힌트+카운트다운 → 최저가 공개(⑥ 은 '진짜 이 가격일까?' → 결제 전 체크). 공개 전엔 가격 글자 없음. 모든 영상 맨 위 진행 막대(`progressBar`, 장면별 렌더라 시작 시각·전체 길이로 이어 그림). 효과음 `bgm.effects`(코드 합성): 카운트다운 째깍, `reveal` 장면 쾅, 그 밖에 '…원' 뜨면 띵, 호멍이 그림 바뀌면 뿅(`sceneEffects`, `sfx:false` 로 끔). 호멍이는 장면 시작에 폴짝(0.45초). xfade 는 계속 안 씀
- **호멍이 표정 여러 장 (12/14)**: `render.mjs` `MOODS` 는 표정마다 후보 배열(원본 43장 중 31장, 직접 보고 고름 — 꽃다발·요리사·졸림 등 내용 안 맞는 12장 제외), `moodPicker` 가 출력 폴더 이름(날짜·형식)을 시드로 영상마다 다르게, 같은 영상에서 같은 표정이 또 나오면 다음 후보. 리콜 품목 장면은 `warn`(걱정). 묶음(`homeong.tar.enc`)엔 43장 다 있음
- **유튜브 시청 유지율 (12/14)**: `youtube.retention`(YouTube Analytics API, `yt-analytics.readonly`) — 평균 시청 비율·시간·유지 곡선(10% 간격) → `data/stats.json` 의 `youtube.retention`, 아침 현황에 영상별 '평균 시청 N%·가장 많이 나감 a~b% 지점'과 구성 전·후 평균(`stats.VIDEO_CHANGES` — 구성 바꾸면 날짜 추가). ⏳ 사용자: Cloud 프로젝트에서 'YouTube Analytics API' 사용 설정 → `node src/cli.mjs auth youtube` → 시크릿 YT_REFRESH_TOKEN 갱신 (그전엔 아침 현황에 '권한 없음'). 집계는 1~2일 늦음
- `src/upload/facebook.mjs` — 페이스북 페이지 '이거 얼만교' 릴스(12/6). 페이지 토큰에 `pages_manage_posts` 필요 → `FB_PAGE_ID`(저장소 변수) 있을 때만 켬. ✅ 12/6 앱에 이용 사례 '페이지의 모든 부분 관리' 추가(pages_manage_posts) → 탐색기 토큰 재발급(+instagram_manage_insights) → `token ig-page` → 시크릿 IG_ACCESS_TOKEN·변수 FB_PAGE_ID(1588027861051065). 인스타 조회·도달 수집도 동작
- `src/upload/{youtube,instagram,tiktok}.mjs` — 플랫폼별 업로드, 하나 실패해도 나머지 진행. YouTube 는 유료 PPL 표시, TikTok 은 공개일 때 브랜디드 콘텐츠 표시
- `src/links.mjs` — 링크 페이지(밝은 주황 테마, 호멍이 그림 `docs/img/*.webp` = 원본 240px 축소본 6장, 사용자 요청으로 공개 12/6): SNS 버튼, 카테고리 탭, G마켓·옥션 자유 검색창, 최근 14개 제휴 글(퀴즈 제외, rel=sponsored), 이번 주 장바구니 물가, 카테고리별 바로가기(키워드마다 쿠팡 `config/coupang-links.json`(파트너스 사이트 수동 생성)·알리 `config/ali-links.json`(`scripts/ali-links.mjs`)·G마켓·옥션 `config/linkprice.json`(링크프라이스 딥링크) 검색 결과 버튼). 키워드 추가 시 쿠팡 링크는 파트너스 사이트에서, 알리는 스크립트로
- `src/stats.mjs` — 반응 기록(12/6): 게시 전 매일 최근 30일 글의 Threads 인사이트(조회·좋아요·댓글(내 링크 댓글 제외)·리포스트·인용·공유)·인스타 좋아요/댓글 → `data/stats.json`, 형식별 평균·TOP3 를 Actions 요약에. 인스타 조회·도달·저장은 `instagram_manage_insights` 권한 생기면 자동 수집, YouTube·TikTok 은 비공개라 안 모음. **1~2주 쌓이면 잘 되는 형식을 늘리고 영상 첫 1~2초 훅·댓글 유도 마무리 손보기** (사용자와 합의한 다음 단계)
- `src/health.mjs` — 현황 한 번에 보기(12/6): `node src/cli.mjs check` → 연결 상태(키·토큰마다 무료 읽기 호출, Gemini 는 모델 목록만, TikTok 은 refresh token 이 바뀔 수 있어 호출 안 함)·최근 게시의 플랫폼별 결과·Actions 최근 실행·시크릿/변수·팔로워·최근 7일 글별 조회수(Threads·인스타·페북 릴스)·수익(알리 `order.list` 동작 확인, 쿠팡 `reports/clicks|commission` 은 문서 기준·키 나오면 검증, 링크프라이스는 API 없음)·만료일(`DEADLINES`). **공개 저장소라 Actions 엔 안 올림 (사용자 12/6)** — 매일 9시 Windows 작업 스케줄러 `ulmangyo-status` 가 `scripts/morning-status.ps1` 실행 → `reports/status-날짜.txt`(git 제외) 저장, 꺼져 있었으면 켜진 뒤 실행. 알림은 PC 말고 **폰(Claude 알림)** 으로만 — Claude 세션 예약(세션 닫으면 사라짐, 30일 만료)이 9시 반쯤 파일을 읽어 보냄. **PC 재시작 (12/12)**: 이 PC 는 업데이트 정책으로 로그인 중 자동 재시작 금지(AU NoAutoRebootWithLoggedOnUsers+AUOptions 4, 새벽 3시 설치)·재시작 알림 켬·Windows 업데이트 드라이버 제외(인텔 그래픽 드라이버 반복 설치) — 12/10·12/12 20:29 업데이트 자동 재시작이 저녁 게시 직후였음. 아침 현황 '## PC' 에 재시작 대기(`pcRestart`) 표시 → 사용자가 저녁 게시 피해 직접 재시작. 유튜브 조회수는 12/10 youtube.readonly 추가(재인증·시크릿 갱신) → `youtube.videoStats` 로 아침 현황·stats.json 에, 틱톡은 나만 보기라 없음
- **방문 통계 (12/7)**: Cloudflare Web Analytics(부계정 지메일 가입, 쿠키 없음) — 비콘 `BEACON`(`links.mjs`)을 링크 페이지·키워드·물가·블로그 모든 생성 페이지 끝에. 개인정보처리방침에 반영. 아침 현황 '링크 페이지·블로그 방문'은 `.env` 의 `CF_ACCOUNT_ID`·`CF_SITE_TAG`·`CF_API_TOKEN`(Account Analytics 읽기) 필요 — 로컬 전용(시크릿 X)
- `src/blog.mjs` — 블로그(12/6): 저녁 글마다 `docs/blog/<날짜>-<키워드>.html`(대가성 문구·고민 한마디·쇼핑몰별 최저가(판매·리뷰 수)·결론·고르는 요령·결제 전 체크·키워드 페이지 링크), 주(월~일) 2편 이상이면 `blog/week-<월요일>.html` 정리글, 목록 `blog/index.html`. `writeSeo` 가 같이 만들고 사이트맵에 넣음, 링크 페이지 SNS 줄에 '📝 블로그'. 네이버 블로그(2020)·티스토리(2024)는 글쓰기 API 가 없어 안 씀 — 유입 생기면 구글 블로거(API 있음) 추가 검토
- `src/seo.mjs` — 검색 유입용(12/6): 키워드마다 `docs/k/<키워드>.html`(쇼핑몰 검색 버튼·비교 기록·구매 전 체크·같은 카테고리 링크, 퀴즈·투표 기록 제외), `docs/market.html`(장바구니 물가 전체표), `docs/sitemap.xml`. `writePage` 가 같이 만든다. 구글 서치 콘솔은 URL 접두어 `…/ulmangyo/`(확인 파일 `docs/google537c2e498ab1fcc2.html`), 네이버 서치어드바이저는 호스트 단위만 받아서 루트 저장소 **`igeo-ulmangyo/igeo-ulmangyo.github.io`**(12/6 생성, 사용자 승인: 네이버 확인 파일 + `/ulmangyo/` 로 넘기는 index.html, 로컬 `C:\sidejob\igeo-ulmangyo.github.io`)에 확인 파일. 사이트맵 `…/ulmangyo/sitemap.xml` 두 곳에 제출
- **저녁 글은 PC 에서 (12/7, 11번가가 해외 IP 차단이라)**: Windows 작업 `ulmangyo-evening` **20:15**(12/11, 사용자: 게시가 20~21시에 끝나게 — 작업 3~4분) → `scripts/evening-post.ps1`(git pull → stats → `auto --publish` → 바뀐 TikTok 토큰은 시크릿에도 → data·docs 커밋·push, 로그 `reports/evening-날짜.log`, 20시대에만 실행). PC 꺼진 날은 Actions 가 대체
- `.github/workflows/daily.yml` 대체 실행 20:30 KST 예약(12/11~, 실제 21시 전후, 이미 올렸으면 건너뜀) (ffmpeg·한글 폰트 설치 후), 저장소 변수 `AUTO_PUBLISH=true` 일 때만 실제 게시. 바뀐 TikTok refresh token 은 시크릿에 다시 저장. `token-refresh.yml` 매주 Threads·Instagram 토큰 연장(시크릿 `GH_PAT` 필요)
- 의존성 없음 (Node 20+). 테스트: `npm test`

## 진행 상황
- [x] 1단계: 비교·미리보기·Threads 게시 코드
- [x] 네이버 실키 호출 → 쇼핑 API 종료 확인, 제외
- [x] 요일별 편성 자동 선택, 형식 ②④⑤⑥ + 단독 대체 (샘플 데이터로 검증, 테스트 21개)
- [x] 예약 실행(GitHub Actions)·토큰 자동 연장 워크플로 작성 — **GitHub 저장소 생성·시크릿 등록 전이라 미실행**
- [~] 실제 키로 첫 호출 검증 — ✅ 알리 product.query·link.generate 서명 검증 (2026-12-04). 검색 응답 링크가 1000자 넘어 link.generate 로 짧은 링크로 바꿈, 한국어 검색은 엉뚱한 상품이 섞여 `config/ali-queries.json` 영어 검색어 사용, 관련도는 제목 앞부분만 봄. ✅ hotproduct(Advanced API) 12/7 승인·실호출 확인 — `sort=LAST_VOLUME_DESC` 가 실제론 판매량순이 아니라 `auto.mjs` 에서 `sold` 로 다시 정렬. 쿠팡 CEA 서명은 키 나오면 검증
- [~] 비교 대상 확장 (2026-12-05 조사): ⑦ KAMIS 코드 완료(샘플로 검증, 테스트 29개) → ⏳ 사용자가 kamis.or.kr 사용신청·키 발급. 링크프라이스 가입(아이디 ulmangyo)·매체 5개 등록·11번가 승인 요청·딥링크 API 문의(12/5) → 12/8 답변: 개인도 인증키 없이 사용 가능, 호출 한도 없음(과도하면 A코드 차단) — 이미 같은 click.php 형식으로 직접 만들고 있어 바꿀 것 없음. 11번가 상품 주소도 같은 형식으로 딥링크 — `elevenst.linkApproved()` 가 매 실행 1번 click.php 를 따라가 error.php([REQ]=승인 대기)면 링크 없이, 승인되면 글·댓글에 11번가 링크가 자동으로 붙음(아침 현황에 상태 표시). ✅ 12/10 11번가 승인 → 글·댓글 링크 동작 확인, 링크 페이지에 11번가 검색 버튼 추가. 생활용품만 의미. ✅ 12/6 G마켓·옥션 자동 승인(0.6%, 앱 구매도 인정) → 링크 페이지 버튼. 11번가는 가전·디지털 전체 커미션 미인정·앱 구매 미인정이라 승인돼도 생활용품만 의미. 롯데온(1.4%, 앱 미인정)은 안 함 — 상품 검색 API 는 없음. 핀터레스트는 12/10 사용자 결정으로 제외(한국 사용자 적음). 테무는 12/11 보류(사용자 동의): 공식 제휴는 **신규 사용자 추천형**(기존 사용자 구매는 수익 없음)이고 가격 조회 API 없음(공식 FAQ temu.com/kr/affiliate_question.html) → 가격 비교 불가. 링크 페이지 방문이 의미 있게 나오면 '첫 가입 혜택' 버튼만 재검토. X(트위터)는 12/10 검토 — API 무료 등급 폐지(2026-02, 쓴 만큼 선불: 글 $0.015·링크 글 $0.20)라 사용자 결정으로 안 함. 토스쇼핑(12/10 확인, 사용자 결정으로 안 함): 링크프라이스 tossshop 승인돼 있으나 3.18%(특가 1.90%)·토스 앱 구매만·1일, 딥링크 무시(특가 페이지로만), 가격 조회 API 없음(쉐어링크 Open API 상품 조회 12/2 중단, 직접 쉐어링크는 가격 비교 사이트 금지·고정 IP 필요). ✅ 11번가 OpenAPI 실키 검증(12/5, 알리 vs 11번가 비교 동작, 시크릿 등록). ⚠️ Actions(해외 IP)에선 HTTP 520 (12/5 20시 실행) — 로컬은 정상 → 해외 IP 차단 추정, 자동 실행에선 11번가 빠짐. G마켓·옥션은 공개 검색 API 없어 불가. 11번가 OpenAPI 는 키 180일 만료. 오피넷은 영리 이용 사전 협의 필요라 보류, 참가격·부산 생필품은 월간이라 보류
- [~] KAMIS: ✅ ① 12/7 키 발급·실키 검증·`.env`·시크릿 → KAMIS 메인, 공공데이터포털 대체. ⏳ ② 자동 게시 1주 반응 본 뒤, KAMIS 의 평년·1년 전 가격으로 '평년보다 비싼/작년보다 싼 품목' 글 → 평일 점심 쓰레드 2번째 글(링크 없음, 영상 없음)
- [ ] 쿠팡 키는 실적 조건이 있어 늦게 나옴 → 그전까진 알리 단독으로 돈다 (①은 단독 글로 대체됨)
- [x] 세일 특집, 쇼츠 렌더(샘플 데이터로 5개 형식 렌더 확인), 업로드 코드 3종, 링크 페이지 (테스트 27개)
- [x] YouTube 업로드 실호출 성공 (2026-12-04, 샘플 영상 비공개 업로드 — upload/youtube.mjs 검증됨)
- [x] TikTok 업로드 실호출 성공 (2026-12-04, Sandbox 키 + 비공개 계정 + SELF_ONLY, `auth tiktok` 으로 토큰 발급). ✅ 앱 심사 **제출 완료 (2026-12-04)**, 데모 영상 = 로컬 녹화본. ❌ **12/17 반려**('개인·테스트·사내용 앱은 정식 승인 불가, 외부용 서비스 필요' — 내 계정에만 올리는 자동화라 재신청해도 어려움, 설명만 바꿔 재신청은 안 함). 사용자 결정: 계정을 공개로 두고 **브라우저(Chrome 확장)로 영상 직접 올림**(약관상 자동화 제한은 사용자가 감수, 허락됨(12/17 시험 성공 — 공개·브랜디드 켜짐 확인, 매일 Claude 가 게시까지), 제휴 글은 '브랜디드 콘텐츠' 표시 확인 뒤에만), API 업로드는 `.env` `TIKTOK_API=off` 로 끔(공개 계정엔 API 가 안 올라감). 영상은 `data/shorts/<날짜>-<형식>/short-tiktok.mp4`. 심사 전엔 틱톡 계정을 **비공개 계정**으로 둬야 업로드됨. 통과 후: 정식 키로 교체·`auth tiktok` 다시·계정 공개 전환·`TIKTOK_PRIVACY=PUBLIC_TO_EVERYONE`
- [x] 쇼츠 업로드 실키 검증 (12/6 첫 실제 게시: Threads·Instagram 공개, YouTube·TikTok 비공개 모두 성공) — 문서 기반. **YouTube·TikTok 은 감사(audit) 전엔 비공개로만 올라감** → 감사 신청 필요. Instagram 은 개발 모드(본인 계정 테스터)로 가능할 것
- [x] 링크 페이지 공개 (GitHub Pages)
- [x] YouTube API 감사 신청 **제출 완료 (2026-12-04)** — 증빙 `docs/audit/`, 이용약관 `docs/terms.html`. ✅ 12/7 Actions 업로드(YT_PRIVACY 없음 → public)가 실제 공개로 보임(oEmbed 200, 잠금 없음) → `.env` 도 `YT_PRIVACY=public`. 감사 답장 메일은 아직 확인 안 함

## 사용자가 직접 할 초기 세팅
1. ~~쓰레드 부계정 생성~~ ✅ **@igeo.ulmangyo** (표시 이름: 이거 얼만교? | 알리·쿠팡 최저가 비교, 본계정과 계정센터 분리)
2. ~~네이버 검색 API 키~~ (발급 완료했으나 쇼핑 API 종료로 미사용)
3. ✅ 알리: 포털 승인(Tracking ID `default`) → Open Platform 개발자(Affiliates individual, 여권) 승인 → 앱 **ulmangyo** (Affiliates API, App Key 563748, 상태 Test) 생성, 기본 API Active. ✅ Advanced API(hotproduct) 승인 (2026-12-07)
4. ✅ 12/4 쿠팡 파트너스 가입 (개인, 채널 5개 등록: Threads·YouTube·Instagram·TikTok·링크 페이지). ⏳ 최종 승인은 실적 + 파트너스 링크 게시 스크린샷(마이페이지) 필요 → 그 뒤 API 키. ✅ 12/5 링크 페이지에 쿠팡 검색 결과 링크 9개(`config/coupang-links.json`, 파트너스 사이트에서 검색 → 링크 아이콘으로 생성) + 쿠팡 지정 대가성 문구 게시, 스크린샷 `C:\sidejob\coupang-link-page-2026-12-05.jpg`(저장소 밖)
5. ✅ 12/6 Meta 개발자 등록 성공 (12/4 두 번은 '평소 사용하지 않는 기기' 보안 제한으로 막힘). 앱 사용 사례 'Threads API 액세스' 단독, 테스터 @igeo.ulmangyo → 대시보드 '사용자 토큰 생성기' 토큰은 **이미 장기 토큰**이라 `token exchange` 는 실패(Session key invalid), `token refresh --update-env` 로 연장. `.env`·시크릿 THREADS_ACCESS_TOKEN 등록 (12/6, 59일). ⏳ Instagram 사용 사례(안 붙으면 별도 앱)
6. (쇼츠) ✅ Instagram 부계정 크리에이터 전환(12/4). ✅ 12/6 토큰: Instagram 로그인 방식은 앱에 비즈니스 포트폴리오 필수인데 포트폴리오 생성 한도에 막혀 **Facebook 로그인 방식**으로 — 앱 `ulmangyo-reels`(ID 1450843067032891, 개발 모드), 페이스북 페이지 **이거 얼만교**(facebook.com/igeo.ulmangyo, ⚠️ Meta 개발자·앱·페이지가 **본계정 페이스북** 소유 — 사용자 확인 후 진행) 에 인스타 연결 → Graph API 탐색기 사용자 토큰 → `token ig-page` 로 페이지 토큰(만료 없음)·IG_USER_ID(17841470033005187) → `.env`·시크릿 등록. ⚠️ 데이터 액세스 만료 **2027-03-06** — 그전에 탐색기 토큰 다시 받아 `token ig-page` + 시크릿 갱신. ✅ 12/6 첫 실제 게시(퀴즈)로 릴스 업로드 성공
7. (쇼츠, 12/4 진행) ✅ 구글 부계정·유튜브 채널, Cloud 프로젝트 `ulmangyo`, YouTube Data API 사용, OAuth 클라이언트(데스크톱)·테스트 사용자 등록, refresh token 발급(.env). ✅ OAuth 앱 **프로덕션** 전환(홈페이지·개인정보처리방침 = GitHub Pages), 전환 후 refresh token 재발급(만료 없음). ✅ 12/4 결제 등록(무료 체험판, 크레딧 ₩403,070, 2027-03-05 만료 — 직접 업그레이드 전엔 카드 청구 없음) → TTS API 사용 설정, TTS 전용 제한 키(`tts-only`) → `GOOGLE_TTS_API_KEY`, 샘플 음성 생성 확인. 프로젝트 ID 는 `ulmangyo-516708`(조직 없음). ⚠️ 12/4 AI Studio 에서 Gemini 키 만들다 결제 계정이 **유료로 전환됨**(크레딧 ₩403,070 은 2027-03-05 까지 유지, 초과분은 카드 청구) → 같은 날 예산 알림 월 ₩5,000(50/90/100% 메일) 설정. 결제된 프로젝트의 Gemini API 는 선불 충전이 필요해, 결제 없는 **Default Gemini Project** 에 무료 키(`FREE_GEMINI_API_KEY`)를 따로 만듦 (무료 등급 하루 10회, 17시 KST 초기화). ✅ GitHub 시크릿 `FREE_GEMINI_API_KEY` 등록됨 (12/5 확인). 원래 계획: YouTube Data API·Text-to-Speech 사용 설정, OAuth 클라이언트(데스크톱) → `node src/cli.mjs auth youtube`. OAuth 동의 화면은 '프로덕션'으로(테스트면 7일 뒤 만료). 공개 업로드는 API 감사 신청 필요
8. (쇼츠) TikTok 계정 + TikTok for Developers 앱(Content Posting API) → 감사 신청. 감사 전엔 나만 보기
9. (자동 실행) ✅ GitHub 부계정 **igeo-ulmangyo**, 공개 저장소 `igeo-ulmangyo/ulmangyo`, Pages = main /docs → https://igeo-ulmangyo.github.io/ulmangyo/ (링크 페이지, privacy.html). 커밋 작성자는 부계정 noreply (본계정 노출 금지). ✅ 12/4 `gh` 로 시크릿 등록(알리·TTS·Gemini·YouTube·TikTok), 변수 THREADS_HANDLE·TIKTOK_PRIVACY. ✅ 12/6 Threads 토큰·`GH_PAT`(fine-grained, 이 저장소 Secrets 읽기/쓰기만, 만료 없음) 등록, `token-refresh.yml` 수동 실행으로 시크릿 갱신 확인, **`AUTO_PUBLISH=true`** → 12/7(월) 18시대 첫 실제 게시. ⏳ IG 토큰
키는 `.env.example` 를 `.env` 로 복사해 채운다 (`.env` 는 git 제외)
