/**
 * 한 건 동기화의 판단(DB 없이). 시트와 메일을 따로 처리하고, DB 에 쓸 값을 돌려준다.
 */
import type { QuoteRequest } from "../../types/database";
import type { SyncConfig } from "./config";
import { errorCode } from "./errors";
import { buildNotifyEmail, sendMail, type MailTransport } from "./mail";
import { buildSheetRow, requestNo } from "./row";
import { SheetsClient } from "./sheets";

export const MAX_ATTEMPTS = 10;

export type ChannelResult = "done" | "already" | "skipped" | "failed" | "busy";

export type SyncRow = Omit<QuoteRequest, "updated_at" | "masked_name" | "admin_memo" | "not_real" | "stat_day">;

export type SyncPatch = {
  sheet_synced_at?: string;
  notified_at?: string;
  sync_attempts?: number;
  last_sync_error?: string | null;
  /** 인증 실패로 아무것도 보내지 못했을 때만 비운다(바로 다시 시도할 수 있게) */
  mail_claimed_at?: string | null;
};

export type SyncOutcome = {
  sheet: ChannelResult;
  mail: ChannelResult;
  patch: SyncPatch;
  /** 메일 보내기에서 인증 실패가 났나(true) / 보내기에 성공했나(false) / 보내지 않았다(null) */
  mailAuthBroken: boolean | null;
};

export async function syncOne(
  row: SyncRow,
  cfg: SyncConfig,
  deps: {
    fetch?: typeof fetch;
    now?: () => Date;
    /** 메일 보내는 길(시험에서 가짜) */
    transport?: MailTransport;
    /** 보내기 전에 DB 에서 '보내는 중'으로 원자적으로 잡는다. 이미 잡혔으면 false(= 이번엔 보내지 않는다) */
    claimMail?: () => Promise<boolean>;
  } = {},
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
  let mailAuthBroken: boolean | null = null;
  if (row.notified_at) mail = "already";
  else if (row.mail_skipped_at) mail = "skipped"; // 메일 연결 전에 들어온 견적: 보내지 않는다
  else if (cfg.mail) {
    if (deps.claimMail && !(await deps.claimMail())) {
      mail = "busy";
    } else
    try {
      // 나머지 주소는 메일 만들기에 넘기지 않는다
      const { address_detail: _omit, ...safe } = row;
      void _omit;
      await sendMail(cfg.mail, buildNotifyEmail(safe, cfg.siteUrl), deps.transport);
      mail = "done";
      mailAuthBroken = false;
      patch.notified_at = now;
    } catch (e) {
      mail = "failed";
      const code = errorCode(e);
      if (code === "auth") {
        mailAuthBroken = true;
        patch.mail_claimed_at = null;
      }
      errors.push(`mail_${code}`);
    }
  }

  if (errors.length) {
    patch.sync_attempts = (row.sync_attempts ?? 0) + 1;
    patch.last_sync_error = errors.join("; ").slice(0, 200);
  } else if (sheet === "done" || mail === "done") {
    patch.last_sync_error = null;
  }
  return { sheet, mail, patch, mailAuthBroken };
}

export type ChannelState = "done" | "failed" | "pending" | "unconfigured" | "skipped";

export const CHANNEL_STATE_LABEL: Record<ChannelState, string> = {
  done: "완료",
  failed: "실패",
  pending: "대기",
  unconfigured: "설정 전",
  skipped: "건너뜀",
};

/** 목록·상세에 보이는 상태 */
export function channelState(
  row: Pick<SyncRow, "sheet_synced_at" | "notified_at" | "sync_attempts" | "last_sync_error"> & { mail_skipped_at?: string | null },
  channel: "sheet" | "mail",
  configured: boolean,
): ChannelState {
  const at = channel === "sheet" ? row.sheet_synced_at : row.notified_at;
  if (at) return "done";
  if (channel === "mail" && row.mail_skipped_at) return "skipped";
  if (!configured) return "unconfigured";
  const err = row.last_sync_error ?? "";
  const hit = channel === "mail" ? err.includes("mail_") : err.split("; ").some((e) => e && !e.startsWith("mail_"));
  return row.sync_attempts > 0 && hit ? "failed" : "pending";
}
