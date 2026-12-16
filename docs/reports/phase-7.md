# Phase 7a · 넘기기 문서 고치기 (같은 계정 그대로)

상태: **완료** (2026-12-16). 문서만 바꿨습니다. 코드 · 설정 · 권한 · 비밀값은 바꾸지 않았습니다. 토큰 폐기 · Codespace 삭제 · 비밀번호 변경은 하지 않았고, 순서만 적었습니다.

## 사용자가 할 일

| # | 누가 | 할 일 | 언제 |
| --- | --- | --- | --- |
| 1 | 팀장님 · 대표님 | `docs/handover/account-transfer.md` 의 '넘기는 날' 1 – 8 을 합니다. 대표님 휴대폰으로 각 서비스에 직접 들어가 보고, '계정 · 로그인 안내' PDF 를 드립니다 | 넘기는 날 |
| 2 | 대표님 | GitHub 설정에서 2단계 인증이 켜져 있는지 봅니다(토큰으로 읽을 수 없어 사람 확인 필요) | 넘기는 날 |
| 3 | 팀장님 | 같은 문서의 '무상 수정 기간이 끝나는 날' 1 – 4 를 순서대로 합니다 | 무상 수정이 끝나는 날 |

## 사이트용인데 `.env.local` 에만 있는 값

**없음.** 사이트 코드가 읽는 이름 24개가 모두 Vercel Production 에 있습니다. Codespace 를 지워도 사이트가 쓰는 값은 사라지지 않습니다.

## 0단계 · 확인 (읽기만)

### 배포 · 파일

| 무엇을 | 결과 |
| --- | --- |
| main 과 실제 주소 `/version.json` | 둘 다 `6e37e92`(stage production). 같음 |
| `docs/handover/` 파일(시작 때) | `account-transfer.md` · `owner-guide.md` · `work-summary.md` · `워너비홈케어-관리자-사용-안내.pdf` · `img/` |

### 주인이 한 계정으로 이어지는지

토큰으로 읽을 수 있는 만큼 이름 · 종류만 봤습니다. 메일 주소는 출력하지 않았고, 같은지만 참 · 거짓으로 비교했습니다.

| 서비스 | 읽은 것 | 팀장님 확인 사실과 |
| --- | --- | --- |
| GitHub | 저장소 주인 = 사용자 계정 `wannabhomecare-jpg` · 공개 · 기본 브랜치 `main` | 일치 |
| Vercel | 토큰 사용자 = `wannabhomecare-jpg`, GitHub 로 가입한 계정. 프로젝트는 그 사용자의 기본 개인 팀(처음부터 Hobby, 주인 권한)에 있고, 토큰이 보는 팀은 1개. 프로젝트 Git 연결 = `wannabhomecare-jpg/wannabhomecare` 의 `main` | 일치 |
| Supabase | 조직 1개(`wannabhomecare-jpg's Org`, 무료). 구성원은 `wannabhomecare-jpg`(Owner) 1명. 프로젝트 `wannabhomecare` · 서울 · 정상 | 일치 |
| 계정 메일 | Vercel 계정 메일 · Supabase 주인 메일 = 알림 메일을 보내는 대표님 구글 계정(`GMAIL_USER`)과 같음. GitHub 주 메일은 이 Codespace 토큰 권한으로 읽을 수 없음 | 일치 |
| 구글 클라우드 · 시트 | 서비스 계정 키로 프로젝트 권한 · 시트 주인을 읽어 보려 했으나 403(권한 없음) | 읽을 수 없음 → 팀장님 사실 따름 |
| 가비아 · 메타 · 카카오 · 검색 등록 | 읽을 토큰이 없음. 가비아는 공개 조회(RDAP)로 등록 대행사만 확인(Gabia, Inc.) | 읽을 수 없음 → 팀장님 사실 따름 |

- 결론: 다르게 보인 칸 **0개**. 그래서 넘기기 안내의 주인 칸은 모두 '대표님 계정'입니다.
- 2단계 인증: GitHub 설정은 토큰으로 읽을 수 없어 '넘기는 날' 확인 항목에 넣었습니다. 계정 보안 설정의 자세한 값은 공개 저장소라 이 리포트에 적지 않았습니다.

### 환경변수 이름 비교 (이름만)

| 나눔 | 이름 | 수 |
| --- | --- | --- |
| 사이트용(Vercel Production 에 있음) | `ADMIN_PASSWORD` · `SESSION_SECRET` · `SUPABASE_SERVICE_ROLE_KEY` · `CRON_SECRET` · `NEXT_PUBLIC_SUPABASE_URL` · `NEXT_PUBLIC_SUPABASE_ANON_KEY` · `NEXT_PUBLIC_SITE_NAME` · `NEXT_PUBLIC_SITE_URL` · `NEXT_PUBLIC_SITE_STAGE` · `NEXT_PUBLIC_PHONE` · `NEXT_PUBLIC_KAKAO_CHANNEL_URL` · `NEXT_PUBLIC_NAVER_VERIFICATION` · `NEXT_PUBLIC_GOOGLE_VERIFICATION` · `WEB_PUSH_PUBLIC_KEY` · `WEB_PUSH_PRIVATE_KEY` · `META_APP_ID` · `META_LOGIN_CONFIG_ID` · `META_APP_SECRET` · `INSTAGRAM_TOKEN_KEY` · `GOOGLE_SERVICE_ACCOUNT_KEY_B64` · `SHEETS_SPREADSHEET_ID` · `GMAIL_USER` · `GMAIL_APP_PASSWORD` · `NOTIFY_EMAILS` | 24 |
| 관리용(`.env.local` 에만) | `VERCEL_TOKEN` · `SUPABASE_ACCESS_TOKEN`(토큰) · `SUPABASE_DB_PASSWORD`(DB 비밀번호) · `VERCEL_TEAM_ID` · `VERCEL_PROJECT_ID` · `SUPABASE_ORG_ID` · `SUPABASE_PROJECT_REF` · `BASE_REPO_URL`(ID · 주소) | 8 |

- `.env.local` 이름 32개 = 사이트용 24 + 관리용 8. Vercel 항목 26개 = 이름 24개(`NEXT_PUBLIC_SITE_URL` · `NEXT_PUBLIC_SITE_STAGE` 는 Production · Preview 값이 따로라 두 항목씩).
- Vercel Production 에만 있고 `.env.local` 에 없는 이름: 없음.
- 사이트 코드가 읽는 이름은 위 24개와 격리 e2e 시험 전용 2개(`SITE_CONTENT_NS` · `SYNC_DISABLED`, 어디에도 넣지 않음), Vercel 이 넣는 `VERCEL_GIT_*` 뿐입니다.
- 그 밖에 지울 것: GitHub 는 Codespace 가 자동으로 받는 토큰만 씁니다(따로 만든 토큰 없음). 저장소에 Actions 워크플로가 없고, Codespace 비밀값 0개, Vercel 배포 훅 0개입니다. Actions 비밀값 목록은 이 토큰으로 읽을 수 없었습니다(워크플로가 없어 쓰는 곳도 없음).

### 매일 Cron 과 Supabase 일시정지

| 무엇을 | 결과 |
| --- | --- |
| 설정 | `vercel.json` `0 0 * * *`(한국 9시대) `/api/cron/sync`. Vercel 프로젝트의 Cron 은 2026-11-20 부터 켜져 있고 꺼진 적 없음 |
| 코드가 DB 를 읽나 | 읽음. 시트 · 메일 다시 보내기(`syncPending`)가 견적 표를 읽고(시트 · 메일이 켜져 있어 매일), 아침 요약(`morningDigest`)이 알림 설정을 읽습니다. 인스타그램 가져오기(`dailyInstagram`)는 연결 표를 읽습니다 |
| 코드가 DB 에 쓰나 | 조건에 따라. 아침 요약 상태(보낼 견적이 있을 때), 시트 · 메일 처리 표시(보낼 줄이 있을 때), 인스타그램 가져오기 시각 |
| 실제로 돈 흔적 | 아침 요약 상태 기록이 2026-12-13 00:47 UTC(한국 09:47)에 바뀜 |
| 일시정지 규칙 | 무료 프로젝트는 1주일 동안 활동이 없으면 일시정지(https://supabase.com/pricing). 무엇을 활동으로 보는지는 공식 문서에 없음. 매일 Cron 과 방문자 화면이 DB 를 읽음 |

**참고 · 범위 밖(고치지 않음): 인스타그램 매일 가져오기 흔적이 없습니다.**

- 인스타그램 연결 표의 가져온 시각은 2026-12-07 09:28 UTC(첫 가져오기) 그대로입니다. 토큰 확인 시각은 비어 있고, 오류 기록은 없고, 상태는 '연결됨'입니다.
- 코드는 가져오기에 성공하면 가져온 시각을, 토큰을 확인하면 확인 시각을 고칩니다. 그래서 12/08 – 12/16 의 Cron 에서 인스타그램 단계가 DB 에 닿기 전에 끝났거나 돌지 않은 것으로 보입니다. 같은 Cron 의 아침 요약은 12/13 에 돌았습니다.
- 영향: 메인 인스타그램 칸은 12/07 에 옮긴 9개를 그대로 보입니다. 그 뒤 새 게시물이 올라왔다면 메인에 보이지 않습니다.
- 이번 Phase 는 문서만이라 고치지 않았습니다. Vercel 로그는 Hobby 에서 짧게만 남아 지금 원인을 읽을 수 없습니다. '다음 단계 제안'에 적었습니다.

### 도메인

- 공개 조회(RDAP, 2026-12-16): 등록 2026-11-25 · **만료 2029-11-25** · 등록 대행사 Gabia, Inc. · 상태 client transfer prohibited. 지시서의 값과 같습니다.
- DNS(공개 조회, 2026-12-16): 네임서버 `ns.gabia.co.kr` · `ns1.gabia.co.kr` · `ns.gabia.net`, A `64.29.17.1` · `216.198.79.1`, `www` CNAME `6f2bd5265a45bf70.vercel-dns-017.com`, MX · TXT 없음. 12/10 기록과 같습니다.

## 1단계 · `docs/handover/account-transfer.md` 고쳐 쓰기

- 제목을 '넘기기 안내 (같은 계정 그대로)'로 바꿨습니다.
- 지운 것: 저장소 넘기기, Vercel 프로젝트 옮기기, Supabase 조직 옮기기, 메타 자산 · 앱 옮기기, 구글 클라우드 프로젝트 옮기기, 새 토큰 · 새 ID 로 다시 배포, 옛 '넘기는 날 순서' 10단계.
- 남긴 · 새로 쓴 것
  - '한눈에 보기' 표 1개: 서비스 · 하는 일 · 들어가는 법 · 주인(10줄 모두 '대표님 계정'). 표 아래에 무엇을 어떻게 확인했는지 적었습니다.
  - '넘기는 날' 8단계: 구글 → GitHub(구글로 로그인) → Vercel · Supabase(GitHub 로 로그인) → 가비아 → 메타 → 홈페이지 관리자 → PDF 전달.
  - '무상 수정 기간이 끝나는 날' 4단계: 사이트용 값 확인(오늘 '없음') → 관리용 토큰만 폐기(서비스별 화면 한 줄 + 공식 문서) → Codespace 지우기 → 팀장님 기기 로그아웃(구글 · GitHub 기기 빼기 화면 이름).
  - '바꾸지 않는 것과 그 까닭': 웹 푸시 키 · Gmail 앱 비밀번호 · 서비스 계정 키와 시트 공유 · 네임서버와 DNS(지금 값 포함). `INSTAGRAM_TOKEN_KEY` · 검색 소유 확인 값도 더했습니다.
  - '선택: 관리자 비밀번호 · `SESSION_SECRET`': 바꾸는 법과 무엇이 로그아웃되는지 한 줄씩. 휴대폰 알림 등록은 로그인 쿠키와 따로 저장돼 있어(`admin_push_subscriptions`) `SESSION_SECRET` 을 바꿔도 알림은 옵니다.
  - '요금제 · 한도': 사실만. Supabase 무료는 API 로 확인했고, Cron 확인 결과 한 줄과 도메인 만료일을 더했습니다.

### 공식 문서 링크 (2026-12-16 열림 확인)

| 쓰는 곳 | 주소 | 확인한 것 |
| --- | --- | --- |
| Vercel 토큰 | https://vercel.com/kb/guide/how-do-i-use-a-vercel-api-access-token | 열림. 토큰은 계정 Settings 의 Tokens 화면(`vercel.com/account/tokens`) |
| Supabase 토큰 | https://supabase.com/docs/reference/api/introduction | 열림. 개인 토큰은 계정 화면(`/dashboard/account/tokens`)에서 관리 |
| GitHub 개인 토큰 | https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens | 열림. Settings › Developer settings › Personal access tokens › Delete |
| Codespace 지우기 | https://docs.github.com/en/codespaces/developing-in-a-codespace/deleting-a-codespace | 열림. Your codespaces › ⋯ › Delete |
| 구글 기기 빼기 | https://support.google.com/accounts/answer/3067630?hl=ko | 열림. 보안 및 로그인 › 내 기기 › 모든 기기 관리 › 기기 › 로그아웃 |
| GitHub 세션 | https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/viewing-and-managing-your-sessions | 열림. Settings › Sessions › Revoke session |
| GitHub 2단계 인증 | https://docs.github.com/en/authentication/securing-your-account-with-two-factor-authentication-2fa/configuring-two-factor-authentication | 열림 |
| 구글 앱 비밀번호 | https://support.google.com/accounts/answer/185833?hl=ko | 열림. 구글 계정 비밀번호를 바꾸면 앱 비밀번호가 취소된다고 적혀 있음 |
| Vercel 환경변수 | https://vercel.com/docs/environment-variables | 열림 |
| Vercel Cron | https://vercel.com/docs/cron-jobs | 열림. Cron Jobs 가 Schedules 로 옮겨진다고 적혀 있음 |
| Vercel 한도 | https://vercel.com/docs/limits | 열림 |
| Supabase 일시정지 | https://supabase.com/pricing | 열림. 무료 프로젝트는 1주일 활동이 없으면 일시정지 |

## 2단계 · 대표님용 '계정 · 로그인 안내'

- `docs/handover/account-guide.md` 와 `docs/handover/워너비홈케어-계정-안내.pdf`(**2쪽**, A4 세로).
- 첫 줄: "모든 계정은 대표님 구글 계정 하나로 들어갑니다. 2단계 인증은 대표님 휴대폰으로 합니다."
- 표 8줄: 구글(Gmail) · 구글 시트 · 홈페이지 관리자 · GitHub · Vercel · Supabase · 가비아(만료일 2029년 11월 25일, 그 전에 연장) · 메타. GitHub · Vercel · Supabase 의 '평소에 할 일'은 '없음 — 손대지 않기'.
- '이것만은 하지 마세요' 5줄, 줄마다 무엇이 멈추는지.
- 관리자 비밀번호 · 메일 주소 · 계정 번호 · 프로젝트 ID 는 적지 않았습니다.
- 만들기: `node scripts/build-owner-guide-pdf.mjs account`. 관리자 사용 안내 PDF 와 같은 스크립트 · 모양 · 글꼴(Noto Sans CJK KR, PDF 에 넣음)입니다.
  - 스크립트가 문서 이름(`owner` | `account`, 기본 `owner`)을 받게 했습니다. 계정 안내만 표 칸 너비를 정하고, 표가 쪽을 넘어가도 되게 했습니다.
  - 기본값(`owner`)도 만들어 보고 바닥글 · 17쪽을 확인한 뒤, 관리자 사용 안내 PDF 는 원래 파일로 되돌렸습니다(내용이 바뀌지 않아 다시 커밋하지 않음).
- 첫 쪽 캡처(휴대폰 3배 폭 1170px): `docs/reports/phase-7/account-guide-page1-phone.webp`.

## 3단계 · 기록 정리

- `docs/handover/work-summary.md`
  - '계정 넘기기' 줄: '같은 계정 그대로. 문서 끝. 넘기는 날 대기'.
  - '원칙 카드 · 전·후 사진을 실제 사진으로' 줄: '보류 — 대표님이 연락 주시면'.
  - 1544 번호 줄은 없어서 더하지 않았습니다. 보류 사실은 넘기기 안내의 '보류' 절과 ROADMAP 에 적었습니다.
  - 문서 목록에 넘기기 안내 · 계정 안내를, 날짜 표에 12/16 줄을 더했습니다.
- `docs/ROADMAP.md` 의 Phase 7 줄을 같은 내용으로 고쳤습니다.

## 검증

| 무엇을 | 결과 |
| --- | --- |
| `account-transfer.md` 옛 옮기기 단계 | 0개(Transfer · 조직 옮기기 · 새 토큰으로 다시 배포 없음) |
| '대표님 계정' 기준 표 | 1개(10줄) |
| 무상 수정이 끝나는 날 정리 | 4단계 |
| 계정 안내 PDF 쪽수 | 2쪽 |
| 한글 깨짐 | 0. 깨진 글자(U+FFFD) 0개. PDF 의 한글 글자 수 865 = 문서 839 + 바닥글 26 |
| 표가 휴대폰 폭에서 잘리는지 | 잘리지 않음. 첫 쪽 캡처에서 표 4칸이 쪽 안에 들어가고 칸끼리 글자가 겹치지 않음 |
| 저장소 검사(repo-scan) | 통과(6개, '토큰 모양 문자열 · 이메일 주소 0건' 포함). 새 글 · PDF 에 `.env.local` 의 ID · 비밀값 0건(값을 출력하지 않고 대조), PDF 에 메일 주소 0건 |
| lint · typecheck · 단위 시험 | 통과. 단위 344개 · 실패 0 |
| 배포 | 이 커밋을 push 한 뒤 실제 주소 `/version.json` 이 이 커밋인지 확인(결과는 최종 답변) |

## 가정 · 바꾼 점

- 첫 줄 문구는 지시서 그대로 썼습니다. 가비아 · 메타가 구글 로그인을 쓰는지는 토큰으로 알 수 없어, 표의 '들어가는 법'은 '가비아 로그인' · '페이스북 로그인'으로 적었습니다.
- 구글 클라우드 · 시트 · 카카오 · 검색 등록의 주인은 읽을 수 없었을 뿐 다르게 보인 것이 아니라서 '대표님 계정'으로 적었습니다.
- 예전 문서가 Supabase 무료 일시정지 근거로 붙인 요금 FAQ 페이지에는 그 내용이 없었습니다. 그래서 요금 안내 페이지(`supabase.com/pricing`)로 바꿨습니다.
- 예전 '넘기는 날' 순서의 `ADMIN_PASSWORD` · `SESSION_SECRET` 둘 다 새로 바꾸기는 지시대로 '선택(대표님이 원하실 때)'으로 옮겼습니다.
- `SUPABASE_DB_PASSWORD` 는 토큰이 아니라서 폐기 목록에 넣지 않았습니다. 사이트는 쓰지 않습니다. 바꾸기는 '선택' 절에 한 줄로 적었습니다.
- PDF 스크립트(`scripts/build-owner-guide-pdf.mjs`)는 문서를 만드는 도구라서 고쳤습니다. 사이트 코드 · 설정은 바꾸지 않았습니다.
- 저장소 맨 위의 `fin_door.jpg`(커밋 안 된 사진)는 건드리지 않았고 커밋하지 않았습니다.

## 다음 단계 제안

- 인스타그램 매일 가져오기가 12/07 뒤로 기록을 남기지 않는 원인 확인(코드 범위). 다음 Cron 시각(한국 9시대) 무렵 Vercel 로그를 읽고, 격리된 로컬 e2e 서버에서 같은 경로를 재현합니다.
- 넘기는 날: 이 문서의 '넘기는 날' 1 – 8.
