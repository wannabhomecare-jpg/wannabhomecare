/**
 * 메일 연결 상태(Phase 4i) — 보내다 '인증 실패'(앱 비밀번호가 취소됨 등)가 나면 기록해 두고,
 * 관리자 모든 화면의 빨간 띠와 '알림 · 시트' 카드가 읽는다. 성공하면 지운다. 서버 전용.
 */
import { contentKey } from "@/lib/content-ns";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const KEY = "mail_health";

export async function markMailAuth(broken: boolean): Promise<void> {
  try {
    const db = createSupabaseAdminClient();
    if (!broken) {
      await db.from("site_content").delete().eq("key", contentKey(KEY));
      return;
    }
    await db.from("site_content").upsert({ key: contentKey(KEY), value: { broken: true, at: new Date().toISOString() } as never }, { onConflict: "key" });
  } catch {
    // 기록하지 못해도 접수 · 발송은 그대로
  }
}

export async function mailBroken(): Promise<boolean> {
  try {
    const { data } = await createSupabaseAdminClient().from("site_content").select("value").eq("key", contentKey(KEY)).maybeSingle();
    return (data?.value as { broken?: boolean } | null)?.broken === true;
  } catch {
    return false;
  }
}
