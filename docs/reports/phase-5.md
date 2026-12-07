# Phase 5 · 인스타그램 최신 게시물 9칸

메인 화면의 인스타그램 구역에 `@wannab.homecare` 의 최신 게시물 9개를 보여 줍니다. 메타의 공식 'Instagram API with Unified Login' 으로 가져옵니다. 외부 위젯 · 유료 서비스 · 화면 긁어 오기 · 임베드 스크립트는 쓰지 않습니다.

상태: **완료** (2026-12-07 KST. 대표님이 Phase 4e 연결 링크로 18:28 에 연결했고, 메인에 게시물 9칸이 보입니다. 2차 확인은 아래 '2차'와 `docs/reports/phase-4g.md` 4단계. 1차는 2026-12-06.)

## 사용자가 할 일

| # | 누가 | 할 일 | 확인할 것 |
| --- | --- | --- | --- |
| 1 | 팀장님 | 메타 앱 값 3개(앱 ID · 앱 시크릿 · 구성 ID)를 `.env.local` 에 넣습니다. 채팅에는 붙이지 않습니다 | **끝남**(2026-12-06 확인: `META_APP_ID` · `META_APP_SECRET` · `META_LOGIN_CONFIG_ID` 있음. 이름 · 길이만 봄) |
| 2 | 팀장님 | 메타 개발자 화면 › 그 앱 › **앱 역할 › 역할** › Instagram 테스터 추가 → `wannab.homecare` | **끝난 것으로 봅니다**(12/7 4번 연결이 됐습니다) |
| 3 | 대표님 | 컴퓨터 또는 휴대폰 브라우저로 instagram.com 에 로그인 → **설정 › 웹사이트 권한 › 앱 및 웹사이트 › 테스터 초대** → 초대 **수락** | **끝남**(위와 같은 까닭) |
| 4 | 대표님 | 사파리 · 크롬으로 `https://wannabhomecare.com/admin` → 메뉴 사이트 설정 › **인스타그램** → **인스타그램 연결하기** → 메타 로그인 → **허용**(카카오톡 안에서 연 화면이 아니라 브라우저에서) | **끝남** — 관리자 단추 대신 Phase 4e 연결 링크로 12/7 18:28 연결(안드로이드 크롬). 18:28 첫 가져오기 9개 |
| 예비 | 팀장님 | 4번이 안 될 때만: 메타 앱 화면에서 만든 시스템 사용자 토큰을 `.env.local` 의 `INSTAGRAM_SEED_TOKEN` 에 넣고 이 프롬프트를 다시 실행합니다. 옮긴 뒤 `.env.local` 에서 `INSTAGRAM_SEED_TOKEN` 줄을 지워 주세요 | 리포트에 '계정 @wannab.homecare · 게시물 N개'만 찍힌다(토큰은 어디에도 남지 않는다) |

- 1차 실행에는 `INSTAGRAM_SEED_TOKEN` 이 없어 예비 길(나)은 건너뛰었습니다.
- 연결하면 그때부터 하루 한 번(아침 한국 9시대) 새 게시물을 가져옵니다. 바로 보고 싶으면 관리자의 **지금 새로 가져오기**(1분에 한 번)를 누릅니다.

## 먼저 읽어 주세요 — 공식 문서와 프롬프트가 다른 곳 · 위험

문서는 2026-12-06 에 로그인하지 않고 읽었습니다(근거 한 줄씩은 아래 '0. 공식 문서 근거').

1. **개발자 정책 §6** — "Don't use the Instagram Platform to simply display User Content, import or backup content, or manage Instagram relationships, without our prior permission." (DP, 2026-12-01 판). 게시물 9개를 보여 주는 이 기능이 이 문장에 걸릴 수 있습니다. 허락을 받는 길은 앱 심사입니다. 이번 지시에서 금지라 신청하지 않았습니다. 앱은 개발 모드 그대로이고, 대표님 본인 계정(테스터)의 게시물만 씁니다. 메타가 막거나 요청하면 관리자 **연결 끊기**로 바로 멈추고 지울 수 있습니다. 앱 심사를 할지는 팀장님 · 대표님이 정하실 일입니다.
2. **비즈니스 포트폴리오 분리** — FB 문서: 앱의 비즈니스 포트폴리오가 "needs to be separate from the business portfolio owned by your business client". 앱과 인스타그램 계정이 같은 포트폴리오에 있으면 연결이 문서와 다르게 움직일 수 있습니다. 4번이 안 되면 예비 길(나)을 씁니다.
3. **코드 교환의 `redirect_uri`** — Get started · Authentication 예시는 `client_id` · `client_secret` · `code` 만 보냅니다. 일반 로그인 흐름 문서(MF)는 "This argument is required and must be the same as the original request_uri" 라고 합니다. 로그인 화면에 보낸 것과 같은 `redirect_uri` 를 함께 보냅니다(둘 다 만족).
4. **로그인 주소 인자** — Get started 예시의 `display=popup` · `prompt=login` 은 '선택'이라 넣지 않았습니다(휴대폰에서 한 화면으로 열리게). FB 문서대로 `override_default_response_type=true` 를 넣고, 위조 방지용 `state` 를 더했습니다.
5. **캡션** — 게시물 필드 문서에서 `caption` 은 "Available for Instagram API with Facebook Login only" 로 표시돼 있습니다. 캡션이 안 와도 되게 만들었습니다(그때 대체 텍스트는 `인스타그램 게시물 N`).
6. **토큰 수명** — 프롬프트는 '만료되지 않음'이라고 했습니다. 문서는 "Defaults to never expire"(FB) 이면서 "Whether the access token expires depends on your configuration."(AU) 라고 합니다. 그래서 날마다 토큰 상태를 확인하고, 끝나는 날이 생기면 14일 전부터 관리자에 알립니다.
7. **데이터 삭제 안내 주소** — DD 문서: 앱 기본 설정에 "a data deletion callback instruction URL or a callback URL" 이 있어야 합니다(앱을 정식으로 바꿀 때). 메타 앱 설정은 바꾸지 않았습니다. 정식으로 바꿀 일이 생기면 팀장님이 넣어야 합니다.
8. 메타 앱 화면의 'API 연동 도우미'는 이 방식의 토큰을 "유효하지 않다"고 보일 수 있습니다(TS: "The helper works only with Instagram User access tokens from the Instagram API with Instagram Login"). 연결 상태는 관리자 › 인스타그램 화면으로 봐 주세요.

## 한눈에

- 메인: 연결돼 있고 옮겨 둔 게시물이 3개 이상일 때만 인스타그램 구역이 보입니다. 9 · 6 · 3개로 끊어 보여 줍니다(휴대폰 3×3, PC 한 줄). 지금 실제 주소는 연결 전이라 구역이 없습니다(시작 때와 같음).
- 사진은 메타 서버에서 한 번 내려받아 우리 저장소(`site-media` 의 `instagram/`)에 둡니다. 가운데를 정사각형으로 자르고 640px WebP 로 줄이기만 합니다(내용 보정 없음). 방문자 브라우저는 인스타그램 · 페이스북 서버를 부르지 않습니다.
- 칸을 누르면 그 게시물이 인스타그램에서 새 창으로 열립니다. 영상 · 여러 장 게시물에는 작은 표시가 붙습니다(영상은 재생하지 않고 대표 사진만).
- 관리자 › 사이트 설정 › **인스타그램**: '설정 전 · 연결 전 · 연결됨 · 다시 연결 필요' 네 가지 상태와 단추 **인스타그램 연결하기** · **지금 새로 가져오기** · **연결 끊기**.
- 하루 한 번(기존 Cron, 한국 9시대) 토큰 상태를 확인하고 새 게시물을 가져옵니다. 새 Cron 은 더하지 않았고, 아침 요약 · 시트 · 메일 동작은 그대로입니다(응답을 보낸 뒤 따로 돕니다).
- 접근 토큰은 DB 의 서버 전용 표에 AES-256-GCM 으로 암호화해서만 둡니다. 메타에 부르는 주소는 로그인 화면 · 코드 교환 · 계정 확인 · 게시물 목록 · 토큰 상태 다섯 가지뿐입니다.

## 0. 공식 문서 근거 (2026-12-06 읽음)

문서 주소: OV `…/instagram-platform/overview` · GS `…/instagram-api-with-unified-login/get-started` · AU `…/instagram-api-with-unified-login/authentication` · TS `…/instagram-api-with-unified-login/eligibility-and-troubleshooting` · FB `…/facebook-login/facebook-login-for-business` · MF `…/facebook-login/guides/advanced/manual-flow` · SE `…/facebook-login/security` · AT `…/facebook-login/guides/access-tokens` · IM `…/instagram-graph-api/reference/ig-user/media` · ME `…/instagram-platform/reference/instagram-media` · IC `…/instagram-platform/changelog` · GC `…/development/graph-api/changelog` · AM `…/development/build-and-test/app-modes` · DD `…/app-dashboard/data-deletion-callback` (모두 `https://developers.facebook.com/documentation` 아래), DT `https://developers.facebook.com/docs/graph-api/reference/debug_token/` · DE `https://developers.facebook.com/docs/facebook-login/access-tokens/debugging-and-error-handling` · NF `https://developers.facebook.com/docs/news-indexing/support/faq/` · ER `https://developers.facebook.com/docs/graph-api/guides/error-handling` · RL `https://developers.facebook.com/docs/graph-api/overview/rate-limiting` · TE `https://developers.facebook.com/terms/` · DP `https://developers.facebook.com/devpolicy/`.

| 항목 | 근거(원문 한 줄) | 문서 | 코드에서 |
| --- | --- | --- | --- |
| 방식 | "Instagram API with Unified Login is recommended for new integrations." | OV | 이 방식만 씀 |
| API 버전 | "The latest Graph API version is: v27.0" (v27.0, 2026-11-04) | GC · ME | `v27.0` 고정(`src/lib/instagram/config.ts`) |
| 로그인 주소 | `https://www.facebook.com/dialog/oauth?client_id=…&config_id=…&redirect_uri=…&response_type=code` — redirect_uri "Required. Your HTTPS redirect URL. It must match the redirect URL saved in Step 1.", response_type "Required. Set to code." | GS | 같은 인자 + 아래 두 가지 |
| 응답 방식 | "config_id has replaced scope (which should not be used), the response_type has been set to code … and override_default_response_type must be set to true." | FB | `override_default_response_type=true`, scope 없음 |
| state | "will be passed back to you, unchanged, in your redirect URI." | MF | 서명한 일회용 state(15분) |
| 돌아오는 주소 | "The full URI must be an exact match, including all parameters, with the exception of the optional state parameter" | SE | `https://wannabhomecare.com/api/instagram/callback` 고정 |
| 취소 | `YOUR_REDIRECT_URI?error_reason=user_denied&error=access_denied&error_description=Permissions+error.` | MF | '연결을 취소했습니다' 안내 |
| 코드 교환 | `GET https://graph.facebook.com/v27.0/oauth/access_token?client_id=…&client_secret=…&code=…` / redirect_uri "This argument is required and must be the same as the original request_uri" | GS · AU · FB / MF | 넷 다 보냄(위 '다른 곳' 3) |
| 토큰 종류 | "On success, your app receives a Business Integration System User Access Token." | GS | — |
| 토큰 수명 | "Defaults to never expire for the common offline server-to-server communication." / "Whether the access token expires depends on your configuration." | FB / AU | 날마다 상태 확인, 끝나는 날이 생기면 14일 전 알림 |
| 끊기는 경우 | "An access token also stops working if your client removes your app from their business portfolio or moves the Instagram account to another business portfolio." / "Facebook will not notify you that an access token has become invalid." | AU / DE | '다시 연결 필요' 상태 · 대시보드 카드 · 휴대폰 알림 |
| 계정 확인 | "Send a GET request to the /me/assigned_instagram_accounts endpoint. Your app needs the instagram_basic permission." | GS | `fields=id,username`, `wannab.homecare` 만 저장 |
| 게시물 목록 | "GET /<YOUR_APP_USERS_INSTAGRAM_USER_ID>/media" · media_type "Can be CAROUSEL_ALBUM, IMAGE, or VIDEO." · thumbnail_url "Only available on VIDEO media." | IM · ME | `fields=id,caption,media_type,media_url,thumbnail_url,permalink,timestamp`, `limit=25` |
| media_url 빠짐 | "Treat media_url as an optional field in your app and fall back to permalink or thumbnail_url when it is absent." (2026-07-30) | IC | 그림이 없는 게시물은 건너뛰고 다음 것으로 9개를 채움 |
| 토큰 상태 | debug_token: "You can just pass your app ID and app secret as the access_token parameter" · 시스템 사용자 예시 `"expires_at": 0` | AT · DT · NF | 하루 한 번, `expires_at` 0 = 끝나는 날 없음 |
| 오류 | "190 \| Access token has expired" (458 · 460 · 463 · 467) · "10 \| API Permission Denied" · "200-299" · 4 · 17 · 32 · 613 · 80002 | ER · RL | 190 · 10 · 200–299 → 다시 연결 필요. 호출 많음 · 연결 끊김은 상태를 바꾸지 않음 |
| 접근 수준 | "If your app only serves your Instagram professional account or an account you manage, Standard Access is all your app needs." | OV | 앱 심사 · 비즈니스 인증 하지 않음 |
| 개발 모드 | "Apps in Development mode can only request permissions from role users" | AM | 대표님 계정을 테스터로(사용자가 할 일 2 · 3) |
| 사진 주소 | "The CDN URL is privacy-aware and will not return the media when the content has been deleted or has expired." | OV | 우리 저장소로 옮겨 둠, 9개에서 빠지면 지움 |
| 데이터 보관 | "Delete all Platform Data as soon as reasonably possible … When retaining the Platform Data is no longer necessary for a legitimate business purpose" (Platform Terms §3.d, 2026-02-03 판) | TE | 9개만 둠 · 빠진 것 바로 지움 · '연결 끊기'로 전부 지움 |
| 개발자 정책 | §6 "Don't use the Instagram Platform to simply display User Content … without our prior permission." (2026-12-01 판) | DP | 위 '다른 곳' 1 |

Next.js 16.2.6 문서(`node_modules/next/dist/docs/`)도 먼저 읽었습니다: Route Handler(GET · POST 는 기본으로 캐시하지 않음), `after`(응답을 보낸 뒤 돌고, 그 길의 `maxDuration` 을 씀), `revalidatePath`(Route Handler 에서 부르면 다음 방문 때 새로 그림), `next/image`(기본 lazy, `sizes`, 품질 기본 75).

## 시작 때 상태(0단계)

- `main` = 실제 주소 = `4456013`(4c 보완 1), 작업 트리 깨끗. 같은 저장소에서 도는 다른 세션 없음.
- `.env.local`: `META_APP_ID`(16) · `META_APP_SECRET`(32) · `META_LOGIN_CONFIG_ID`(16) 있음. `INSTAGRAM_TOKEN_KEY` 는 없어서 무작위 32바이트로 만듦(44). `INSTAGRAM_SEED_TOKEN` 없음.
- 실제 주소 메인: 인스타그램 구역 없음. 시작 캡처 `phase-5/main-before-{390,1440}.webp`, 공개 화면 글자 · 머리말 · 견적 · 개인정보처리방침 기준 `phase-5/baseline-before/`.

## 연결된 뒤 · 토큰이 끊기면

- **연결 직후**: '연결됐습니다' 화면을 보낸 뒤 첫 가져오기가 돕니다(시험에서 4초 안팎). 메인은 1분 안에 바뀝니다(화면 캐시 60초).
- **날마다(한국 9시대)**: 토큰 상태 확인 → 게시물 목록 → 새 게시물의 사진만 옮김 → 9개에서 빠진 게시물은 줄과 사진을 지움 → 메인 새로 그림.
- **토큰이 끊기는 경우(문서)**: 대표님 비즈니스 포트폴리오에서 앱을 빼거나, 인스타그램 계정을 다른 포트폴리오로 옮길 때. 보안 문제로 메타가 끊을 때. 설정에 따라 끝나는 날이 있을 때. 메타는 따로 알려 주지 않습니다.
- **그때 보이는 것**: 관리자 › 인스타그램이 '다시 연결 필요'(이유는 쉬운 말과 메타 코드). 대시보드 맨 위에 '인스타그램 연결을 다시 해 주세요.' 카드. 알림을 켠 휴대폰에 '인스타그램 연결을 다시 해 주세요' 알림(하루 한 번까지). 메인은 마지막으로 가져온 게시물을 그대로 보여 줍니다.
- **누가 무엇을**: 대표님이 관리자 › 인스타그램 › **인스타그램 연결하기** → 로그인 → 허용. 그래도 안 되면 팀장님이 메타 앱 화면에서 앱 역할(테스터)과 비즈니스 포트폴리오 연결을 확인하고, 필요하면 예비 길(나)을 씁니다.
- **끝나는 날이 있는 토큰이면**: 14일 전부터 관리자 화면과 대시보드에 '곧 끝납니다'와 **인스타그램 연결하기** 단추가 보입니다.
- **그만두려면**: 관리자 › 인스타그램 › **연결 끊기** → 토큰 · 게시물 줄 · 옮긴 사진을 지우고 메인 구역이 숨겨집니다. 메타 쪽 허용까지 거두려면 instagram.com › 설정 › 웹사이트 권한 › 앱 및 웹사이트에서 앱을 지웁니다(메타 해제 호출은 허용된 다섯 가지 밖이라 만들지 않았습니다).

## 개인정보처리방침

바꾸지 않았습니다. 이유:
- 방문자 개인정보를 새로 처리하지 않습니다. 보여 주는 것은 사업자 본인 계정의 공개 게시물(사진 · 캡션 앞부분 · 게시 시각)이고, 방문자 브라우저는 메타 서버를 부르지 않습니다.
- 메타 약관 §4.b 의 '삭제 요청 방법'은 그 데이터의 주인인 대표님이 관리자 **연결 끊기**로 바로 지울 수 있습니다.
- 앱을 정식(Live)으로 바꿀 일이 생기면, 메타 앱 기본 설정에 데이터 삭제 안내 주소가 필요합니다(위 '다른 곳' 7). 그때 방침에 한 줄을 더할지 함께 보면 됩니다.

## 가정 · 프롬프트와 다르게 한 것

- **연결하기 단추**는 '연결 전' · '다시 연결 필요' · '연결이 곧 끝남'일 때만 보입니다. '연결됨'일 때 다른 계정으로 바꾸려면 **연결 끊기** 뒤 다시 연결합니다.
- **PC 칸 수**: 9개는 9칸, 6개는 6칸 한 줄, 3개는 3칸(폭을 줄여 너무 커지지 않게). 휴대폰은 늘 3칸씩.
- **영상 · 여러 장 표시**: 칸 오른쪽 위 작은 아이콘(재생 · 겹친 네모). 화면 읽기 프로그램에는 '영상' · '여러 장'과 '(새 창)'을 읽어 줍니다. 영상은 재생하지 않고 대표 사진만 씁니다.
- **지금 새로 가져오기 1분 제한**: 관리자가 누른 때만 셉니다(매일 가져오기 · 연결 직후 가져오기는 세지 않음).
- **사진 크기**: 640px 보다 작은 원본은 키우지 않습니다.
- **다시 연결 알림**: 휴대폰 알림은 실제 주소에서만, 하루 한 번까지 보냅니다(격리 서버 · 프리뷰는 보내지 않음). 대시보드 카드는 '다시 연결 필요'일 때와, 끝나는 날이 있는 토큰이 14일 안으로 들어왔을 때만 보입니다.
- **돌아오는 주소의 code**: 우리 코드는 주소를 기록하지 않습니다. 다만 Vercel 플랫폼의 요청 기록에는 콜백 주소(일회용 code 포함)가 남을 수 있습니다. code 는 한 번만 쓰이고 바로 토큰으로 바뀌어 다시 쓸 수 없습니다.
- **실제 주소 확인 중 한 가지는 값을 하나 만듭니다**: '로그인 뒤 [연결하기]가 메타 로그인 화면으로 가는지'를 보려면 서버가 15분짜리 일회용 연결 표시(`instagram_oauth_states`) 한 줄을 만듭니다. 공개 화면이 읽는 값이 아니고, 쓰이지 않으면 만료됩니다(다음 연결 때 하루 지난 표시는 지웁니다). 그래서 이 확인은 `LIVE_IG_CONNECT=1` 일 때만 돌고, 평소 `npm run test:e2e:live` 에서는 돌지 않습니다.
- **메타 앱 화면**에는 들어가지 않았고, 앱 설정 · 심사 · 게시 · 비즈니스 인증은 하지 않았습니다. 메타 · 인스타그램 계정으로 로그인하지 않았습니다.

## 바꾼 것

| 무엇 | 파일 |
| --- | --- |
| DB 표 3개(RLS 켬, 공개 정책 없음, anon · authenticated 권한 회수) | `supabase/migrations/20261206000001_instagram.sql`, `src/types/database.ts` |
| 메타 호출 · 고르기 · 암호화 · state · 가져오기 · 사진 옮기기 | `src/lib/instagram/` (config · crypto · state · pick · errors · graph · store · image · sync · rules · service · page) |
| 연결 주소 · 돌아오는 주소 · 새로 가져오기 주소 | `src/app/api/instagram/{connect,callback,sync}/route.ts` |
| 매일 가져오기(기존 Cron 안, 응답 뒤) | `src/app/api/cron/sync/route.ts` |
| 메인 구역 | `src/components/landing/v2/InstagramSection.tsx`, `src/lib/visibility.ts`(상수 `INSTAGRAM_CONNECTED` 지움), `scripts/check-launch.ts`(안내 문장) |
| 관리자 화면 · 메뉴 · 대시보드 카드 | `src/app/admin/instagram/`, `src/components/admin/AdminShell.tsx`, `src/app/admin/page.tsx` |
| 예비 길(나) · Vercel 값 넣기 | `scripts/instagram-seed.mjs`, `scripts/instagram-env.mjs` |
| 규칙 · 이름 | `CLAUDE.md`(비밀값 예외 12개, 인스타그램 규칙 2줄), `.env.example` |
| 글꼴 | 공개 화면에 새 글자 3자(끊 · 쓴 · 앱)가 생겨 글꼴 부분집합을 다시 만듦(`public/fonts/wannab-core-sans.woff2` 155,556 → 156,552 바이트) |
| 시험 | `tests/instagram.test.ts`(단위 25), `tests/e2e/admin-instagram.mjs`, `tests/e2e/lib/fake-meta.mjs`, `tests/e2e/instagram-perf.mjs`, `tests/e2e/live-instagram.mjs`, `tests/e2e/run-isolated.mjs` · `tests/e2e/lib/isolation.mjs`(시험 줄 · 사진 정리와 실제 줄 · 사진 비교), `package.json`(`test:e2e:admin` · `test:e2e:live` 에 더함) |
| 문서 | `docs/reports/phase-5.md`, `docs/ROADMAP.md`, `docs/launch-checklist.md`('인스타그램 (Phase 5)' 3줄, 시험 표 3줄) |

## 단계별 결과

| 단계 | 한 것 | 결과 |
| --- | --- | --- |
| 0 확인 | 저장소 · 실제 주소 상태, 값 이름 · 길이, 공식 문서 · Next 문서, 시작 캡처 | 끝(위 '시작 때 상태') |
| 1 DB | 마이그레이션 1개(표 3개: 연결 · 옮긴 게시물 · 일회용 연결 표시), 토큰 AES-256-GCM 암호화 | 적용(로컬 = 원격 `20261206000001`). 공개 키로 읽기 · 쓰기 거부(42501) |
| 2 가져오기 | 계정 확인 · 게시물 목록 · 고르기 · 사진 옮기기 · 9개에서 빠진 것 지우기 · 오류 구분 · 매일(기존 Cron) · `POST /api/instagram/sync` | 단위 시험 · 격리 시험 통과 |
| 3 연결 | 가(관리자 단추 → 메타 로그인 → 돌아오는 주소), 나(토큰 옮기기 스크립트), 연결 끊기 | 격리 시험 통과. 실제 토큰이 없어 나는 실제로 돌리지 않음 |
| 4 화면 | 메인 구역(DB 상태로), 관리자 › 사이트 설정 › 인스타그램, 대시보드 카드 | 격리 시험 · 캡처 |
| 5 실제 주소 | Vercel Production 값 4개, `main` 배포 `2ceeafd`, 읽기 확인 6가지 | 통과(아래 표) |
| 6 확인 | 단위 · 격리 · 성능 · 접근성 · 키보드 | 통과 |
| 7 마무리 | `test:e2e` · `test:e2e:admin` · `test:e2e:live` · 격리 · 문서 | 통과 |

## 확인

| 무엇을 | 결과 |
| --- | --- |
| lint · typecheck · build | 통과 |
| 단위 시험 `npm test` | 256/256(인스타그램 25: 고르기 · 칸 수 · 대체 텍스트 · 암호화 왕복/틀린 열쇠/고친 암호문 · state 만료/위조/두 번 쓰기 · 코드 교환 인자 · 다른 계정 거절 · 토큰 오류 → 다시 연결 필요 · 시험 주소 규칙) |
| 격리 시험 `admin-instagram`(가짜 메타 서버) | 21/21(아래 표) |
| `npm run test:e2e` | 16개 시험 모두 통과 + 격리 확인(실제 키 · 실제 연결 · 게시물 · 사진 그대로, 시험 줄 · 사진 0) |
| `npm run test:e2e:admin` | 14개 시험 모두 통과 + 격리 확인 |
| 성능(Lighthouse 모바일, production 단계 빌드, 5번씩) | 구역 없음 60 · 87 · 88 · 84 · 87 → **87**, 구역 9칸 85 · 86 · 85 · 85 · 86 → **85**. 2점 낮음(기준 3 이하). CLS 0.010 → 0.010(늘어난 값 0, 기준 0.02 이하). `phase-5/instagram-perf.json` |
| 접근성(axe) | 390 · 1440 메인 전체와 인스타그램 구역: 심각 · 중대 0 |
| 키보드 | '팔로우' 다음 Tab 9번이 9칸을 차례로 지남(390 · 1440) |
| 방문자 바깥 요청 | 인스타그램 · 페이스북 서버로 가는 요청 0(격리 · 실제 주소 모두) |
| 실제 주소 배포 | `2ceeafd` production READY, `/version.json` commit `2ceeafd…` · stage production |
| 실제 주소 인스타그램 읽기 확인 `live-instagram` | 6/6: 메인 390 · 1440 구역 없음(연결 전, 자리표시 없음) · `POST /api/instagram/sync` 401 · 401 · 돌아오는 주소 인자 없이 안내(noindex) · 틀린 state 400 · 저장 없음 · 로그인 없이 연결하기 401 · 로그인 뒤 관리자 '연결 전'과 연결하기 303 → `www.facebook.com/dialog/oauth`(client_id · config_id 가 `.env.local` 과 같음, redirect_uri · response_type=code · state 모양. 따라가지 않음) |
| `npm run test:e2e:live` | 통과(66개 확인, 위 `live-instagram` 5가지 포함) |
| 실제 관리자 읽기 확인 `live-admin-app` | 12/12 |
| 공개 화면 비교(시작 때 기준) | 20/20 같음: 메인 구역 순서 · 머리말 · 아래 고정 바 · 견적 첫 화면 · 개인정보처리방침 글자, 머리말 · 견적 · 개인정보처리방침 캡처 다른 값 0(390 · 1440) |
| Vercel 값 | `META_APP_ID` · `META_LOGIN_CONFIG_ID`(encrypted) · `META_APP_SECRET` · `INSTAGRAM_TOKEN_KEY`(sensitive) 모두 Production 만. Preview · Development 없음. `INSTAGRAM_SEED_TOKEN` · `INSTAGRAM_FAKE_META` 없음 |
| 비밀값 검사 | 값 11개를 추적 파일 788개 · 이 리포트 · 모든 커밋 메시지 · 시험 기록에서 찾음: 0곳 |
| 실제 주소에 쓴 값 | 연결하기 확인 때 일회용 연결 표시 1줄(15분 뒤 만료, 공개 화면이 읽지 않음). 그 밖 0 |

### 격리 시험 `admin-instagram` (마지막 실행)

| 무엇을 | 결과 | 값 |
| --- | --- | --- |
| 시작: 시험 줄 0 · 관리자 '연결 전'(안내 두 줄 · 연결 단추) · 메인은 자리표시(이 로컬 빌드는 미리보기 단계) | 통과 | 연결 전 · 메인 placeholder |
| 가: [인스타그램 연결하기] → 가짜 로그인 → '연결됐습니다' · 로그인 주소 인자 · 코드 교환 인자 | 통과 | client_id · config_id · redirect_uri · response_type=code · override_default_response_type=true · state(서명) / 교환 client_id · client_secret · code · redirect_uri |
| 가: 첫 가져오기(응답 뒤) → 시험 줄 9개 · 사진 9장 · 토큰 칸은 암호문 | 통과 | 3.9초 · 영상 2 · 여러 장 2 · 사진 9장(640px 정사각 WebP) |
| 가: 옮긴 사진은 가운데 정사각형 640px WebP | 통과 | webp 640×640 · 사진 정보 없음 |
| 메인(1440): 구역 9칸 · 우리 저장소 사진 200 · 게시물 링크 새 창 · 인스타그램 · 페이스북 요청 0 | 통과 | 9칸 · 사진 200 · 표시 4개 · 바깥 요청 0 |
| 메인(390): 구역 9칸 · 우리 저장소 사진 200 · 게시물 링크 새 창 · 인스타그램 · 페이스북 요청 0 | 통과 | 9칸 · 사진 200 · 표시 4개 · 바깥 요청 0 |
| 메인: 키보드로 '팔로우' 다음 9칸을 차례로 지나간다 · axe 심각 · 중대 0(390 · 1440) | 통과 | 390 Tab 9 · axe 0 / 1440 Tab 9 · axe 0 |
| 관리자 '연결됨': 계정 · 마지막으로 가져온 때 · 미리보기 9 · 단추 2개 | 통과 | 연결됨 · @wannab.homecare · 9개 |
| 새 게시물 1개 + [지금 새로 가져오기] → 맨 앞이 바뀌고 아홉 번째 줄 · 사진이 지워진다 · 1분 안에 또 누르면 안내 | 통과 | 2.1초 · 맨 앞 E2E100 · 빠진 것 009 줄 · 사진 삭제 · 두 번째는 '1분 뒤' 안내 |
| 토큰 만료(190/463) → '다시 연결 필요' · 대시보드 안내 · 메인 구역은 그대로 · 동기 주소는 CRON_SECRET 없이 401 | 통과 | 401 · 401 · reconnect · 게시물 9 · 대시보드 카드 · 메인 9칸 |
| 다시 연결(가) → 'connected' 로 돌아온다 | 통과 | connected · 가져오기 끝 |
| 취소로 돌아옴 → 안내 한 줄 · 연결 줄 그대로 | 통과 | '연결을 취소했습니다' · 다시 하는 방법 한 줄 |
| 다른 계정으로 로그인 → '다른 계정입니다' · 저장하지 않음 | 통과 | 다른 계정 · 연결 줄 그대로 |
| state: 다시 쓰면 · 위조하면 거부 · 인자가 없으면 '설정용 주소' 한 줄(noindex) | 통과 | 다시 쓰기 400 · 위조 400 · 인자 없음 200(noindex) · code 만 200 |
| 쿠키 없이 돌아와도 연결된다(아이폰 홈 화면 앱처럼 다른 창) · 로그인 없이 [연결하기]는 401 | 통과 | 쿠키 0 인 창에서 연결됨 · 로그인 없이 401 |
| [연결 끊기] → 연결 줄 0 · 게시물 줄 0 · 사진 0 · 메인은 자리표시로(미리보기 단계) | 통과 | 줄 0 · 사진 0 · 메인 placeholder |
| 나: 토큰 옮기기 스크립트 → 계정 이름 · 게시물 수만 출력 · 메인 구역 9칸 | 통과 | 계정 @wannab.homecare 연결을 저장했습니다(암호화) — 시험 줄. / 첫 가져오기: 게시물 9개(새로 옮김 9개). |
| 나: 다른 계정의 토큰 → 저장하지 않고 멈춤 | 통과 | 다른 계정입니다(wannab.homecare 가 아님). 저장하지 않았습니다. |
| 코드가 부른 메타 주소는 로그인 · 코드 교환 · 계정 확인 · 게시물 목록 · 토큰 상태 · 사진뿐 | 통과 | /dialog/oauth · /graph/v27.0/oauth/access_token · /graph/v27.0/me/assigned_instagram_accounts · /graph/v27.0/<id>/media · /img/<id>.jpg |
| 실제 instagram/ 사진 수 그대로 · 콘솔 오류 0 | 통과 | 실제 사진 0장 · 콘솔 0 |
| 시험 줄 · 사진 정리 | 통과 | 지움 15줄 · 9장 → 남은 연결 0 · 게시물 0 · 표시 0 · 사진 0 |

캡처(모두 격리 서버 · 시험 그림): `phase-5/instagram-section-{1440,390}.webp` · `phase-5/admin-instagram-{before,connected,reconnect}-390.webp`. 연결 뒤 실제 주소 캡처 `instagram-live-{1440,390}.webp` 는 2차 실행에서 찍습니다.

## 2차 (2026-12-07 · Phase 4g 4-3 에서)

| 무엇을 | 결과 |
| --- | --- |
| 연결 | 12/7 18:28:03 KST `@wannab.homecare` · 연결 길 '대표님'(링크) · 첫 가져오기 18:28:11 · 게시물 9개 · 오류 없음 |
| 메인 390 · 1440 | 9칸(휴대폰 3×3, PC 한 줄) · 사진은 우리 저장소(`site-media/instagram/`) 200 · 링크는 `https://www.instagram.com/…` 새 창 |
| 칸을 누르면 | 새 창이 그 게시물 주소로 열린다(시험에서는 새 창의 인스타그램 화면을 불러오지 않고 주소만 확인) |
| 바깥 요청 · 콘솔 | 방문자 화면이 인스타그램 · 페이스북으로 보낸 요청 0 · 콘솔 오류 0 |
| 보호 | 동기 주소 CRON_SECRET 없이 401 · 돌아오는 주소 틀린 state 400(저장 없음) · 연결 단추 로그인 없이 401 |
| Lighthouse 메인(모바일) | `docs/reports/phase-4g.md` 5단계 표 |
| 캡처 | `instagram-live-{390,1440}.webp`(이 폴더) · `docs/reports/phase-4g/instagram-{390,1440}.webp` |

- 확인 방법: `BASE_URL=https://wannabhomecare.com node --env-file=.env.local tests/e2e/live-instagram.mjs`(읽기만).

## 확인 주소

- `https://wannabhomecare.com/` — 아래쪽(고객 후기 다음)에 인스타그램 게시물 9칸.
- `https://wannabhomecare.com/admin/instagram` — 로그인 뒤 '연결 전'과 **인스타그램 연결하기**.
- `https://wannabhomecare.com/version.json` — 배포된 커밋.

## 커밋

`e1c7f16`(표 · 가져오기, 0–2단계) · `949f238`(연결 길, 3단계) · `19a4232`(메인 구역 · 관리자 화면, 4단계) · `18364c5`(격리 시험 · 성능 · 실제 주소 확인 스크립트, 6단계) · `80f12d8`(Vercel 값 넣기 스크립트, 5단계) · `2ceeafd`(마지막 캡처 · 성능 결과) — 모두 `main` 에 배포. 이 리포트 · 로드맵 · 점검표는 그다음 문서 커밋.

## 다음 단계 제안

1. (끝남, 2026-12-07) 2차 확인 — 위 '2차'.
2. 개발자 정책 §6 과 포트폴리오 분리(위 '다른 곳' 1 · 2)는 팀장님이 메타 앱 화면에서 보고 정해 주세요. 앱 심사를 하기로 하면 따로 지시해 주세요.
3. 격리 시험에 '하루 한 번 경로'(토큰 상태 확인 → 다시 연결 필요)를 더할 수 있습니다. 지금은 단위 시험으로만 확인합니다.
