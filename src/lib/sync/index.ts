/**
 * 견적 문의 → 구글 시트 · 알림 메일 (서버 전용).
 * 접수 성공은 여기 결과와 묶지 않는다. 실패는 기록만 하고, 관리자 화면 열기·하루 1번 Cron 에서 다시 시도한다.
 */
import { createSupabaseAdminClient } from "../supabase/admin";
import { isTestPhone, TEST_QUOTE_PHONE } from "../quote";
import { mailEnvPresent, readSyncConfig } from "./config";
import { MAX_ATTEMPTS, syncOne, type SyncOutcome, type SyncRow } from "./core";
import { errorCode } from "./errors";
import { buildNotifyEmail, createGmailTransport, sendMail } from "./mail";
import { markMailAuth, mailBroken } from "./mail-health";
import { buildSheetRow, requestNo, statusLabel } from "./row";
import { SHEET_TEST_TAB, SheetsClient } from "./sheets";

const SYNC_COLUMNS =
  "id, created_at, status, service, clean_type, building_type, building_other, business_type, business_other, rooms, bathrooms, balconies, structure, extra_services, aircon_units, area, sido, sigungu, address_detail, preferred_date, customer_name, phone, message, image_paths, consent_at, visible_on_board, sheet_synced_at, notified_at, sync_attempts, last_sync_error, mail_claimed_at, mail_skipped_at";

/** '보내는 중' 표시가 이 시간보다 오래되면(보내다 멈춘 것) 다시 잡을 수 있다 */
export const MAIL_CLAIM_STALE_MS = 10 * 60_000;

/**
 * 메일을 보내기 전에 DB 에서 그 줄을 '보내는 중'으로 한 번에(원자적으로) 잡는다.
 * 이미 보냈거나(notified_at) 건너뛰기로 했거나(mail_skipped_at) 다른 곳이 잡고 있으면 false.
 */
export async function claimMailRow(id: string, now = new Date()): Promise<boolean> {
  const supabase = createSupabaseAdminClient();
  const stale = new Date(now.getTime() - MAIL_CLAIM_STALE_MS).toISOString();
  const { data, error } = await supabase
    .from("quote_requests")
    .update({ mail_claimed_at: now.toISOString() })
    .eq("id", id)
    .is("notified_at", null)
    .is("mail_skipped_at", null)
    .or(`mail_claimed_at.is.null,mail_claimed_at.lt.${stale}`)
    .select("id");
  if (error) {
    console.warn("[sync] mail claim failed:", error.code);
    return false;
  }
  return (data?.length ?? 0) === 1;
}

/** 방금 들어온 건은 접수 직후 처리(after)와 겹치지 않게 2분 뒤부터 다시 시도 대상 */
const PENDING_GRACE_MS = 2 * 60_000;
const PENDING_WINDOW_MS = 7 * 24 * 60 * 60_000;
const PENDING_LIMIT = 10;

export async function syncRequest(id: string, opts: { force?: boolean } = {}): Promise<SyncOutcome | null> {
  const cfg = readSyncConfig();
  if (!cfg.sheets && !cfg.mail) return null;
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.from("quote_requests").select(SYNC_COLUMNS).eq("id", id).maybeSingle();
  if (error || !data) {
    console.warn("[sync] load failed:", error?.code ?? "not_found");
    return null;
  }
  const row = data as unknown as SyncRow;
  // 시험 번호(010-0000-0000)는 시트 · 메일로 보내지 않는다(Phase 4h). [다시 보내기]로도 보내지 않는다
  if (isTestPhone(row.phone)) return null;
  if (!opts.force && row.sync_attempts >= MAX_ATTEMPTS) return null;
  const out = await syncOne(row, cfg, { claimMail: () => claimMailRow(id) });
  if (out.mailAuthBroken !== null) await markMailAuth(out.mailAuthBroken);
  if (Object.keys(out.patch).length) {
    const { error: upErr } = await supabase.from("quote_requests").update(out.patch).eq("id", id);
    if (upErr) console.warn("[sync] save state failed:", upErr.code);
  }
  if (out.sheet === "failed" || out.mail === "failed") {
    console.warn(`[sync] ${requestNo(id)} sheet=${out.sheet} mail=${out.mail} err=${out.patch.last_sync_error ?? ""}`);
  }
  return out;
}

export async function syncPending(now = new Date()): Promise<{ processed: number; error?: string }> {
  const cfg = readSyncConfig();
  if (!cfg.sheets && !cfg.mail) return { processed: 0 };
  const supabase = createSupabaseAdminClient();
  const ors = [
    cfg.sheets ? "sheet_synced_at.is.null" : null,
    cfg.mail ? "and(notified_at.is.null,mail_skipped_at.is.null)" : null,
  ].filter(Boolean);
  const { data, error } = await supabase
    .from("quote_requests")
    .select("id")
    .gte("created_at", new Date(now.getTime() - PENDING_WINDOW_MS).toISOString())
    .lte("created_at", new Date(now.getTime() - PENDING_GRACE_MS).toISOString())
    .lt("sync_attempts", MAX_ATTEMPTS)
    .neq("phone", TEST_QUOTE_PHONE)
    .or(ors.join(","))
    .order("created_at", { ascending: true })
    .limit(PENDING_LIMIT);
  if (error) {
    console.warn("[sync] pending query failed:", error.code);
    // Cron 기록(Phase 7b)에 남도록 실패를 돌려준다(오류 코드만)
    return { processed: 0, error: `db:${String(error.code ?? "unknown").slice(0, 12)}` };
  }
  for (const r of data ?? []) await syncRequest(r.id);
  return { processed: data?.length ?? 0 };
}

/** 관리자에서 상태를 바꿨을 때 시트의 같은 줄 '상태' 칸도 바꾼다. 실패해도 throw 하지 않는다 */
export async function updateSheetStatus(id: string, status: string): Promise<"done" | "skipped" | "missing" | "failed"> {
  const cfg = readSyncConfig();
  if (!cfg.sheets) return "skipped";
  try {
    const ok = await new SheetsClient(cfg.sheets).updateStatus(requestNo(id), statusLabel(status));
    return ok ? "done" : "missing";
  } catch (e) {
    console.warn("[sync] sheet status failed:", errorCode(e));
    return "failed";
  }
}

export type TestResult = {
  sheet: { state: "done" | "skipped" | "failed"; detail: string };
  mail: { state: "done" | "skipped" | "failed"; detail: string };
};

/** [시험 보내기] — 시트에 '시험' 줄을 넣었다가 바로 지우고, 메일 한 통을 보낸다 */
export async function sendTest(): Promise<TestResult> {
  const cfg = readSyncConfig();
  const now = new Date();
  const fakeId = crypto.randomUUID();
  const sample = {
    id: fakeId,
    created_at: now.toISOString(),
    status: "pending" as const,
    service: "clean",
    clean_type: "시험",
    building_type: null,
    building_other: null,
    business_type: null,
    business_other: null,
    rooms: null,
    bathrooms: null,
    balconies: null,
    structure: null,
    extra_services: [],
    aircon_units: null,
    area: "시험",
    sido: "서울",
    sigungu: "중구",
    address_detail: "시험",
    preferred_date: "시험",
    customer_name: "시험",
    phone: "010-0000-0000",
    message: "시험 보내기입니다 — 지워도 됩니다",
    image_paths: [],
    consent_at: now.toISOString(),
    visible_on_board: false,
  };
  const no = `시험-${requestNo(fakeId).slice(0, 6)}`;

  const result: TestResult = {
    sheet: { state: "skipped", detail: "설정 전" },
    mail: { state: "skipped", detail: "설정 전" },
  };

  if (cfg.sheets) {
    try {
      // 시험은 실제 '견적 문의' 탭이 아니라 따로 만든 '시험' 탭에 쓰고 지운다
      const client = new SheetsClient(cfg.sheets, fetch, SHEET_TEST_TAB);
      const tabId = await client.ensureTab();
      const values = buildSheetRow(sample, cfg.siteUrl);
      values[1] = no;
      const { row } = await client.appendUnique(no, values);
      const removed = await client.deleteRowIf(tabId, row, no);
      result.sheet = { state: "done", detail: removed ? "시험 탭에 줄을 넣고 지웠습니다" : "시험 탭에 넣은 줄을 지우지 못했습니다. 시트의 '시험' 탭에서 지워 주세요" };
    } catch (e) {
      result.sheet = { state: "failed", detail: errorCode(e) };
    }
  }
  if (cfg.mail) {
    try {
      const { address_detail: _omit, ...safe } = sample;
      void _omit;
      await sendMail(cfg.mail, buildNotifyEmail(safe, cfg.siteUrl, { test: true }), createGmailTransport(cfg.mail));
      await markMailAuth(false);
      result.mail = { state: "done", detail: `${cfg.mail.to.length}곳에 보냈습니다. 스팸함도 확인해 주세요` };
    } catch (e) {
      const code = errorCode(e);
      if (code === "auth") await markMailAuth(true);
      result.mail = { state: "failed", detail: code === "auth" ? "로그인 실패(앱 비밀번호)" : code };
    }
  }
  return result;
}

export type SyncOverview = {
  sheets: { configured: boolean; title: string | null; error: string | null; lastSuccess: string | null; missing: string[] };
  mail: {
    configured: boolean;
    /** 'off' = 메일 이름이 하나도 없음(메일 안 씀) · 'partial' = 일부만 있음 · 'self' = 보내는 계정과 받는 주소가 같음 · 'on' */
    mode: "off" | "partial" | "self" | "on";
    /** 인증 실패로 연결이 끊긴 상태 */
    broken: boolean;
    recipients: number;
    lastSuccess: string | null;
    missing: string[];
  };
  failed: number;
};

/** '알림·시트' 카드 */
export async function getSyncOverview(): Promise<SyncOverview> {
  const cfg = readSyncConfig();
  const supabase = createSupabaseAdminClient();
  const [lastSheet, lastMail, failed] = await Promise.all([
    supabase.from("quote_requests").select("sheet_synced_at").not("sheet_synced_at", "is", null).order("sheet_synced_at", { ascending: false }).limit(1),
    supabase.from("quote_requests").select("notified_at").not("notified_at", "is", null).order("notified_at", { ascending: false }).limit(1),
    supabase
      .from("quote_requests")
      .select("id", { count: "exact", head: true })
      .not("last_sync_error", "is", null)
      .neq("phone", TEST_QUOTE_PHONE)
      .or("sheet_synced_at.is.null,notified_at.is.null"),
  ]);
  let title: string | null = null;
  let sheetError: string | null = null;
  if (cfg.sheets) {
    try {
      title = (await new SheetsClient(cfg.sheets).info()).title || null;
    } catch (e) {
      sheetError = errorCode(e);
    }
  }
  const present = mailEnvPresent();
  const mode = cfg.mail
    ? "on"
    : present.length === 0
      ? "off"
      : cfg.missing.mail.some((m) => m.includes("보내는 계정과 같음"))
        ? "self"
        : "partial";
  const broken = cfg.mail ? await mailBroken() : false;
  return {
    sheets: {
      configured: !!cfg.sheets,
      title,
      error: sheetError,
      lastSuccess: lastSheet.data?.[0]?.sheet_synced_at ?? null,
      missing: cfg.missing.sheets,
    },
    mail: {
      configured: !!cfg.mail,
      mode,
      broken,
      recipients: cfg.mail?.to.length ?? 0,
      lastSuccess: lastMail.data?.[0]?.notified_at ?? null,
      missing: cfg.missing.mail,
    },
    failed: failed.count ?? 0,
  };
}
