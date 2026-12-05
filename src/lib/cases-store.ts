/**
 * 작업 사례 읽기(Phase 4c 5단계).
 * - 공개 화면은 공개 키로 읽는다(RLS: 공개된 사례만). 실제 배포는 is_test=false, 격리된 로컬 e2e 서버는 is_test=true 만 본다.
 * - DB 오류면 사례가 없는 것으로 본다(공개 화면에 흔적 0 — /cases 는 404, 푸터 링크 · 카테고리 구역 없음).
 * - 관리자 화면은 서버 키로 읽는다(공개 전 사례 포함, 같은 is_test 만).
 */
import { cache } from "react";
import { contentNamespace } from "@/lib/content-ns";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseAnonClient } from "@/lib/supabase/anon";
import { normalizeCaseRow, isUuid } from "@/lib/cases";
import type { CaseRow } from "@/types/database";

export const CASE_COLUMNS =
  "no, id, created_at, updated_at, published, published_at, service, sido, sigungu, area_label, building, work_month, title, body, photos, is_test";

/** 지금 서버가 보는 사례: 격리된 로컬 e2e 서버면 시험 표시 줄, 아니면 실제 줄 */
export const casesTestFlag = () => contentNamespace() !== null;

/** 공개된 사례(새로 공개한 것부터). 한 번 그리는 동안 한 번만 읽는다 */
export const getPublishedCases = cache(async (): Promise<CaseRow[]> => {
  if (!isSupabaseConfigured()) return [];
  try {
    const { data, error } = await createSupabaseAnonClient()
      .from("cases")
      .select(CASE_COLUMNS)
      .eq("published", true)
      .eq("is_test", casesTestFlag())
      .order("published_at", { ascending: false })
      .order("no", { ascending: false })
      .limit(500);
    if (error || !data) return [];
    return (data as CaseRow[]).map(normalizeCaseRow);
  } catch {
    return [];
  }
});

/** 공개된 사례 하나(없거나 공개 전이면 null) */
export async function getPublishedCase(no: number): Promise<CaseRow | null> {
  return (await getPublishedCases()).find((c) => c.no === no) ?? null;
}

// ============================================================
// 관리자(서버 키)
// ============================================================

async function admin() {
  const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
  return createSupabaseAdminClient();
}

/** 관리자 목록: 이 서버가 보는 사례 전부(고친 순) */
export async function getAdminCases(): Promise<CaseRow[]> {
  const sb = await admin();
  const { data, error } = await sb
    .from("cases")
    .select(CASE_COLUMNS)
    .eq("is_test", casesTestFlag())
    .order("updated_at", { ascending: false })
    .limit(500);
  if (error) throw new Error("작업 사례를 읽지 못했습니다. 잠시 후 다시 해 주세요.");
  return (data as CaseRow[]).map(normalizeCaseRow);
}

/** 관리자: 사례 하나(이 서버가 보는 줄만) */
export async function getAdminCase(id: string): Promise<CaseRow | null> {
  if (!isUuid(id)) return null;
  const sb = await admin();
  const { data, error } = await sb.from("cases").select(CASE_COLUMNS).eq("id", id).eq("is_test", casesTestFlag()).maybeSingle();
  if (error) throw new Error("작업 사례를 읽지 못했습니다. 잠시 후 다시 해 주세요.");
  return data ? normalizeCaseRow(data as CaseRow) : null;
}
