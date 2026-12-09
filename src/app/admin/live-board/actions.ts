"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { assertAdmin } from "@/lib/auth";
import { getLiveBoardSettings, setSiteContent } from "@/lib/site-content";

/** 실시간 목록 스위치를 저장한다. 저장한 값을 돌려준다(2026-12-09: '예시 줄 함께 보이기' 스위치는 없앴다 — 스위치는 이것 하나) */
export async function saveLiveBoardEnabled(enabled: boolean): Promise<{ ok: boolean; value: boolean }> {
  await assertAdmin();
  const v = z.boolean().safeParse(enabled);
  if (!v.success) return { ok: false, value: !enabled };
  const current = await getLiveBoardSettings();
  await setSiteContent("live_board", { ...current, enabled: v.data });
  revalidatePath("/");
  revalidatePath("/admin/live-board");
  return { ok: true, value: v.data };
}
