"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { assertAdmin } from "@/lib/auth";
import { getLiveBoardSettings, setSiteContent } from "@/lib/site-content";

type Field = "enabled" | "fillDemo";

/** 실시간 목록 스위치 하나를 저장한다(다른 스위치 값은 그대로 둔다). 저장한 값을 돌려준다 */
async function saveField(field: Field, value: boolean): Promise<{ ok: boolean; value: boolean }> {
  await assertAdmin();
  const v = z.boolean().safeParse(value);
  if (!v.success) return { ok: false, value: !value };
  const current = await getLiveBoardSettings();
  await setSiteContent("live_board", { ...current, [field]: v.data });
  revalidatePath("/");
  revalidatePath("/admin/live-board");
  return { ok: true, value: v.data };
}

export async function saveLiveBoardEnabled(enabled: boolean) {
  return saveField("enabled", enabled);
}

/** Phase 4e: '예시 줄 함께 보이기' */
export async function saveLiveBoardFillDemo(fillDemo: boolean) {
  return saveField("fillDemo", fillDemo);
}
