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

/**
 * 날짜별 색 구분(Phase 4i 4차). 2행부터 A–(마지막 열)까지, 조건부 서식 한 개.
 * 접수 시각(A) 앞 10자(한국 날짜)가 바로 위 날짜(빈 줄은 건너뜀)와 다르면 색이 바뀐다.
 * 첫 날짜 = 흰색(서식 없음), 다음 날짜 = 연한 하늘색, 그다음 = 흰색 …
 * 값은 건드리지 않는다. 시트에서 정렬하면 그 순서로 다시 칠해진다.
 */
const DAYS = "FILTER(LEFT($A$2:$A2,10),$A$2:$A2<>\"\")";
export const DATE_BAND_FORMULA = `=AND($A2<>"",ISEVEN(SUMPRODUCT(--(${DAYS}<>ARRAY_CONSTRAIN({"";${DAYS}},COUNTIF($A$2:$A2,"?*"),1)))))`;
/** 시트 칸 배경(홈페이지 화면 색 아님): 아주 연한 하늘색 RGB 232 · 242 · 252, 검정 글자가 잘 보인다 */
export const DATE_BAND_COLOR = { red: 232 / 255, green: 242 / 255, blue: 252 / 255 };

export function dateBandRule(tabId: number) {
  return {
    addConditionalFormatRule: {
      index: 0,
      rule: {
        ranges: [{ sheetId: tabId, startRowIndex: 1, startColumnIndex: 0, endColumnIndex: SHEET_HEADERS.length }],
        booleanRule: {
          condition: { type: "CUSTOM_FORMULA", values: [{ userEnteredValue: DATE_BAND_FORMULA }] },
          format: { backgroundColor: DATE_BAND_COLOR },
        },
      },
    },
  };
}

/** 위 수식과 같은 규칙: 줄마다 하늘색이면 true. 빈 줄은 false 이고 순서를 끊지 않는다 */
export function dateBandFlags(cells: string[]): boolean[] {
  let prev: string | null = null;
  let changes = 0;
  return cells.map((c) => {
    if (!c) return false;
    const day = c.slice(0, 10);
    if (day !== prev) changes++;
    prev = day;
    return changes % 2 === 0;
  });
}

type TabInfo = {
  properties?: { sheetId?: number; title?: string };
  conditionalFormats?: { booleanRule?: { condition?: { values?: { userEnteredValue?: string }[] } } }[];
};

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

  /** 시트 이름과 '견적 문의' 탭 id(없으면 null), 날짜별 색 규칙이 있는지 */
  async info(): Promise<{ title: string; tabId: number | null; hasDateBands: boolean }> {
    const j = await this.call<{ properties?: { title?: string }; sheets?: TabInfo[] }>(
      `?fields=${encodeURIComponent("properties.title,sheets(properties(sheetId,title),conditionalFormats.booleanRule.condition.values)")}`,
    );
    const tab = (j.sheets ?? []).find((s) => s.properties?.title === this.tab);
    const hasDateBands = (tab?.conditionalFormats ?? []).some((f) =>
      f.booleanRule?.condition?.values?.some((v) => v.userEnteredValue === DATE_BAND_FORMULA),
    );
    return { title: j.properties?.title ?? "", tabId: tab?.properties?.sheetId ?? null, hasDateBands };
  }

  /** '견적 문의' 탭이 없으면 만들고, 머리글(1행 고정·굵게)과 날짜별 색을 넣는다. 탭 id 를 돌려준다 */
  async ensureTab(): Promise<number> {
    const { tabId, hasDateBands } = await this.info();
    if (tabId != null) {
      const head = await this.values(this.range("A1:A1"));
      if (!head.length) await this.writeHeader(tabId);
      if (!hasDateBands) await this.addDateBands(tabId);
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
    await this.addDateBands(id);
    return id;
  }

  /** 날짜별 색 규칙 한 개를 맨 앞에 더한다(이미 있으면 ensureTab 이 부르지 않는다) */
  async addDateBands(tabId: number) {
    await this.call(":batchUpdate", { method: "POST", body: JSON.stringify({ requests: [dateBandRule(tabId)] }) });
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

  /**
   * 한 줄 넣기. 같은 접수 번호가 이미 있으면 넣지 않는다(중복 방지). 넣은(또는 있던) 행 번호를 돌려준다.
   * appendCells: 탭의 마지막 줄 다음에, 언제나 A 열부터 넣는다. (values.append 는 '표'를 짐작해
   * 빈 칸이 있는 줄 뒤에서 V 열부터 넣은 적이 있다 — Phase 4i 4차에서 바꿈.) 값은 모두 글자(RAW 와 같음).
   */
  async appendUnique(no: string, row: string[]): Promise<{ row: number; inserted: boolean }> {
    const tabId = await this.ensureTab();
    const existing = await this.findRow(no);
    if (existing) return { row: existing, inserted: false };
    await this.call(":batchUpdate", {
      method: "POST",
      body: JSON.stringify({
        requests: [
          {
            appendCells: {
              sheetId: tabId,
              rows: [{ values: row.map((v) => ({ userEnteredValue: { stringValue: v } })) }],
              fields: "userEnteredValue",
            },
          },
        ],
      }),
    });
    return { row: (await this.findRow(no)) ?? 0, inserted: true };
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
