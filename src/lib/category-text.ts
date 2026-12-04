/**
 * 카테고리 화면 문구 고치기(관리자) — 순수 함수만 둔다(테스트로 고정).
 *
 * 기본 문구는 src/content/categories/*.ts(고객 자료 그대로)에 있다. 관리자에서 고친 글자는
 * site_content("category_text:<slug>")에 { "경로": "새 글자" } 로만 저장하고, 화면을 그릴 때 덮어쓴다.
 * - 고칠 수 있는 것은 이미 있는 글자 칸뿐이다(칸을 늘리거나 지우지 않는다).
 * - 사진 경로·위치·종류, 주소, 아이콘, 색 이름, 초안 표시(draft·draftNote)는 고칠 수 없다.
 * - 기본값과 같거나 빈 값은 저장하지 않는다(= 기본값으로 되돌리기).
 */
import type { CategoryContent } from "@/content/categories/types";

export const categoryTextKey = (slug: string) => `category_text:${slug}`;
export const MAX_TEXT = 3000;

export type TextOverrides = Record<string, string>;

/** 글자여도 고치지 않는 칸 */
const LOCKED = new Set([
  "slug",
  "source",
  "src",
  "poster",
  "focus",
  "kind",
  "swatch",
  "href",
  "icon",
  "draftNote",
  "quoteService",
]);

export type TextField = {
  path: string;
  /** 위 단계 묶음(첫 화면 · 원칙 …) */
  section: string;
  label: string;
  value: string;
  draft: boolean;
};

const SECTION: Record<string, string> = {
  seo: "검색 결과 문구",
  hero: "첫 화면",
  notice: "안내 문구",
  why: "왜 필요한가요 · 무엇이 다른가요",
  principles: "원칙",
  process: "작업 프로세스",
  beforeAfter: "전·후 사진",
  scope: "청소 범위",
  materials: "자재",
  grades: "도료 종류",
  colors: "컬러 미리보기",
  compare: "방법 비교",
  crossSell: "함께 보면 좋은 서비스",
  faq: "자주 묻는 질문",
  cta: "아래 견적 띠",
};

const WORD: Record<string, string> = {
  title: "제목",
  titleWhenStaged: "제목(연출 사진만 있을 때)",
  body: "본문",
  kicker: "작은 제목",
  lead: "이끄는 문장",
  description: "설명",
  chips: "칩",
  hashtags: "해시태그",
  slogan: "슬로건",
  videos: "영상",
  label: "이름",
  alt: "설명(화면 낭독용)",
  image: "사진",
  need: "왜 필요한가요",
  diff: "무엇이 다른가요",
  items: "항목",
  steps: "단계",
  gallery: "사진 모음",
  note: "안내",
  customerSpots: "고객 관심 부위",
  tabs: "탭",
  waiting: "준비 중 문구",
  rooms: "공간",
  name: "이름",
  footnote: "아래 주석",
  columns: "표 머리글",
  rows: "줄",
  values: "칸",
  no: "번호",
  origin: "원산지",
  desc: "설명",
  lineup: "라인업",
  lights: "조명",
  swatches: "색",
  fit: "어울리는 곳",
  q: "질문",
  a: "답",
};

function labelOf(segs: (string | number)[]): string {
  const out: string[] = [];
  for (const s of segs.slice(1)) {
    if (typeof s === "number") {
      if (out.length) out[out.length - 1] += ` ${s + 1}`;
      else out.push(`${s + 1}번`);
    } else out.push(WORD[s] ?? s);
  }
  return out.join(" › ") || SECTION[String(segs[0])] || String(segs[0]);
}

/** 고칠 수 있는 글자 칸 목록(화면 순서) */
export function listTextFields(c: CategoryContent): TextField[] {
  const out: TextField[] = [];
  const walk = (v: unknown, segs: (string | number)[], draft: boolean) => {
    if (typeof v === "string") {
      const top = String(segs[0]);
      out.push({
        path: segs.join("."),
        section: SECTION[top] ?? top,
        label: labelOf(segs),
        value: v,
        draft,
      });
      return;
    }
    if (Array.isArray(v)) {
      v.forEach((x, i) => walk(x, [...segs, i], draft));
      return;
    }
    if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      const d = draft || o.draft === true;
      for (const [k, x] of Object.entries(o)) {
        if (LOCKED.has(k)) continue;
        walk(x, [...segs, k], d);
      }
    }
  };
  for (const [k, v] of Object.entries(c)) {
    // 이름은 관리자 '약속 · 메뉴'의 메뉴 이름을 따른다
    if (LOCKED.has(k) || k === "name") continue;
    walk(v, [k], false);
  }
  return out;
}

/** 저장할 값만 남긴다: 있는 칸 · 글자 · 길이 제한 · 기본값과 다름 */
export function normalizeTextOverrides(raw: unknown, base: CategoryContent): TextOverrides {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const defaults = new Map(listTextFields(base).map((f) => [f.path, f.value]));
  const out: TextOverrides = {};
  for (const [path, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v !== "string") continue;
    const def = defaults.get(path);
    if (def === undefined) continue;
    const t = v.replace(/\r\n?/g, "\n").trim();
    if (!t || t.length > MAX_TEXT || t === def) continue;
    out[path] = t;
  }
  return out;
}

/** 기본 문구에 고친 글자를 덮어쓴 새 객체(원본은 그대로) */
export function applyTextOverrides(base: CategoryContent, raw: unknown): CategoryContent {
  const ov = normalizeTextOverrides(raw, base);
  if (Object.keys(ov).length === 0) return base;
  const c = structuredClone(base) as unknown as Record<string, unknown>;
  for (const [path, v] of Object.entries(ov)) {
    const segs = path.split(".");
    let cur: unknown = c;
    for (const s of segs.slice(0, -1)) cur = (cur as Record<string, unknown>)[s];
    (cur as Record<string, unknown>)[segs[segs.length - 1]] = v;
  }
  return c as unknown as CategoryContent;
}
