"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertAdmin } from "@/lib/auth";
import { contentNamespace } from "@/lib/content-ns";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { checkManualEntry, manualEntryColumns, type ManualEntryInput, type ManualEntryRow, type ManualErrors } from "@/lib/board-manual";

/**
 * 실제 접수 직접 넣기(Phase 4h 3단계) — 한 번에 한 줄씩 넣기 · 고치기 · 지우기.
 * 실제 배포는 is_test = false 줄만, 격리된 로컬 e2e 서버는 is_test = true 줄만 다룬다(서로의 줄은 고치지도 지우지도 않는다).
 * 돌려주는 값에도 화면에 필요한 열만 담는다.
 */
const ROW_COLUMNS = "id, service, clean_type, sido, sigungu, surname, received_at, status, channel";
const idSchema = z.string().uuid();

export type ManualSaveResult = { ok: true; row: ManualEntryRow } | { ok: false; errors?: ManualErrors; error?: string };

function refresh() {
  revalidatePath("/");
  revalidatePath("/admin/live-board");
}

export async function saveManualEntry(id: string | null, input: ManualEntryInput): Promise<ManualSaveResult> {
  await assertAdmin();
  if (id !== null && !idSchema.safeParse(id).success) return { ok: false, error: "이 줄을 찾지 못했습니다. 화면을 새로 열어 주세요." };
  const checked = checkManualEntry(input, new Date());
  if (!checked.ok) return { ok: false, errors: checked.errors };
  const isTest = !!contentNamespace();
  const db = createSupabaseAdminClient();
  const cols = manualEntryColumns(checked.value);
  const res =
    id === null
      ? await db
          .from("board_manual_entries")
          .insert({ ...cols, is_test: isTest })
          .select(ROW_COLUMNS)
          .single()
      : await db
          .from("board_manual_entries")
          .update({ ...cols, updated_at: new Date().toISOString() })
          .eq("id", id)
          .eq("is_test", isTest)
          .select(ROW_COLUMNS)
          .maybeSingle();
  if (res.error) {
    console.error("[admin/live-board] manual save:", res.error.code ?? "error");
    return { ok: false, error: "저장하지 못했습니다. 잠시 뒤 다시 해 주세요." };
  }
  if (!res.data) return { ok: false, error: "이 줄을 찾지 못했습니다. 화면을 새로 열어 주세요." };
  refresh();
  return { ok: true, row: res.data as ManualEntryRow };
}

export async function deleteManualEntry(id: string): Promise<{ ok: boolean; error?: string }> {
  await assertAdmin();
  if (!idSchema.safeParse(id).success) return { ok: false, error: "이 줄을 찾지 못했습니다. 화면을 새로 열어 주세요." };
  const db = createSupabaseAdminClient();
  const { data, error } = await db.from("board_manual_entries").delete().eq("id", id).eq("is_test", !!contentNamespace()).select("id");
  if (error) {
    console.error("[admin/live-board] manual delete:", error.code ?? "error");
    return { ok: false, error: "지우지 못했습니다. 잠시 뒤 다시 해 주세요." };
  }
  if (!data?.length) return { ok: false, error: "이 줄을 찾지 못했습니다. 화면을 새로 열어 주세요." };
  refresh();
  return { ok: true };
}
