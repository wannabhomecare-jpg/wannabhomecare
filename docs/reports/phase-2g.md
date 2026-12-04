# Phase 2g · 사진·전후 전면 개선 + 관리자 추가 기능

대표님 12/04 요청(1차 낮 · 2차 저녁)을 반영한다. 기한 12/06(일) 밤. 이 작업은 12/04 에 만든 `phase-2e` · `phase-2f` · `phase-4b` 프롬프트를 모두 대신한다(그 셋은 실행하지 않았다).

## 진행표

| 단계 | 내용 | 상태 | 커밋 | 끝난 시각(KST) |
| --- | --- | --- | --- | --- |
| 0 | 확인·준비, CLAUDE.md 규칙 변경 | 완료 | 0b59c3e | 12-04 |
| 1 | 바로 고치는 사진(원칙 카드 · 에어컨 작업 과정 · 현관) | 완료 | 585b203 | 12-04 |
| 2 | 전·후 사진 새 틀(가로로 크게 · 종류 표시 · 새 짝 · 예전 짝 정리) | 진행 중(코드 배포) | — | — |
| 3 | 사진 크게 보기 | 대기 | — | — |
| 4 | 연출 이미지 준비(AI) | 대기 | — | — |
| 5 | 연출 이미지 적용(에어컨 · 줄눈 · 탄성코트 · 새집증후군 효과 · 원칙 카드) | 대기 | — | — |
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
