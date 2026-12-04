/**
 * 카테고리 사진 바꾸기(관리자) — 순수 함수만 둔다(테스트로 고정).
 *
 * 기본 사진은 src/content/categories/*.ts 에 있다. 관리자가 올린 사진은
 * site_content("category_media:<slug>")에 { "<칸 경로>": { url, path, width, height, alt, kind } } 로만 저장하고,
 * 화면을 그릴 때 덮어쓴다(getCategoryContent → applyMediaOverrides). '카테고리 문구'의 설명(alt)보다 이 값이 앞선다.
 *
 * 바꿀 수 있는 칸(늘리거나 지우지 않는다):
 * - 첫 화면 사진 hero.image(6개 카테고리)
 * - 원칙 카드 사진 principles.items.<n>.image(카테고리마다 4칸)
 * - 에어컨 작업 과정 process.gallery.items.<n>.image(5칸) — 실제 현장 사진만
 * - 청소 범위 scope.rooms.<n>.image(6칸) — 실제 현장 사진만
 * 모르는 경로 · 틀린 값은 버린다.
 */
import type { CategoryContent, CategoryImage } from "@/content/categories/types";

export const categoryMediaKey = (slug: string) => `category_media:${slug}`;
export const MEDIA_ALT_MAX = 120;

export type MediaKind = "real" | "ai";
export type MediaOverride = { url: string; path: string; width: number; height: number; alt: string; kind: MediaKind };
export type MediaOverrides = Record<string, MediaOverride>;

export type SlotGroup = "hero" | "principles" | "process" | "scope";
export type MediaSlot = {
  path: string;
  group: SlotGroup;
  /** 화면에 보일 이름(예: "청소 범위 · 현관") */
  label: string;
  /** 자르는 틀(첫 화면은 자르지 않음) */
  crop: "4:3" | "3:4" | null;
  /** 실제 현장 사진만 올릴 수 있는 칸 */
  realOnly: boolean;
  /** 기본 사진(원칙 카드는 없을 수 있다 = 그림) */
  base?: CategoryImage;
};

/** 바꿀 수 있는 칸 목록(화면 순서) */
export function listMediaSlots(c: CategoryContent): MediaSlot[] {
  const out: MediaSlot[] = [{ path: "hero.image", group: "hero", label: "첫 화면 사진", crop: null, realOnly: false, base: c.hero.image }];
  c.principles.items.slice(0, 4).forEach((it, i) =>
    out.push({ path: `principles.items.${i}.image`, group: "principles", label: `원칙 ${i + 1} · ${it.title}`, crop: "4:3", realOnly: false, base: it.image }),
  );
  c.process?.gallery?.items.forEach((g, i) =>
    out.push({ path: `process.gallery.items.${i}.image`, group: "process", label: `작업 과정 · ${i + 1} ${g.label}`, crop: "3:4", realOnly: true, base: g.image }),
  );
  c.scope?.rooms.forEach((r, i) =>
    out.push({ path: `scope.rooms.${i}.image`, group: "scope", label: `청소 범위 · ${r.name}`, crop: "4:3", realOnly: true, base: r.image }),
  );
  return out;
}

const encodePath = (p: string) => p.split("/").map(encodeURIComponent).join("/");

/**
 * 저장할 수 있는 값만 남긴다.
 * mediaBase: 이 프로젝트 site-media 공개 주소의 앞부분(…/storage/v1/object/public/site-media/). 다른 곳의 주소는 버린다.
 */
export function normalizeMediaOverrides(raw: unknown, base: CategoryContent, mediaBase: string): MediaOverrides {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const slots = new Map(listMediaSlots(base).map((s) => [s.path, s]));
  const prefix = mediaBase.endsWith("/") ? mediaBase : `${mediaBase}/`;
  const out: MediaOverrides = {};
  for (const [path, v] of Object.entries(raw as Record<string, unknown>)) {
    const slot = slots.get(path);
    if (!slot || !v || typeof v !== "object") continue;
    const o = v as Record<string, unknown>;
    const file = typeof o.path === "string" ? o.path : "";
    if (!new RegExp(`^category/${base.slug}/[\\w-]+\\.webp$`).test(file)) continue;
    if (typeof o.url !== "string" || o.url !== `${prefix}${encodePath(file)}`) continue;
    const width = Number(o.width);
    const height = Number(o.height);
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 10000 || height > 10000) continue;
    const alt = typeof o.alt === "string" ? o.alt.trim() : "";
    if (!alt || alt.length > MEDIA_ALT_MAX) continue;
    if (o.kind !== "real" && o.kind !== "ai") continue;
    if (slot.realOnly && o.kind !== "real") continue;
    out[path] = { url: o.url, path: file, width, height, alt, kind: o.kind };
  }
  return out;
}

/** 기본(문구까지 고친) 내용에 올린 사진을 덮어쓴 새 객체(원본은 그대로) */
export function applyMediaOverrides(base: CategoryContent, raw: unknown, mediaBase: string): CategoryContent {
  const ov = normalizeMediaOverrides(raw, base, mediaBase);
  const entries = Object.entries(ov);
  if (entries.length === 0) return base;
  const c = structuredClone(base) as unknown as Record<string, unknown>;
  for (const [path, m] of entries) {
    const segs = path.split(".");
    let cur: unknown = c;
    for (const s of segs.slice(0, -1)) cur = (cur as Record<string, unknown>)[s];
    const img: CategoryImage = { src: m.url, alt: m.alt, focus: "center", kind: m.kind };
    (cur as Record<string, unknown>)[segs[segs.length - 1]] = img;
  }
  return c as unknown as CategoryContent;
}

/** 칸의 지금 상태: 올린 사진 / 기본 사진 / 그림(원칙 카드에 사진이 없을 때) */
export function slotStatus(slot: MediaSlot, ov: MediaOverrides): "uploaded" | "default" | "icon" {
  if (ov[slot.path]) return "uploaded";
  return slot.base ? "default" : "icon";
}
