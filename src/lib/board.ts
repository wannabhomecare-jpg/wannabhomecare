import { createSupabaseAnonClient } from "@/lib/supabase/anon";
import { isSupabaseConfigured } from "@/lib/env";
import { contentNamespace } from "@/lib/content-ns";
import { boardServiceLabel, TEST_QUOTE_PHONE } from "@/lib/quote";
import { BOARD_ROWS, ROW_MAX_AGE_MS, type BoardData } from "@/lib/live-board";
import type { QuoteBoardItem, RequestStatus } from "@/types/database";

export { TEST_QUOTE_PHONE };

/**
 * 격리된 로컬 e2e 서버에서 '실제 접수처럼' 다루는 시험 번호(Phase 4h · tests/e2e/lib/isolation.mjs 의 E2E_PHONE).
 * 격리 서버의 목록 · 숫자는 이 번호의 줄만 실제 줄처럼 센다. 실제 배포의 숫자 · 목록에는 이 번호도 010-0000-0000 도 들어가지 않는다.
 */
export const E2E_BOARD_PHONE = "010-0000-0001";

const BOARD_COLUMNS = "id, masked_name, region, service_label, status, created_at";

/**
 * 공개 화면의 견적 현황 값(Phase 7c) — 공개 뷰 두 개만 읽는다(공개 키).
 * - quote_request_board: 홈페이지 접수(노출중 · 시험 번호 아님 · 실제 문의 아님 아님) — 7일 안 · 최신순 · 최대 8줄
 * - quote_request_count: 홈페이지 견적 수(시험 번호 2개 · 실제 문의 아님을 뺀 수) — 숫자 하나
 * 직접 넣은 줄(board_manual_entries)은 읽지 않는다. 두 뷰 모두 가린 이름 · 시/구 · 서비스 · 상태 · 시각 또는 숫자만 나간다.
 *
 * 격리된 로컬 e2e 서버(SITE_CONTENT_NS=e2e)는 실제 줄 · 실제 숫자를 쓰지 않고, E2E_BOARD_PHONE 으로 들어온 시험 접수만
 * 같은 규칙으로 읽는다(시험이 실제 목록 · 숫자를 바꾸지 않고 확인하려고). 실제 배포에서는 이 길을 쓰지 않는다.
 */
export async function getBoardData(now: Date = new Date()): Promise<BoardData> {
  if (!isSupabaseConfigured()) return { rows: [], total: 0 };
  const since = new Date(now.getTime() - ROW_MAX_AGE_MS).toISOString();
  if (contentNamespace()) return testBoardData(since);
  const supabase = createSupabaseAnonClient();
  const [list, count] = await Promise.all([
    supabase.from("quote_request_board").select(BOARD_COLUMNS).gte("created_at", since).order("created_at", { ascending: false }).limit(BOARD_ROWS),
    supabase.from("quote_request_count").select("total").maybeSingle(),
  ]);
  if (list.error) console.warn("[board] quote_request_board:", list.error.message);
  if (count.error) console.warn("[board] quote_request_count:", count.error.message);
  return {
    rows: (list.data ?? []).map((r) => ({ ...r, status: r.status as RequestStatus })),
    total: Number(count.data?.total) || 0,
  };
}

/** 격리 서버: 시험 접수(E2E_BOARD_PHONE)만, 공개 뷰와 같은 규칙(노출 표시는 격리 접수가 늘 꺼 두므로 보지 않는다) */
async function testBoardData(since: string): Promise<BoardData> {
  const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
  const sb = createSupabaseAdminClient();
  const [list, count] = await Promise.all([
    sb
      .from("quote_requests")
      .select("id, masked_name, sido, sigungu, service, clean_type, status, created_at")
      .eq("phone", E2E_BOARD_PHONE)
      .eq("not_real", false)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(BOARD_ROWS),
    sb.from("quote_requests").select("id", { count: "exact", head: true }).eq("phone", E2E_BOARD_PHONE).eq("not_real", false),
  ]);
  if (list.error) console.warn("[board] test rows:", list.error.message);
  if (count.error) console.warn("[board] test count:", count.error.message);
  const rows: QuoteBoardItem[] = (list.data ?? []).map((r) => ({
    id: r.id,
    masked_name: r.masked_name,
    region: `${r.sido} ${r.sigungu}`,
    service_label: boardServiceLabel(r.service, r.clean_type),
    status: r.status as RequestStatus,
    created_at: r.created_at,
  }));
  return { rows, total: count.count ?? 0 };
}

/**
 * 관리자 대시보드 · 실시간 현황판의 '손님이 보는 숫자'. 공개 화면과 같은 값(getBoardData 의 total)이다.
 */
export async function getPublicQuoteTotal(): Promise<number> {
  return (await getBoardData()).total;
}
