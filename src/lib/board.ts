import { createSupabaseAnonClient } from "@/lib/supabase/anon";
import { isSupabaseConfigured } from "@/lib/env";
import { contentNamespace } from "@/lib/content-ns";
import { boardServiceLabel, TEST_QUOTE_PHONE } from "@/lib/quote";
import { BOARD_MAX_AGE_DAYS, manualBoardItem, mergeBoardItems } from "@/lib/board-manual";
import type { QuoteBoardItem, RequestStatus } from "@/types/database";

export { TEST_QUOTE_PHONE };

/**
 * 격리된 로컬 e2e 서버에서 '실제 접수처럼' 다루는 시험 번호(Phase 4h · tests/e2e/lib/isolation.mjs 의 E2E_PHONE).
 * 격리 서버의 목록은 이 번호의 줄만 실제 줄처럼 보인다. 010-0000-0000(시험 번호)은 어디에도 보이지 않는다.
 */
export const E2E_BOARD_PHONE = "010-0000-0001";

const BOARD_COLUMNS = "id, masked_name, region, service_label, status, created_at";
const DAY = 24 * 60 * 60 * 1000;

/** 실제 줄의 두 출처: 홈페이지 접수 · 관리자가 직접 넣은 실제 문의(Phase 4h). 각각 최근 60일 · 최신순 · 최대 limit 줄 */
export type BoardSources = { site: QuoteBoardItem[]; manual: QuoteBoardItem[] };

/**
 * 공개 접수 목록의 실제 줄 — 공개 뷰 두 개만 읽는다(공개 키).
 * - quote_request_board: 홈페이지 접수(노출 표시 · 시험 번호 아님)
 * - board_manual_board: 직접 넣은 실제 문의(Phase 4h · 시험 줄 아님)
 * 두 뷰 모두 가린 이름 · 시/구 · 서비스 · 상태 · 시각만 있다. 받은 경로 · 연락처는 나가지 않는다.
 *
 * 격리된 로컬 e2e 서버(SITE_CONTENT_NS=e2e)는 실제 줄을 보이지 않고, E2E_BOARD_PHONE 으로 들어온 시험 접수와 시험 표시(is_test) 직접 넣기 줄만
 * 같은 모양으로 읽는다(Phase 4e · 4h — 시험이 실제 목록을 바꾸지 않고 확인하려고). 실제 배포에서는 이 길을 쓰지 않는다.
 */
export async function getBoardSources(limit = 40, now: Date = new Date()): Promise<BoardSources> {
  if (!isSupabaseConfigured()) return { site: [], manual: [] };
  const since = new Date(now.getTime() - BOARD_MAX_AGE_DAYS * DAY).toISOString();
  if (contentNamespace()) {
    const [site, manual] = await Promise.all([testBoardItems(limit, since), testManualItems(limit, since)]);
    return { site, manual };
  }
  const supabase = createSupabaseAnonClient();
  const read = async (view: "quote_request_board" | "board_manual_board"): Promise<QuoteBoardItem[]> => {
    const { data, error } = await supabase.from(view).select(BOARD_COLUMNS).gte("created_at", since).order("created_at", { ascending: false }).limit(limit);
    if (error) {
      console.warn(`[board] ${view}:`, error.message);
      return [];
    }
    return (data ?? []).map((r) => ({ ...r, status: r.status as RequestStatus }));
  };
  const [site, manual] = await Promise.all([read("quote_request_board"), read("board_manual_board")]);
  return { site, manual };
}

/** 공개 목록의 실제 줄(두 출처를 합쳐 최신순 · 최대 limit 줄) */
export async function getRecentBoardItems(limit = 40): Promise<QuoteBoardItem[]> {
  const now = new Date();
  const { site, manual } = await getBoardSources(limit, now);
  return mergeBoardItems([site, manual], { now, limit });
}

async function testBoardItems(limit: number, since: string): Promise<QuoteBoardItem[]> {
  const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
  const { data, error } = await createSupabaseAdminClient()
    .from("quote_requests")
    .select("id, masked_name, sido, sigungu, service, clean_type, status, created_at")
    .eq("phone", E2E_BOARD_PHONE)
    .gte("created_at", since)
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

/** 격리 서버: 시험 표시(is_test) 직접 넣기 줄을 공개 뷰와 같은 모양으로(받은 경로는 읽지 않는다) */
async function testManualItems(limit: number, since: string): Promise<QuoteBoardItem[]> {
  const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
  const { data, error } = await createSupabaseAdminClient()
    .from("board_manual_entries")
    .select("id, service, clean_type, sido, sigungu, surname, received_at, status")
    .eq("is_test", true)
    .gte("received_at", since)
    .order("received_at", { ascending: false })
    .limit(limit);
  if (error) {
    console.warn("[board] test manual rows:", error.message);
    return [];
  }
  return (data ?? []).map(manualBoardItem);
}
