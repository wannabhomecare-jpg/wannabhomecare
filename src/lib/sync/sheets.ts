/**
 * Google Sheets API — 서비스 계정(JWT)으로 고객 시트에 줄을 넣는다.
 * '견적 문의' 탭만 다룬다. 다른 탭·다른 줄은 읽기만 하고 고치지 않는다(시험 줄 지우기는 예외).
 */
import { createSign } from "node:crypto";
import type { ServiceAccount, SheetsConfig } from "./config";
import { SyncError } from "./errors";
import { ID_COLUMN, LAST_COLUMN, SHEET_HEADERS, SHEET_TAB, STATUS_COLUMN } from "./row";

export const SHEETS_API = "https://sheets.googleapis.com/v4/spreadsheets";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/spreadsheets";

type Fetch = typeof fetch;

const b64url = (b: Buffer | string) =>
  Buffer.from(b).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

let tokenCache: { email: string; token: string; exp: number } | null = null;

/** 테스트용 */
export function resetTokenCache() {
  tokenCache = null;
}

export async function getAccessToken(sa: ServiceAccount, fetchImpl: Fetch = fetch, now = Date.now()): Promise<string> {
  if (tokenCache && tokenCache.email === sa.client_email && tokenCache.exp - 60_000 > now) return tokenCache.token;
  const iat = Math.floor(now / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(
    JSON.stringify({ iss: sa.client_email, scope: SCOPE, aud: sa.token_uri ?? TOKEN_URL, iat, exp: iat + 3600 }),
  );
  let signature: string;
  try {
    signature = b64url(createSign("RSA-SHA256").update(`${header}.${claim}`).sign(sa.private_key));
  } catch {
    throw new SyncError("sheet_key_invalid");
  }
  let res: Response;
  try {
    res = await fetchImpl(sa.token_uri ?? TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: `${header}.${claim}.${signature}`,
      }).toString(),
    });
  } catch {
    throw new SyncError("sheet_auth_network");
  }
  if (!res.ok) throw new SyncError(`sheet_auth_${res.status}`);
  const j = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!j.access_token) throw new SyncError("sheet_auth_empty");
  tokenCache = { email: sa.client_email, token: j.access_token, exp: now + (j.expires_in ?? 3600) * 1000 };
  return j.access_token;
}

/** 탭 이름이 들어간 A1 범위 */
export const rangeIn = (tab: string, a1: string) => `'${tab.replace(/'/g, "''")}'!${a1}`;
export const range = (a1: string) => rangeIn(SHEET_TAB, a1);
/** [시험 보내기]가 쓰는 탭. 실제 '견적 문의' 탭에는 시험 줄을 두지 않는다(Phase 4i) */
export const SHEET_TEST_TAB = "시험";

export class SheetsClient {
  private token: string | null = null;
  constructor(
    private cfg: SheetsConfig,
    private fetchImpl: Fetch = fetch,
    private tab: string = SHEET_TAB,
  ) {}

  private range(a1: string) {
    return rangeIn(this.tab, a1);
  }

  private async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    this.token ??= await getAccessToken(this.cfg.account, this.fetchImpl);
    let res: Response;
    try {
      res = await this.fetchImpl(`${SHEETS_API}/${encodeURIComponent(this.cfg.spreadsheetId)}${path}`, {
        ...init,
        headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
      });
    } catch {
      throw new SyncError("sheet_network");
    }
    if (res.status === 403) throw new SyncError("sheet_not_shared");
    if (res.status === 404) throw new SyncError("sheet_not_found");
    if (!res.ok) throw new SyncError(`sheet_http_${res.status}`);
    return (await res.json()) as T;
  }

  /** 시트 이름과 '견적 문의' 탭 id(없으면 null) */
  async info(): Promise<{ title: string; tabId: number | null }> {
    const j = await this.call<{ properties?: { title?: string }; sheets?: { properties?: { sheetId?: number; title?: string } }[] }>(
      `?fields=${encodeURIComponent("properties.title,sheets.properties(sheetId,title)")}`,
    );
    const tab = (j.sheets ?? []).find((s) => s.properties?.title === this.tab);
    return { title: j.properties?.title ?? "", tabId: tab?.properties?.sheetId ?? null };
  }

  /** '견적 문의' 탭이 없으면 만들고, 머리글(1행 고정·굵게)을 넣는다. 탭 id 를 돌려준다 */
  async ensureTab(): Promise<number> {
    const { tabId } = await this.info();
    if (tabId != null) {
      const head = await this.values(this.range("A1:A1"));
      if (!head.length) await this.writeHeader(tabId);
      return tabId;
    }
    const r = await this.call<{ replies?: { addSheet?: { properties?: { sheetId?: number } } }[] }>(":batchUpdate", {
      method: "POST",
      body: JSON.stringify({
        requests: [{ addSheet: { properties: { title: this.tab, gridProperties: { frozenRowCount: 1 } } } }],
      }),
    });
    const id = r.replies?.[0]?.addSheet?.properties?.sheetId;
    if (id == null) throw new SyncError("sheet_add_tab");
    await this.writeHeader(id);
    return id;
  }

  private async writeHeader(tabId: number) {
    await this.call(`/values/${encodeURIComponent(this.range(`A1:${LAST_COLUMN}1`))}?valueInputOption=RAW`, {
      method: "PUT",
      body: JSON.stringify({ range: this.range(`A1:${LAST_COLUMN}1`), majorDimension: "ROWS", values: [[...SHEET_HEADERS]] }),
    });
    await this.call(":batchUpdate", {
      method: "POST",
      body: JSON.stringify({
        requests: [
          {
            updateSheetProperties: {
              properties: { sheetId: tabId, gridProperties: { frozenRowCount: 1 } },
              fields: "gridProperties.frozenRowCount",
            },
          },
          {
            repeatCell: {
              range: { sheetId: tabId, startRowIndex: 0, endRowIndex: 1 },
              cell: { userEnteredFormat: { textFormat: { bold: true } } },
              fields: "userEnteredFormat.textFormat.bold",
            },
          },
        ],
      }),
    });
  }

  async values(a1: string): Promise<string[][]> {
    const j = await this.call<{ values?: string[][] }>(`/values/${encodeURIComponent(a1)}?majorDimension=ROWS`);
    return j.values ?? [];
  }

  /** 접수 번호 열에서 그 번호가 있는 행 번호(1부터). 없으면 null */
  async findRow(no: string): Promise<number | null> {
    const col = await this.values(this.range(`${ID_COLUMN}:${ID_COLUMN}`));
    const i = col.findIndex((r, idx) => idx > 0 && r[0] === no);
    return i < 0 ? null : i + 1;
  }

  /** 한 줄 넣기. 같은 접수 번호가 이미 있으면 넣지 않는다(중복 방지). 넣은(또는 있던) 행 번호를 돌려준다 */
  async appendUnique(no: string, row: string[]): Promise<{ row: number; inserted: boolean }> {
    await this.ensureTab();
    const existing = await this.findRow(no);
    if (existing) return { row: existing, inserted: false };
    const j = await this.call<{ updates?: { updatedRange?: string } }>(
      `/values/${encodeURIComponent(this.range(`A:${LAST_COLUMN}`))}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
      { method: "POST", body: JSON.stringify({ majorDimension: "ROWS", values: [row] }) },
    );
    const m = j.updates?.updatedRange?.match(/![A-Z]+(\d+)/);
    return { row: m ? Number(m[1]) : 0, inserted: true };
  }

  /** 그 접수 번호 줄의 '상태' 칸만 바꾼다. 줄이 없으면 false */
  async updateStatus(no: string, label: string): Promise<boolean> {
    const n = await this.findRow(no);
    if (!n) return false;
    await this.call(`/values/${encodeURIComponent(this.range(`${STATUS_COLUMN}${n}`))}?valueInputOption=RAW`, {
      method: "PUT",
      body: JSON.stringify({ range: this.range(`${STATUS_COLUMN}${n}`), majorDimension: "ROWS", values: [[label]] }),
    });
    return true;
  }

  /** 시험 줄 지우기 — 그 행의 접수 번호가 맞을 때만 그 한 줄만 지운다 */
  async deleteRowIf(tabId: number, rowNumber: number, no: string): Promise<boolean> {
    if (rowNumber < 2) return false;
    const cell = await this.values(this.range(`${ID_COLUMN}${rowNumber}`));
    if (cell[0]?.[0] !== no) return false;
    await this.call(":batchUpdate", {
      method: "POST",
      body: JSON.stringify({
        requests: [
          { deleteDimension: { range: { sheetId: tabId, dimension: "ROWS", startIndex: rowNumber - 1, endIndex: rowNumber } } },
        ],
      }),
    });
    return true;
  }
}
