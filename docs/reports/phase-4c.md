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
| 1 | 새 견적 휴대폰 알림 | 배포 확인 중 | (아래 커밋) | |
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

## 1. 새 견적 휴대폰 알림

견적 문의가 들어오면 대표님 휴대폰에 바로 알림이 갑니다. 무료 웹 표준(Web Push)이라 문자 · 알림톡처럼 건당 비용이 들지 않습니다.

### 만든 것

| 무엇 | 내용 |
| --- | --- |
| 키 | `scripts/gen-push-keys.mjs` 가 `.env.local` 에 없을 때만 VAPID 키 한 쌍을 만들었습니다(공개 87자 · 개인 43자, 값은 출력하지 않음). `--vercel` 로 Vercel 의 Production 에만 넣었습니다: 공개 키는 plain, 개인 키는 Sensitive. Preview · Development 에는 넣지 않았습니다. VAPID 연락처(subject)는 사이트 주소이고, 메일 주소는 넣지 않았습니다 |
| 보내는 곳 | Vercel 의 Production 배포에서만 보냅니다(`VERCEL_ENV=production`, 키 있음, `SYNC_DISABLED` 아님, 격리 서버 아님). 로컬과 프리뷰에서는 `.env.local` 에 키가 있어도 기기 목록조차 읽지 않습니다 |
| DB(`20261205000001_admin_push.sql`) | `admin_push_subscriptions` 표를 만들었습니다. RLS 를 켜고 정책은 두지 않아, 공개 키로는 읽기 · 쓰기 모두 안 됩니다. 기기는 10대까지이고, 앱과 DB 트리거 양쪽에서 막습니다. `quote_requests.push_sent_at` 칸도 더했습니다 |
| 알림 내용 | 제목은 `새 견적 문의`, 본문은 `<서비스> · <시/도> <시/군/구> · <평수>` 입니다. 평수는 `34` · `34평` · `84㎡` 같은 숫자 모양일 때만 넣습니다. 누르면 `/admin/requests/<id>` 가 열립니다. 알림 내용 함수는 견적 행에서 여섯 칸(id · 서비스 · 청소 종류 · 시/도 · 시/군/구 · 평수)만 받습니다 |
| 보내기 | 모든 기기에 동시에 보내고, 기기마다 5초를 넘기면 그만둡니다. 유효 시간은 24시간, 긴급도는 high 입니다. 404 · 410 이 오면 그 기기를 지웁니다. 다른 실패는 실패 횟수를 1 올리고, 성공하면 '마지막으로 보냄'을 적고 실패 횟수를 0 으로 둡니다. 기록에는 `[push] 구글 FCM 201` 처럼 서비스 종류와 응답 코드만 남깁니다 |
| 견적 접수 | `after()` 를 시트 · 메일과 따로 하나 더 두었습니다. 한쪽이 실패해도 다른 쪽은 그대로 갑니다. 한 대라도 받으면 `push_sent_at` 을 적습니다 |
| 아침 요약 | 하루 1번 Cron(`/api/cron/sync`)이 시트 · 메일보다 먼저, 따로 보냅니다. 견적접수 상태로 1시간 넘게(14일 안) 남은 문의가 있으면 `연락 전 견적 N건` 을 한 번 보냅니다. '알림 설정'에서 끌 수 있고, 같은 날 Cron 이 두 번 와도 한 번만 보냅니다(`push_digest_state`) |
| 휴대폰 쪽 | `public/admin-sw.js` 는 알림을 보여 주고 누르면 관리자 화면을 엽니다. `/admin` 으로 시작하는 같은 사이트 주소만 열고, 요청 가로채기와 캐시는 하지 않습니다. `public/admin.webmanifest` 는 이름 `워너비홈케어 관리자`, 짧은 이름 `워너비 관리자`, 시작 주소 · 범위 `/admin`, standalone 입니다. 색은 `theme-tokens.ts`, 아이콘 3개는 `build-assets.mjs --admin` 으로 로고에서 만들었습니다. manifest 는 관리자 화면에만 넣었습니다 |
| 화면 | 메뉴 고객 관리 › **알림 설정**(`/admin/alerts`)을 만들었습니다. 상태(켜짐 · 꺼짐 · 못 켬), 버튼 3개, 아이폰 · 앱 안 · 권한 막힘 안내, 알림 받는 기기 목록, 아침 요약 스위치가 있습니다. 대시보드에는 기기가 0대일 때 맨 위에 '알림 켜기' 띠가 보입니다. 견적 목록과 상세에는 '휴대폰' 표시를 더했습니다 |
| 배지(선택) | 알림이 오면 홈 화면 아이콘에 '견적접수' 건수를 표시하고, 견적 목록을 열면 지웁니다(Badging API, 지원하는 기기만) |

### 허용한 푸시 서비스(공식 문서로 확인)

서버는 아래 호스트의 https 주소만 저장하고 보냅니다. 그 밖의 주소는 저장도 발송도 하지 않습니다.

| 서비스 | 호스트 | 근거 |
| --- | --- | --- |
| 구글 FCM(Chrome · 안드로이드, 삼성 인터넷) | `fcm.googleapis.com` | Chrome for Developers 블로그 "Web Push Interoperability Wins" — Chrome · Samsung 브라우저의 구독 주소가 FCM 입니다 |
| 애플(Safari · 아이폰 홈 화면 앱) | `*.push.apple.com` | WebKit 블로그 "Meet Web Push" · "Web Push for Web Apps on iOS and iPadOS" — 방화벽을 쓰면 `*.push.apple.com` 을 허용하라고 합니다 |
| 모질라(Firefox) | `updates.push.services.mozilla.com` | MDN `PushSubscription.endpoint` 예시 · Mozilla autopush 문서 |
| 마이크로소프트(Edge 의 WNS) | `*.notify.windows.com` | Microsoft Learn "Windows Push Notification Services (WNS) overview" — 채널 주소의 도메인은 notify.windows.com 이고, 하위 도메인은 바뀔 수 있다고 합니다 |

- 삼성은 따로 적지 않았습니다. 삼성 인터넷은 FCM 을 씁니다(위 Chrome 블로그). 삼성 자체 푸시 호스트는 공식 문서를 찾지 못해 넣지 않았습니다.
- 사용자 이름이 들어간 주소, 포트 번호가 붙은 주소, 1000자가 넘는 주소는 막습니다. `fcm.googleapis.com.evil.example` 처럼 끝만 흉내 낸 주소도 막습니다(시험으로 확인했습니다).

### 정한 것 · 바꾼 점

- **권한 요청 순서:** 서비스 워커 등록과 권한 요청을 버튼을 누른 그 순간에 차례로 시작합니다. 그다음 등록이 끝나길 기다리고, 권한 → 구독 → 저장 순으로 갑니다. 아이폰은 권한 요청을 사용자가 직접 누른 동작 안에서만 받습니다(WebKit). 등록을 다 기다린 뒤 권한을 물으면 그 조건을 놓칠 수 있습니다.
- **'휴대폰' 표시의 네 번째 값:** 프롬프트의 '보냄 · 기기 없음 · 설정 전' 외에 '안 보냄'을 더했습니다. 설정과 기기가 있는데 보낸 기록이 없을 때만 씁니다(이 기능 전에 들어온 문의, 모든 기기가 받지 않은 경우).
- **격리 서버:** 알림을 보내지 않고, 기기를 서버 메모리에만 둡니다. 그래서 e2e 의 가짜 구독은 실제 DB 에 남지 않습니다. 시험 앞뒤로 실제 표의 기기 수가 같은지 확인합니다.
- **실제 키 비교:** Cron 이 쓰는 `push_digest_state` 는 비교에서 뺐습니다. 실제 주소의 Cron 이 시험 도중에 써도 비교가 틀리지 않게 하려는 것입니다. 시험은 이 키를 쓰지 않습니다.
- **정보 공개 범위:** `site_content` 는 공개 키로 읽을 수 있습니다. 그래서 `alerts`(아침 요약 켜짐 여부)와 `push_digest_state`(마지막으로 보낸 날짜)도 공개 키로 읽힙니다. 개인정보는 없습니다.

### 아침 9시쯤이 맞나 — Vercel Cron(Hobby)

- 일정은 `vercel.json` 의 `0 0 * * *` 입니다. UTC 0시, 곧 한국 9시입니다.
- Vercel 문서(Cron Jobs · Usage and pricing)를 보면, Hobby 는 하루 1번까지이고 정한 시각의 그 한 시간 안 어느 때에 돕니다. 문서의 예: "`0 1 * * *` 이면 1:00 – 1:59 사이".
- 그래서 실제로는 **한국 9시 – 9시 59분 사이**에 갑니다. 화면 문구 '아침 9시쯤'은 이 범위에 맞습니다.
- Cron 은 Production 배포에서만 돕니다. 실패해도 다시 하지 않고, 같은 실행이 두 번 올 수 있습니다. 두 번 오는 경우는 '같은 날 한 번만'으로 막았습니다.

### 시험에서 고친 것

- **헤드리스 Chromium 의 알림 권한:** 기본 헤드리스(헤드리스 셸)는 권한을 줘도 `Notification.permission` 을 늘 `denied` 로 알려 줍니다(`requestPermission()` 은 `granted`). 그래서 시험에서는 버튼이 꺼져 있었습니다. 알림 시험은 새 헤드리스(`channel: "chromium"`)로 돌립니다. 화면 문제가 아닙니다.
- **버튼이 늦게 풀리던 것:** 알림을 켠 뒤 '시험 알림 보내기' · 스위치가 한동안 꺼져 있었습니다. 저장 함수가 `revalidatePath` 를 불러, 로컬 HTTP/1.1 서버에서는 화면을 다시 받아 오는 요청이 링크 미리 받기 뒤에 밀렸기 때문입니다(0-1 과 같은 증상). 알림 설정 화면은 저장 함수가 돌려준 값으로 스스로 바뀌고, 관리자 화면은 열 때마다 새로 그리므로 `revalidatePath` 를 뺐습니다. 기기 버튼과 아침 요약 스위치도 따로 기다리게 나눴습니다.
- **글꼴:** 새 화면 글자(㎡ · ² · 곱 · 났)가 부분 집합 글꼴에 없어 `npm run build:font` 로 다시 만들었습니다(764자).

### 검증(로컬 · 격리 서버)

| 무엇을 | 결과 |
| --- | --- |
| lint · 타입 검사 | 통과 |
| 단위 시험 | 194개 통과. 새로 더한 것: `tests/push.test.ts` 16개, `tests/push-protocol.test.ts` 1개, `db-privacy` 3개 |
| 알림 글자에 개인정보 없음 | 가짜 성함 · 연락처 · 동 · 호수 · 요청사항 · 사진 경로 · 날짜가 알림 JSON 에 없습니다. 알림 내용 함수는 여섯 칸만 받습니다 |
| 평수 | `34` · `34평` · `약 34평` · `84㎡` · `84m2` 는 넣고, `30평대` · `모름` · `34평 아파트` · 전화번호 모양은 뺍니다(18가지) |
| 허용 목록 | http, 다른 호스트, 끝만 흉내 낸 호스트, 사용자 이름 · 포트가 붙은 주소, 1000자 초과는 저장도 발송도 하지 않습니다. DB 에 잘못 들어 있어도 보내지 않습니다(fetch 0번) |
| 보내지 않는 곳 | 키 없음 · 로컬(키가 있어도) · 프리뷰 · development · `SYNC_DISABLED=1` · 격리 서버에서는 기기 목록을 읽지 않고 0번 보냅니다 |
| 응답 처리 | 201 이면 성공 시각을 적고, 404 · 410 이면 기기를 지우고, 500 이면 실패 횟수를 1 올립니다. 5초 넘는 기기는 실패로 보고, 다른 기기를 기다리게 하지 않습니다. 기록 줄은 `[push] <서비스> <코드>` 모양뿐입니다 |
| 기기 10대 | 11번째는 "먼저 안 쓰는 기기를 지워 주세요". 이미 있는 기기는 다시 등록됩니다 |
| 프로토콜(바깥 통신 없음) | 이 컴퓨터 안의 가짜 푸시 서비스가 받은 본문을 브라우저 키로 풀면 보낸 알림과 같습니다(RFC 8291 aes128gcm). VAPID 서명(ES256)은 공개 키로 맞고, 다른 키로는 틀립니다. aud · sub · exp 도 확인했습니다. TTL 86400, Urgency high, Topic, Content-Encoding aes128gcm 도 맞습니다. 410 이면 기기를 지웁니다 |
| DB(실제 Supabase) | 표가 있습니다. 공개 키로는 읽기 · 넣기 · 고치기 · 지우기가 모두 거부됩니다. `push_sent_at` 은 공개 목록 뷰에 없습니다 |
| e2e `admin-alerts`(격리) | 21줄 통과: 꺼짐 → 켜기 → 켜짐(서비스 워커 범위 `/admin`, 기기 이름 PC · 안드로이드 휴대폰) → 시험 알림('시험 서버라 보내지 않음') → 아침 요약 끄기 · 켜기(`e2e:alerts` 에만, 실제 키 없음) → 대시보드 띠(기기 0대일 때만, 제목 바로 아래) → 목록 · 상세 '휴대폰 설정 전' → 끄기 · 지우기. 아이폰 안내 4단계, 못 켜는 브라우저, 카카오톡 안, 권한 막힘, 390 버튼 44px · 겹침 없음. 콘솔 오류 0, axe serious · critical 0. 실제 DB 의 기기 수는 시험 전후 모두 0대 |
| 설정 전 화면(격리가 아닌 로컬 서버, 읽기만) | '이 주소에서는 알림을 쓸 수 없습니다(설정 전).' 아래 버튼 2개와 스위치가 꺼져 있고, 기기 목록이 없고, 서비스 워커는 0. 콘솔 0, axe 0 |
| 격리 e2e 전체 | quote-flow · admin-content · admin-media · admin-category-media · admin-alerts 통과. 실제 키는 글자 그대로이고, 저장 안 된 키 8개(`alerts` 등)는 여전히 없습니다. `e2e:` 키 0, 시험 접수 0 · 공개 목록 0 |
| 공개 화면 manifest | 로컬에서 `/` 는 0개, `/admin/login` 은 `<link rel="manifest" href="/admin.webmanifest"/>` · `apple-mobile-web-app-title` 이 있습니다 |

### 캡처(`docs/reports/phase-4c/`, 시험 기기만 · 실제 문의 없음)

| 상태 | 390 | 1440 |
| --- | --- | --- |
| 켜짐 | `alerts-on-390.png` | `alerts-on-1440.png` |
| 꺼짐 | `alerts-off-390.png` | `alerts-off-1440.png` |
| 못 켜는 브라우저 | `alerts-unsupported-390.png` | `alerts-unsupported-1440.png` |
| 아이폰 안내(홈 화면 추가 전) | `alerts-iphone-guide-390.png` | `alerts-iphone-guide-1440.png` |
| 설정 전(프리뷰 · 로컬) | `alerts-unconfigured-390.png` | `alerts-unconfigured-1440.png` |
| 카카오톡 안 · 권한 막힘 | `alerts-in-app-390.png` · `alerts-denied-390.png` | — |

공개 화면 비교 기준: 1단계 배포 전 실제 주소(48de518)의 머리말 · 30초 무료 견적 · 개인정보처리방침 캡처와 글자를 `docs/reports/phase-4c/baseline-before/` 에 남겼습니다(`tests/e2e/public-baseline.mjs`). 6단계에서 같은 방법으로 비교합니다.

### 선택 항목

- Badging API 는 넣었습니다(위 '배지').
- Firefox 실제 구독(실제 푸시 서비스의 201)은 하지 않았습니다. 이 Codespace 의 Playwright 에 Firefox 가 설치되어 있지 않습니다. 실제 기기 확인은 '사용자가 할 일'로 넘깁니다.
