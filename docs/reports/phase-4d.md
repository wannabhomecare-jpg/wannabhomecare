# Phase 4d · 대표님 12/05 저녁 요청 3가지

대표님이 2026-12-05 저녁에 요청하신 세 가지를 반영합니다.

1. 견적: "3개는 평수가 필요없는 상품들이라 평수로 넘어가는거 빼주셔도 될거같아요" — 에어컨청소 · 줄눈 · 탄성코트
2. 머리말 위 띠: "365일 상담,작업 가능"
3. 컬비: (필터 네 장 사진과 함께) "컬비에 이런사진으로 전후사진 쓸수있으면 좋을거같아요"

상태: **진행 중**

## 사용자가 할 일

(마무리 때 채웁니다)

## 0. 확인 (2026-12-06)

| 무엇을 | 결과 |
| --- | --- |
| `git pull` · main | `8fbb824`, 깨끗함. 풀어 둔 `materials/photos/kirby/` 만 새로 생겼습니다(커밋하지 않게 `.gitignore` 에 더함) |
| 실제 주소 `/version.json` | `8fbb824` · production(= main) |
| 4c 진행표 · 보완 1 | 0 – 6단계 모두 '완료', 보완 1(관리자 저장 뒤 멈춤 전수 점검) 완료 |
| 컬비 사진 zip | `wannab-kirby-photo.zip` 을 풀어 `materials/photos/kirby/` 에 둠(README · 사진 3장). zip 과 사진은 커밋하지 않습니다 |
| 사진 메타데이터 | 세 장 모두 EXIF · XMP · ICC · IPTC 없음(sharp 로 확인) |
| `CLAUDE.md` 규칙 3줄 | 먼저 더함(견적 평수 · 띠 문구 · 컬비 필터 사진) |
| Next.js 문서 | `use-server.md` · `revalidatePath.md` · `getting-started/07-mutating-data.md` 를 읽음(아래) |

### README 에서 지킬 것

- `kirby-filters-before.jpg`(왼쪽 두 장, 먼지가 많이 묻은 필터)가 '전', `kirby-filters-after.jpg`(오른쪽 두 장)가 '후'입니다. 둘 다 1950×1560(5:4).
- `kirby-filters-full.jpg` 는 자르지 않은 원본입니다. 기록용이라 화면에는 쓰지 않습니다.
- 자르기와 형식 바꾸기만 한 실제 사진입니다. 더 자르거나 보정하지 않습니다. KIRBY 글자는 그대로 둡니다.
- 네 장의 순서(같은 자리를 네 번 민 것인지 등)는 아직 확인 전입니다. 화면에 '몇 번째' · '같은 자리' 같은 말을 쓰지 않습니다.

### Next.js 문서에서 확인한 것

- Server Action(`'use server'`)은 서버에서 돕니다. 받은 값은 서버에서 다시 검사해야 하고, 돌려주는 값은 브라우저로 갑니다(`use-server.md` "Security considerations", "Return values"). 견적 접수(`submitQuote`)가 이 방식이라, 평수 규칙도 화면과 서버 검증에 함께 넣습니다.
- `revalidatePath` 는 Server Function 에서 부르면 화면을 바로 새로 그리고, Route Handler 에서 부르면 다음 방문 때 새로 그립니다(`revalidatePath.md` "Good to know"). 카테고리 화면은 `revalidate = 60` 이라, 전·후 항목을 DB 에 넣으면 1분 안에 다음 방문부터 보입니다. 이번 컬비 스크립트는 2g 스크립트처럼 DB 만 바꾸고, 배포 뒤 확인은 1분 넘게 기다리며 다시 읽습니다.

### 지금 상태

| 무엇 | 값 |
| --- | --- |
| 견적 표(`quote_requests`)의 평수 칸(`area`) | `NOT NULL` + `quote_requests_area_check`: `CHECK (char_length(area) >= 1 AND char_length(area) <= 30)` |
| 평수가 빈 줄 | 0 (전체 1줄) |
| 시험 접수 줄(010-0000-0000) | 0 |
| 머리말 띠 글자 | `무료 견적` · `365일 상담 가능` · `·` · `010-8368-2552` (768px 이상에서만 보이는 띠. 360 · 390 에서는 원래 숨김) |
| `/kirby` 전·후 항목 | 0 (`before_after` 전체 14개) |

### 시작 때 화면 (격리 서버)

`tests/e2e/quote-area-shots.mjs` 로 찍었습니다(제출하지 않음). 비교용 PNG 는 `materials/raw/phase4d/start/`(커밋 안 함)에 있습니다.

| 화면 | 폭 | 결과 |
| --- | --- | --- |
| 서비스 선택 | 390 · 1440 | 찍음 |
| 청소(이사청소 · 아파트) 평수 화면 | 390 · 1440 | 찍음. '7단계 · 평수' |
| 새집증후군 평수 화면 | 390 · 1440 | 찍음. '2단계 · 평수' |
| 머리말 | 360 · 390 | 띠 안 보임 · 가로 스크롤 0 · 머리말 높이 56px |
| 머리말 | 768 · 1440 | 띠 한 줄 · 높이 36px · 잘림 0 · 가로 스크롤 0 · 가장 작은 글자 12px · 머리말 높이 104px |

### 평수(`area`)를 읽는 곳 전부

`grep` 으로 `area` · `평수` 를 모두 찾아 봤습니다(작업 사례의 `area_label`, 약속 카드의 `key: "area"`(수도권 전 지역), CSS 의 `safe-area` 는 다른 것이라 뺐습니다).

| # | 어디 | 무엇에 쓰는지 |
| --- | --- | --- |
| 1 | `src/lib/quote.ts` `stepsFor` · `isStepComplete` · `pruneAnswers` | 질문 순서(9번 평수), [다음] 가능 여부, 길에서 빠진 답 지우기 |
| 2 | `src/components/landing/QuoteWizard.tsx` | 평수 입력 화면, 진행 표시(단계 수), PC 오른쪽 '선택한 내용'의 평수 줄 · '이어서 … 여쭤봅니다' |
| 3 | `src/lib/quote-schema.ts` | 서버 검증(평수 1 – 30자 필수) |
| 4 | `src/app/actions/submit-quote.ts` | DB 에 저장 |
| 5 | `supabase/migrations/20261121000001_init.sql` | 칸 정의(`NOT NULL`, 1 – 30자) |
| 6 | `src/types/database.ts` | 칸 타입(`string`) |
| 7 | `src/app/admin/requests/page.tsx` | 견적 목록 '서비스' 칸의 `서비스 · 평수`(PC 표 · 휴대폰 카드), 문자 단추 문구 |
| 8 | `src/app/admin/page.tsx` | 대시보드 '먼저 연락할 견적'. 화면 글자에는 평수가 없고, 문자 단추 문구 값으로만 읽음 |
| 9 | `src/lib/leads.ts` `replyVars` · `fillTemplate` | 답장 문구의 `{평수}` |
| 10 | `src/lib/leads.ts` `requestAnswers` | 견적 상세 '답한 내용' · [내용 복사]의 `9. 공급 평수` |
| 11 | `src/components/admin/QuickContact.tsx` | 견적 상세의 문자 단추 문구(9번과 같은 함수) |
| 12 | `src/lib/push/content.ts` `quotePushMessage` · `src/lib/push/notify.ts` | 휴대폰 알림 본문 `서비스 · 시/구 · 평수`(평수가 숫자 모양일 때만 넣음) |
| 13 | `src/lib/sync/row.ts` `buildSheetRow` | 구글 시트 `공급 평수` 칸(Phase 3, 설정 전) |
| 14 | `src/lib/sync/mail.ts` `buildNotifyEmail` | 알림 메일 `공급 평수` 줄(Phase 3, 설정 전) |
| 15 | `src/lib/sync/index.ts` | 시트 · 메일용으로 읽는 칸 목록, [시험 보내기]의 시험 줄(평수 '시험') |
| 16 | `src/lib/source-stats.ts` · `src/components/admin/SourceStatsCard.tsx` | 대시보드 '견적 문의 어디까지 가나'의 평수 단계(답한 수). 평수를 '모든 손님이 지나는 질문'으로 둠 |
| 17 | `src/app/admin/replies/RepliesEditor.tsx` | 답장 문구 편집의 안내 · 미리보기(예시 값 `34평`) |
| 18 | `src/content/privacy.ts` | 개인정보처리방침의 수집 항목 '공급 평수' |
| 19 | 공개 목록(`src/lib/board.ts`, 공개 뷰) · 관리자 실시간 접수(`src/app/admin/live-board/page.tsx`) · 접수 완료 화면 | 평수를 읽지 않음 |
| 20 | 시험(`tests/quote.test.ts` · `source-stats.test.ts` · `push.test.ts` · `sync.test.ts` · `leads.test.ts`, e2e `quote-flow` · `source-stats` · `devices` · `live-sources` · `admin-leads`) | 평수 길 · 값 확인. 줄눈 길로 평수 화면을 지나는 e2e 가 4개 |
