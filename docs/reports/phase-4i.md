# Phase 4i · 남은 작업 마무리

## 사용자가 할 일
| 누가 | 할 일 |
|---|---|
| 팀장님 | 새 관리자 비밀번호를 대표님께 1:1로 전달(`.env.local` 의 `ADMIN_PASSWORD` 줄). 단체방에 올리지 않기 |

## 진행 상태
- [x] 0 확인: HEAD = 실제 주소 `/version.json` 커밋(55346ef). lint · typecheck 통과. 키 `GOOGLE_SERVICE_ACCOUNT_KEY_B64` · `SHEETS_SPREADSHEET_ID` · `GMAIL_*` · `NOTIFY_EMAILS` 는 아직 없음(1차는 3-2 건너뜀).
- [x] 1 관리자 비밀번호 교체 — 2026-12-10 10:24 UTC 에 한 번 했다(다시 하지 않는다). 새 값은 `.env.local` 의 `ADMIN_PASSWORD` 줄과 Vercel(그 이름이 있는 환경 모두)에 같게 있다. 같은 production 배포를 다시 올려 READY.
  - 새 비밀번호 로그인 성공, 틀린 비밀번호 실패, 로그인 쿠키로 `/admin/pixel` 200.
  - 쿠키 서명은 `SESSION_SECRET` 만 쓰고(`src/lib/auth.ts`에 비밀번호 참조 없음) 이번에 바꾸지 않았으므로 대표님 기기는 다시 로그인하지 않아도 된다.
  - 알림 받는 기기 수: 바꾼 뒤 5대. **바꾸기 전 숫자와 옛 쿠키 시험은 못 했다**: 스크립트가 배포 대기 중 네트워크 오류(ECONNRESET)로 멈춰 옛 값 · 쿠키를 잃었다. 기기 등록은 비밀번호와 무관한 표라 영향 없음.
