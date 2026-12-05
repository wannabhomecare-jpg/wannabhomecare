/**
 * CSS 밖에서 색 값이 꼭 필요한 곳(브라우저 테마 색 등)에만 쓰는 토큰.
 * 값은 src/app/globals.css 의 @theme 과 같다.
 */
export const BRAND_600 = "#356BA7";
export const BRAND_900 = "#142A4F";

/** 알림 메일(인라인 스타일만 되는 곳)에 쓰는 색 */
export const MAIL_COLORS = {
  brand: BRAND_600,
  ink: BRAND_900,
  text: "#334155",
  muted: "#64748B",
  line: "#E2E8F0",
  bg: "#F8FAFC",
  white: "#FFFFFF",
} as const;

/**
 * 탄성코트 '컬러 미리보기' 견본 색(예시 — 협력업체 색상표가 오면 바꾼다).
 * 카테고리 문구 파일에는 색 값을 두지 않고 이 이름으로 부른다.
 */
export const COATING_SWATCHES = {
  snowWhite: "#F4F3EE",
  pearlWhite: "#EEEAE0",
  creamIvory: "#EFE5CF",
  lightGray: "#D9DADA",
  auroraSilver: "#CDD1D6",
} as const;
export type CoatingSwatchKey = keyof typeof COATING_SWATCHES;

/**
 * 새집증후군 전·후의 연무 효과(연출) 색 — 거의 검은 회갈색. 캔버스에서 낮은 불투명도로 겹쳐 그린다.
 * 컴포넌트에는 색 값을 적지 않고 이 이름으로 부른다.
 */
export const FUMES_COLOR = "#17140F";

/**
 * 줄눈 '시공 후' 펄 반짝임(연출) 색 — 흰색에서 아주 옅은 금색 사이. 캔버스에서 작은 빛 점으로 그린다.
 * 컴포넌트에는 색 값을 적지 않고 이 이름으로 부른다.
 */
export const SPARKLE_COLORS = { white: "#FFFFFF", pearlGold: "#FFF3D6" } as const;
