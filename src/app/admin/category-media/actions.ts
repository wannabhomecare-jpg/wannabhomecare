"use server";

/**
 * 관리자: 카테고리 사진 바꾸기 · 처음 사진으로.
 * 확인 순서: 관리자 확인 → 칸 · 설명 · 종류 확인 → 사진 확인(형식 · 5MB · 틀 비율) → site-media category/<slug>/ 에 저장
 * → site_content("category_media:<slug>") 갱신 → 예전에 올린 파일 지우기 → 화면 새로 그리기.
 * 작업 과정 · 청소 범위 칸은 실제 현장 사진만 받는다. 사진 내용은 바꾸지 않는다(브라우저에서 자르기 · 크기만).
 */
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { CATEGORIES, isCategorySlug } from "@/content/categories";
import { assertAdmin } from "@/lib/auth";
import { MEDIA_ALT_MAX, categoryMediaKey, listMediaSlots, type MediaOverrides } from "@/lib/category-media-overrides";
import { removeFiles, store } from "@/lib/media-store";
import { getCategoryMediaOverrides, setSiteContent } from "@/lib/site-content";

export type CategoryMediaResult = { ok: true; overrides: MediaOverrides } | { ok: false; error: string };

const alt = z.string().trim().min(1, "사진 설명을 적어 주세요.").max(MEDIA_ALT_MAX, `사진 설명은 ${MEDIA_ALT_MAX}자 안으로 적어 주세요.`);
const kind = z.enum(["real", "ai"], { message: "사진 종류를 골라 주세요." });

const fail = (error: string): CategoryMediaResult => ({ ok: false, error });

function slotOf(slug: unknown, path: unknown) {
  if (typeof slug !== "string" || !isCategorySlug(slug) || typeof path !== "string") return null;
  const slot = listMediaSlots(CATEGORIES[slug]).find((s) => s.path === path);
  return slot ? { slug, slot } : null;
}

/** 칸 하나에 새 사진을 저장한다(그 칸에 예전에 올린 사진 파일은 지운다) */
export async function saveCategoryMedia(fd: FormData): Promise<CategoryMediaResult> {
  await assertAdmin();
  const found = slotOf(fd.get("slug"), fd.get("path"));
  if (!found) return fail("바꿀 수 없는 칸이에요.");
  const { slug, slot } = found;
  const p = z.object({ alt, kind }).safeParse({ alt: fd.get("alt"), kind: fd.get("kind") });
  if (!p.success) return fail(p.error.issues[0]?.message ?? "입력값을 확인해 주세요.");
  if (slot.realOnly && (p.data.kind !== "real" || fd.get("realConfirm") !== "1")) {
    return fail("작업 과정과 청소 범위에는 실제 현장 사진만 올릴 수 있어요. '실제 현장 사진입니다'에 체크해 주세요.");
  }
  let saved: string | null = null;
  try {
    const file = await store(fd.get("file"), `category/${slug}/${randomUUID()}.webp`);
    saved = file.path;
    // 자르는 칸은 틀 비율(4:3 · 3:4)이어야 한다
    if (slot.crop) {
      const [a, b] = slot.crop.split(":").map(Number);
      if (Math.abs(file.width / file.height - a / b) > 0.02) throw new Error(`사진 비율이 틀(${slot.crop})과 달라요. 다시 맞춰 주세요.`);
    }
    const current = await getCategoryMediaOverrides(slug);
    const old = current[slot.path]?.path;
    const next: MediaOverrides = {
      ...current,
      [slot.path]: { url: file.url, path: file.path, width: file.width, height: file.height, alt: p.data.alt, kind: p.data.kind },
    };
    await setSiteContent(categoryMediaKey(slug), next);
    saved = null;
    if (old && old !== file.path) await removeFiles([old]).catch(() => {});
    revalidatePath(`/${slug}`);
    return { ok: true, overrides: next };
  } catch (e) {
    if (saved) await removeFiles([saved]).catch(() => {});
    const msg = e instanceof Error ? e.message : "";
    return fail(/[가-힣]/.test(msg) ? msg : "저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.");
  }
}

/** 처음 사진으로: 그 칸의 덮어쓰기와 올린 파일을 지운다 */
export async function resetCategoryMedia(slugIn: string, pathIn: string): Promise<CategoryMediaResult> {
  await assertAdmin();
  const found = slotOf(slugIn, pathIn);
  if (!found) return fail("바꿀 수 없는 칸이에요.");
  const { slug, slot } = found;
  try {
    const current = await getCategoryMediaOverrides(slug);
    const old = current[slot.path];
    if (!old) return { ok: true, overrides: current };
    const next = { ...current };
    delete next[slot.path];
    await setSiteContent(categoryMediaKey(slug), next);
    await removeFiles([old.path]).catch(() => {});
    revalidatePath(`/${slug}`);
    return { ok: true, overrides: next };
  } catch {
    return fail("되돌리지 못했어요. 잠시 뒤 다시 시도해 주세요.");
  }
}
