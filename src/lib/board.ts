import { createSupabaseAnonClient } from "@/lib/supabase/anon";
import { isSupabaseConfigured } from "@/lib/env";
import { contentNamespace } from "@/lib/content-ns";
import { boardServiceLabel } from "@/lib/quote";
import type { QuoteBoardItem, RequestStatus } from "@/types/database";

/** 격리된 로컬 e2e 서버의 시험 접수 전화번호(tests/e2e/lib/isolation.mjs 의 TEST_PHONE 과 같다) */
export const TEST_QUOTE_PHONE = "010-0000-0000";

/**
 * 공개 접수 목록 — 뷰(quote_request_board)만 읽는다.
 * 뷰에는 가린 이름 · 시/구 · 서비스 · 상태 · 시각만 있다.
 *
 * 격리된 로컬 e2e 서버(SITE_CONTENT_NS=e2e)는 실제 접수를 보이지 않고, 시험 접수(공개 목록에 안 보이게 저장된 줄)만
 * 같은 모양으로 읽는다(Phase 4e — 시험이 실제 목록을 바꾸지 않고 '실제 줄이 맨 위' 를 확인하려고). 실제 배포에서는 이 길을 쓰지 않는다.
 */
export async function getRecentBoardItems(limit = 40): Promise<QuoteBoardItem[]> {
  if (!isSupabaseConfigured()) return [];
  if (contentNamespace()) return testBoardItems(limit);
  const supabase = createSupabaseAnonClient();
  const { data, error } = await supabase
    .from("quote_request_board")
    .select("id, masked_name, region, service_label, status, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    console.warn("[board] getRecentBoardItems:", error.message);
    return [];
  }
  return (data ?? []).map((r) => ({ ...r, status: r.status as RequestStatus }));
}

async function testBoardItems(limit: number): Promise<QuoteBoardItem[]> {
  const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
  const { data, error } = await createSupabaseAdminClient()
    .from("quote_requests")
    .select("id, masked_name, sido, sigungu, service, clean_type, status, created_at")
    .eq("phone", TEST_QUOTE_PHONE)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    console.warn("[board] test rows:", error.message);
    return [];
  }
  return (data ?? []).map((r) => ({
    id: r.id,
    masked_name: r.masked_name,
    region: `${r.sido} ${r.sigungu}`,
    service_label: boardServiceLabel(r.service, r.clean_type),
    status: r.status as RequestStatus,
    created_at: r.created_at,
  }));
}
