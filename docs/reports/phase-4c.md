# Phase 4c · 문의를 놓치지 않는 기능

홈페이지로 들어온 견적 문의가 계약으로 이어지게 돕는 기능 다섯 가지입니다. 대표님 요청이 아니라 프리즘이 따로 더해 드리는 기능입니다. 기한은 2026-12-06(일) 밤입니다.

상태: **진행 중** (2026-12-05 시작)

## 사용자가 할 일

| # | 할 일 | 누가 | 결과 |
| --- | --- | --- | --- |
| 1 | (1단계 배포 뒤 적음) | | |

## 진행표

| 단계 | 내용 | 상태 | 커밋 | 끝난 시각(KST) |
| --- | --- | --- | --- | --- |
| 0 | 확인 · 문서 근거 · 규칙 추가(CLAUDE.md) | 완료 | (0-1 과 함께) | 12-05 |
| 0-1 | 시험 데이터 격리 확인 · 로컬 '견적 프리셋' 시간 초과 · 격리 서버 첫 화면 | 완료 | (아래 커밋) | 12-05 |
| 1 | 새 견적 휴대폰 알림 | 대기 | | |
| 2 | 바로 답하기 | 대기 | | |
| 3 | 어디서 오셨나 | 대기 | | |
| 4 | 안내 띠 · 채널 주소 | 대기 | | |
| 5 | 작업 사례 | 대기 | | |
| 6 | 마무리 | 대기 | | |

## 0. 확인 (2026-12-05)

### 시작 상태

| 무엇 | 값 |
| --- | --- |
| Phase 2g 진행표 | 0 – 8단계 · 보완 1 · 보완 2 모두 '완료' |
| `main` · 실제 주소 | `main` 깨끗함, 971e4e0 = 실제 주소 `/version.json`(production) |
| `env-check` · `check-access` | 통과(값은 출력하지 않음). Vercel Hobby · 프로젝트 1개, Supabase free · 활성 1 |
| 알림 받는 기기 | 0대(표 `admin_push_subscriptions` 없음) |
| `.env.local` 의 `WEB_PUSH_PUBLIC_KEY` · `WEB_PUSH_PRIVATE_KEY` | 둘 다 없음 |
| 견적 요청 | 1건(견적접수 1). 시험 접수(010-0000-0000) 0건 |
| `site_content` 의 `reply_templates` · `notice_bar` · `channels` · `alerts` | 모두 없음. `e2e:` 키 0개 |

### 규칙 추가 (`CLAUDE.md`)

프롬프트대로 다섯 줄을 고치거나 더했습니다.

- 비밀값 예외에 `WEB_PUSH_PRIVATE_KEY`를 더했습니다(Vercel 에 Sensitive, Production 만). 예외는 이제 10개입니다.
- 알림과 문자 문구의 기본값에는 개인정보를 넣지 않는다는 줄을 더했습니다.
- 작업 사례에는 실제 사진만 쓴다는 줄을 더했습니다.
- e2e 는 격리한 값만 다룬다는 줄을 더했습니다.
- 방문 통계의 '들어온 곳'은 묶음 이름만 받는다는 줄을 더했습니다.

### 문서 근거 (기억으로 쓰지 않음)

| 무엇 | 근거 | 이 작업에 쓴 것 |
| --- | --- | --- |
| `web-push` | `node_modules/web-push/README.md` (4.0.0, npm 2026-11-06) | `generateVAPIDKeys()`. `sendNotification` 옵션: `vapidDetails{subject, publicKey, privateKey}`, `TTL`(초, 기본 4주), `urgency`(very-low · low · normal · high), `topic`(32자, URL-safe Base64), `timeout`(소켓 타임아웃), `contentEncoding`(기본 aes128gcm). 결과 · 오류 모두 `statusCode` · `headers` · `body`. subject 는 `https:` 또는 `mailto:`. `https://localhost` 는 Apple 이 거부합니다. `generateRequestDetails()` 로 같은 요청을 만들 수 있습니다 |
| Push API | MDN Push_API · PushManager.subscribe | 받으려면 활성 서비스 워커가 있어야 합니다. 구독은 HTTPS 에서만 됩니다. `userVisibleOnly: true` 여야 합니다(Chrome · Edge 는 아니면 거부). `applicationServerKey` 는 P-256 공개 키(Base64 문자열 또는 ArrayBuffer)입니다 |
| Notifications API | MDN Notifications_API | 권한 요청은 사용자 동작(클릭)을 처리할 때만 합니다 |
| 서비스 워커 범위 | MDN ServiceWorkerContainer.register | 기본 범위는 스크립트가 있는 폴더입니다. 그보다 넓으면 `Service-Worker-Allowed` 헤더가 필요합니다. `/admin-sw.js` 는 `/` 폴더라 `/admin` 범위로 등록할 수 있습니다 |
| 알림 누르기 | MDN Clients.openWindow · WindowClient | 같은 출처만 열 수 있습니다. Firefox 는 `notificationclick` 에서만 새 창을 엽니다. 이미 열린 창은 `focus()` · `navigate()` 로 씁니다 |
| 배지 | MDN Badging_API · WebKit 블로그 | 워커에서 `setAppBadge` · `clearAppBadge` 를 쓸 수 있습니다(HTTPS, 지원 브라우저 제한). iOS 16.4 홈 화면 웹 앱이 지원합니다 |
| 아이폰 | WebKit "Web Push for Web Apps on iOS and iPadOS"(2023-02-16) · "Meet Web Push"(2022-06-07) | iOS · iPadOS 16.4 이상, 홈 화면에 추가한 웹 앱만 됩니다. 권한 요청은 직접 누름에 응답해서만 합니다. manifest 의 display 는 standalone 또는 fullscreen 이어야 합니다. 공유 → 'Add to Home Screen'. 받을 때마다 알림을 보여야 하고, 어기면 구독이 취소됩니다(보이지 않는 알림 금지). `*.push.apple.com` 을 허용합니다. Apple Developer 문서는 이 환경에서 본문이 읽히지 않아(제목만) WebKit 글로 확인했습니다 |
| Vercel Cron | vercel.com/docs/cron-jobs · usage-and-pricing · manage-cron-jobs | Hobby 는 하루 1번까지입니다. 시각은 정확하지 않습니다("`0 1 * * *` 이면 1:00 – 1:59 사이"). 시간대는 UTC 입니다. production 배포에서만 돌고, `Authorization: Bearer <CRON_SECRET>` 를 보냅니다. 실패해도 다시 하지 않고, 같은 실행이 두 번 올 수 있습니다 |
| 푸시 서비스 호스트 | Chrome 블로그 "Web Push Interoperability Wins" · MDN PushSubscription.endpoint · autopush 문서 · WebKit 블로그 · Microsoft WNS 개요 | 1단계 허용 목록에 적었습니다 |
| 네이버 검색광고 자동 추적 파라미터 | 공식 도움말(saedu.naver.com · ads.naver.com · searchad.naver.com)을 이 환경에서 읽지 못했습니다(가져오기 도구가 네이버 도메인을 막음). searchad-apidoc 은 빈 화면이었습니다 | 널리 알려진 이름으로 정하고 '확인 필요'로 적었습니다(3단계) |
| Next.js 16 | `node_modules/next/dist/docs/` — generate-metadata(`manifest` · `appleWebApp`) · after · revalidatePath | `manifest` 는 `<link rel="manifest">` 가 되고, `appleWebApp.title` 은 `apple-mobile-web-app-title` 이 됩니다. `after` 는 응답 뒤에 돌고, 오류가 나도 돌며, 경로의 최대 시간까지 갑니다. Route Handler 의 `revalidatePath` 는 다음 방문 때 새로 그리고, `'layout'` 이면 그 아래 화면을 모두 새로 그립니다 |

## 0-1. 시험 데이터 격리

격리는 보완 1 에서 만든 것(`SITE_CONTENT_NS=e2e`)을 그대로 쓰고, 모자란 것만 더했습니다.

| 확인 | 결과 |
| --- | --- |
| e2e 서버의 전용 환경변수 | `SITE_CONTENT_NS=e2e` 하나입니다(`npm run test:e2e` 가 `SYNC_DISABLED=1` 과 함께 띄움). Vercel 환경변수 15개에 `SITE_CONTENT_NS` 는 없습니다(이름만 확인) |
| `site_content` | 격리 서버에서만 `e2e:<키>` 로 읽고 씁니다(`contentKey`). 시작할 때 실제 키를 복사하고, 끝나면(실패해도) 지웁니다 |
| 견적 접수 | 격리 서버에서는 `visible_on_board=false` 로 저장합니다. 끝날 때 시험 접수 0건 · 공개 목록 0건을 확인합니다 |
| 작업 사례 | 5단계에서 `is_test` 로 더합니다 |
| 실제 키 검사 | e2e 마지막에 실제 키를 글자 그대로 비교합니다. 지켜볼 키에 `alerts` · `reply_templates` · `notice_bar` · `channels` 를 더했습니다(없던 키는 끝난 뒤에도 없어야 합니다) |
| 값을 쓰는 시험 | 실제 주소 · `*.vercel.app` · 격리 서버가 아닌 곳이면 멈춥니다(`assertWriteTarget`, 종료 코드 2) |
| 값이 없을 때(실제 배포) | `tests/content-ns.test.ts` 4개가 확인합니다. 값이 없으면 키가 그대로이고, Vercel 에서는 값이 있어도 쓰지 않습니다 |

### 고친 것 1 · 로컬에서만 '견적 프리셋: 청소'가 30초를 넘기던 문제

- **원인:** 시험이 화면을 열 때 `networkidle`(0.5초 동안 요청 없음)을 기다렸습니다. 로컬 `next start` 는 HTTP/1.1 입니다. 같은 화면을 연달아 열면, 머리말 링크의 미리 받기 요청(`?_rsc=`, `next-router-prefetch: 1`) 28개가 브라우저 안에서 멈춥니다. 약 28초 뒤에는 브라우저가 그 요청들을 취소합니다(`ERR_ABORTED`).
- **서버는 정상입니다:** 같은 요청을 curl 로 보내면 서버가 5 – 30ms 에 답합니다. 격리가 아닌 보통 로컬 서버에서도 똑같이 생기고, 실제 주소(HTTP/2)에서는 생기지 않습니다.
- **화면 문제가 아닙니다:** 미리 받기는 손님에게 보이는 것이 아닙니다. 실제 주소에서는 같은 시험이 통과합니다. 그래서 화면은 고치지 않았습니다.
- **고친 것:** `tests/e2e/lib/ready.mjs` 에 `gotoReady` 를 만들었습니다. 불러오기가 끝나고(`load`) 누를 요소가 React 에 연결될 때(hydration)까지 기다립니다. 그 뒤 조용해지길 1.5초만 기다리고, 넘어도 실패로 보지 않습니다. Playwright 도 `networkidle` 을 시험에 쓰지 말라고 합니다(DISCOURAGED, `playwright-core` 타입 문서). `category-flow` 에서 7곳을 바꿨습니다.
- **결과:** 로컬 서버에서 `category-flow` 25/25 가 통과합니다. 전에는 '견적 프리셋: 청소'가 실패했습니다.

### 고친 것 2 · 격리 서버의 첫 화면

- **원인(보완 2):** 빌드할 때 만든 화면은 실제 키로 그린 것입니다. 그 화면이 시험의 첫 요청에 한 번 나갔습니다(카테고리 화면은 60초 캐시).
- **고친 것:** `run-isolated` 가 서버를 띄운 뒤 두 가지를 하고 나서 시험을 시작합니다.
  1. 화면 HTML 의 빌드 id 가 `.next/BUILD_ID` 와 같은지 봅니다. 같은 포트에 예전 서버가 떠 있으면 멈춥니다.
  2. `POST /api/e2e` 로 공개 화면 캐시를 비웁니다(`revalidatePath('/', 'layout')`). 이 요청은 격리 서버에서만 되고, 실제 배포 · 프리뷰에서는 404 입니다. 그다음 화면 8개를 두 번씩 열어 `e2e:` 값으로 새로 그리게 합니다.

### 검증

| 무엇을 | 결과 |
| --- | --- |
| lint · 타입 검사 · 단위 시험 | 통과(174개) |
| `npm run test:e2e`(빌드 + 격리 시험 4개) | 통과. '이번 빌드를 내보냄' · '공개 화면 8개 새로 그림' 줄 통과. 실제 키 6개 글자 그대로, 저장 안 된 키 8개(`hero_slides` · `promise_section` · `alerts` · `reply_templates` · `notice_bar` · `channels` 등)는 그대로 없음. `e2e:` 키 남음 0, 시험 접수 0 · 공개 목록 0 |
| 로컬 `category-flow` | 25/25 통과 |
