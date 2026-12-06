# Phase 4e · 실시간 접수 현황 · 인스타그램 연결 링크 · 메타 픽셀

상태: **진행 중** (2026-12-06 1차 실행)

## 0. 시작 때 상태 (2026-12-06)

- `main` 깨끗, 실제 주소 `/version.json` = `17701b0`(= `main`). 단계 `production`.
- `.env.local`: `META_APP_ID`(16) · `META_APP_SECRET`(32) · `META_LOGIN_CONFIG_ID`(16) · `INSTAGRAM_TOKEN_KEY`(44) 있음(이름 · 길이만 봄).
- 실시간 목록 스위치(`live_board`): 켬(`enabled` 만 저장돼 있음). 공개 뷰 `quote_request_board` 실제 줄 1건, 그중 24시간 안 0건.
- 인스타그램: **연결 전**(메타 앱 값은 있음, 연결 줄 0), 옮겨 둔 게시물 0개. 메인에 인스타그램 구역 없음.
- 메인 첫 화면 오른쪽: '30초 무료 견적 문의' 카드(실제 1건 < 5건이라 견적 시작 카드).
- 시작 캡처(실제 주소, 읽기만): `phase-4e/before-first-view-{390,1440}.webp`, `phase-4e/before-instagram-area-{390,1440}.webp`(인스타그램 구역이 없어 후기 끝 ~ 견적 머리).
- Lighthouse 모바일 시작 값(3번 가운데값, `phase-4e/lighthouse-start.json`): `/` **90**(52 · 93 · 90, FCP 2.1초 · LCP 3.0초 · TBT 153ms · CLS 0.000), `/kirby` **92**(92 · 92 · 90, CLS 0.000). 기준: `/` 87 이상, `/kirby` 89 이상, CLS 0.02 넘게 늘지 않음.
