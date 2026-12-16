# 넘기기 안내 (같은 계정 그대로)

모든 계정이 처음부터 대표님 계정입니다. 그래서 저장소 · 프로젝트 · 조직을 옮기지 않습니다. 넘기는 날에는 대표님이 직접 들어가지는지 확인하고, 무상 수정 기간이 끝나는 날에 팀장님 쪽 작업 도구만 정리합니다.

- 쓴 날: 2026-12-16(Phase 7a). 처음 준비 문서(2026-12-10)는 '팀장님 계정 → 대표님 계정으로 옮기기'였습니다. 팀장님 확인(2026-12-16)에 따라 옮기는 단계를 지웠습니다.
- 계정 줄기: 대표님 구글 계정 → GitHub(구글로 로그인) → Vercel · Supabase(GitHub 로 로그인). 가비아 · 메타 · 페이스북도 대표님 계정입니다. 2단계 인증은 대표님 휴대폰으로 합니다.
- 이 저장소는 공개입니다. 메일 주소 · 계정 번호 · 프로젝트 ID · 비밀값은 적지 않고 이름만 적습니다.
- 공식 문서 링크는 2026-12-16 에 열리는 것을 확인했습니다. 화면 이름은 바뀔 수 있으니 문서를 먼저 봐 주세요.
- 대표님께 드리는 한 장 안내: [계정 · 로그인 안내](account-guide.md)(PDF: `워너비홈케어-계정-안내.pdf`).

## 한눈에 보기

| 서비스 | 하는 일 | 들어가는 법 | 주인 |
| --- | --- | --- | --- |
| 구글 계정(Gmail) | 모든 계정의 열쇠. 새 견적 알림 메일을 보냅니다(앱 비밀번호) | 구글 로그인 · 휴대폰 2단계 인증 | 대표님 계정 |
| 구글 시트 | 견적이 '견적 문의' 탭에 한 줄씩 쌓입니다 | 구글 로그인 › 시트 | 대표님 계정 |
| 구글 클라우드(서비스 계정) | 시트에 줄을 넣는 로봇 계정이 있는 곳 | 구글 로그인 › 구글 클라우드 콘솔 | 대표님 계정 |
| GitHub | 홈페이지 코드 보관(공개 저장소 `wannabhomecare-jpg/wannabhomecare`) | 구글로 로그인 | 대표님 계정 |
| Vercel | 홈페이지를 띄웁니다. `main` 에 올리면 배포, 하루 1번 Cron | GitHub 로 로그인 | 대표님 계정 |
| Supabase | 견적 · 설정 · 사진을 저장합니다(DB · 사진 저장소) | GitHub 로 로그인 | 대표님 계정 |
| 가비아 | 도메인 `wannabhomecare.com`(만료 2029-11-25) | 가비아 로그인 | 대표님 계정 |
| 메타(페이스북 · 인스타그램) | 인스타그램 게시물 연결 앱 · 광고 픽셀 · 광고 | 페이스북 로그인 | 대표님 계정 |
| 카카오톡 채널 | 홈페이지의 카카오톡 상담 단추가 여는 채널 | 카카오 로그인 | 대표님 계정 |
| 네이버 서치어드바이저 · 구글 서치 콘솔 | 검색 등록 · 사이트 소유 확인 | 각 서비스 로그인 | 대표님 계정 |

주인 칸은 2026-12-16 에 이렇게 확인했습니다(읽기만, 값 · 메일 주소는 출력하지 않음).

- GitHub · Vercel · Supabase 는 토큰으로 읽었습니다. 셋 다 GitHub 계정 `wannabhomecare-jpg` 하나로 이어집니다.
  - GitHub: 저장소 주인은 사용자 계정 `wannabhomecare-jpg` 입니다.
  - Vercel: 그 GitHub 계정으로 들어간 개인 Hobby 팀 하나에 프로젝트가 있습니다.
  - Supabase: 같은 GitHub 계정의 조직 하나에 프로젝트가 있습니다(무료).
- Vercel · Supabase 계정의 메일은 알림 메일을 보내는 대표님 구글 계정과 같습니다. 같은지만 비교했고 주소는 적지 않습니다.
- GitHub 계정 메일 · 구글 클라우드 · 시트 · 가비아 · 메타 · 카카오 · 검색 등록은 토큰으로 읽을 수 없었습니다. 팀장님이 확인한 사실을 따랐습니다.

## 넘기는 날

대표님 휴대폰으로 차례로 직접 들어가 봅니다. 이날은 아무 값도 바꾸지 않습니다.

1. **구글**: 대표님 구글 계정에 로그인합니다. 2단계 인증이 대표님 휴대폰으로 오는지 봅니다.
2. **GitHub**: 구글로 로그인합니다. 저장소 `wannabhomecare-jpg/wannabhomecare` 가 보이는지 봅니다. 2단계 인증이 켜져 있는지 설정 화면에서 함께 봅니다(토큰으로 읽을 수 없어 사람 확인 필요). 공식 문서: https://docs.github.com/en/authentication/securing-your-account-with-two-factor-authentication-2fa/configuring-two-factor-authentication
3. **Vercel**: GitHub 로 로그인합니다. 프로젝트 `wannabhomecare` 가 보이는지 봅니다.
4. **Supabase**: GitHub 로 로그인합니다. 프로젝트 `wannabhomecare` 가 보이는지 봅니다.
5. **가비아**: 로그인합니다. 도메인 `wannabhomecare.com` 과 만료일이 보이는지 봅니다.
6. **메타**: 페이스북으로 로그인합니다. 광고 · 픽셀 화면과 인스타그램 `@wannab.homecare` 가 보이는지 봅니다.
7. **홈페이지 관리자**: `wannabhomecare.com/admin` 에 따로 받은 비밀번호로 들어갑니다. '알림 설정'에 대표님 휴대폰이 있는지 봅니다.
8. **안내서 전달**: '계정 · 로그인 안내' PDF(`docs/handover/워너비홈케어-계정-안내.pdf`)와 '관리자 사용 안내' PDF 를 드립니다.

Vercel · Supabase 는 GitHub 로 들어가므로 GitHub · 구글의 2단계 인증이 함께 지킵니다. 두 서비스에서 따로 2단계 인증을 더 켤지는 대표님이 정합니다.

## 무상 수정 기간이 끝나는 날 (팀장님 쪽 정리)

순서대로 합니다. 이 순서는 사이트가 쓰는 값을 건드리지 않습니다.

### 1. 사이트용 값이 Vercel 에 다 있는지 확인

- `.env.local` 은 Codespace 안에만 있어서, Codespace 를 지우면 사라집니다. 사이트가 쓰는 값이 `.env.local` 에만 있으면 먼저 Vercel 에 넣습니다.
- 2026-12-16 확인: **없음**. 사이트 코드가 읽는 이름 24개가 모두 Vercel Production 에 있습니다.
- 그날 이름만 다시 비교합니다(값은 보지 않습니다). 새로 생긴 사이트용 값이 있으면 Vercel › 프로젝트 › Settings › Environment Variables 에 넣고 다시 배포합니다. 공식 문서: https://vercel.com/docs/environment-variables

| 나눔 | 이름 |
| --- | --- |
| 사이트용(Vercel 에 있음, 폐기 대상 아님) | `ADMIN_PASSWORD` · `SESSION_SECRET` · `SUPABASE_SERVICE_ROLE_KEY` · `CRON_SECRET` · `NEXT_PUBLIC_SUPABASE_URL` · `NEXT_PUBLIC_SUPABASE_ANON_KEY` · `NEXT_PUBLIC_SITE_NAME` · `NEXT_PUBLIC_SITE_URL` · `NEXT_PUBLIC_SITE_STAGE` · `NEXT_PUBLIC_PHONE` · `NEXT_PUBLIC_KAKAO_CHANNEL_URL` · `NEXT_PUBLIC_NAVER_VERIFICATION` · `NEXT_PUBLIC_GOOGLE_VERIFICATION` · `WEB_PUSH_PUBLIC_KEY` · `WEB_PUSH_PRIVATE_KEY` · `META_APP_ID` · `META_LOGIN_CONFIG_ID` · `META_APP_SECRET` · `INSTAGRAM_TOKEN_KEY` · `GOOGLE_SERVICE_ACCOUNT_KEY_B64` · `SHEETS_SPREADSHEET_ID` · `GMAIL_USER` · `GMAIL_APP_PASSWORD` · `NOTIFY_EMAILS` |
| 관리용 토큰(Claude Code 작업에만 씀, 2번에서 폐기) | `VERCEL_TOKEN` · `SUPABASE_ACCESS_TOKEN` |
| 관리용 ID · 주소(비밀 아님, Codespace 와 함께 사라짐) | `VERCEL_TEAM_ID` · `VERCEL_PROJECT_ID` · `SUPABASE_ORG_ID` · `SUPABASE_PROJECT_REF` · `BASE_REPO_URL` |
| 관리용 비밀번호(토큰 아님, 사이트는 쓰지 않음) | `SUPABASE_DB_PASSWORD`(DB 비밀번호, 마이그레이션에만 씀) |

### 2. 관리용 토큰만 폐기

| 무엇 | 어디서 지우나 | 공식 문서 |
| --- | --- | --- |
| Vercel 토큰(`VERCEL_TOKEN`) | Vercel › 계정 Settings › Tokens 화면(https://vercel.com/account/tokens)에서 작업용 토큰을 지웁니다 | https://vercel.com/kb/guide/how-do-i-use-a-vercel-api-access-token |
| Supabase 토큰(`SUPABASE_ACCESS_TOKEN`) | Supabase › 계정 화면의 토큰 목록(https://supabase.com/dashboard/account/tokens)에서 작업용 토큰을 지웁니다 | https://supabase.com/docs/reference/api/introduction |
| GitHub | 따로 만든 토큰이 없습니다. Codespace 가 자동으로 받는 토큰은 3번에서 Codespace 를 지우면 끝납니다. Settings › Developer settings › Personal access tokens 에 작업용 토큰이 없는지만 봅니다 | https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens |

- 폐기 대상이 **아닌** 것: Vercel 환경변수(1번 표의 사이트용), DB 에 암호화해 둔 인스타그램 토큰, 서비스 계정 키, Gmail 앱 비밀번호, 웹 푸시 키. 사이트가 쓰는 값입니다.
- GitHub 저장소의 Actions 워크플로 · Codespace 비밀값 · Vercel 배포 훅은 없습니다(2026-12-16 확인). 따로 지울 것이 없습니다.
- 지운 뒤 홈페이지 · 관리자 · 견적 화면이 그대로 열리는지 봅니다. 사이트는 이 토큰을 쓰지 않습니다.

### 3. Codespace 지우기

- 지우기 전: `git status` 에 커밋하지 않은 바뀜이 없고, 모두 push 됐는지 봅니다.
- Codespace 에만 있는 것(`.env.local`, 커밋하지 않은 `materials/` 자료)도 함께 지워집니다. 고객이 준 원본 사진은 대표님이 갖고 계신지 확인합니다. 사본을 다른 곳으로 옮기지는 않습니다.
- 지우는 법: github.com/codespaces('Your codespaces') › 이 저장소 Codespace 오른쪽의 ⋯ › Delete. 공식 문서: https://docs.github.com/en/codespaces/developing-in-a-codespace/deleting-a-codespace

### 4. 팀장님 기기에서 로그아웃

- 팀장님 컴퓨터 · 휴대폰에서 대표님 구글 계정을 로그아웃합니다. GitHub · Vercel · Supabase · 가비아 · 메타에 로그인돼 있으면 그것도 로그아웃합니다.
- 대표님 쪽에서 기기 빼기: 구글 계정 › 보안 및 로그인 › 내 기기 › 모든 기기 관리 › 팀장님 기기 › 로그아웃. 공식 도움말: https://support.google.com/accounts/answer/3067630?hl=ko
- GitHub 도 같은 방법이 있습니다: Settings › Sessions › 팀장님 기기 세션 › Revoke session. 공식 문서: https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/viewing-and-managing-your-sessions

## 바꾸지 않는 것과 그 까닭

| 그대로 둘 것 | 바꾸면 |
| --- | --- |
| 웹 푸시 키(`WEB_PUSH_PUBLIC_KEY` · `WEB_PUSH_PRIVATE_KEY`) | 알림을 받는 기기가 모두 끊깁니다. 휴대폰마다 다시 켜야 합니다 |
| Gmail 앱 비밀번호(`GMAIL_APP_PASSWORD`) | 지우면 새 견적 알림 메일이 멈춥니다. 구글 계정 비밀번호를 바꿔도 앱 비밀번호가 취소됩니다(구글 도움말: https://support.google.com/accounts/answer/185833?hl=ko). 멈추면 관리자에 빨간 띠가 뜹니다 |
| 서비스 계정 키 · 시트 공유 | 키를 지우거나 시트 공유에서 서비스 계정을 빼면 시트에 새 견적이 들어가지 않습니다 |
| 도메인 네임서버 · DNS | 바꾸면 사이트가 열리지 않습니다. 지금 값(공개 조회 2026-12-16): 네임서버 `ns.gabia.co.kr` · `ns1.gabia.co.kr` · `ns.gabia.net`, `wannabhomecare.com` A `64.29.17.1` · `216.198.79.1`(Vercel), `www` CNAME `6f2bd5265a45bf70.vercel-dns-017.com`, MX · TXT 없음 |
| `INSTAGRAM_TOKEN_KEY` | DB 에 저장된 인스타그램 토큰을 읽지 못해 다시 연결해야 합니다 |
| 검색 소유 확인 값(`NEXT_PUBLIC_NAVER_VERIFICATION` · `NEXT_PUBLIC_GOOGLE_VERIFICATION`) | 지우면 네이버 · 구글 검색 등록의 소유 확인이 풀립니다 |

## 선택: 관리자 비밀번호 · `SESSION_SECRET`

대표님이 원하실 때만 바꿉니다. Vercel › 프로젝트 › Settings › Environment Variables 에서 값을 새로 넣고(Production · Preview), 다시 배포하면 적용됩니다.

- `ADMIN_PASSWORD` 만 바꾸면: 새로 로그인할 때 새 비밀번호를 씁니다. 이미 로그인된 기기는 그대로입니다(로그인 쿠키는 `SESSION_SECRET` 으로만 서명).
- `SESSION_SECRET` 을 바꾸면: 모든 기기가 관리자에서 로그아웃됩니다. 휴대폰 알림 등록은 따로 저장돼 있어 알림은 그대로 옵니다.
- DB 비밀번호(`SUPABASE_DB_PASSWORD`)도 원하시면 Supabase 에서 새로 만들 수 있습니다. 사이트는 이 값을 쓰지 않아 멈추지 않습니다.

## 요금제 · 한도 (사실만)

- Vercel: Hobby(무료) 개인 팀. 함수 · 빌드 · 전송량 한도가 있습니다. https://vercel.com/docs/limits
- Vercel Cron: 하루 1번 `/api/cron/sync`(`0 0 * * *`, 한국 9시대). 시트 · 메일 다시 보내기, 아침 요약 알림, 인스타그램 가져오기가 여기서 돕니다. Vercel 문서는 Cron Jobs 가 Schedules 로 옮겨진다고 적고 있습니다(2026-12-16). https://vercel.com/docs/cron-jobs
- Supabase: 무료(Free) 조직(2026-12-16 API 로 확인). 사진 저장소 · DB 크기 · 월 사용자 한도가 있습니다. 무료 프로젝트는 1주일 동안 활동이 없으면 일시정지됩니다. https://supabase.com/pricing
- Supabase 와 Cron: 매일 Cron 이 DB 를 읽습니다(견적 표 · 알림 설정. 조건에 따라 아침 요약 상태와 시트 · 메일 처리 표시를 씁니다). 방문자가 화면을 열 때도 DB 를 읽습니다. 무엇을 '활동'으로 보는지는 공식 문서에 없습니다.
- GitHub: 개인 무료 계정. 저장소 공개.
- 메일: 구글 계정(Gmail) SMTP. 하루 보낼 수 있는 양에 구글 한도가 있습니다. 이 사이트의 새 견적 메일은 그 한도에 비해 적습니다.
- 도메인: 가비아, 만료 2029-11-25(공개 조회 RDAP, 2026-12-16). 만료 전에 연장합니다.
- 한도를 넘으면 해당 서비스가 멈추거나 요금제 변경 안내가 옵니다. 요금제 변경은 사람이 직접 합니다.

## 무상 수정

ROADMAP Phase 7 에 적힌 대로입니다: **오픈 후 1개월 무상 수정**. 날짜 계산이나 새 약속은 여기에 더하지 않습니다.

## 보류

- 실제 작업 사진(원칙 카드 · 전·후 사진)과 1544 번호는 보류합니다. 대표님이 연락 주시면 그때 진행합니다.
