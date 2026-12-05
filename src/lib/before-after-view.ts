/**
 * 전·후 사진 화면 규칙(순수 함수 — 서버·브라우저·테스트 공통).
 *
 * 사진 종류 표시와 안내 문장은 코드에 고정한다. 관리자에서 끄거나 고칠 수 없다(2026-12-04 규칙).
 * - real: 실제 현장 사진 / staged: 전은 실제, 후는 오염만 지운 연출 / ai: 전·후 모두 AI 연출
 * - effect "fumes"(새집증후군 연무)는 종류와 상관없이 '연출 이미지'
 */
import type { BeforeAfterItem } from "@/types/database";

type KindPart = Pick<BeforeAfterItem, "kind" | "effect">;
type Size = { width: number; height: number };

export const STAGED_NOTE = "전 사진은 실제 현장 사진입니다. 후 사진은 같은 구도로 비교하실 수 있게 오염만 지운 연출 이미지입니다.";
export const AI_NOTE = "이해를 돕기 위해 AI로 만든 연출 이미지입니다. 실제 시공 사진은 준비되는 대로 바꿔 올립니다.";
export const FUMES_NOTE = "눈에 보이지 않는 유해물질을 이해하기 쉽게 표현한 연출 이미지입니다.";
export const STAGED_SUFFIX = "(연출 이미지)";

const kindOf = (it: KindPart) => it.kind ?? "real";

/** 겹쳐 보기: 틀 안 왼쪽 아래 표시 한 줄 */
export function sliderKindLabel(it: KindPart): string {
  if (it.effect === "fumes") return "연출 이미지";
  switch (kindOf(it)) {
    case "staged":
      return "전: 실제 사진 · 후: 연출 이미지";
    case "ai":
      return "AI 연출 이미지";
    default:
      return "실제 현장 사진";
  }
}

/** 이 사진이 연출(실제 사진이 아님)인지 */
export function isStagedPhoto(it: KindPart, which: "before" | "after"): boolean {
  if (it.effect === "fumes") return true;
  const k = kindOf(it);
  return k === "ai" || (k === "staged" && which === "after");
}

/** 나란히 보기: 사진마다 왼쪽 아래 표시 [전, 후] */
export function sideKindLabels(it: KindPart): [string, string] {
  const one = (which: "before" | "after") => {
    if (!isStagedPhoto(it, which)) return "실제 현장 사진";
    return kindOf(it) === "ai" && it.effect !== "fumes" ? "AI 연출 이미지" : "연출 이미지";
  };
  return [one("before"), one("after")];
}

/** 틀 아래 안내 문장. real 은 그 카테고리의 beforeAfter.note */
export function kindNote(it: KindPart, realNote: string): string {
  if (it.effect === "fumes") return FUMES_NOTE;
  switch (kindOf(it)) {
    case "staged":
      return STAGED_NOTE;
    case "ai":
      return AI_NOTE;
    default:
      return realNote;
  }
}

/** 대체 텍스트: '라벨 배지', 연출인 사진은 끝에 (연출 이미지) */
export function baAlt(it: KindPart & { label: string }, which: "before" | "after", badges: [string, string]): string {
  const base = `${it.label} ${which === "before" ? badges[0] : badges[1]}`.trim();
  return isStagedPhoto(it, which) ? `${base} ${STAGED_SUFFIX}` : base;
}

/** staged + proof 일 때 틀 아래 버튼 글자: '실제 세척 후 사진 보기' */
export function proofButtonLabel(badges: [string, string]): string {
  return `실제 ${badges[1]} 사진 보기`;
}

/** 공개된 짝 가운데 real 이 하나도 없으면 titleWhenStaged(값이 없으면 title) */
export function beforeAfterTitle(ba: { title: string; titleWhenStaged?: string }, items: KindPart[]): string {
  const anyReal = items.some((it) => kindOf(it) === "real" && it.effect !== "fumes");
  return !anyReal && items.length > 0 && ba.titleWhenStaged ? ba.titleWhenStaged : ba.title;
}

export const isPortrait = (s: Size) => s.height > s.width;

/** 겹쳐 보기 틀 너비: 가로 min(100%, 920px, 72svh × 가로/세로), 세로 min(100%, 480px, 72svh × 가로/세로) */
export function sliderFrameWidth(s: Size): string {
  const ratio = Math.round((s.width / s.height) * 10000) / 10000;
  return `min(100%, ${isPortrait(s) ? 480 : 920}px, calc(72svh * ${ratio}))`;
}

export function sliderSizes(s: Size): string {
  return isPortrait(s) ? "(min-width: 640px) 480px, 94vw" : "(min-width: 1024px) 920px, 94vw";
}

export function sideSizes(s: Size): string {
  return isPortrait(s) ? "(min-width: 1024px) 432px, 47vw" : "(min-width: 640px) 432px, 94vw";
}

/**
 * 겹쳐 보기 위쪽의 '전' · '후' 이름표: 그쪽 사진이 거의 안 보일 때 숨긴다(보완 2 · 2026-12-05).
 * 손잡이가 8% 아래면 왼쪽 '전', 92% 위면 오른쪽 '후'. 종류 표시 · 안내 문장 · 생성 표시는 늘 보인다
 */
export const BADGE_FADE = { beforeBelow: 8, afterAbove: 92, ms: 150 } as const;
export function badgeShown(pos: number): { before: boolean; after: boolean } {
  return { before: pos >= BADGE_FADE.beforeBelow, after: pos <= BADGE_FADE.afterAbove };
}

/**
 * 처음 보일 때 손잡이 안내 움직임(50 → 38 → 62 → 50, 1.2초). t 는 0~1.
 * 구간마다 부드럽게(ease-in-out) 잇는다.
 */
export function hintPosition(t: number): number {
  const keys = [50, 38, 62, 50];
  const c = Math.min(1, Math.max(0, t)) * (keys.length - 1);
  const i = Math.min(keys.length - 2, Math.floor(c));
  const f = c - i;
  const e = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
  return keys[i] + (keys[i + 1] - keys[i]) * e;
}

/** 새집증후군 연무 효과의 첫 움직임: 1.2초 동안 손잡이 100%(연기 가득한 전 사진) → 1.4초 동안 0%(밝은 후 사진)까지 쓸어 넘김 → 0.8초 동안 50% */
export const FUMES_INTRO_MS = 3400;
export function fumesIntroPosition(t: number): number {
  const ms = Math.min(1, Math.max(0, t)) * FUMES_INTRO_MS;
  const ease = (f: number) => (f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2);
  if (ms <= 1200) return 100;
  if (ms <= 2600) return 100 * (1 - ease((ms - 1200) / 1400));
  return 50 * ease((ms - 2600) / 800);
}
