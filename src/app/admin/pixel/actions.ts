"use server";

import { revalidatePath } from "next/cache";
import { assertAdmin } from "@/lib/auth";
import { checkPixelId, META_PIXEL_KEY, type MetaPixelSettings } from "@/lib/meta-pixel";
import { setSiteContent } from "@/lib/site-content";

export type PixelSaveResult = { ok: true; saved: MetaPixelSettings } | { ok: false; error: string };

/**
 * 광고 픽셀 저장(Phase 4e): 켜기 · 끄기와 숫자 ID 만 받는다(스크립트 · 주소는 받지 않는다).
 * 켤 때는 ID 가 꼭 있어야 한다. 끌 때 ID 칸을 비우면 빈 값으로 둔다.
 * 픽셀은 모든 공개 화면의 푸터에 실리므로 저장하면 공개 화면을 모두 다시 그린다.
 */
export async function savePixel(input: { enabled: boolean; id: string }): Promise<PixelSaveResult> {
  await assertAdmin();
  const enabled = input?.enabled === true;
  const raw = String(input?.id ?? "").trim();
  let id = "";
  if (enabled || raw) {
    const r = checkPixelId(raw);
    if (!r.ok) return { ok: false, error: r.error };
    id = r.id;
  }
  const saved: MetaPixelSettings = { enabled, id };
  try {
    await setSiteContent(META_PIXEL_KEY, saved);
  } catch {
    return { ok: false, error: "저장하지 못했습니다. 잠시 후 다시 해 주세요." };
  }
  revalidatePath("/", "layout");
  revalidatePath("/admin/pixel");
  return { ok: true, saved };
}
