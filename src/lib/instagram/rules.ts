/**
 * 인스타그램 규칙(Phase 5) — 순수 함수(DB · Next 를 모른다. 단위 시험이 그대로 부른다).
 */
import { ALLOWED_USERNAME, readMetaApp } from "./config";
import { parseTokenKey } from "./crypto";
import type { IgAccount } from "./graph";

export const MANUAL_SYNC_GAP_MS = 60_000;
export const EXPIRY_WARN_DAYS = 14;

/** 계정 고르기: 토큰에 붙은 계정 가운데 wannab.homecare 만(대소문자 무시). 없으면 이유 */
export function chooseAccount(accounts: IgAccount[]): { ok: true; account: IgAccount } | { ok: false; why: "no_account" | "other_account" } {
  if (accounts.length === 0) return { ok: false, why: "no_account" };
  const hit = accounts.find((a) => a.username.toLowerCase() === ALLOWED_USERNAME);
  return hit ? { ok: true, account: hit } : { ok: false, why: "other_account" };
}

/** 토큰 만료가 14일 안인가(만료가 없으면 false) */
export function expiringSoon(expiresAt: string | null, now = new Date()): boolean {
  if (!expiresAt) return false;
  return Date.parse(expiresAt) - now.getTime() < EXPIRY_WARN_DAYS * 24 * 60 * 60 * 1000;
}

/** 관리자 모든 화면의 인스타그램 띠(Phase 4h): 토큰 만료가 이 날수 안이면 */
export const BANNER_EXPIRY_DAYS = 7;
export type InstagramBanner = "disconnected" | "expiring" | null;

/**
 * 관리자 모든 화면 맨 위의 인스타그램 띠(Phase 4h).
 * - 앱 값이 없으면(프리뷰 · 로컬) 띠를 두지 않는다 — 그 주소에서는 연결할 수 없다
 * - 연결 전이거나 '다시 연결 필요'면 disconnected
 * - 토큰 만료가 7일 안이면 expiring(만료를 모르면 띠 없음)
 */
export function instagramBanner(
  conn: { status: string; token_expires_at: string | null } | null,
  configured: boolean,
  now = new Date(),
): InstagramBanner {
  if (!configured) return null;
  if (!conn || conn.status === "needs_reconnect") return "disconnected";
  if (conn.token_expires_at && Date.parse(conn.token_expires_at) - now.getTime() < BANNER_EXPIRY_DAYS * 24 * 60 * 60 * 1000) return "expiring";
  return null;
}

/** 관리자 [지금 새로 가져오기]를 지금 받아도 되나(1분에 한 번까지) */
export function manualAllowed(lastManual: string | null, now = new Date()): boolean {
  return !lastManual || now.getTime() - Date.parse(lastManual) >= MANUAL_SYNC_GAP_MS;
}

/** 앱 값이 다 있나(설정 전이면 무엇이 없는지 이름만) */
export function missingConfig(env: Record<string, string | undefined> = process.env): string[] {
  const missing: string[] = [];
  if (!readMetaApp(env)) {
    for (const k of ["META_APP_ID", "META_APP_SECRET", "META_LOGIN_CONFIG_ID"]) if (!env[k]?.trim()) missing.push(k);
    if (missing.length === 0) missing.push("META_APP_ID · META_LOGIN_CONFIG_ID(숫자)");
  }
  try {
    parseTokenKey(env.INSTAGRAM_TOKEN_KEY);
  } catch {
    missing.push("INSTAGRAM_TOKEN_KEY");
  }
  return missing;
}
