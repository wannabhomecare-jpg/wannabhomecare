/**
 * Phase 3 — 시트·메일 설정 읽기(서버 전용). 하나라도 없으면 그 기능만 '설정 전'으로 둔다.
 * 값은 로그·화면에 내보내지 않는다. 화면에는 있는지·개수·보내는 주소만 보인다.
 */
import { contentNamespace } from "@/lib/content-ns";

export type ServiceAccount = { client_email: string; private_key: string; token_uri?: string };

export type SheetsConfig = { account: ServiceAccount; spreadsheetId: string };
/** 팀 구글 계정(Gmail)으로 보낸다: smtp.gmail.com + 앱 비밀번호. 받는 곳은 NOTIFY_EMAILS */
export type MailConfig = { user: string; pass: string; from: string; to: string[] };

export type SyncConfig = {
  sheets: SheetsConfig | null;
  mail: MailConfig | null;
  /** 관리자 링크에 쓰는 사이트 주소(끝 / 없음) */
  siteUrl: string;
  /** 왜 꺼졌는지(값 없이 이름만) */
  missing: { sheets: string[]; mail: string[] };
};

/** 보내는 이 이름. MAIL_FROM 이 주소만이면 이 이름을 붙인다. */
export const MAIL_SENDER_NAME = "워너비홈케어 홈페이지";

type Env = Record<string, string | undefined>;

const clean = (v: string | undefined) => (v && v.trim() ? v.trim() : undefined);

export function parseServiceAccount(b64: string | undefined): ServiceAccount | null {
  if (!b64) return null;
  try {
    const j = JSON.parse(Buffer.from(b64, "base64").toString("utf8")) as Partial<ServiceAccount> & { type?: string };
    if (j.type !== "service_account" || !j.client_email || !j.private_key) return null;
    return { client_email: j.client_email, private_key: j.private_key, token_uri: j.token_uri };
  } catch {
    return null;
  }
}

export function parseEmails(v: string | undefined): string[] {
  return (v ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s));
}

/** '이름 <주소>' 모양으로 맞춘다 */
export function formatFrom(address: string): string {
  return `${MAIL_SENDER_NAME} <${address}>`;
}

/** 앱 비밀번호는 구글이 4자씩 띄어 보여 준다. 띄어쓰기는 빼고 쓴다 */
export function cleanAppPassword(v: string | undefined): string | undefined {
  const s = (v ?? "").replace(/\s+/g, "");
  return s || undefined;
}

/** 보내는 계정이 받는 주소에 들어 있으면 지메일이 받은편지함에 넣지 않는다(보낸편지함에만 남는다) */
export function sendsToSelf(user: string, to: string[]): boolean {
  const u = user.trim().toLowerCase();
  return to.some((a) => a.trim().toLowerCase() === u);
}

/** 메일 이름 세 개 중 몇 개가 있나(0이면 '메일 안 씀'으로 본다) */
export const MAIL_ENV_NAMES = ["GMAIL_USER", "GMAIL_APP_PASSWORD", "NOTIFY_EMAILS"] as const;
export function mailEnvPresent(env: Env = process.env): string[] {
  return MAIL_ENV_NAMES.filter((n) => !!clean(env[n]));
}

export function readSyncConfig(env: Env = process.env): SyncConfig {
  const missing = { sheets: [] as string[], mail: [] as string[] };
  const keyB64 = clean(env.GOOGLE_SERVICE_ACCOUNT_KEY_B64);
  const account = parseServiceAccount(keyB64);
  const spreadsheetId = clean(env.SHEETS_SPREADSHEET_ID);
  if (!keyB64) missing.sheets.push("GOOGLE_SERVICE_ACCOUNT_KEY_B64");
  else if (!account) missing.sheets.push("GOOGLE_SERVICE_ACCOUNT_KEY_B64(형식)");
  if (!spreadsheetId) missing.sheets.push("SHEETS_SPREADSHEET_ID");

  const user = clean(env.GMAIL_USER);
  const pass = cleanAppPassword(env.GMAIL_APP_PASSWORD);
  const to = parseEmails(env.NOTIFY_EMAILS);
  if (!user) missing.mail.push("GMAIL_USER");
  if (!pass) missing.mail.push("GMAIL_APP_PASSWORD");
  if (!to.length) missing.mail.push("NOTIFY_EMAILS");
  const self = !!user && sendsToSelf(user, to);
  if (self) missing.mail.push("NOTIFY_EMAILS(보내는 계정과 같음)");

  // 자동 테스트(e2e)용 서버는 SYNC_DISABLED=1 로 띄운다 — 테스트에서 시트·메일을 보내지 않는다.
  // 격리된 로컬 e2e 서버(SITE_CONTENT_NS=e2e)도 늘 끈다
  const off = env.SYNC_DISABLED === "1" || contentNamespace(env) !== null;
  if (off) {
    const why = env.SYNC_DISABLED === "1" ? "SYNC_DISABLED" : "SITE_CONTENT_NS";
    missing.sheets = [why];
    missing.mail = [why];
  }
  const siteUrl = (clean(env.NEXT_PUBLIC_SITE_URL) ?? "http://localhost:3000").replace(/\/+$/, "");
  return {
    sheets: !off && account && spreadsheetId ? { account, spreadsheetId } : null,
    mail: !off && user && pass && to.length && !self ? { user, pass, from: formatFrom(user), to } : null,
    siteUrl,
    missing,
  };
}
