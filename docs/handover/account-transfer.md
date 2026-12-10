# 계정 넘기기 준비 (Phase 7 문서)

이 문서는 **준비용**입니다. 넘기기 · 권한 바꾸기 · 초대는 하지 않았습니다. 넘기는 날 이 순서대로 하면 됩니다.

- 쓴 날: 2026-12-10. 아래 '지금 주인'은 그날 API · 공개 조회로 읽은 것입니다. 읽을 수 없는 것은 '사람 확인 필요'로 적었습니다.
- 이 저장소는 공개라서 메일 주소 · 개인 이름 · 비즈니스 · 광고 계정 번호는 적지 않았습니다. '팀장님 계정' · '대표님 계정'처럼 씁니다.
- 비밀값(토큰 · 키 · 비밀번호)은 어디에도 적지 않습니다. 이름만 적습니다.
- 공식 문서 링크는 쓴 날 열리는 것을 확인했습니다. 화면 이름은 바뀔 수 있으니 문서를 먼저 봐 주세요.

## 한눈에 보기

| 항목 | 지금 주인 | 넘기는 곳 | 난이도 | 깨지는 것 |
| --- | --- | --- | --- | --- |
| GitHub 저장소 | 팀장님 개인 계정(`wannabhomecare-jpg`, 사용자 계정) · 공개 | 대표님 계정 | 쉬움 | Vercel 연결 · Codespace |
| Vercel 프로젝트 | 팀장님 계정의 Hobby 팀(무료) | 대표님 팀 | 보통 | 환경변수 · 도메인 · 배포 연결 |
| Supabase 프로젝트 | 팀장님 조직 1개(서울 `ap-northeast-2`) | 대표님 조직 | 보통 | 키 · 접속 주소(그대로) · 무료 규칙 |
| 도메인(가비아) | 대표님 명의로 알고 있음 — **사람 확인 필요** | 이미 대표님이면 할 일 없음 | 확인 | DNS 만지면 사이트가 멈춤 |
| 메타(비즈니스 · 데이터 세트 · 광고 계정 · 앱) | 사람 확인 필요 | 대표님 비즈니스 | 어려움 | 픽셀 · 인스타그램 연결 |
| 알림 메일용 구글 계정 | 대표님 구글 계정(앱 비밀번호) | 대표님 구글 계정 | 쉬움 | 앱 비밀번호 새로 |
| 구글 클라우드 서비스 계정 · 시트 | 사람 확인 필요(시트는 대표님이 만들기로 함) | 대표님 계정 | 보통 | 시트 공유 |
| 웹 푸시 키 | 이 프로젝트 | 그대로 | — | **바꾸면 알림 기기 모두 끊김** |
| 카카오톡 채널 · 네이버 · 구글 검색 등록 | 사람 확인 필요 | 대표님 계정 추가 | 쉬움 | 소유 확인 |

## 1. GitHub 저장소

- 지금: `wannabhomecare-jpg/wannabhomecare`. 주인 계정 종류 = **개인 사용자 계정**. 공개(Public). 기본 브랜치 `main`.
- Vercel 연결: Vercel 프로젝트가 이 저장소의 `main` 에 연결돼 있고, `main` 에 push 하면 production 배포가 됩니다.
- 넘기는 법
  - 저장소 설정 › 맨 아래 Danger Zone › **Transfer ownership** › 대표님 계정 이름 입력. 대표님이 메일의 수락 링크를 누릅니다.
  - 공식 문서: https://docs.github.com/en/repositories/creating-and-managing-repositories/transferring-a-repository
- 넘길 때 깨지는 것과 그 뒤 할 일
  - 저장소 주소가 바뀝니다. 옛 주소는 GitHub 가 새 주소로 보내 줍니다(새 저장소를 같은 이름으로 만들면 끊김).
  - Vercel 의 Git 연결을 다시 확인합니다(5번 Vercel 순서). 새 커밋을 push 해서 배포가 되는지 봅니다.
  - Codespace · 로컬 복제본의 `origin` 을 새 주소로 바꿉니다: `git remote set-url origin <새 주소>`.
  - 커밋 작성자가 대표님 Vercel 계정에 연결돼 있지 않으면 무료(Hobby) 팀은 **비공개 저장소의 그 커밋을 배포하지 않습니다**. 비공개로 바꿀 때 특히 확인합니다.
- 비공개로 바꿀지(선택지)
  - 개인 계정의 비공개 저장소는 무료입니다. 공식 문서: https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/setting-repository-visibility
  - 장점: 코드 · 문서가 공개되지 않습니다. 단점: Vercel Hobby 가 비공개 저장소의 커밋 작성자를 확인합니다(위). 비공개로 바꾼 뒤 배포가 되는지 한 번 확인해야 합니다.
  - 지금은 공개로 둡니다. 비공개로 바꾸면 이 문서의 '공개 저장소라 적지 않았다'는 제약은 풀리지만 문서에 비밀값을 적어도 된다는 뜻은 아닙니다.
- 누가: 팀장님이 넘기고 대표님이 수락.

## 2. Vercel 프로젝트

- 지금: 프로젝트 `wannabhomecare` · 팀 = 팀장님 계정의 **Hobby(무료) 팀**(주인 권한). 프레임워크 Next.js · 함수 지역 `iad1` · production 브랜치 `main`.
- 도메인(Vercel 에 붙어 있는 것): `wannabhomecare.com`(주 도메인) · `www.wannabhomecare.com`(주 도메인으로 보냄) · `wannabhomecare.vercel.app`.
- Cron: 하루 1번 `/api/cron/sync`(`0 0 * * *`, UTC 00:00 = 한국 09:00). 시트 · 메일 다시 보내기, 아침 알림 요약, 인스타그램 토큰 갱신이 여기서 돕니다. 공식 문서: https://vercel.com/docs/cron-jobs
- 요금제: Hobby(무료). 한도는 https://vercel.com/docs/limits 에서 봅니다.
- 환경변수 이름(값은 적지 않음)
  - Production + Preview: `ADMIN_PASSWORD` · `SESSION_SECRET` · `SUPABASE_SERVICE_ROLE_KEY` · `CRON_SECRET`(이 넷은 Sensitive) · `NEXT_PUBLIC_SUPABASE_URL` · `NEXT_PUBLIC_SUPABASE_ANON_KEY` · `NEXT_PUBLIC_SITE_NAME` · `NEXT_PUBLIC_PHONE` · `NEXT_PUBLIC_KAKAO_CHANNEL_URL`
  - Production + Preview: `NEXT_PUBLIC_SITE_URL` · `NEXT_PUBLIC_SITE_STAGE`(Preview 값은 production 과 다름)
  - Production 만: `NEXT_PUBLIC_NAVER_VERIFICATION` · `NEXT_PUBLIC_GOOGLE_VERIFICATION` · `WEB_PUSH_PUBLIC_KEY` · `WEB_PUSH_PRIVATE_KEY`(Sensitive) · `META_APP_ID` · `META_LOGIN_CONFIG_ID` · `META_APP_SECRET`(Sensitive) · `INSTAGRAM_TOKEN_KEY`(Sensitive)
  - 시트 · 메일을 연결하면 Production 에 더해집니다: `GOOGLE_SERVICE_ACCOUNT_KEY_B64` · `SHEETS_SPREADSHEET_ID` · `GMAIL_USER` · `GMAIL_APP_PASSWORD` · `NOTIFY_EMAILS`(앞의 둘과 `GMAIL_APP_PASSWORD` 는 Sensitive)
  - 공식 문서: https://vercel.com/docs/environment-variables
- 넘기는 법
  - 프로젝트 설정 › General › **Transfer Project** › 대표님 팀(또는 대표님 Hobby 팀) 선택. 공식 문서: https://vercel.com/docs/projects/transferring-projects
  - 받는 쪽에 대표님 Vercel 계정이 있어야 하고, 받는 팀이 Hobby 이면 프로젝트 수 · 한도를 확인합니다.
- 넘길 때 깨지는 것과 그 뒤 할 일
  - 도메인 · 환경변수는 프로젝트와 함께 옮겨집니다. Sensitive 값은 **옮긴 뒤에도 읽을 수 없으니** 값이 필요하면 `.env.local` 의 값으로 다시 넣습니다.
  - GitHub 연결: 대표님 Vercel 계정에 GitHub(대표님 계정)를 연결하고, 프로젝트의 Git 저장소를 다시 연결합니다. 공식 문서: https://vercel.com/docs/git
  - 팀 ID · 프로젝트 ID 가 바뀔 수 있으면 `.env.local` 의 `VERCEL_TEAM_ID` · `VERCEL_PROJECT_ID` 를 새 값으로 바꾸고, 새 대표님 토큰(`VERCEL_TOKEN`)을 만듭니다.
  - 옮긴 뒤 같은 커밋으로 다시 배포하고 `/version.json` 이 그 커밋을 보이는지 확인합니다.
- 누가: 팀장님이 시작하고 대표님이 수락.

## 3. Supabase

- 지금: 프로젝트 `wannabhomecare` · 조직 1개(팀장님 계정 소속) · 지역 서울(`ap-northeast-2`) · 상태 정상. 요금제 = 무료(Free)로 알고 있음 — **사람 확인 필요**(대시보드 › 조직 › Billing).
- 넘기는 법: 프로젝트 설정 › General › **Transfer project** › 대표님 조직 선택. 대표님 조직이 먼저 있어야 합니다. 공식 문서: https://supabase.com/docs/guides/platform/project-transfer
- 넘길 때 깨지는 것과 그 뒤 할 일
  - 프로젝트 주소(`ref`)와 키는 그대로입니다. 그래서 사이트는 멈추지 않습니다.
  - `.env.local` 의 `SUPABASE_ORG_ID` 를 새 조직 값으로 바꾸고, 새 조직에서 개인 액세스 토큰(`SUPABASE_ACCESS_TOKEN`)을 만듭니다.
  - 대표님 조직의 요금제 · 한도를 봅니다. 무료 조직은 프로젝트 수 한도가 있습니다.
- 무료 일시정지 규칙: 무료 프로젝트는 일주일 동안 쓰지 않으면 일시정지될 수 있습니다. 이 사이트는 매일 Cron 과 접속이 DB 를 읽어 정지되지 않습니다. 넘긴 뒤에도 Cron 이 도는지 봅니다. 공식 문서: https://supabase.com/docs/guides/platform/billing-faq
- DB 변경은 `supabase/migrations/` 의 파일로만 합니다. 이미 적용된 파일은 고치지 않습니다.
- 누가: 팀장님이 시작하고 대표님이 수락.

## 4. 도메인(가비아)

- 지금: `wannabhomecare.com` · 등록 2026-11-25(네임서버 등록일, Phase 6 기록). 명의는 '고객(대표님) 명의'로 준비하기로 했습니다(ROADMAP Phase 6). 실제 등록자 · 만료일은 공개 조회로 읽을 수 없어 **사람 확인 필요**(가비아 My가비아 › 도메인 관리).
- 지금 DNS(공개 조회, 2026-12-10)
  - 네임서버: `ns.gabia.co.kr` · `ns1.gabia.co.kr` · `ns.gabia.net`
  - `wannabhomecare.com` A: `64.29.17.1` · `216.198.79.1`(Vercel)
  - `www.wannabhomecare.com` CNAME: `6f2bd5265a45bf70.vercel-dns-017.com`
  - MX · TXT: 없음(메일은 이 도메인으로 보내지 않습니다)
- 넘기는 법: 이미 대표님 명의이면 할 일이 없습니다. 팀장님 명의로 등록했다면 가비아의 **소유권 이전(명의 변경)** 절차를 쓰고, 가비아 고객센터에서 서류를 안내받습니다: https://customer.gabia.com
- 깨지는 것: 명의를 바꾸는 동안 DNS 를 건드리지 않습니다. 네임서버 · 레코드를 바꾸면 사이트가 멈춥니다. 바꾸기 전에 위 레코드를 그대로 적어 둡니다.
- 누가: 대표님(명의 확인) · 팀장님(DNS 확인).

## 5. 메타(광고 · 픽셀 · 인스타그램 연결)

- 메타 픽셀 데이터 세트: `1038314261861352`(이름 '워너비홈케어 픽셀'). 사이트는 이 ID 로 PageView · Lead 만 보냅니다. 고급 매칭은 끄고 개인정보는 보내지 않습니다.
- 비즈니스 포트폴리오 · 광고 계정: 지금 주인은 **사람 확인 필요**(번호는 적지 않습니다. 이름으로 구분: 대표님 비즈니스 · 프리즘 쪽 비즈니스).
- 인스타그램 연결 앱: 개발 모드 앱 1개(앱 이름은 메타 앱 화면에서 확인). 연결 계정은 `@wannab.homecare` 하나. 앱 심사는 하지 않았습니다.
- 옛 앱 `asd`: 이 사이트와 관계없는 시험용 앱입니다. 쓰지 않으면 앱 화면 › 설정에서 삭제합니다(사람이 확인한 뒤).
- 넘기는 법
  - 데이터 세트 · 광고 계정을 대표님 비즈니스로: 비즈니스 설정 › 계정 › 해당 자산 › **파트너 추가** 또는 소유권 요청. 공식 도움말: https://www.facebook.com/business/help
  - 앱: 앱 대시보드 › 앱 역할에 대표님 계정을 관리자로 추가한 뒤, 앱을 대표님 비즈니스로 옮깁니다. 공식 문서: https://developers.facebook.com/docs/development/build-and-test/app-roles/
  - 프리즘 쪽 권한 정리: 대표님 비즈니스가 주인이 된 뒤 프리즘 쪽 사람 · 파트너 권한을 지웁니다.
- 넘길 때 깨지는 것과 그 뒤 할 일
  - 앱과 인스타그램 계정의 비즈니스 포트폴리오가 달라지면 연결 토큰이 끊길 수 있습니다. 관리자에 빨간 띠가 뜨면 '인스타그램 연결' 절(6번)대로 다시 연결합니다.
  - `META_APP_ID` · `META_APP_SECRET` · `META_LOGIN_CONFIG_ID` 는 앱을 새로 만들지 않는 한 그대로입니다. 앱 시크릿을 새로 만들면 `.env.local` 과 Vercel 의 `META_APP_SECRET` 을 같이 바꾸고 다시 배포합니다.
  - 픽셀 ID 를 바꾸면 관리자 '광고 픽셀' 에서 새 ID 를 넣습니다(메타로 가는 값은 숫자 ID 하나뿐).
- 누가: 대표님(소유) · 팀장님(권한 정리).

## 6. 인스타그램 연결

- 접근 토큰은 DB 의 서버 전용 표에 `INSTAGRAM_TOKEN_KEY` 로 암호화해서만 둡니다. 저장소 · 로그 · 브라우저에는 없습니다.
- 매일 오전 9시(한국 시간) Cron 이 토큰 상태를 확인하고 갱신합니다.
- 끊기면 관리자 모든 화면 맨 위에 빨간 띠가 뜹니다. 팀장님이 관리자 › 인스타그램에서 **연결 링크 만들기**(48시간 · 한 번만 쓸 수 있음)로 링크를 만들어 대표님께 보내고, 대표님이 휴대폰에서 열어 허용합니다.
- 계정을 넘길 때 `INSTAGRAM_TOKEN_KEY` 는 **바꾸지 않습니다**(바꾸면 저장된 토큰을 못 읽어 다시 연결해야 합니다).
- 공식 문서: https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login

## 7. 알림 메일용 구글 계정(앱 비밀번호)

- **보내는 계정은 대표님 구글 계정입니다. 넘기는 날에는 앱 비밀번호만 새로 만들어 바꿉니다.** 새 견적 메일은 그 구글 계정(`GMAIL_USER`)이 앱 비밀번호(`GMAIL_APP_PASSWORD`)로 보내고, 받는 곳은 대표님 네이버 메일(`NOTIFY_EMAILS`)입니다.
- 지금 보내는 계정이 **대표님 계정이 아니면** 넘기는 날 이 순서로 바꿉니다.
  1. 대표님 구글 계정에서 앱 비밀번호를 새로 만듭니다(2단계 인증이 켜져 있어야 합니다). 공식 문서: https://support.google.com/accounts/answer/185833
  2. `.env.local` 의 `GMAIL_APP_PASSWORD` 를 새 값으로 바꾸고(계정이 같으면 `GMAIL_USER` 는 그대로) Vercel production 에도 같게 넣은 뒤 다시 배포합니다.
  3. 옛 앱 비밀번호를 지웁니다(구글 계정 › 보안 › 앱 비밀번호).
  4. 관리자 '알림 · 시트' 카드에서 시험 보내기로 확인합니다(받는 쪽 스팸함도 봅니다).
- 보내는 계정과 받는 주소가 같으면 지메일이 받은편지함에 넣지 않으므로 사이트는 메일을 켜지 않습니다.
- 구글 계정 비밀번호를 바꾸면 앱 비밀번호가 취소됩니다. 그러면 관리자에 '메일 연결이 끊겼습니다' 빨간 띠가 뜹니다.

## 8. 구글 클라우드 서비스 계정 · 구글 시트

- 구조: 서비스 계정(구글 클라우드 프로젝트 안의 로봇 계정)이 시트에 줄을 넣습니다. 시트는 대표님이 대표님 구글 계정에서 직접 만들고, 서비스 계정 이메일(비밀 아님)을 **편집자**로 공유합니다. 시트 주소는 팀장님이 `SHEETS_SPREADSHEET_ID` 에 넣습니다.
- 지금 주인: 구글 클라우드 프로젝트 = **사람 확인 필요**(연결 전). 시트 = 대표님이 만들기로 함.
- 대표님 계정으로 옮기는 법
  - 시트가 대표님 소유이면 시트는 옮길 것이 없습니다. 서비스 계정만 정리합니다.
  - 클라우드 프로젝트를 대표님 계정으로: 프로젝트에 대표님 계정을 소유자로 추가한 뒤 팀장님 계정을 뺍니다. 공식 문서: https://cloud.google.com/iam/docs/service-account-overview · 프로젝트 이전: https://cloud.google.com/resource-manager/docs/migrating-projects-billing
  - 서비스 계정 키(JSON)를 새로 만들어 `GOOGLE_SERVICE_ACCOUNT_KEY_B64` 에 넣고 Vercel 도 바꾼 뒤, **옛 키를 지웁니다.**
- 깨지는 것: 서비스 계정을 바꾸면 새 이메일을 시트에 편집자로 다시 공유해야 합니다.

## 9. 웹 푸시 키(휴대폰 알림)

- `WEB_PUSH_PUBLIC_KEY` · `WEB_PUSH_PRIVATE_KEY` 한 쌍이 모든 알림 기기 등록의 바탕입니다.
- **바꾸면 등록된 기기가 모두 끊겨 알림이 오지 않습니다.** 넘길 때도 그대로 둡니다.
- 새 주인이 키를 꼭 바꿔야 한다면: 키를 바꾸고 다시 배포한 뒤 대표님 휴대폰마다 '알림 설정'에서 다시 켭니다.
- 참고: https://developer.mozilla.org/en-US/docs/Web/API/Push_API

## 10. 카카오톡 채널 · 네이버 서치어드바이저 · 구글 서치 콘솔

- 카카오톡 채널: `pf.kakao.com/_xbxajvX`. 관리자 센터(https://center-pf.kakao.com)에서 **관리자에 대표님 계정을 추가**합니다. 지금 주인은 사람 확인 필요.
- 네이버 서치어드바이저: `https://wannabhomecare.com` 등록(소유 확인 메타 태그 사용). https://searchadvisor.naver.com 에서 대표님 계정으로도 같은 사이트를 등록해 두면 안전합니다.
- 구글 서치 콘솔: 같은 속성에 대표님 계정을 **사용자(소유자)로 추가**합니다. 공식 문서: https://support.google.com/webmasters/answer/7687615
- 깨지는 것: 소유 확인 메타 태그(`NEXT_PUBLIC_NAVER_VERIFICATION` · `NEXT_PUBLIC_GOOGLE_VERIFICATION`)는 지우지 않습니다. 지우면 소유 확인이 풀립니다.

## 11. 요금제 · 한도 (사실만)

- Vercel: Hobby(무료). 함수 · 빌드 · 전송량 한도가 있습니다.
- Supabase: 무료로 알고 있음(사람 확인). 사진 저장소 · DB 크기 · 월 사용자 한도가 있습니다.
- GitHub: 개인 무료 계정. 저장소 공개.
- 메일: 구글 계정(Gmail) SMTP. 하루 보낼 수 있는 양에 구글 한도가 있습니다. 이 사이트의 새 견적 메일은 이 한도에 비해 적습니다.
- 한도를 넘으면 해당 서비스가 멈추거나 요금제 변경 안내가 옵니다. 요금제 변경은 사람이 직접 합니다.

## 12. 무상 수정

ROADMAP Phase 7 에 적힌 대로입니다: **오픈 후 1개월 무상 수정**. 날짜 계산이나 새 약속은 여기에 더하지 않습니다.

## 넘기는 날 순서

1. **대표님 계정 준비**: GitHub · Vercel · Supabase · 구글 · 메타 계정이 있는지, 2단계 인증이 켜져 있는지 확인합니다. 대표님 Supabase 조직을 만들어 둡니다.
2. **GitHub**: 저장소를 대표님 계정으로 넘기고, 로컬 · Codespace 의 `origin` 을 바꿉니다.
3. **Vercel**: 프로젝트를 옮기고 GitHub 를 다시 연결한 뒤, 새 push 로 배포를 확인합니다.
4. **Supabase**: 프로젝트를 대표님 조직으로 옮기고 Cron 이 도는지 봅니다.
5. **구글**: 시트 공유 · 서비스 계정 · 알림 메일 계정(앱 비밀번호)을 대표님 쪽으로 바꾸고 옛 키 · 옛 앱 비밀번호를 지웁니다.
6. **메타 권한**: 데이터 세트 · 광고 계정 · 앱을 대표님 비즈니스로 옮기고 프리즘 쪽 권한을 정리합니다. 인스타그램 연결이 끊기면 다시 연결합니다.
7. **`.env.local` 새 값 · 다시 배포**: 새 토큰 · 새 ID 를 `.env.local` 과 Vercel 에 넣고 같은 커밋으로 다시 배포합니다.
8. **프리즘 토큰 폐기 · Codespace 정리**: 팀장님 쪽 `VERCEL_TOKEN` · `SUPABASE_ACCESS_TOKEN` · 메타 토큰을 폐기하고 Codespace 를 지웁니다.
9. **`ADMIN_PASSWORD` · `SESSION_SECRET` 둘 다 새로**(대표님만 알게): 비밀번호를 바꾸면 로그인 쿠키는 `SESSION_SECRET` 이 그대로인 동안 유지되고, `SESSION_SECRET` 을 바꾸면 모든 기기가 로그아웃됩니다. 이날은 둘 다 바꿔 모든 기기를 내보냅니다.
10. **마지막 확인**: `/version.json` 이 마지막 커밋 · 관리자 로그인 · 시험 번호(010-0000-0000)로 견적 · 알림 · 메일 · 시트 · 인스타그램 · 픽셀 확인.
