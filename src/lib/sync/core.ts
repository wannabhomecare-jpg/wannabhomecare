/**
 * 한 건 동기화의 판단(DB 없이). 시트와 메일을 따로 처리하고, DB 에 쓸 값을 돌려준다.
 */
import type { QuoteRequest } from "../../types/database";
import type { SyncConfig } from "./config";
import { errorCode } from "./errors";
import { buildNotifyEmail, sendMail } from "./mail";
import { buildSheetRow, requestNo } from "./row";
import { SheetsClient } from "./sheets";

export const MAX_ATTEMPTS = 10;

export type ChannelResult = "done" | "already" | "skipped" | "failed";

export type SyncRow = Omit<QuoteRequest, "updated_at" | "masked_name" | "admin_memo">;

export type SyncPatch = {
  sheet_synced_at?: string;
  notified_at?: string;
  sync_attempts?: number;
  last_sync_error?: string | null;
};

export type SyncOutcome = { sheet: ChannelResult; mail: ChannelResult; patch: SyncPatch };

export async function syncOne(
  row: SyncRow,
  cfg: SyncConfig,
  deps: { fetch?: typeof fetch; now?: () => Date } = {},
): Promise<SyncOutcome> {
  const f = deps.fetch ?? fetch;
  const now = (deps.now ?? (() => new Date()))().toISOString();
  const errors: string[] = [];
  const patch: SyncPatch = {};

  let sheet: ChannelResult = "skipped";
  if (row.sheet_synced_at) sheet = "already";
  else if (cfg.sheets) {
    try {
      await new SheetsClient(cfg.sheets, f).appendUnique(requestNo(row.id), buildSheetRow(row, cfg.siteUrl));
      sheet = "done";
      patch.sheet_synced_at = now;
    } catch (e) {
      sheet = "failed";
      errors.push(errorCode(e));
    }
  }

  let mail: ChannelResult = "skipped";
  if (row.notified_at) mail = "already";
  else if (cfg.mail) {
    try {
      // 나머지 주소는 메일 만들기에 넘기지 않는다
      const { address_detail: _omit, ...safe } = row;
      void _omit;
      await sendMail(cfg.mail, buildNotifyEmail(safe, cfg.siteUrl), `quote-${row.id}`, f);
      mail = "done";
      patch.notified_at = now;
    } catch (e) {
      mail = "failed";
      errors.push(`mail_${errorCode(e)}`);
    }
  }

  if (errors.length) {
    patch.sync_attempts = (row.sync_attempts ?? 0) + 1;
    patch.last_sync_error = errors.join("; ").slice(0, 200);
  } else if (sheet === "done" || mail === "done") {
    patch.last_sync_error = null;
  }
  return { sheet, mail, patch };
}

export type ChannelState = "done" | "failed" | "pending" | "unconfigured";

export const CHANNEL_STATE_LABEL: Record<ChannelState, string> = {
  done: "완료",
  failed: "실패",
  pending: "대기",
  unconfigured: "설정 전",
};

/** 목록·상세에 보이는 상태 */
export function channelState(
  row: Pick<SyncRow, "sheet_synced_at" | "notified_at" | "sync_attempts" | "last_sync_error">,
  channel: "sheet" | "mail",
  configured: boolean,
): ChannelState {
  const at = channel === "sheet" ? row.sheet_synced_at : row.notified_at;
  if (at) return "done";
  if (!configured) return "unconfigured";
  const err = row.last_sync_error ?? "";
  const hit = channel === "mail" ? err.includes("mail_") : err.split("; ").some((e) => e && !e.startsWith("mail_"));
  return row.sync_attempts > 0 && hit ? "failed" : "pending";
}
