# Phase 6 · 오픈 준비와 오픈 — 도메인 · 검색 · 개인정보처리방침 · 기기 점검 · 오픈 전환

상태: **3차 완료 · 오픈** (2026-12-04 13:00 무렵). `https://wannabhomecare.com` 이 오픈 단계(production)로 열렸습니다. 검색 수집을 허용했고, `www` · `wannabhomecare.vercel.app` 은 같은 경로로 도메인에 308 이동합니다. 사용자 지시에 따라 `npm run launch -- --allow=sync` 로 열었습니다. 그래서 Phase 3(시트·메일) 5개 항목만 '오픈 뒤 남은 일'로 남았습니다.

## 사용자가 할 일 (오픈 뒤)

| # | 할 일 | 누가 | 결과 |
| --- | --- | --- | --- |
| 1 | **구글 서치 콘솔**(search.google.com/search-console) › 등록해 둔 `https://wannabhomecare.com` 속성 › 'HTML 태그' 화면에서 **[확인]** | 팀장님 | '소유권 확인됨' |
| 2 | **네이버 서치어드바이저**(searchadvisor.naver.com) › 웹마스터 도구 › `https://wannabhomecare.com` › **[소유확인]** | 팀장님 | 사이트 목록에 보임 |
| 3 | 사이트맵 제출 — 구글: 왼쪽 '색인 생성 › Sitemaps' 에 `sitemap.xml` 입력 › [제출] / 네이버: '요청 › 사이트맵 제출' 에 `https://wannabhomecare.com/sitemap.xml` › [확인] | 팀장님 | 두 곳 모두 '성공' |
| 4 | 실제 기기 점검(아이폰 사파리 · 갤럭시 삼성인터넷 · PC 크롬): 영상 재생, 견적 접수, 카톡상담 입력창, 전화 걸기 — 표: `docs/launch-checklist.md` '실제 기기 점검'. 견적 시험은 성함에 '시험'을 넣고, 끝나면 관리자 '견적 목록'에서 바로 지워 주세요 | 팀장님 | 표에 체크, 이상한 점 |
| 5 | (Phase 3, `--allow=sync` 로 남은 일) 시트·메일 연결 준비물 — `docs/reports/phase-3.md` 맨 위 | 팀장님·대표님 | Phase 3 2차 실행 |

## 3차 (2026-12-04) — 오픈

### 받은 지시와 한 것

| 지시(3차 메시지) | 한 것 | 커밋 |
| --- | --- | --- |
| 구글·네이버 소유 확인 값 | `.env.local` 과 Vercel **production** 에 일반 값(공개 값이라 Sensitive 아님)으로 넣음 → 다시 배포 → 메타 태그 확인 | — (환경변수) |
| 초안 처리: 전부 그대로 확정 | 카테고리 초안 31곳의 `draft` · `draftNote` 를 지움. 문구는 한 글자도 바꾸지 않음(아래 표) | 8859218 |
| 개인정보처리방침: 확인됨 · 두 안건 제안대로 | 초안 표시 지움, 1절에 '자동으로 남는 정보' 한 줄, 견적 폼 체크 칸 위에 동의 안내(아래 표) | 807172e |
| 알림 메일·시트는 오픈 뒤에 | `npm run launch -- --allow=sync` | — (환경변수 · 재배포) |
| 오픈 | 오픈 점검 통과 → production 단계로 바꾸고 다시 배포 → 실제 주소 확인 14개 통과 | — |

### 초안 확정 (2026-12-04)

- 근거: 팀장님 3차 실행 메시지 "초안 처리: 전부 그대로 확정 (12/3 대표님께 마감 안내, 답 없음 — 오픈 뒤 고칠 곳은 관리자 화면이나 다음 작업에서 반영)".
- 확정일은 31곳 모두 2026-12-04 입니다. 화면 문구는 그대로이고, `draft` 표시와 메모만 지웠습니다. 메모는 오픈 뒤 고칠 때 참고하도록 아래에 옮겨 둡니다.
- 화면의 '예시' 안내는 초안 표시와 따로 있어 그대로 남습니다. 탄성코트 컬러 미리보기의 "※ 예시 색상입니다…", 도료 종류의 "※ 제품과 색상은 협력업체 확정 후 바뀔 수 있습니다."가 그 예입니다.
- 관리자 '카테고리 문구'에서 고친 글자(DB)에는 초안 표시가 없습니다. 그래서 파일만 바꿨습니다.

| # | 카테고리 | 항목 | 메모(지운 draftNote) |
| --- | --- | --- | --- |
| 1 | 청소 | 왜 필요한가요 | — |
| 2 | 청소 | 무엇이 다른가요 | 본문 끝맺음은 대표님 11/28 확인('진행합니다.'). 제목만 초안 |
| 3 | 청소 | 청소 범위 | 고객이 엑셀에 다른 업체 화면을 참고로만 붙임. 항목은 초안 — 고객 확인 필요. 참고 화면의 '냉장고·오븐·식기세척기 내부'는 고객 FAQ에서 옵션(추가 비용 가능)이라 기본 항목에서 뺌 |
| 4 | 에어컨청소 | 무엇이 다른가요 | 제목만 초안. 본문은 고객 FAQ 원문 |
| 5 | 컬비청소 | 무엇이 다른가요 | 제목만 초안. 본문은 고객 FAQ 원문 |
| 6 | 줄눈 | 왜 필요한가요 | 제목은 고객 문구(히어로 4장 한 줄). 본문은 초안 |
| 7 | 줄눈 | 자재 라인업 | 엑셀 원문은 업체 안쪽 메모 말투('단가와 만족도를 함께 높일 수 있습니다', '~주력으로 내세우는 업체가 많습니다')라 고객용으로 바꿈 — 고객 확인 |
| 8 | 탄성코트 | 왜 필요한가요 | — |
| 9 | 탄성코트 | 무엇이 다른가요 | — |
| 10 | 탄성코트 | 원칙 | 제목 4개는 고객 해시태그(#꼼꼼한보양 #들뜬페인트제거 #정석2회도포 #완벽검수)에서. 설명은 초안 |
| 11 | 탄성코트 | 도료 종류 | Gemini 참고 화면의 별점·항균 수치·순위·최상급 표현은 뺌. 협력업체 제품이 정해지면 제품명·특징으로 바꿈 |
| 12 | 탄성코트 | 컬러 미리보기 | 색 이름·색 값은 예시. 협력업체 색상표가 오면 바꿈 |
| 13 | 탄성코트 | 질문 1 '신축 아파트 입주 때 탄성코트, 줄눈, 입주청소는 어떤 순서로 하나요?' | — |
| 14 | 탄성코트 | 질문 2 '살고 있는 집이나 세탁기·짐이 있는 상태에서도 시공할 수 있나요?' | — |
| 15 | 탄성코트 | 질문 3 '일반 수성페인트와 탄성코트는 무엇이 다른가요?' | — |
| 16 | 탄성코트 | 질문 4 '곰팡이가 심하고 페인트가 들떠 있는데 그대로 칠하나요?' | — |
| 17 | 탄성코트 | 질문 5 '시공 시간은 얼마나 걸리나요?' | — |
| 18 | 탄성코트 | 질문 6 '냄새나 유해 물질이 걱정돼요.' | — |
| 19 | 탄성코트 | 질문 7 '시공이 끝나고 건조·환기는 어떻게 하나요?' | — |
| 20 | 탄성코트 | 질문 8 '시공 후 문제가 생기면 A/S를 받을 수 있나요?' | Gemini 화면의 '2년 무상 A/S'는 확인 전이라 뺌 — 협력업체 확정 후 기간 채움 |
| 21 | 새집증후군 | 왜 필요한가요 | — |
| 22 | 새집증후군 | 무엇이 다른가요 | 세 번 측정은 대표님 11/28 공정 순서에서. 문장은 정리본. 측정 결과를 손님께 보내 드리는지는 아직 확인 전 |
| 23 | 새집증후군 | 원칙 | 고객 해시태그(#시공전수치측정)와 대표님 11/28 공정 순서를 바탕으로 쓴 초안 |
| 24 | 새집증후군 | 작업 프로세스 | 순서와 단계 이름은 대표님 11/28 카톡 그대로(시공전수치측정 → 약품분사 → 1차베이크 → 환기 → 중간수치측정 → 2차베이크 → 환기 → 마무리수치측정 → 퇴거전약품분사 → 퇴거). '베이크·환기'와 '퇴거 전 약품 분사·퇴거'를 한 단계로 묶음. 설명 글은 정리본이라 확인 필요 |
| 25 | 새집증후군 | 방법 비교 | Gemini 화면의 '공법 비교'를 숫자 없이 말로만 정리한 초안 |
| 26 | 새집증후군 | 질문 1 '입주청소와 새집증후군 시공은 어떤 순서로 하나요?' | — |
| 27 | 새집증후군 | 질문 2 '가구를 들이기 전과 후, 언제 하는 게 좋나요?' | — |
| 28 | 새집증후군 | 질문 3 '시공 시간은 얼마나 걸리나요?' | — |
| 29 | 새집증후군 | 질문 5 '시공 후에 유해물질이 다시 나오지는 않나요?' | — |
| 30 | 새집증후군 | 질문 6 '임산부·신생아·반려동물이 있어도 괜찮나요?' | — |
| 31 | 새집증후군 | 질문 7 '시공이 끝나면 바로 입주할 수 있나요?' | — |

### 개인정보처리방침 · 동의 안내

| 곳 | 전 | 후 | 근거 |
| --- | --- | --- | --- |
| 방침 '5. 처리를 맡기는 곳'(Google · Resend), '5-1. 국외 이전' | 초안 배지(미리보기) | 초안 표시 지움(`PRIVACY_OVERSEAS_DRAFT = false`) | 3차 메시지 "확인됨" |
| 방침 '1. 받는 개인정보' | 필수 · 선택 두 줄 | 셋째 줄 "자동으로 남는 정보: 접속 기록(서버 운영사 보관)" | 1차 리포트 안건 → 제안대로 |
| 견적 폼 '성함과 휴대폰 번호' 단계 | 체크 칸 "개인정보 수집·이용에 동의합니다 (필수) [내용 보기]"만 | 체크 칸 위에 **받는 개인정보 · 쓰는 곳 · 보관 기간 · 거부하는 방법과 그 결과**를 방침 문장 그대로. 체크 칸이 안내를 `aria-describedby` 로 가리킴. [내용 보기] 링크 그대로 | 1차 리포트 안건 → 제안대로 |
| 시행일 | 2026-12-04 | 그대로(같은 날 바꿈) | — |

- 방침 1–3절 문장을 `src/content/privacy.ts` 의 상수로 옮겼습니다. 방침 화면과 견적 폼이 같은 상수를 읽으니 둘이 어긋나지 않습니다(테스트로 고정). 방침 화면의 글자는 전과 같습니다.
- '거부하는 방법과 그 결과'에는 방침에 있는 거부 문장 하나("국외 이전을 원하지 않으시면 온라인 접수 대신 전화로 상담하실 수 있습니다. 이 경우 온라인 견적 접수는 쓸 수 없습니다.")를 그대로 옮겼습니다. 문구를 새로 짓지 않으려고 그렇게 했습니다. 온라인 접수에는 국외 이전이 꼭 따르므로 결과(온라인 접수 불가 · 전화 상담 가능)는 같습니다. 일반 동의 거부 문장을 따로 둘지는 '오픈 뒤 할 일'에 적었습니다.
- 새 글자가 없어 사이트 글꼴(부분 집합)은 다시 만들지 않았습니다(글자 빠짐 테스트 통과).
- 캡처: `docs/reports/phase-6/iphone13-quote-consent.webp` · `pixel7-quote-consent.webp`(로컬 배포 빌드), `iphone13-webkit-quote-contact.webp`(오픈 주소).

### 검색 소유 확인 값

| 무엇을 | 결과 |
| --- | --- |
| `.env.local` | `NEXT_PUBLIC_GOOGLE_VERIFICATION`(43자) · `NEXT_PUBLIC_NAVER_VERIFICATION`(40자) |
| Vercel | production 에만 일반 값(plain)으로. preview 에는 넣지 않음 |
| 실제 주소 | `google-site-verification` · `naver-site-verification` 메타가 받은 값 그대로 나감 — 미리보기 단계 배포(8859218)에서 먼저 확인, 오픈 뒤 다시 확인 |

### 오픈 전환 — `npm run launch -- --allow=sync`

| 순서 | 결과 |
| --- | --- |
| ① 점검 | 실패 6줄 = 단계 1 + Phase 3 5(시트 설정 · 메일 설정 · 받는 주소 · 보내는 주소 · 메일 도메인 인증). 그 밖 0 → 오픈을 막는 줄 0 |
| ② 도메인 | 두 도메인 모두 Vercel 에서 설정됨 |
| ③ 환경변수 | production: `NEXT_PUBLIC_SITE_STAGE=production` · `NEXT_PUBLIC_SITE_URL=https://wannabhomecare.com`. production·preview 를 함께 가진 항목을 나눠 preview 는 `preview` · `https://wannabhomecare.vercel.app` 그대로(API 로 다시 확인) |
| ④ 다시 배포 | 커밋 807172e 를 production 으로 다시 빌드 → READY |
| ⑤ 실제 주소 | 아래 14개 모두 통과(첫 확인에서 바로) |
| 마지막 점검 | 오픈 단계 값으로 다시 본 `check:launch`: 실패 5건, 모두 Phase 3 예외 |

| 무엇을 | 결과 | 값 |
| --- | --- | --- |
| https://wannabhomecare.com 200 | 통과 | 200 |
| www → 도메인 같은 경로 308 | 통과 | 308 https://wannabhomecare.com/clean |
| vercel.app → 도메인 같은 경로 308 | 통과 | 308 https://wannabhomecare.com/clean |
| vercel.app / → 도메인 308 | 통과 | 308 https://wannabhomecare.com/ |
| noindex 메타 없음 | 통과 | 없음 |
| X-Robots-Tag noindex 없음 | 통과 | 없음 |
| robots 허용 + 사이트맵 주소가 도메인 | 통과 | Allow: / · Disallow: /admin · /api/ · Sitemap: https://wannabhomecare.com/sitemap.xml |
| 사이트맵 주소가 모두 도메인 | 통과 | 9개 |
| 미리보기 띠 없음 | 통과 | 없음 |
| 예시 접수 목록 숨김 | 통과 | 없음 |
| 초안 배지 0(카테고리 6 + 개인정보처리방침) | 통과 | 0개 · 열린 화면 7/7 |
| canonical 이 도메인 | 통과 | https://wannabhomecare.com |
| 인증서 wannabhomecare.com | 통과 | 유효 · Let's Encrypt · 남은 89일 |
| 인증서 www.wannabhomecare.com | 통과 | 유효 · Let's Encrypt · 남은 89일 |

되돌리기가 필요하면 `npm run launch -- --rollback` 을 씁니다. production 두 값을 preview 로 돌리고 다시 배포합니다.

### 오픈 뒤 확인

| 무엇을 | 결과 |
| --- | --- |
| `/version.json` | stage production · 커밋 807172e |
| 오픈 뒤 새 push | 문서 커밋 0c3ee0c 의 production 배포도 production 단계로 빌드됨 — `npm run launch -- --verify` 14개 통과. 이후 main 에 push 해도 오픈 상태가 유지됩니다 |
| `check:launch`(오픈 단계 값) | 실패 5건, 모두 Phase 3(시트 설정 · 메일 설정 · 받는 주소 · 보내는 주소 · 메일 도메인 인증) |
| 사이트맵 | 9개 모두 도메인, lastmod 2026-12-04T03:49:27Z(마지막 커밋 시각) |
| 메타 · 구조화 데이터 | `index, follow`, canonical · `og:url` 도메인, LocalBusiness · WebSite `@id` 도메인, 검색 소유 확인 메타 2개 |
| 이동하면 안 되는 주소 | `wannabhomecare.vercel.app/api/cron/sync` 401(이동 없음), 배포별 주소는 Vercel 로그인 보호(302 → vercel.com, 도메인으로 이동 없음) |
| http | `http://wannabhomecare.com/clean` → https 308, `http://www…` → https 308 → 도메인 308 |
| 관리자 화면 | `/admin/login` noindex(메타와 X-Robots-Tag) |
| `llms.txt` | 주소 10곳 모두 `https://wannabhomecare.com` |
| 메인 접수 목록 | 미리보기의 'LIVE 예시' 목록 자리에 '30초 무료 견적 문의' 시작 카드가 나옴. 실제 접수가 목록을 채울 만큼 쌓이기 전에는 이렇게 보이도록 Phase 4 에서 만든 동작 |
| Vercel Cron | 켜짐. `/api/cron/sync` 매일 00:00 UTC(= 오전 9시), 오픈 재배포에 잡힘. 시트·메일 설정 전이라 지금은 보낼 것 없이 끝남 |
| Vercel 환경변수 | Sensitive 4개(Supabase 서버 키 · `ADMIN_PASSWORD` · `SESSION_SECRET` · `CRON_SECRET`), 나머지는 공개 값. `VERCEL_TOKEN` 등 작업용 토큰은 없음 |
| 기기 자동 점검(오픈 주소, `tests/e2e/devices.mjs`) | PC 크롬 · 아이폰 13(webkit) · 픽셀 7 × 9화면: 가로 스크롤 0 · axe 심각·중대 0 · 콘솔 에러 0 · 청소 영상 재생 · 전화 `tel:01083682552` · 카톡 `pf.kakao.com/_xbxajvX/chat`(새 창). 견적은 줄눈 길로 동의 안내 → 요청사항 단계까지(제출 안 함). 캡처 28장(`docs/reports/phase-6/`: 화면 27장 덮어씀 + 견적 동의 단계 1장) |
| 견적 접수 시험(오픈 주소) | **하지 않음.** 프롬프트 조건이 "Phase 3 이 끝난 경우"인데 시트·메일 연결 전입니다. 또 오픈 단계의 메인 접수 목록은 실제 요청만 보여 주고 60초 캐시를 써서, 시험 행이 손님 화면에 보일 수 있습니다. 접수 처리 코드는 단계와 상관없고, 오늘 로컬 배포 빌드 e2e(같은 DB)에서 3건 접수 → 저장 확인 → 지움을 확인했습니다. 기기 점검 스크립트도 오픈 단계 주소에서는 제출하지 않게 바꿨습니다 |

### Lighthouse (오픈 도메인 https://wannabhomecare.com, Lighthouse 12.8 모바일 기본값)

| 화면 | 성능 | 접근성 | 권장사항 | SEO | FCP · LCP · TBT · CLS |
| --- | --- | --- | --- | --- | --- |
| 메인 `/` (3번) | 63 · 93 · 93 → 중간값 **93** | 96 | 100 | 100 | 2.1초 · 2.8초 · 97–103ms · 0–0.01 (2·3번째) |
| `/clean` | 94 | 100 | 100 | 100 | 2.0초 · 2.6초 · 125ms · 0 |
| `/aircon` | 88 | 100 | 100 | 100 | 2.1초 · 3.3초 · 188ms · 0 |
| `/kirby` | 92 | 100 | 100 | 100 | 2.1초 · 2.6초 · 200ms · 0 |
| `/grout` | 94 | 100 | 100 | 100 | 2.1초 · 2.6초 · 114ms · 0 |
| `/coating` | 89 | 100 | 100 | 100 | 2.1초 · 2.7초 · 270ms · 0 |
| `/newhome` | 94 | 100 | 100 | 100 | 2.1초 · 2.6초 · 133ms · 0 |

- 메인 첫 번(63)은 캐시가 빈 첫 접속이라 TBT 3.1초로 낮게 나왔습니다. 1차 때와 같은 경향이고, 2·3번째는 93입니다.
- 1차(vercel.app, 미리보기) 메인 중간값 87 → 오픈 도메인 93. 카테고리는 1번씩 쟀고 1차 중간값(84–93)과 같은 범위입니다.
- SEO 는 noindex 가 빠져 모든 화면 100 입니다.
- 메인 접근성 96 의 감점은 하나뿐입니다. 첫 화면 넘김 점(2–6번째 장 버튼, 높이 24px)의 누르는 면적이 작다는 것(target-size)입니다. Phase 1 때부터 있던 디자인이라 바꾸지 않았습니다. axe 심각·중대는 0입니다.

### 검증 (3차)

| 무엇을 | 결과 |
| --- | --- |
| lint · typecheck | 통과 |
| 단위 테스트 | 98개 통과(새 2개: 방침 확인 · 동의 안내가 방침 상수를 씀. 고친 3개: 초안 0건, 초안 표시 이어짐은 사본으로, 묶음 글자 비교에서 초안 표시 뺌) |
| build | 통과 |
| e2e(로컬 배포 빌드) | 견적 3가지 길 · 사진 3장 · DB 저장 · 관리자 · 공개 목록 · 시험 행 3건 지움, 카테고리 흐름 · 초안 배지 0 · 콘솔 에러 0, 관리자(카테고리 문구 · 메뉴 · 실시간 목록 · 세션) 모두 통과 |
| 동의 안내(로컬, 아이폰 13 webkit · 픽셀 7) | 가로 넘침 0 · axe 심각·중대 0(애니메이션이 끝난 뒤 6번) · 콘솔 에러 0 |
| 배포 | 8859218 · 807172e READY, 도메인의 `/version.json` 커밋 일치. 오픈 재배포 READY |
| 비밀값 | 커밋·리포트 0건. 검색 확인 값은 공개 값이지만 리포트에는 길이만 적음 |

## 오픈 뒤 할 일

| # | 할 일 | 누가 |
| --- | --- | --- |
| 1 | 구글 서치 콘솔 [확인] · 네이버 서치어드바이저 [소유확인] | 팀장님 |
| 2 | 두 곳에 사이트맵 제출: `https://wannabhomecare.com/sitemap.xml` | 팀장님 |
| 3 | **`--allow=sync` 로 남은 일**: 구글 시트 설정 · 알림 메일 설정 · 받는 주소 · 보내는 주소 · Resend 메일 도메인 인증(Phase 3 2차). 연결한 뒤 견적 시험 1건으로 시트·메일까지 확인하고 지움 | 팀장님·대표님 → 개발 |
| 4 | 견적 요청 보관 기간(작업이 끝난 날부터 1년)이 지난 요청을 지우는 장치 — 지금 없음 | 개발 |
| 5 | 확정한 초안 중 나중에 채울 것: 탄성코트 도료 제품명·색상표·A/S 기간(협력업체 확정 뒤), 새집증후군 측정 결과를 손님께 보내 드리는지, 청소 범위 항목 — 관리자 '카테고리 문구' 또는 다음 작업 | 대표님 |
| 6 | (선택) 견적 폼 동의 안내의 일반 동의 거부 문장(지금은 방침의 국외 이전 거부 문장을 씀) | 대표님 |
| 7 | 실제 기기 점검(`docs/launch-checklist.md`) | 팀장님 |

## 가정 · 바꾼 점 (3차)

- 검색 소유 확인 값은 production 에만 넣었습니다. 프롬프트대로이고, 브랜치 프리뷰 주소는 검색 대상이 아닙니다.
- 초안 메모(draftNote)도 함께 지웠습니다. 초안 표시가 없으면 쓰는 곳이 없고, 내용은 위 표와 git 기록에 남아 있습니다.
- 동의 안내의 칸 이름은 방침 절 이름("받는 개인정보" · "쓰는 곳" · "보관 기간" · "거부하는 방법과 그 결과") 그대로입니다. '쓰는 곳' 두 항목은 방침에서는 목록이고, 폼에서는 ' · ' 로 이어 한 줄로 보여 줍니다.
- `.env.local` 의 `NEXT_PUBLIC_SITE_STAGE` 는 로컬 개발용이라 preview 그대로 둡니다. 그래서 그냥 돌린 `npm run check:launch` 에는 '단계' 줄이 하나 더 나옵니다. 오픈 상태는 `NEXT_PUBLIC_SITE_STAGE=production NEXT_PUBLIC_SITE_URL=https://wannabhomecare.com npm run check:launch` 나 `npm run launch -- --verify` 로 봅니다.
- 오픈 뒤 기기 점검 캡처는 1차 캡처와 같은 이름이라 덮어썼습니다. 미리보기 때 캡처는 커밋 26682ad 에 남아 있습니다.
- `iphone13-webkit-quote-done.webp`(1차, 미리보기 주소의 접수 완료 화면)는 그대로 둡니다.

## 2차 (2026-12-04) — 도메인 · 인증서 확인

| 무엇을 | 결과 |
| --- | --- |
| 작업 폴더 · main | 커밋 안 한 변경 없음, 최신(77fcfdc) |
| 공개 DNS(dns.google) | `wannabhomecare.com` A `64.29.17.1` · `216.198.79.1`, `www` CNAME `6f2bd5265a45bf70.vercel-dns-017.com.` — 입력 표와 같음. CAA 없음(발급 제한 없음) |
| Vercel 도메인 설정(`GET /v6/domains/{d}/config`) | `wannabhomecare.com`: `misconfigured: false`, A 로 설정됨. `www.wannabhomecare.com`: `misconfigured: false`, CNAME 으로 설정됨 |
| Vercel 프로젝트 도메인 | 두 도메인 `verified: true`, `www` → `wannabhomecare.com` 308 |
| 인증서 — 처음 | 없음(`GET /v8/certs` 0개, https 접속 시 인증서를 주지 않음). 입력 뒤 약 15분 |
| 다시 요청 | `POST /v9/projects/{id}/domains/{d}/verify`(두 도메인, 둘 다 verified) → `POST /v8/certs` `cns: [wannabhomecare.com, www.wannabhomecare.com]` 로 발급 요청 → 바로 발급 |
| 인증서 — 지금 | Let's Encrypt, 두 이름을 함께 담은 인증서, 2027-03-04 까지, 자동 갱신 켜짐 |
| 실제 주소 | `https://wannabhomecare.com/` 200 · `/clean?x=1` 200 · `https://www.wannabhomecare.com/clean` → `https://wannabhomecare.com/clean` 308 · `http://www…` → https 308 |
| 단계 | preview 그대로(`/version.json` stage preview). 도메인에서도 noindex 메타, robots 전체 차단, 미리보기 띠 · 예시 목록 보임 — 정상 |
| `npm run launch -- --verify`(바꾸지 않음) | 도메인 200 · `www` 308 · 인증서 2개 **통과**. vercel.app 이동 · noindex · robots · 사이트맵 · 띠 · 초안 배지 · canonical 은 미리보기 단계라서 실패(오픈 때 바뀜) |
| `npm run launch -- --plan` | '도메인: 두 도메인 모두 설정됨'. 점검 실패 39줄(단계 1 · Phase 3 5 · 그 밖 33 = 카테고리 초안 요약 1 + 초안 31곳 + 방침 초안 1) |
| 검색 소유 확인 값 | 메시지에 값이 없어 넣지 않음. 받으면 `.env.local` 과 Vercel production 에 넣고(공개 값이라 Sensitive 아님) 다시 배포해 메타 태그를 확인합니다 |

- 이 Codespace 에서 `api.vercel.com` 연결이 가끔 끊겼습니다(Connection reset). 같은 요청을 다시 보내면 됐고, 결과에는 영향이 없습니다.
- `dig` 가 없어 DNS 는 구글 공개 DNS 의 HTTPS 조회(dns.google)로 봤습니다.

## 1차 기록 (2026-12-03)

### 가비아 입력 표 (1차에 드린 표, 2차에서 입력 확인)

| 타입 | 호스트 | 값 | TTL | 할 일 |
| --- | --- | --- | --- | --- |
| A | `@` | `216.198.79.1` | 600 | 넣기 |
| A | `@` | `64.29.17.1` | 600 | 넣기(같은 호스트에 A 두 줄) |
| CNAME | `www` | `6f2bd5265a45bf70.vercel-dns-017.com.` | 600 | 넣기(가비아가 끝의 `.` 을 받지 않으면 빼고 넣기) |
| — | `@` · `www` 의 다른 A · CNAME(가비아 기본 '주차' 레코드 등) | — | — | **지울 것**(있으면). 지금 조회로는 없음 |
| CNAME/TXT/MX | `send` · `resend._domainkey` · `_dmarc` (Phase 3 메일 인증) | Phase 3 표 | — | **그대로 둠**(아직 넣기 전. 넣은 뒤에도 지우지 않음) |

- TTL 은 Vercel 이 정하지 않는 값이라 가비아에서 고를 수 있는 짧은 값(600초)으로 적었습니다. 기본값(3600)이어도 됩니다.
- Vercel 의 다음 순위 값(rank 2)은 A `76.76.21.21` · CNAME `cname.vercel-dns.com.` 입니다. 표의 값을 못 넣을 때만 씁니다.
- **지금 DNS 상태**: 가비아 네임서버(`ns.gabia.co.kr` · `ns1.gabia.co.kr` · `ns.gabia.net`, 등록 2026-11-25)가 이 도메인 질의를 **거부(REFUSED)** 합니다. 가비아 DNS 에 이 도메인 설정이 아직 만들어지지 않은 상태로 보입니다(구글·클라우드플레어 공개 DNS 모두 SERVFAIL). 첫 레코드를 저장하면 만들어집니다. 그래서 지금은 부딪히는 레코드가 없습니다.

## 1차 · 지금 상태 (2026-12-03, 1차 시작 때)

| 항목 | 상태 |
| --- | --- |
| `check:launch` | 실패 8건(줄 39): 단계 preview 1 · 카테고리 초안 31곳(청소 3 · 에어컨 1 · 컬비 1 · 줄눈 2 · 탄성코트 13 · 새집증후군 11) · Phase 3 5(시트 설정 · 메일 설정 · 받는 주소 · 보내는 주소 · 메일 도메인 인증) · 개인정보처리방침 초안 1 |
| Phase 3 연결 | 시트: 설정 전 · 메일: 설정 전 · 메일 도메인 인증: 시작 전(Resend 작업용 키 없음) |
| Vercel 에 붙은 도메인 | 시작 때 `wannabhomecare.vercel.app` 하나 → 이번에 `wannabhomecare.com`, `www.wannabhomecare.com`(→ 대표 주소로 308) 붙임. 둘 다 '설정 안 됨'(DNS 입력 전) |
| 단계(stage) | preview(production·preview 환경 모두). 검색 차단 |
| 작업 폴더 | 커밋 안 한 변경 없음(11/30 개인정보처리방침 수정분은 07d6308 로 이미 커밋됨) |

## 1차 · 한 것

| 단계 | 내용 | 커밋 |
| --- | --- | --- |
| 0 | `env-check` · `check-access`(Vercel Hobby · Supabase free 1/2 · GitHub push 가능), main 최신. Next.js 16 문서: `redirects`(`has` host), metadata, sitemap, robots, `Image` 의 `preload`/`fetchPriority`, `inlineCss`. Vercel API: 프로젝트 도메인 추가(`POST /v10/projects/{id}/domains`, `redirect`·`redirectStatusCode`), 도메인 설정 조회(`GET /v6/domains/{d}/config`), 환경변수·재배포 | — |
| 1 | 도메인: Vercel 프로젝트에 `wannabhomecare.com`, `www.wannabhomecare.com`(→ `wannabhomecare.com` 308) 추가. `next.config.ts` 의 `redirects`: **production 단계로 빌드할 때만** `wannabhomecare.vercel.app` → `NEXT_PUBLIC_SITE_URL` 같은 경로·쿼리로 308. 커밋별·브랜치 프리뷰 주소와 `/api/cron/*` 는 이동 안 함(`src/lib/host-redirects.ts`, 단위 테스트 + 로컬 production 빌드에서 Host 헤더로 확인) | 4c78803 |
| 2 | 검색: 사이트맵 9개 주소(메인 · 카테고리 6 · 방침 · 약관), `lastmod` = 마지막 커밋 날짜(Vercel 빌드에서 git 기록으로 확인). robots 에 `/api/` 차단 추가. 화면별 제목·설명 겹침 없음(테스트), canonical 은 `NEXT_PUBLIC_SITE_URL` 기준(metadataBase). OG: 카테고리는 상단 사진으로 만든 1200×630 JPG(`public/og/`, `npm run build:og`), 방침·약관은 자기 제목 + `og-image.png`. 구조화 데이터 테스트(아래) | 4c78803 |
| 3 | 개인정보처리방침 대조(아래), 시행일 2026-12-04 | 13d054a |
| 4 | 메인 속도: 첫 장 사진 `fetchPriority="high"`, 후기 캡처 `sizes` 를 실제 표시 너비로, **사이트 글자만 담은 글꼴 한 파일**(아래) | c1e5400 · a7a25fa |
| 5 | 기기 자동 점검 `tests/e2e/devices.mjs`(PC 크롬 · 아이폰 13 webkit · 픽셀 7), 캡처 28장 `docs/reports/phase-6/`, `docs/launch-checklist.md` 에 실제 기기 점검표·오픈 뒤 할 일. Codespace 에 WebKit 설치(`setup-codespace.sh` 에도 추가) | 26682ad |
| 6 | `npm run launch`(아래). `check:launch` 실패에 묶음(stage · sync · other) | 26682ad |

### 구조화 데이터 · 검색 값 확인

| 무엇을 | 결과 |
| --- | --- |
| LocalBusiness(HomeAndConstructionBusiness) | 주소는 `서울특별시` · `중구`까지(도로명·우편번호·좌표 없음), 전화 010-8368-2552, 지역 서울특별시 · 경기도 · 인천광역시, `sameAs` 인스타그램 · 카카오 채널 |
| 가격 · 평점 · 후기 수 | 없음(`priceRange` · `aggregateRating` · `review` · `offers` 없음 — 테스트) |
| Service · BreadcrumbList(카테고리 6) | JSON 파싱 · 주소 · provider `@id` 확인(테스트) |
| 검색 소유 확인 메타 | `NEXT_PUBLIC_GOOGLE_VERIFICATION` · `NEXT_PUBLIC_NAVER_VERIFICATION` 이 있으면 `google-site-verification` · `naver-site-verification` 으로 나감(설정 확인). 값은 2차에 넣음 |
| `llms.txt` | 주소가 `NEXT_PUBLIC_SITE_URL` 을 따름(지금 vercel.app, 오픈 때 도메인) |

### 개인정보처리방침 점검

받는 항목 대조 — 다른 곳 없음:

| 견적 폼(DB 열) | 방침 '1. 받는 개인정보' | 시트 | 알림 메일 |
| --- | --- | --- | --- |
| 성함 · 휴대폰 번호 | 필수 | 있음 | 있음 |
| 시·도 · 시·군·구 · 나머지 주소 | 필수(작업할 주소) | 있음 | 시·도 · 시·군·구만(국외 이전 Resend 항목과 같음) |
| 원하시는 날짜 · 공급 평수 | 필수 | 있음 | 있음 |
| 서비스 · 청소 형태 · 건물/업종 · 방·화장실·베란다 · 구조 · 함께 알아보는 견적 | 필수(고르신 견적 항목) | 있음 | 세부 항목 한 줄 |
| 요청사항 | 선택 | 있음 | 있음 |
| 현장 사진(최대 3장) | 선택 | 장수만 | 장수만 |

국외 이전 — 공식 문서로 다시 확인, 고칠 것 없음('초안' 표시는 그대로):

| 회사 | 방침의 값 | 확인한 근거 |
| --- | --- | --- |
| Supabase | 대한민국(서울) | Management API 프로젝트 지역 `ap-northeast-2` · https://supabase.com/docs/guides/platform/regions (ap-northeast-2 = Seoul) |
| Vercel | 미국 동부 워싱턴 D.C., 가까운 지점(예: 싱가포르) 거침 | 프로젝트 설정 `functionDefaultRegions: ["iad1"]`, 응답 헤더 `x-vercel-id: sin1::iad1::…` · https://vercel.com/docs/regions (iad1 = Washington, D.C., USA / sin1 = Singapore) |
| Google | 미국 등 Google 데이터센터 | https://www.google.com/about/datacenters/locations/ |
| Resend | 일본(도쿄) 발송 지역 | https://resend.com/docs/dashboard/domains/regions (Tokyo `ap-northeast-1`). 도메인을 만들 때(Phase 3 2차) 이 지역으로 만들고 API 로 다시 확인 |
| 연락처 링크 4개 | supabase.com/privacy · vercel.com/legal/privacy-policy · support.google.com/policies/contact/general_privacy_form · resend.com/legal/privacy-policy | 모두 200 |

고친 곳:

| 곳 | 전 | 후 | 이유 |
| --- | --- | --- | --- |
| 시행일 | 2026-11-30 | 2026-12-04 | 지시 |

정할 일(문구를 새로 짓지 않아 바꾸지 않음):

| 안건 | 지금 | 제안 |
| --- | --- | --- |
| 견적 폼 동의 문구 | "개인정보 수집·이용에 동의합니다 (필수) [내용 보기]" — 방침 링크는 있음. 항목·목적·보관 기간·거부할 권리는 폼에 직접 적혀 있지 않고 링크 안에만 있음 | 개인정보 보호법의 동의 받을 때 알릴 것(항목·목적·보관 기간·거부 권리와 불이익)을 체크 칸 위에 방침의 문장 그대로 짧게 보여 주기. 대표님이 정하시면 방침 문장만 옮겨 넣습니다 |
| 자동으로 남는 정보 | 방침 1절은 폼 항목만 적음. 접속 기록(IP 등)은 Vercel 항목에 "Vercel 의 보관 기간에 따릅니다"로만 있음. 사이트는 IP 를 DB 에 저장하지 않음(접수 횟수 제한은 서버 메모리에서만) | 1절에 '자동으로 남는 정보: 접속 기록(서버 운영사 보관)' 한 줄을 더할지 확인 |
| 보관 기간 '작업 끝난 날부터 1년' | 지우는 장치 없음 | 오픈 뒤 할 일로 적음(이번에 만들지 않음) |

### 메인 속도 (Lighthouse 12 모바일, 실제 주소 https://wannabhomecare.vercel.app, 3번씩)

| 화면 | 전 | 후 | 중간값 |
| --- | --- | --- | --- |
| 메인 `/` | 43 · 75 · 71 → **71** | 75 · 87 · 88 → **87** | 71 → 87 |
| `/clean` | Phase 2: 80 · 81 | 87 · 92 · 93 | 92 |
| `/aircon` | — | 81 · 93 · 84 | 84 |
| `/kirby` | — | 89 · 93 · 93 | 93 |
| `/grout` | — | 90 · 92 · 94 | 92 |
| `/coating` | — | 86 · 94 · 93 | 93 |
| `/newhome` | — | 86 · 91 · 93 | 91 |

각 묶음의 첫 번은 캐시가 비어 낮게 나옵니다. 메인 '후'의 값: FCP 2.1초 · LCP 2.6–2.8초 · TBT 300ms · CLS 0.

무엇이 효과가 있었나:

| 바꾼 것 | 결과 |
| --- | --- |
| 글꼴: Pretendard 동적 분할 17파일 422KB → 사이트 글자 756자만 담은 가변 글꼴 1파일 152KB(+ 원본에 없는 `│` 때문에 받는 분할 1개 17KB) | 원인 확인: 글꼴을 막고 재면 85. 이것이 가장 컸음 |
| 첫 장 사진 `fetchPriority="high"` (전에는 우선순위 Low 로 받음) | 71 → 75 |
| 후기 캡처 `sizes` 를 표시 너비로 | 받는 그림 크기 줄임 |
| `experimental.inlineCss` | **되돌림**: CSS 가 HTML 에 세 번 들어가 압축 HTML 이 28KB → 120KB |

- 새 글꼴 `Wannab Core Sans` 는 Pretendard Variable(SIL Open Font License 1.1)의 부분 집합입니다. 'Pretendard' 는 예약 글꼴 이름이라 고친 판은 다른 이름으로 냈고, 저작권 고지와 라이선스(`/fonts/OFL.txt`)를 함께 둡니다. 글자 모양은 같습니다(같은 화면 캡처 비교). 이 글꼴에 없는 글자(나중에 관리자에서 쓴 새 글자 등)는 원래의 Pretendard 가 그립니다.
- 화면 문구를 코드에서 바꾸면 테스트가 '글자 빠짐'을 알립니다. 그때 `npm run build:font`(fonttools 필요)로 다시 만듭니다.
- 디자인 · 문구 · 순서는 바꾸지 않았습니다. 견적 폼 늦게 불러오기는 목표를 넘어 하지 않았습니다(SEO 글자·견적 미리 고르기 흐름을 건드리지 않으려고).

### 기기 자동 점검 (`tests/e2e/devices.mjs`, 실제 주소)

| 기기 | 가로 스크롤 | 콘솔 에러 | axe 심각·중대 | 청소 영상 | 전화 · 카톡 링크 |
| --- | --- | --- | --- | --- | --- |
| PC 크롬(chromium 1440) | 0 | 0 | 0 | 재생 | `tel:01083682552` · `pf.kakao.com/_xbxajvX/chat`(새 창) |
| 아이폰 13 흉내(webkit) | 0 | 0 | 0 | 재생 | 같음 |
| 픽셀 7 흉내(chromium) | 0 | 0 | 0 | 재생 | 같음 |

- 화면 9개: 메인 · 카테고리 6 · 개인정보처리방침 · 관리자 로그인.
- 견적 접수 시험 1건(아이폰 흉내, 줄눈 길): '접수되었습니다' 확인 → DB 행 지움(사진 없음, 시트·메일은 이 배포에 설정이 없어 보내지 않음). 남은 시험 행 0.
- 캡처: `docs/reports/phase-6/<기기>-<화면>.webp` 28장.

### 오픈 전환 스크립트 `npm run launch`

| 명령 | 하는 일 |
| --- | --- |
| `npm run launch -- --plan` | 바꾸지 않고 보기: 점검 묶음별 실패 수, 도메인 상태, 바꿀 환경변수 |
| `npm run launch` | ① `check:launch` 에서 '단계' 한 줄 말고 실패가 있으면 목록을 보여 주고 멈춤 ② 두 도메인이 Vercel 에서 '설정 안 됨'이면 멈춤 ③ Vercel **production** 의 `NEXT_PUBLIC_SITE_STAGE=production` · `NEXT_PUBLIC_SITE_URL=https://wannabhomecare.com`(지금 production·preview 를 함께 가진 항목은 preview 로 좁히고 production 항목을 따로 만듦 — preview 값은 그대로) ④ 마지막 production 배포를 다시 빌드, READY 대기 ⑤ 실제 주소 확인(최대 5분 다시 봄): 도메인 200, `www` · `vercel.app` → 도메인 같은 경로 308, noindex 메타·헤더 없음, robots 허용 + 사이트맵 주소, 사이트맵 9개 모두 도메인, 미리보기 띠 · 예시 접수 목록 · 초안 배지 0, canonical, 인증서 두 개 |
| `npm run launch -- --allow=sync` | Phase 3 묶음(시트 · 메일 · 받는/보내는 주소 · 메일 도메인 인증) 실패만 예외. 사용자가 지시할 때만. 다른 값은 거부 |
| `npm run launch -- --rollback` | production 두 값을 preview(주소는 preview 환경과 같은 값)로 되돌리고 다시 배포, vercel.app 200 · noindex · 미리보기 띠 확인 |
| `npm run launch -- --verify` | 바꾸지 않고 ⑤만 |

1차 확인: `--plan` 은 '막는 줄 38(단계 제외) · 도메인 설정 안 됨'으로 멈춤, `--allow=foo` 는 거부, `--verify` 는 DNS 가 없어 해당 줄을 실패로 보여 줌. 바꾸는 부분(③–④)은 3차에 처음 실행합니다.

## 1차 · 검증

| 무엇을 | 결과 |
| --- | --- |
| lint · typecheck | 통과 |
| 단위 테스트 | 96개 통과(새 9개: 이동 규칙 preview 꺼짐 · production 켜짐 · 프리뷰/cron 제외, 사이트맵, 구조화 데이터, 제목·설명 겹침·OG 파일, 부분 집합 글꼴 글자 빠짐·이름·라이선스, check:launch 묶음) |
| build | 통과 |
| e2e 견적 3가지 길 · 카테고리 흐름 · 관리자(Phase 4) | 로컬 배포 빌드에서 통과 |
| e2e 기기 3종 | 실제 주소에서 통과(위 표) |
| 이동 규칙(로컬 production 빌드, Host 헤더) | `wannabhomecare.vercel.app/clean?x=1` → `https://wannabhomecare.com/clean?x=1` 308, `/` 308, `/api/cron/sync` 이동 없음(401), 커밋·브랜치 프리뷰 주소 200, 도메인 200. robots 허용·사이트맵 도메인, `index, follow` |
| 배포 4c78803 · 13d054a · c1e5400 · a7a25fa · 26682ad | 모두 READY, `/version.json` 커밋 일치, 단계 preview |
| 실제 주소 | `/` `/clean` `/privacy` `/robots.txt`(전체 차단 유지) `/sitemap.xml`(lastmod 있음) `/llms.txt` `/og/clean.jpg` `/fonts/wannab-core-sans.woff2` 200, 미리보기 띠 보임, 카테고리 `og:image` = `/og/clean.jpg`, 방침 `og:title` = "개인정보처리방침 \| 워너비홈케어" |
| 비밀값 | 커밋·리포트 0건(저장소 검사 통과) |

## 1차 · 가정 · 바꾼 점

- AI 연출 이미지로 만든 공유 이미지(컬비 · 줄눈 · 탄성 · 새집)는 자르지 않고 통째로 넣었습니다(오른쪽 아래 Gemini 표시를 남기려고). 남는 곳은 brand-900 바탕입니다. 실제 사진(청소 · 에어컨)은 사진 기준점에 맞춰 잘랐습니다.
- `next.config` 의 이동 규칙은 빌드할 때 단계를 읽습니다. 그래서 오픈 때 환경변수를 바꾼 뒤 **다시 빌드**해야 켜집니다(`npm run launch` 가 함).
- Vercel production 과 preview 가 한 항목으로 묶여 있던 `NEXT_PUBLIC_SITE_STAGE` · `NEXT_PUBLIC_SITE_URL` 은 오픈 때 나뉩니다(preview 값은 그대로).
- 프리뷰 주소는 Vercel 로그인 보호라 속도·기기 점검을 main 의 실제 주소(아직 미리보기 단계 · 검색 차단)에서 했습니다. 바꾼 것은 속도·검색 설정이고 화면은 같습니다.
- 메인 '30초 무료 견적' 늦게 불러오기는 하지 않았습니다(목표 달성, 견적 미리 고르기·SEO 글자 영향 피함).
- Codespace 에 WebKit 시스템 라이브러리를 설치했습니다(sudo, 이 컨테이너 안). 새 컨테이너에서는 `bash scripts/setup-codespace.sh` 가 설치합니다.

## 1차 · 오픈 뒤 할 일 (3차 위 목록으로 갱신)

| # | 할 일 | 누가 |
| --- | --- | --- |
| 1 | 구글 서치 콘솔 · 네이버 서치어드바이저에서 [소유 확인] 누르기 | 팀장님 |
| 2 | 두 곳에 사이트맵 제출: `https://wannabhomecare.com/sitemap.xml` | 팀장님 |
| 3 | 견적 요청 보관 기간(작업이 끝난 날부터 1년)이 지난 요청을 지우는 장치 — 지금 없음 | 개발 |
| 4 | Lighthouse 를 도메인으로 다시 재기, Vercel Cron 이 production 에서 잡혀 있는지 보기 | 3차에서 |
| 5 | (`--allow=sync` 로 열면) Phase 3 시트·메일 연결 | 개발 |
