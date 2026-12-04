# Phase 2g · 사진·전후 전면 개선 + 관리자 추가 기능

대표님 12/04 요청(1차 낮 · 2차 저녁)을 반영한다. 기한 12/06(일) 밤. 이 작업은 12/04 에 만든 `phase-2e` · `phase-2f` · `phase-4b` 프롬프트를 모두 대신한다(그 셋은 실행하지 않았다).

## 진행표

| 단계 | 내용 | 상태 | 커밋 | 끝난 시각(KST) |
| --- | --- | --- | --- | --- |
| 0 | 확인·준비, CLAUDE.md 규칙 변경 | 완료 | 0b59c3e | 12-04 |
| 1 | 바로 고치는 사진(원칙 카드 · 에어컨 작업 과정 · 현관) | 완료 | 585b203 | 12-04 |
| 2 | 전·후 사진 새 틀(가로로 크게 · 종류 표시 · 새 짝 · 예전 짝 정리) | 완료 | 79062fa(코드) · 6d6ed5c(데이터 스크립트) | 12-04 |
| 3 | 사진 크게 보기 | 완료 | b391eb8 | 12-04 |
| 4 | 연출 이미지 준비(AI) | 대체안으로 완료(이미지 0장 · 키 없음) | — | 12-04 |
| 5 | 연출 이미지 적용(에어컨 · 줄눈 · 탄성코트 · 새집증후군 효과 · 원칙 카드) | 대체안으로 완료(5-4 새집증후군 완료, 5-1 · 5-2 · 5-3 · 5-5 는 이미지가 없어 대체안) | 7677369(코드) · 데이터 12-04 | 12-04 |
| 6 | 관리자: 카테고리 사진 바꾸기 · 전·후 맞추기 도구 | 대기 | — | — |
| 7 | 관리자: 방문 통계 | 대기 | — | — |
| 8 | 마무리 | 대기 | — | — |

## 0. 확인·준비 (2026-12-04)

### 시작 상태

| 무엇을 | 결과 |
| --- | --- |
| `main` | efbd3f8(시작 커밋), 작업 트리 깨끗함 |
| 실제 주소 단계 | `https://wannabhomecare.com/version.json` → `stage: production`, 커밋 efbd3f8 |
| 자료 묶음 | `wannab-phase2f-photos.zip` 이 저장소 맨 위에 있어 `materials/raw/` 로 옮기고 `materials/raw/phase2f/` 에 풂(둘 다 커밋 안 함, `.gitignore` 의 `*.zip` · `materials/raw/`). 파일 25개: 에어컨 작업 과정 5 · 현관 1 · 전·후 18 · `seed.json` · `README.md` |
| 이전 프롬프트 흔적 | 없음 — `p2e-` · `p2f-aircon-` · `p2f-clean-` · `p2g-` 항목 0개, `before-after/*/v2/` 파일 0개 |
| 카테고리 문구 덮어쓰기 | `category_text:clean` 만 있고 비어 있음(`{}`). 이번에 바뀌거나 없어지는 칸(원칙 `image.alt`, 에어컨 `process.gallery.note`·갤러리 `image.alt`, 현관 `image.alt`, `beforeAfter.note`)의 덮어쓰기 0개 → 지운 키 없음 |
| `category_media:*` | 없음 |
| 연출 이미지 준비 | `materials/photos/ai/` 폴더 없음(파일 0개). `.env.local` 에 `GEMINI_API_KEY` 없음 → 4단계는 대체안으로 진행 |
| Vercel 방화벽(읽기만) | Attack Challenge Mode 꺼짐(프로젝트 `security` 값 없음), 방화벽 사용자 규칙 · 봇 차단 관리 규칙 설정 없음(활성 설정 `not_found`). 바꾸지 않음 |

### `before_after` 시작 항목 (8개)

| id | service | label | order | published | 크기 | 비고 |
| --- | --- | --- | --- | --- | --- | --- |
| seed-clean-bath | clean | 욕실 | 1 | true | 1200×1600 | 2-6 에서 지움 |
| seed-clean-kitchen | clean | 주방 | 2 | true | 1600×1200 | 2-6 에서 비공개 · 나란히 보기 |
| seed-clean-veranda | clean | 베란다 | 3 | true | 1200×1600 | 2-6 에서 지움 |
| seed-clean-window | clean | 창틀 | 4 | true | 1600×1600 | 2-6 에서 지움 |
| seed-aircon-fan | aircon | 송풍팬 | 1 | true | 1200×1600 | 2-6 에서 지움 |
| seed-aircon-fan-fin | aircon | 송풍팬·냉각핀 | 2 | true | 1200×1600 | 2-6 에서 비공개 · 나란히 보기 |
| seed-aircon-vane | aircon | 토출구 날개 | 3 | true | 1200×1600 | 2-6 에서 지움 |
| seed-aircon-filter | aircon | 필터 | 4 | true | 1200×1600 | 2-6 에서 지움 |

### 규칙 변경 (CLAUDE.md, 2026-12-04 대표님 요청)

- "전·후 사진과 시공 영상에는 고객이 준 실제 자료만 쓴다"를 바꿨다. 전·후 사진 자리에 세 종류를 쓸 수 있다.
  - `real`: 전·후 모두 실제 현장 사진.
  - `staged`: 전은 실제 현장 사진, 후는 그 사진에서 오염만 지운 연출 이미지.
  - `ai`: 전·후 모두 AI 로 만든 연출 이미지.
- 조건: `staged` · `ai` 는 사진 위 표시와 아래 안내 문장을 항상 함께 보여 준다(끄는 기능 없음). 연출 이미지를 '실제 작업 사진' · '실제 시공 사진'이라고 쓰지 않고 대체 텍스트에 '(연출 이미지)'를 넣는다. 연출 후 사진은 실제 작업 결과보다 더 깨끗하게 만들지 않는다. 후기 캡처 · 에어컨 '실제 작업 과정' · 청소 범위 사진은 실제 자료만 쓴다.
- 이유: 표시 없이 실제 결과처럼 보이면 거짓·과장 광고가 될 수 있고, 책임은 광고주인 대표님에게 간다.
- 시공 영상은 그대로 실제 자료만 쓴다.

## 1. 바로 고치는 사진

| 무엇을 | 바꾼 내용 |
| --- | --- |
| 원칙 카드 규칙 | `principlesMode()`(`src/lib/category-media.ts`): 네 칸 모두 사진이 있을 때만 사진 카드, 한 칸이라도 없으면 네 칸 모두 아이콘 카드. 사진 카드 제목 아래 한 줄은 모두 `real` 이면 "사진은 실제 작업 현장입니다.", 한 장이라도 `ai` 면 "사진은 이해를 돕기 위한 AI 연출 이미지입니다." |
| 청소 원칙 | 0번 '완전 탈거 청소' → `Wrench`, 2번 '자재 특성을 고려한 맞춤 케어' → `Layers` |
| 에어컨 원칙 | 1번 '기종별 맞춤 완전 분해 세척' → `Wrench`, 2번 '아이·반려동물 안심 친환경 세제' → `Leaf`, 3번 '현장 책임자 최종 검수 & 5일 무상 A/S' → `ClipboardCheck` |
| 새 아이콘 | `Wrench` · `Layers`(lucide-react 1.16 에 있음, 대체 없음) — `@/components/icons` 와 `src/components/category/icons.ts` |
| 에어컨 '실제 작업 과정' | 한 집에서 순서대로 찍은 `public/real/aircon/process-1..5.webp`(1200×1600). 안내 "한 집에서 작업 순서대로 찍은 실제 사진입니다." 라벨은 그대로 |
| 청소 범위 '현관' | `public/real/clean/scope-entry-v2.webp`(1600×1200, 신발장 안쪽과 현관 타일). 예전 사진은 복도였다 |

지운 `public/real/` 파일(참조 0 확인 뒤, 11개): `clean/principle-1.webp` · `clean/principle-3.webp` · `aircon/principle-2.webp` · `aircon/principle-3.webp` · `aircon/principle-4.webp` · `aircon/work-1..5.webp` · `clean/scope-entry.webp`.

새로 넣은 `public/real/` 파일 6개는 메타데이터(EXIF·XMP·ICC)가 없다(`tests/media-meta.test.mjs`).

검증(실제 주소 585b203, 1440 · 390): `/clean` · `/aircon` · `/kirby` · `/newhome` 원칙 4칸 모두 아이콘 카드, `/aircon` 작업 과정 `process-1..5`, `/clean` 청소 범위 '현관' `scope-entry-v2`, 깨진 이미지 0, 콘솔 에러 0. 캡처 `docs/reports/phase-2g/step1-*`.

## 2. 전·후 사진 새 틀

### 코드 (79062fa — 데이터보다 먼저 배포)

| 무엇을 | 바꾼 내용 |
| --- | --- |
| 데이터(2-1) | `BeforeAfterItem` 에 `display`(slider · side, 없으면 slider) · `kind`(real · staged · ai, 없으면 real) · `proof`(staged 의 실제 후 사진) · `effect`(fumes · sparkle) · `points`(0~1 좌표, 최대 24개). `normalizeBeforeAfter` 가 읽고 지킨다(틀린 값은 기본값 · 버림). 단위 테스트 2개 |
| 겹쳐 보기(2-2) | 틀 너비 가로 `min(100%, 920px, 72svh × 비율)` · 세로 `min(100%, 480px, …)`, 휴대폰은 좌우 여백 12px 만 남김. `sizes` 가로 `(min-width: 1024px) 920px, 94vw` · 세로 `(min-width: 640px) 480px, 94vw`. 손잡이 PC 56px. 처음 보일 때 손잡이 50 → 38 → 62 → 50(1.2초) 한 번 — 만지면 멈춤, 화면당 한 번, 움직임 줄이기면 안 함 |
| 나란히 보기(2-2) | `data-ba-side`, 최대 880px. 세로 사진 2칸, 가로 사진 휴대폰 1칸 · PC 2칸. 두 칸 비율은 후 사진 비율, `object-cover`. 사진마다 전/후 배지와 종류 표시 |
| 종류 표시(2-2) | 겹쳐 보기 틀 안 왼쪽 아래(12px 이상, 어두운 반투명 바탕): real "실제 현장 사진" · staged "전: 실제 사진 · 후: 연출 이미지" · ai "AI 연출 이미지" · fumes "연출 이미지". 틀 아래 안내 문장도 종류별 고정(`src/lib/before-after-view.ts`). 대체 텍스트 끝에 "(연출 이미지)". 관리자에서 끄거나 고치는 길 없음 |
| 구역 제목(2-2) | 공개된 짝에 real 이 없으면 `titleWhenStaged` — 줄눈 "줄눈 시공 전과 후, 한눈에 비교해 보세요" · 탄성코트 "탄성코트 시공 전과 후, 한눈에 비교해 보세요" · 새집증후군 "보이지 않는 유해물질, 시공 전과 후" |
| 짝 바꾸기 | 새 짝 사진을 보이지 않게 먼저 불러온 뒤 한 번에 바꿈(빈 틀 깜빡임 없음, 느리면 2.5초 뒤 바꿈) |
| 안내 문구(2-3) | 청소 `beforeAfter.note` → "실제 입주청소 현장 사진입니다. 같은 자리에서 찍은 전·후 사진을 비교하기 쉽게 각도와 크기만 맞췄습니다." 에어컨은 그대로 |
| 관리자(2-4) | 맨 위 안내 "같은 자리·같은 각도에서, 휴대폰을 가로로 들고 찍은 전·후 사진이 가장 좋습니다." '새 짝 추가'와 목록 줄마다 보기 방식 · 사진 종류(도움말 포함), `후 사진만 연출`이면 '실제 작업 후 사진(선택)'. 목록 줄에 지금 보기 방식 · 종류 · 크기. 저장 액션 `updateBeforeAfterMeta` · `setBeforeAfterProof` · `removeBeforeAfterProof`(zod 확인, 효과는 그대로 둠). 삭제 때 실제 후 사진 파일도 지움 |

### 데이터 (`scripts/phase2g-media.mjs`, 두 번 실행해도 같음)

- 넣기(2-5): `--only=clean,aircon` 로 실행. 새집증후군 짝은 연무 효과 코드가 배포된 뒤 5단계에서 넣는다(코드보다 데이터가 먼저 보이지 않게).
- 에어컨 사진 10장은 시계 방향 90° 회전만 함(1200×1600 → 1600×1200, WebP 품질 90, 메타데이터 없음). 확인: 송풍팬 전은 어두운 부분 위 · 민트 팬 아래, 필터 전은 큰 필터 위 · 흰 그릴 아래.
- 같은 명령 두 번째 실행: 올림 0 · 이미 있음 18 · 더함 0 · 바꿈 0 · 같음 9.
- 사진 주소 18개 모두 200.
- 정리(2-6, `--cleanup`): 새 9쌍이 공개돼 있고 사진이 열리는지 확인한 뒤 실행. 실제 주소가 예전 사진을 더 이상 쓰지 않을 때까지 기다렸다가 파일을 지웠다(화면 캐시 60초 동안 깨진 사진이 보이지 않게).

| 바꾸기 전 | 바꾼 뒤 |
| --- | --- |
| 청소: seed-clean-bath · kitchen · veranda · window (모두 공개, 세로·정사각 섞임) | 청소: p2f-clean-window · veranda · bath · bath-floor (공개, 1600×1200, 겹쳐 보기, real) · seed-clean-kitchen(비공개, 나란히 보기) |
| 에어컨: seed-aircon-fan · fan-fin · vane · filter (모두 공개, 세로) | 에어컨: p2g-aircon-fan · drain · coil · vane · filter (공개, 1600×1200, 나란히 보기, real) · seed-aircon-fan-fin(비공개, 나란히 보기) |

| id | 라벨 | 종류 | 보기 | 순서 | 저장 위치 |
| --- | --- | --- | --- | --- | --- |
| p2f-clean-window | 창틀 | real | slider | 1 | before-after/clean/p2f/window-* |
| p2f-clean-veranda | 베란다 | real | slider | 2 | before-after/clean/p2f/veranda-* |
| p2f-clean-bath | 욕실 | real | slider | 3 | before-after/clean/p2f/bath-* |
| p2f-clean-bath-floor | 욕실 바닥 | real | slider | 4 | before-after/clean/p2f/bath-floor-* |
| p2g-aircon-fan | 송풍팬 | real | side | 1 | before-after/aircon/p2g/fan-before · fan-after-real |
| p2g-aircon-drain | 드레인판 | real | side | 2 | before-after/aircon/p2g/drain-* |
| p2g-aircon-coil | 냉각핀 | real | side | 3 | before-after/aircon/p2g/coil-* |
| p2g-aircon-vane | 토출구 날개 | real | side | 4 | before-after/aircon/p2g/vane-* |
| p2g-aircon-filter | 필터 | real | side | 5 | before-after/aircon/p2g/filter-* |

지운 항목 6개: `seed-clean-window` · `seed-clean-bath` · `seed-clean-veranda` · `seed-aircon-fan` · `seed-aircon-vane` · `seed-aircon-filter`(같은 자리를 새로 맞춘 사진으로 바꿈. 예전 베란다 '전' 사진에는 택배 송장과 창밖 간판이 보였다). 이전 실행 흔적(`p2e-` · `p2f-aircon-` · `v2/`)은 없었다.

지운 파일 12개(모두 그 항목의 전·후 경로, `before-after/` 아래): `before-after/clean/{window,bath,veranda}-{before,after}.webp`, `before-after/aircon/{fan,vane,filter}-{before,after}.webp`.

비공개로 남긴 항목: `seed-clean-kitchen` · `seed-aircon-fan-fin`(`published: false`, `display: side`). 관리자 목록에서 새 짝과 순서가 겹치지 않게 순서만 뒤로 옮겼다(주방 2 → 5, 송풍팬·냉각핀 2 → 6, b391eb8 과 함께 스크립트로). 목록에 없어 건드리지 않은 항목: 없음.

새 베란다 '전' 사진의 상자 라벨 · 종이는 원본 해상도(1600×1200)에서도 글자를 읽을 수 없는 제품 표기다(확대해 확인).

### 검증 (실제 주소)

| 무엇을 | 결과 |
| --- | --- |
| `/clean` 탭 | 창틀 · 베란다 · 욕실 · 욕실 바닥 4개, 모두 겹쳐 보기, 표시 "실제 현장 사진", 안내 문장 새 문구 |
| 겹쳐 보기 틀 너비 | 1440×1000 에서 920px(높이 690), 390×844 에서 366px(높이 275) — 4쌍 모두 |
| 50% 이어짐 | 레일 4줄 · 바닥 줄눈 · 변기 · 세면대가 손잡이 선을 넘어 이어짐(캡처 + 두 장 50% 겹침 확인) |
| 손잡이 | 키보드 50 → 60 → 40, Home/End, 마우스 끌기 → 20, 터치 끌기 → 85(e2e `category-flow` 14개 모두 통과, 실제 주소) |
| 안내 움직임 | 50 → 38 → 62 → 50 한 번, 만지면 그 자리에 멈춤, 움직임 줄이기면 50 그대로 |
| `/aircon` | 송풍팬 · 드레인판 · 냉각핀 · 토출구 날개 · 필터 5개, 가로 사진 나란히 보기(1440: 432×324 두 칸, 390: 366×275 위아래), 표시 "실제 현장 사진", 오른쪽 '전후' 바로가기 있음 |
| `/kirby` · `/grout` · `/coating` · `/newhome` | 전·후 칸 숨김 |
| 화면 캐시 | 데이터 바꾼 뒤 1분 넘게 지나 두 번 열어 새 항목 확인 |
| 콘솔 에러 | 0 |

캡처: `docs/reports/phase-2g/step2-clean-<짝>-0-50-100-{1440,390}.webp`(0 · 50 · 100% 가로로 이어 붙임), `step2-aircon-side-{1440,390}.webp`.

## 3. 사진 크게 보기 (b391eb8)

| 무엇을 | 바꾼 내용 |
| --- | --- |
| `src/components/ui/Lightbox.tsx`(새) | 기존 `Dialog`(네이티브 `<dialog>`) 위. 사진 목록(src · alt · 설명, 필요하면 종류 표시 · 안내 문장)과 시작 번호를 받는다. 사진 틀은 사진 비율 그대로 최대 94vw × 82svh(위 닫기 버튼 · 아래 설명 자리를 남김), `object-contain`, 어두운 바탕. 이전 · 다음 버튼, 키보드 ←/→, 휴대폰 옆으로 밀기(40px 넘게, 세로보다 1.5배 크게). 한 장이면 버튼 숨김. 아래에 설명과 '2 / 5'. 이름: 창 "사진 크게 보기", 버튼 "이전 사진" · "다음 사진" · "닫기" |
| `Dialog` | `size` 값 추가: `default`(지금처럼 최대 720px — 후기 크게 보기 그대로) · `photo`(내용 크기, 최대 94vw, 바탕 95%). 열려 있는 동안 `html` 에도 스크롤 잠금을 건다 — `html` 에 `overflow-x: clip` 이 있어 `body` 만 잠그면 PC 마우스 휠로 뒤 화면이 움직였다(후기 · 작업 영상 창도 함께 고쳐짐). 스크롤바 자리는 `scrollbar-gutter: stable` 로 남겨 화면이 옆으로 밀리지 않음 |
| 에어컨 '실제 작업 과정' | 서버 컴포넌트에서 사진 줄만 `ProcessGallery`(클라이언트)로 나눔. 사진 5장이 버튼, 오른쪽 아래 작은 돋보기. 크게 보기 설명 "1 보양" … "5 재조립 후" |
| 청소 범위 | 사진이 버튼(오른쪽 아래 돋보기). 지금 고른 공간부터 여섯 공간을 넘겨 본다. 설명은 공간 이름, 사진 위 "실제 현장 사진" |
| 나란히 보기 전·후 | 두 장. 설명 "송풍팬 · 세척 전" 처럼, 사진 위 종류 표시(연출 사진이면 안내 문장도). 아래에 "사진을 누르면 크게 보입니다" |
| 연출 짝의 실제 사진 | `kind: staged` 이고 실제 후 사진(`proof`)이 있으면 틀 아래 "실제 {후 배지 말} 사진 보기"(에어컨: "실제 세척 후 사진 보기") → 실제 전 · 실제 후 두 장, 설명 끝에 "(실제 사진)" |
| 바꾸지 않음 | 겹쳐 보기 손잡이, 후기 캡처 크게 보기 |
| 새 아이콘 | `ZoomIn` |

### 검증

| 무엇을 | 결과 |
| --- | --- |
| 작업 과정 · 청소 범위 · 나란히 보기(실제 주소, 1440 · 390) | 열기 → 다음 → 이전 → 닫기 버튼 / Enter 로 열기 → → ← → Esc / 바깥 누르기 / 휴대폰 터치 밀기(다음 · 이전) 모두 통과. 닫으면 연 버튼으로 포커스가 돌아옴. 열려 있는 동안 휠을 굴려도 뒤 화면 위치 그대로 |
| 사진 크기 | 1440×1000: 가로 사진 1056×792, 세로 사진 594×792 / 390×844: 가로 367×274, 세로 367×489 |
| 실제 사진 보기(연출 짝) | 지금 공개된 연출 짝이 없어(4단계 이미지 없음) 로컬 시험 화면(저장소 밖 하네스, DB 에 저장하지 않음)에서 같은 컴포넌트로 확인: 버튼 → '송풍팬 · 세척 전 (실제 사진)' → '송풍팬 · 세척 후 (실제 사진)', 키보드 · 터치 · 포커스 모두 통과 |
| e2e `category-flow` | 사진 크게 보기 3곳 검사를 더해 17개 모두 통과(실제 주소) |
| 콘솔 에러 | 0 |

캡처: `docs/reports/phase-2g/step3-lightbox-{process,scope,side,proof}-{1440,390}.webp`(proof 는 로컬 시험 화면, 두 장 모두 실제 사진), `step3-zoom-buttons-{1440,390}.webp`(돋보기 · 안내 문구).

## 4. 연출 이미지 준비(AI) — 대체안으로 완료

| 확인 | 결과 |
| --- | --- |
| `materials/photos/ai/` | 폴더 없음(이미지 0장, 4단계 시작 때 다시 확인) |
| `GEMINI_API_KEY` | `.env.local` 에 없음 → 만들기(4-1) 건너뜀. API 호출 0회, `scripts/ai-images.mjs` 만들지 않음 |
| 판정(4-2) · 사이트용 준비(4-3) | 판정할 이미지 없음 |

없는 이미지(전부): 필수 10장 `aircon-fan-after` · `aircon-drain-after` · `aircon-coil-after` · `aircon-vane-after` · `aircon-filter-after` · `grout-bath-before` · `grout-bath-after` · `coating-veranda-before` · `coating-veranda-after` · `newhome-room`, 카드 8장 `principle-clean-1~4` · `principle-aircon-1~4`, 있으면 좋은 4장 `grout-entry-before/after` · `coating-laundry-before/after`.

쓴 대체안: 에어컨은 실제 사진 나란히 보기(2-5 상태), 줄눈 · 탄성코트 전·후 칸은 숨김, 새집증후군은 밝은 빈 거실 실제 사진(`/real/clean/hero.webp`)을 바탕으로 연무 효과(5-4), 원칙 카드는 아이콘.

## 5. 연출 이미지 적용

### 5-4 새집증후군 연무 효과 (7677369 코드 → 배포 확인 → 데이터)

| 무엇을 | 내용 |
| --- | --- |
| 바탕 사진 | `newhome-room`(AI) 없음 → 밝은 빈 거실 실제 사진 `/real/clean/hero.webp`(1920×1440 → 1600×1200 크기만 맞춤). 그래서 `kind: staged` |
| 짝 | `p2g-newhome-room` · "새 아파트 방" · 겹쳐 보기 · `effect: fumes` · 공개 · 저장 위치 `before-after/newhome/p2g/room-{before,after}.webp` |
| 전 사진 | 같은 사진을 미리 어둡고 탁하게 만든 것(밝기 0.66 · 채도 0.7). 자바스크립트가 없어도 어둡다. 실제 사진의 밝기를 바꾼 것은 이 한 장뿐(규칙의 예외) |
| 후 사진 | 바탕 사진 그대로 |
| 연무가 나오는 곳(`points`, 선 7개) | 뒤 벽 걸레받이 2 · 오른쪽 벽 걸레받이 2 · 왼쪽 벽 걸레받이 1 · 큰 창 창틀 아래 1 · 오른쪽 창 창틀 아래 1. 이 방에는 붙박이장 · 서랍이 없어 문틈 · 서랍 틈은 쓰지 않았다(코드는 세로선이면 양옆으로 퍼지게 되어 있다) |
| 모양 | 부드러운 원 9개를 겹친 연기 덩어리 무늬 4가지(가장자리는 0 으로 사라짐), 세로로 1.35배 길게. 색은 토큰 `FUMES_COLOR`(`src/lib/theme-tokens.ts`, 거의 검은 회갈색). 입자 하나는 옅고(가장 짙을 때 0.2~0.32) 겹쳐서 짙어진다. 갓 나온 작은 입자는 보이지 않게 시작해 커지면서 짙어진다(점 · 얼룩처럼 보이지 않게) |
| 움직임 | 틈에서 나와 위로 올라가며 퍼짐(크기 0.6 → 1.8), 3~5초 동안 나타났다 옅어짐, 좌우로 조금 흔들림. 약 30fps, PC 140개 · 휴대폰 80개까지(휴대폰은 하나하나를 1.3배 짙게) |
| 첫 움직임 | 보이기 전 손잡이 100%(전체가 어두운 전 사진) → 화면에 60% 넘게 보이면 1.2초 그대로 → 1.6초 동안 0%(밝은 후 사진)까지 → 0.8초 동안 50%. 한 번만, 만지면 그 자리에서 멈춤 |
| 표시 · 문장 | 틀 안 "연출 이미지", 아래 "눈에 보이지 않는 유해물질을 이해하기 쉽게 표현한 연출 이미지입니다.", 대체 텍스트 둘 다 끝에 "(연출 이미지)". 구역 제목은 실제 사진 짝이 없어 `titleWhenStaged` "보이지 않는 유해물질, 시공 전과 후". 새 건강 효과 · 수치 문장 없음 |
| 성능 | 화면에 보일 때만 그림, 화면 밖 · 숨은 탭이면 멈춤, 화면 픽셀 배율 최대 1.5, 캔버스 `aria-hidden` |
| 움직임 줄이기 | 같은 시드로 미리 흘려 둔 한 장면만 그림, 첫 움직임 없음(손잡이 50%) |

다듬기(2회): 1차 — 처음 만든 것은 너무 옅어 '연기가 나온다'로 안 보여 진하기 · 크기 · 올라가는 높이를 키움 → 걸레받이를 따라 둥근 점처럼 보이는 곳이 생김. 2차 — 갓 나온 입자를 옅게 시작하게 하고(수명 35%까지 천천히 짙어짐) 무늬를 더 퍼지게 · 세로로 길게 바꾼 뒤 전체 진하기를 맞춤, 휴대폰은 입자가 적은 만큼 1.3배. 점 · 얼룩 없이 창과 벽을 타고 오르는 연기로 보이는 것을 0 · 50 · 100% 와 움직이는 중 캡처로 확인하고 멈춤.

| 검증(실제 주소) | 결과 |
| --- | --- |
| `/newhome` 전·후 칸 | 나타남. 표시 "연출 이미지", 안내 문장, 대체 텍스트 "새 아파트 방 시공 전 (연출 이미지)" · "새 아파트 방 시공 후 (연출 이미지)", 칸 안에 '실제' 글자 없음(e2e) |
| 연무 위치 | 캔버스가 전 층(잘리는 층) 안에 있어 손잡이 왼쪽에서만 보임(0% 에서 안 보임, 100% 에서 전체) |
| 첫 움직임 | 1440: 100 → 10 → 48 → 50 / 390: 100(1.3초) → 86 → 27 → 1 → 31 → 50. 움직임 줄이기: 50 그대로 |
| 움직이는지 · 멈추는지 | 보일 때 캔버스가 바뀜, 화면 밖으로 스크롤하면 안 바뀜, 숨은 탭이면 안 바뀜, 다시 보이면 바뀜(1440 · 390 모두) |
| 캔버스 크기 | 1440: 920×690(배율 1) / 390(기기 배율 3): 549×412 = 366 × 1.5 |
| 단위 테스트 `tests/fumes.test.ts` | 6개 통과(개수 한도, 선 위에서 나옴, 위로 올라감, 크기 0.6 → 1.8, 처음엔 안 보임 · 끝엔 옅어짐, 문틈은 양옆, 같은 시드 같은 장면, 첫 움직임 시간표) |
| 스크립트 두 번째 실행 | 올림 0 · 이미 있음 20 · 바꿈 0 · 같음 10(키 순서와 상관없이 비교하도록 고침) |
| 콘솔 에러 | 0 |

캡처: `docs/reports/phase-2g/step5-newhome-fumes-0-50-100-{1440,390}.webp`, `step5-newhome-fumes-intro-move-{1440,390}.webp`(첫 움직임 두 장 + 움직이는 중 두 장), `step5-newhome-fumes-reduced-motion-{1440,390}.webp`, `step5-newhome-section-{1440,390}.webp`.

### 5-1 · 5-2 · 5-3 · 5-5 — 대체안

| 단계 | 필요한 이미지 | 대체안(지금 상태) |
| --- | --- | --- |
| 5-1 에어컨 연출 후 사진 | `aircon-{fan,drain,coil,vane,filter}-after` | 실제 전 · 실제 후 사진을 나란히 보기(2-5 상태). 스크립트는 `materials/raw/phase2g/ready/aircon-<key>-after-staged.webp` 가 생기면 그 짝만 겹쳐 보기 + `staged` + 실제 후 사진 버튼으로 바꾼다 |
| 5-2 줄눈 | `grout-bath-before/after`(필수), `grout-entry-before/after` | 전·후 칸 숨김. 반짝임(`sparkle`) 효과는 줄눈 짝이 생길 때 함께 만든다 |
| 5-3 탄성코트 | `coating-veranda-before/after`(필수), `coating-laundry-before/after` | 전·후 칸 숨김 |
| 5-5 원칙 카드 사진 | `principle-clean-1~4`, `principle-aircon-1~4` | 네 칸 모두 아이콘(1단계 상태) |
