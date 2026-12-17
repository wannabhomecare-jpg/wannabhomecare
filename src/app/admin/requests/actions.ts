"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertAdmin } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isTestPhone } from "@/lib/quote";
import { STATUS_ORDER, type RequestStatus } from "@/types/database";
import { sendTest, syncRequest, updateSheetStatus, type TestResult } from "@/lib/sync";

const idSchema = z.string().uuid();

type ActionResult = { ok: true } | { ok: false; error: string };

function revalidateAll(id: string) {
  revalidatePath("/admin/requests");
  revalidatePath(`/admin/requests/${id}`);
  revalidatePath("/admin");
  revalidatePath("/"); // 공개 보드도 영향
}

export async function updateRequestStatus(
  id: string,
  status: RequestStatus,
): Promise<ActionResult> {
  await assertAdmin();
  if (!idSchema.safeParse(id).success) return { ok: false, error: "잘못된 ID" };
  if (!STATUS_ORDER.includes(status)) return { ok: false, error: "잘못된 상태" };

  const supabase = createSupabaseAdminClient();
  const { error } = await supabase.from("quote_requests").update({ status }).eq("id", id);
  if (error) {
    console.error("[admin/requests] status update:", error);
    return { ok: false, error: "상태 변경 실패" };
  }
  // 견적접수 밖으로 옮기면 연락한 것으로 본다(첫 연락 시각이 비어 있을 때만)
  if (status !== "pending") await stampFirstContact(id);
  // 시트의 같은 줄 '상태' 칸도 바꾼다. 시트가 실패해도 관리자 저장은 성공이다.
  await updateSheetStatus(id, status);
  revalidateAll(id);
  return { ok: true };
}

/** 첫 연락 시각을 적는다. 이미 있으면 그대로 둔다(한 번만) */
async function stampFirstContact(id: string) {
  const { error } = await createSupabaseAdminClient()
    .from("quote_requests")
    .update({ first_contact_at: new Date().toISOString() })
    .eq("id", id)
    .is("first_contact_at", null);
  if (error) console.error("[admin/requests] first contact:", error.message);
}

/**
 * [전화 걸기] · [문자 보내기]를 눌렀을 때 — 첫 연락 시각(비어 있을 때만).
 * 화면을 다시 그리지 않는다(관리자 화면은 열 때마다 새로 그린다). 전화 · 문자 앱이 열리는 것을 기다리게 하지 않는다.
 */
export async function markContacted(id: string): Promise<ActionResult> {
  await assertAdmin();
  if (!idSchema.safeParse(id).success) return { ok: false, error: "잘못된 ID" };
  await stampFirstContact(id);
  return { ok: true };
}

export async function updateRequestMemo(id: string, memo: string): Promise<ActionResult> {
  await assertAdmin();
  if (!idSchema.safeParse(id).success) return { ok: false, error: "잘못된 ID" };
  if (typeof memo !== "string" || memo.length > 2000) return { ok: false, error: "메모는 2000자 이내" };

  const supabase = createSupabaseAdminClient();
  const { error } = await supabase
    .from("quote_requests")
    .update({ admin_memo: memo })
    .eq("id", id);
  if (error) {
    console.error("[admin/requests] memo update:", error);
    return { ok: false, error: "메모 저장 실패" };
  }
  revalidatePath(`/admin/requests/${id}`);
  return { ok: true };
}

export async function toggleBoardVisibility(
  id: string,
  visible: boolean,
): Promise<ActionResult> {
  await assertAdmin();
  if (!idSchema.safeParse(id).success) return { ok: false, error: "잘못된 ID" };

  const supabase = createSupabaseAdminClient();
  if (visible) {
    // 시험 번호(010-0000-0000)의 접수는 홈페이지 목록에 보일 수 없다(Phase 4h — 공개 목록 뷰도 이 번호를 뺀다)
    const { data: row } = await supabase.from("quote_requests").select("phone").eq("id", id).maybeSingle();
    if (row && isTestPhone(row.phone)) return { ok: false, error: "시험 접수는 홈페이지 목록에 보이지 않습니다" };
  }
  const { error } = await supabase
    .from("quote_requests")
    .update({ visible_on_board: visible })
    .eq("id", id);
  if (error) {
    console.error("[admin/requests] board toggle:", error);
    return { ok: false, error: "보드 노출 변경 실패" };
  }
  revalidateAll(id);
  return { ok: true };
}

/**
 * '실제 문의 아님' 표시(Phase 7c). 켜면 홈페이지 숫자 · 공개 목록 · 대시보드 숫자 · '어디서 오셨나' · '견적 문의 어디까지 가나'에서 빠진다.
 * 끄면 다시 들어간다. 견적 줄은 지우지 않는다. 시트 · 메일 · 알림에 이미 나간 것은 그대로 둔다.
 */
export async function toggleNotReal(id: string, notReal: boolean): Promise<ActionResult> {
  await assertAdmin();
  if (!idSchema.safeParse(id).success) return { ok: false, error: "잘못된 ID" };
  if (typeof notReal !== "boolean") return { ok: false, error: "잘못된 값" };

  const supabase = createSupabaseAdminClient();
  const { data: row, error: readError } = await supabase.from("quote_requests").select("phone").eq("id", id).maybeSingle();
  if (readError || !row) return { ok: false, error: "견적을 찾지 못했습니다" };
  // 시험 번호(010-0000-0000)의 접수는 이미 숫자 · 목록 · 통계에서 빠진다(Phase 4h)
  if (isTestPhone(row.phone)) return { ok: false, error: "시험 접수는 이미 숫자 · 목록에서 빠집니다" };
  const { error } = await supabase.from("quote_requests").update({ not_real: notReal }).eq("id", id);
  if (error) {
    console.error("[admin/requests] not real:", error.message);
    return { ok: false, error: "저장하지 못했습니다" };
  }
  revalidateAll(id);
  return { ok: true };
}

export async function deleteRequest(id: string): Promise<ActionResult> {
  await assertAdmin();
  if (!idSchema.safeParse(id).success) return { ok: false, error: "잘못된 ID" };

  const supabase = createSupabaseAdminClient();
  const { data: row } = await supabase.from("quote_requests").select("image_paths").eq("id", id).maybeSingle();
  const { error } = await supabase.from("quote_requests").delete().eq("id", id);
  if (error) {
    console.error("[admin/requests] delete:", error);
    return { ok: false, error: "삭제 실패" };
  }
  if (row?.image_paths?.length) {
    await supabase.storage.from("request-images").remove(row.image_paths);
  }
  revalidateAll(id);
  return { ok: true };
}

/** [다시 보내기] — 시도 수와 상관없이 시트·메일 중 안 된 것만 다시 보낸다 */
export async function resyncRequest(id: string): Promise<ActionResult> {
  await assertAdmin();
  if (!idSchema.safeParse(id).success) return { ok: false, error: "잘못된 ID" };
  const out = await syncRequest(id, { force: true });
  revalidateAll(id);
  if (!out) return { ok: false, error: "시트·메일 설정 전입니다" };
  if (out.sheet === "failed" || out.mail === "failed") return { ok: false, error: `다시 실패했습니다(${out.patch.last_sync_error ?? ""})` };
  return { ok: true };
}

/** [시험 보내기] */
export async function sendTestAction(): Promise<{ ok: true; result: TestResult }> {
  await assertAdmin();
  const result = await sendTest();
  return { ok: true, result };
}
