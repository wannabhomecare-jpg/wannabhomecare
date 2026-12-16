/**
 * Cron 실행 기록(Phase 7b) — 서버 전용(서버 키로 쓴다).
 *
 * site_content 의 'cron_runs' 한 줄에 최근 14번을 둔다(격리 서버는 'e2e:cron_runs').
 * 값은 시각 · 걸린 시간 · 단계별 결과 낱말뿐이다(비밀값 · 개인정보 · 주소 없음).
 * site_content 는 공개 키로도 읽히는 표다 — 아침 요약 상태(push_digest_state)와 같은 수준의 값만 둔다.
 */
import { contentKey } from "@/lib/content-ns";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { appendRun, lastAutoSync, type AutoSync, type CronRun } from "./run";

export const CRON_RUNS_KEY = "cron_runs";

export async function recordCronRun(run: CronRun): Promise<void> {
  const db = createSupabaseAdminClient();
  const key = contentKey(CRON_RUNS_KEY);
  const { data, error: readError } = await db.from("site_content").select("value").eq("key", key).maybeSingle();
  if (readError) throw new Error(`db:${readError.code}`);
  const { error } = await db.from("site_content").upsert({ key, value: appendRun(data?.value, run) as never }, { onConflict: "key" });
  if (error) throw new Error(`db:${error.code}`);
}

/** 관리자 › 인스타그램의 '마지막 자동 가져오기'. 읽지 못하면 null */
export async function readLastAutoSync(): Promise<AutoSync | null> {
  try {
    const { data, error } = await createSupabaseAdminClient().from("site_content").select("value").eq("key", contentKey(CRON_RUNS_KEY)).maybeSingle();
    if (error) throw new Error(`db:${error.code}`);
    return lastAutoSync(data?.value);
  } catch (e) {
    console.warn(`[cron] read: ${e instanceof Error ? e.message.slice(0, 20) : "unknown"}`);
    return null;
  }
}
