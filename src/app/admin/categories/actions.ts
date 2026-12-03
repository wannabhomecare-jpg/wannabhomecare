"use server";

import { revalidatePath } from "next/cache";
import { assertAdmin } from "@/lib/auth";
import { setSiteContent } from "@/lib/site-content";
import { CATEGORIES, isCategorySlug } from "@/content/categories";
import { categoryTextKey, normalizeTextOverrides } from "@/lib/category-text";

type Result = { ok: true; changed: number } | { ok: false; error: string };

/** 고친 글자만 저장한다. 빈 칸·기본값과 같은 칸은 기본 문구로 돌아간다. */
export async function saveCategoryText(slug: string, values: unknown): Promise<Result> {
  await assertAdmin();
  if (!isCategorySlug(slug)) return { ok: false, error: "없는 카테고리입니다." };
  if (!values || typeof values !== "object" || Array.isArray(values))
    return { ok: false, error: "입력값을 확인해 주세요." };
  const overrides = normalizeTextOverrides(values, CATEGORIES[slug]);
  await setSiteContent(categoryTextKey(slug), overrides);
  revalidatePath(`/${slug}`);
  return { ok: true, changed: Object.keys(overrides).length };
}
