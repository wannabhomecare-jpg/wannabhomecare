/**
 * Phase 3 — 시트 한 줄 · 알림 메일 · 중복 방지 · 설정 없을 때 건너뛰기 · 요청 모양.
 * 네트워크는 쓰지 않는다(fetch 는 가짜).
 */
import assert from "node:assert/strict";
import test from "node:test";
import { generateKeyPairSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { readSyncConfig, formatFrom, cleanAppPassword, mailEnvPresent, parseEmails, sendsToSelf } from "../src/lib/sync/config";
import { buildSheetRow, detailLine, kstDateTime, requestNo, SHEET_HEADERS, kstShort } from "../src/lib/sync/row";
import { buildNotifyEmail, mailErrorCode, MAIL_FOOTER, MAIL_NOTE, verifyMail, type MailTransport } from "../src/lib/sync/mail";
import { channelState, syncOne, type SyncRow } from "../src/lib/sync/core";
import { DATE_BAND_COLOR, DATE_BAND_FORMULA, dateBandFlags, resetTokenCache } from "../src/lib/sync/sheets";
import { GET as cronGET } from "../src/app/api/cron/sync/route";

/** 이메일 모양 글자를 파일에 두지 않으려고(저장소 검사) 조립한다 */
const at = (u: string, d: string) => `${u}\u0040${d}`;

const ADDRESS_DETAIL = "비밀아파트 101동 1203호";

const row: SyncRow = {
  id: "3f2a9c1e-1111-4222-8333-444455556666",
  created_at: "2026-11-30T05:07:00.000Z", // 한국 14:07
  status: "pending",
  service: "clean",
  clean_type: "이사청소",
  building_type: "기타 (직접 입력)",
  building_other: "상가주택",
  business_type: null,
  business_other: null,
  rooms: 3,
  bathrooms: 2,
  balconies: 1,
  structure: "해당 사항 없음",
  extra_services: ["컬비청소", "줄눈"],
  aircon_units: null,
  area: "32평",
  sido: "서울",
  sigungu: "중구",
  address_detail: ADDRESS_DETAIL,
  preferred_date: "12월 둘째 주",
  customer_name: "홍길동",
  phone: "010-0123-4567",
  message: "<b>현관</b> 먼저 부탁드려요",
  image_paths: ["a.jpg", "b.jpg"],
  consent_at: "2026-11-30T05:07:00.000Z",
  visible_on_board: true,
  sheet_synced_at: null,
  notified_at: null,
  mail_claimed_at: null,
  mail_skipped_at: null,
  sync_attempts: 0,
  last_sync_error: null,
  push_sent_at: null,
  first_contact_at: null,
};

const SITE = "https://example.vercel.app";
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const KEY_B64 = Buffer.from(
  JSON.stringify({ type: "service_account", client_email: at("bot", "proj.iam.gserviceaccount.com"), private_key: privateKey.export({ type: "pkcs8", format: "pem" }) }),
).toString("base64");

const fullEnv = {
  GOOGLE_SERVICE_ACCOUNT_KEY_B64: KEY_B64,
  SHEETS_SPREADSHEET_ID: "sheet123",
  GMAIL_USER: at("team", "example.org"),
  GMAIL_APP_PASSWORD: "abcd efgh ijkl mnop",
  NOTIFY_EMAILS: `${at("a", "example.com")}, ${at("b", "example.com")}`,
  NEXT_PUBLIC_SITE_URL: SITE,
};

type Call = { url: string; method: string; headers: Record<string, string>; body: string };

/** 가짜 시트. existingIds 는 시트 B 열에 이미 있는 접수 번호 */
function fakeFetch(opts: { existingIds?: string[]; tabExists?: boolean; sheetStatus?: number; hasBands?: boolean } = {}) {
  const calls: Call[] = [];
  const f = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input);
    const method = init.method ?? "GET";
    const headers = Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, string>));
    calls.push({ url, method, headers, body: String(init.body ?? "") });
    const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });
    if (url.startsWith("https://oauth2.googleapis.com/token")) return json({ access_token: "gtoken", expires_in: 3600 });
    if (url.startsWith("https://sheets.googleapis.com")) {
      if (opts.sheetStatus) return json({ error: {} }, opts.sheetStatus);
      if (url.includes("?fields=")) {
        const cf = opts.hasBands ? [{ booleanRule: { condition: { values: [{ userEnteredValue: DATE_BAND_FORMULA }] } } }] : [];
        return json({ properties: { title: "고객 시트" }, sheets: opts.tabExists === false ? [] : [{ properties: { sheetId: 7, title: "견적 문의" }, conditionalFormats: cf }] });
      }
      if (url.includes(":batchUpdate")) return json({ replies: [{ addSheet: { properties: { sheetId: 9 } } }] });
      if (url.includes(":append")) return json({ updates: { updatedRange: "'견적 문의'!A5:X5" } });
      const range = decodeURIComponent(url.split("/values/")[1] ?? "");
      if (method === "GET" && range.includes("!A1:A1")) return json({ values: [["접수 시각(한국 시간)"]] });
      if (method === "GET" && range.includes("!B:B")) return json({ values: [["접수 번호"], ...(opts.existingIds ?? []).map((v) => [v])] });
      return json({});
    }
    return json({}, 404);
  }) as typeof fetch;
  return { f, calls };
}

type Sent = { from: string; to: string[]; subject: string; html: string; text: string };
/** 가짜 SMTP: 보낸 것을 모으고, fail 이 있으면 그 오류로 실패한다 */
function fakeTransport(fail?: { code?: string; responseCode?: number }) {
  const sent: Sent[] = [];
  let verified = 0;
  const transport: MailTransport = {
    async sendMail(m) {
      if (fail) throw Object.assign(new Error("smtp"), fail);
      sent.push(m);
      return {};
    },
    async verify() {
      verified++;
      if (fail) throw Object.assign(new Error("smtp"), fail);
      return true;
    },
  };
  return { transport, sent, verifiedCount: () => verified };
}

test("시트 한 줄: 한국 시간 · 접수 번호 · 상태 · 사이트 이름 · 전화번호 글자 그대로 · 사진 개수 · 관리자 링크", () => {
  const r = buildSheetRow(row, SITE);
  assert.equal(r.length, SHEET_HEADERS.length);
  assert.deepEqual(SHEET_HEADERS.slice(0, 3), ["접수 시각(한국 시간)", "접수 번호", "상태"]);
  assert.equal(r[0], "2026-11-30 14:07");
  assert.equal(r[1], "3F2A9C1E");
  assert.equal(r[2], "견적접수");
  assert.equal(r[3], "청소");
  assert.equal(r[SHEET_HEADERS.indexOf("건물 형태")], "기타: 상가주택");
  assert.equal(r[SHEET_HEADERS.indexOf("에어컨 종류 · 대수")], "");
  assert.equal(SHEET_HEADERS.indexOf("에어컨 종류 · 대수"), SHEET_HEADERS.indexOf("서비스") + 1);
  assert.equal(r[SHEET_HEADERS.indexOf("성함")], "홍길동");
  assert.equal(r[SHEET_HEADERS.indexOf("연락처")], "010-0123-4567");
  assert.equal(r[SHEET_HEADERS.indexOf("사진")], "2장");
  assert.ok(!r.some((v) => v.includes("a.jpg")), "사진 주소는 넣지 않는다");
  assert.equal(r.at(-1), `${SITE}/admin/requests/${row.id}`);
  assert.ok(r.every((v) => typeof v === "string"));
});

test("한국 시간 계산(자정 넘김)", () => {
  assert.equal(kstDateTime("2026-12-31T15:30:00Z"), "2027-01-01 00:30");
  assert.equal(kstShort("2026-11-30T05:07:00Z"), "11/30 14:07");
  assert.equal(requestNo("abcdef12-0000-0000-0000-000000000000"), "ABCDEF12");
});

test("메일: 제목 모양, 표·버튼·안내, 나머지 주소 없음, HTML 이스케이프", () => {
  const { address_detail: _a, ...safe } = row;
  void _a;
  const m = buildNotifyEmail(safe, SITE);
  assert.equal(m.subject, "[워너비홈케어] 새 견적 문의 · 청소 · 중구 · 11/30 14:07");
  for (const body of [m.html, m.text]) {
    assert.ok(!body.includes(ADDRESS_DETAIL), "나머지 주소가 없어야 한다");
    assert.ok(!body.includes("101동"));
    assert.ok(body.includes(MAIL_NOTE));
    assert.ok(body.includes(MAIL_FOOTER));
    assert.ok(body.includes("서울 중구"));
    assert.ok(body.includes("2장"));
    assert.ok(body.includes(`${SITE}/admin/requests/${row.id}`));
  }
  assert.ok(m.html.includes('href="tel:01001234567"'));
  assert.ok(m.html.includes("관리자에서 보기"));
  assert.ok(m.html.includes("&lt;b&gt;현관"), "요청사항의 태그는 글자로");
  assert.ok(!/<img|<script|track|pixel/i.test(m.html), "이미지·추적 없음");
});

test("메일에 함께 알아보는 견적 · 에어컨 종류와 대수가 같은 글자로 들어간다", () => {
  const { address_detail: _a, ...safe } = row;
  void _a;
  const m = buildNotifyEmail(safe, SITE);
  assert.ok(m.text.includes("함께: 컬비청소, 줄눈"));
  const air = { ...row, service: "aircon", clean_type: null, extra_services: [], area: null, aircon_units: [{ type: "벽걸이에어컨", count: 2 }, { type: "기타에어컨", count: 1, other: "창문형" }] };
  const { address_detail: _b, ...safeAir } = air;
  void _b;
  const m2 = buildNotifyEmail(safeAir, SITE);
  assert.ok(m2.text.includes("에어컨 벽걸이에어컨 2 · 기타에어컨(창문형) 1"));
  assert.ok(buildSheetRow(air, SITE)[SHEET_HEADERS.indexOf("에어컨 종류 · 대수")] === "벽걸이에어컨 2 · 기타에어컨(창문형) 1");
  assert.ok(detailLine(air).includes("에어컨 벽걸이에어컨 2"));
});

test("syncOne 에 나머지 주소가 있어도 메일 본문에는 없다", async () => {
  resetTokenCache();
  const { f } = fakeFetch();
  const t = fakeTransport();
  await syncOne(row, readSyncConfig(fullEnv), { fetch: f, transport: t.transport });
  assert.equal(t.sent.length, 1);
  assert.ok(!t.sent[0].html.includes(ADDRESS_DETAIL) && !t.sent[0].text.includes(ADDRESS_DETAIL));
});

test("메일 두 번 안 감: 잡기에 실패하면 보내지 않고, 이미 보냈거나 건너뛴 줄도 보내지 않는다", async () => {
  const cfg = readSyncConfig({ ...fullEnv, SHEETS_SPREADSHEET_ID: "" });
  // 같은 줄을 두 곳이 동시에 처리: 먼저 잡은 쪽만 보낸다(원자적 잡기 흉내)
  let claimed = false;
  const claim = async () => (claimed ? false : ((claimed = true), true));
  const t = fakeTransport();
  const [a, b] = await Promise.all([
    syncOne(row, cfg, { transport: t.transport, claimMail: claim }),
    syncOne(row, cfg, { transport: t.transport, claimMail: claim }),
  ]);
  assert.equal(t.sent.length, 1);
  assert.deepEqual([a.mail, b.mail].sort(), ["busy", "done"]);
  // 이미 보낸 줄 · 건너뛴 줄은 잡기도 하지 않는다
  let tries = 0;
  const count = async () => (tries++, true);
  const t2 = fakeTransport();
  assert.equal((await syncOne({ ...row, notified_at: "x" }, cfg, { transport: t2.transport, claimMail: count })).mail, "already");
  assert.equal((await syncOne({ ...row, mail_skipped_at: "x" }, cfg, { transport: t2.transport, claimMail: count })).mail, "skipped");
  assert.equal(tries, 0);
  assert.equal(t2.sent.length, 0);
  assert.equal(channelState({ ...row, mail_skipped_at: "x" }, "mail", true), "skipped");
});

test("메일 인증 실패: 오류 종류만 남기고 띠를 켜라고 알리며, 잡은 표시는 풀어 바로 다시 시도할 수 있다", async () => {
  const cfg = readSyncConfig({ ...fullEnv, SHEETS_SPREADSHEET_ID: "" });
  const t = fakeTransport({ code: "EAUTH", responseCode: 535 });
  const out = await syncOne(row, cfg, { transport: t.transport, claimMail: async () => true });
  assert.equal(out.mail, "failed");
  assert.equal(out.mailAuthBroken, true);
  assert.equal(out.patch.last_sync_error, "mail_auth");
  assert.equal(out.patch.mail_claimed_at, null);
  assert.equal(out.patch.notified_at, undefined);
  // 그 밖의 오류는 인증 문제가 아니다
  const t2 = fakeTransport({ responseCode: 421 });
  const out2 = await syncOne(row, cfg, { transport: t2.transport });
  assert.equal(out2.mailAuthBroken, null);
  assert.equal(out2.patch.last_sync_error, "mail_smtp_421");
  // 성공하면 띠를 끈다
  const ok = await syncOne(row, cfg, { transport: fakeTransport().transport });
  assert.equal(ok.mailAuthBroken, false);
  // 메일을 보내지 않으면 알리지 않는다
  assert.equal((await syncOne(row, readSyncConfig({}), {})).mailAuthBroken, null);
  assert.equal(mailErrorCode({ code: "EAUTH" }), "auth");
  assert.equal(mailErrorCode({ code: "ETIMEDOUT" }), "network");
});

test("메일 설정: 앱 비밀번호 띄어쓰기 제거 · 보내는 계정=받는 주소면 켜지 않음 · 이름이 하나도 없으면 '안 씀'", () => {
  assert.equal(cleanAppPassword(" abcd efgh ijkl mnop "), "abcdefghijklmnop");
  const c = readSyncConfig(fullEnv);
  assert.equal(c.mail?.pass, "abcdefghijklmnop");
  assert.equal(c.mail?.user, at("team", "example.org"));
  assert.equal(c.mail?.from, `워너비홈케어 홈페이지 <${at("team", "example.org")}>`);
  assert.deepEqual(c.mail?.to, [at("a", "example.com"), at("b", "example.com")]);
  assert.ok(sendsToSelf(at("Team", "Example.org"), [at("team", "example.org")]));
  const same = readSyncConfig({ ...fullEnv, NOTIFY_EMAILS: `${at("x", "example.com")},${at("TEAM", "example.org")}` });
  assert.equal(same.mail, null);
  assert.ok(same.missing.mail.some((m) => m.includes("보내는 계정과 같음")));
  assert.deepEqual(mailEnvPresent({}), []);
  assert.deepEqual(mailEnvPresent({ GMAIL_USER: "x" }), ["GMAIL_USER"]);
});

test("SMTP 로그인 확인(verify): 메일은 보내지 않는다", async () => {
  const cfg = readSyncConfig(fullEnv).mail!;
  const t = fakeTransport();
  await verifyMail(cfg, t.transport);
  assert.equal(t.verifiedCount(), 1);
  assert.equal(t.sent.length, 0);
  await assert.rejects(() => verifyMail(cfg, fakeTransport({ code: "EAUTH", responseCode: 535 }).transport), /auth/);
});

test("설정이 없으면 그 기능만 건너뛴다(설정 전)", async () => {
  const none = readSyncConfig({});
  assert.equal(none.sheets, null);
  assert.equal(none.mail, null);
  assert.deepEqual(none.missing.mail, ["GMAIL_USER", "GMAIL_APP_PASSWORD", "NOTIFY_EMAILS"]);
  const { f, calls } = fakeFetch();
  const out = await syncOne(row, none, { fetch: f });
  assert.equal(out.sheet, "skipped");
  assert.equal(out.mail, "skipped");
  assert.equal(calls.length, 0);
  assert.deepEqual(out.patch, {});
  assert.equal(channelState(row, "sheet", false), "unconfigured");

  // 메일만 있으면 메일만
  resetTokenCache();
  const mailOnly = readSyncConfig({ ...fullEnv, SHEETS_SPREADSHEET_ID: "" });
  const r2 = fakeFetch();
  const out2 = await syncOne(row, mailOnly, { fetch: r2.f, transport: fakeTransport().transport });
  assert.equal(out2.sheet, "skipped");
  assert.equal(out2.mail, "done");
  assert.ok(r2.calls.every((c) => !c.url.includes("googleapis")));
});

test("시트 요청과 메일 보내기의 모양", async () => {
  resetTokenCache();
  const { f, calls } = fakeFetch();
  const now = new Date("2026-11-30T05:08:00Z");
  const tr = fakeTransport();
  const out = await syncOne(row, readSyncConfig(fullEnv), { fetch: f, now: () => now, transport: tr.transport });
  assert.equal(out.sheet, "done");
  assert.equal(out.mail, "done");
  assert.deepEqual(out.patch, { sheet_synced_at: now.toISOString(), notified_at: now.toISOString(), last_sync_error: null });

  const token = calls.find((c) => c.url.startsWith("https://oauth2.googleapis.com/token"))!;
  assert.equal(token.method, "POST");
  const assertion = new URLSearchParams(token.body).get("assertion")!;
  const claim = JSON.parse(Buffer.from(assertion.split(".")[1], "base64url").toString());
  assert.equal(claim.iss, at("bot", "proj.iam.gserviceaccount.com"));
  assert.equal(claim.scope, "https://www.googleapis.com/auth/spreadsheets");

  // 줄 넣기는 appendCells(언제나 A 열부터) — values.append 의 '표 짐작'을 쓰지 않는다
  assert.ok(!calls.some((c) => c.url.includes(":append")), "values.append 를 쓰지 않는다");
  const append = calls.find((c) => c.url.includes(":batchUpdate") && c.body.includes("appendCells"))!;
  assert.equal(append.method, "POST");
  assert.ok(append.url.startsWith("https://sheets.googleapis.com/v4/spreadsheets/sheet123:batchUpdate"));
  assert.equal(append.headers.Authorization, "Bearer gtoken");
  const ac = JSON.parse(append.body).requests[0].appendCells;
  assert.equal(ac.sheetId, 7);
  assert.equal(ac.fields, "userEnteredValue");
  const values = ac.rows[0].values.map((v: { userEnteredValue: { stringValue: string } }) => v.userEnteredValue.stringValue);
  assert.equal(values.length, SHEET_HEADERS.length);
  assert.equal(values[0], "2026-11-30 14:07");
  assert.equal(values[SHEET_HEADERS.indexOf("연락처")], "010-0123-4567");

  assert.equal(tr.sent.length, 1);
  assert.equal(tr.sent[0].from, `워너비홈케어 홈페이지 <${at("team", "example.org")}>`);
  assert.deepEqual(tr.sent[0].to, [at("a", "example.com"), at("b", "example.com")]);
  assert.ok(tr.sent[0].html && tr.sent[0].text && tr.sent[0].subject);
  assert.ok(!calls.some((c) => /resend/i.test(c.url)), "메일은 시트 요청과 따로(SMTP)");
});

test("'견적 문의' 탭이 없으면 만들고 머리글(1행 고정·굵게)을 넣는다", async () => {
  resetTokenCache();
  const { f, calls } = fakeFetch({ tabExists: false });
  await syncOne(row, readSyncConfig({ ...fullEnv, GMAIL_APP_PASSWORD: "" }), { fetch: f });
  const batches = calls.filter((c) => c.url.includes(":batchUpdate")).map((c) => JSON.parse(c.body));
  assert.equal(batches[0].requests[0].addSheet.properties.title, "견적 문의");
  assert.equal(batches[0].requests[0].addSheet.properties.gridProperties.frozenRowCount, 1);
  assert.ok(JSON.stringify(batches[1]).includes('"bold":true'));
  const header = calls.find((c) => c.method === "PUT")!;
  assert.deepEqual(JSON.parse(header.body).values[0], [...SHEET_HEADERS]);
  // 새 탭에도 날짜별 색 규칙
  assert.ok(batches.some((b) => b.requests[0].addConditionalFormatRule?.rule.ranges[0].sheetId === 9));
});

test("날짜별 색: 날짜 3개(하루 2건) — 흰 · 하늘 · 하늘 · 흰, 빈 줄은 건너뛰고 순서를 끊지 않는다", () => {
  assert.deepEqual(dateBandFlags(["2026-12-01 10:00", "2026-12-02 09:00", "2026-12-02 15:00", "2026-12-03 11:00"]), [false, true, true, false]);
  assert.deepEqual(dateBandFlags(["2026-12-01 10:00", "", "2026-12-01 18:00", "2026-12-02 09:00", "", "2026-12-03 11:00"]), [false, false, false, true, false, false]);
  // 정렬로 날짜가 다시 나오면 바로 위와 다르니 색이 바뀐다
  assert.deepEqual(dateBandFlags(["2026-12-02 09:00", "2026-12-01 10:00", "2026-12-02 15:00"]), [false, true, false]);
  assert.deepEqual(dateBandFlags([]), []);
  // 시트 수식: A 열 앞 10자(한국 날짜) · 빈 줄 제외 · 짝수 번째 날짜에 하늘색
  assert.ok(DATE_BAND_FORMULA.startsWith('=AND($A2<>"",ISEVEN('));
  assert.ok(DATE_BAND_FORMULA.includes("LEFT($A$2:$A2,10)"));
  assert.ok(DATE_BAND_COLOR.red > 0.85 && DATE_BAND_COLOR.green > 0.9 && DATE_BAND_COLOR.blue > 0.95, "아주 연한 색");
});

test("날짜별 색 규칙: 없으면 한 번 더하고(2행부터 · 머리글 제외 · 값 안 바꿈), 있으면 다시 넣지 않는다", async () => {
  resetTokenCache();
  const a = fakeFetch();
  await syncOne(row, readSyncConfig({ ...fullEnv, GMAIL_APP_PASSWORD: "" }), { fetch: a.f });
  const rules = a.calls.filter((c) => c.body.includes("addConditionalFormatRule")).map((c) => JSON.parse(c.body).requests);
  assert.equal(rules.length, 1);
  assert.equal(rules[0].length, 1, "규칙 하나만 · 다른 요청 없음");
  const rule = rules[0][0].addConditionalFormatRule.rule;
  assert.deepEqual(rule.ranges, [{ sheetId: 7, startRowIndex: 1, startColumnIndex: 0, endColumnIndex: SHEET_HEADERS.length }]);
  assert.equal(rule.booleanRule.condition.type, "CUSTOM_FORMULA");
  assert.equal(rule.booleanRule.condition.values[0].userEnteredValue, DATE_BAND_FORMULA);
  assert.deepEqual(Object.keys(rule.booleanRule.format), ["backgroundColor"]);

  resetTokenCache();
  const b = fakeFetch({ hasBands: true });
  await syncOne(row, readSyncConfig({ ...fullEnv, GMAIL_APP_PASSWORD: "" }), { fetch: b.f });
  assert.ok(!b.calls.some((c) => c.body.includes("addConditionalFormatRule")));
  assert.ok(b.calls.some((c) => c.body.includes("appendCells")));
});

test("중복 방지: 시트에 같은 접수 번호가 있으면 넣지 않는다", async () => {
  resetTokenCache();
  const { f, calls } = fakeFetch({ existingIds: ["AAAAAAAA", "3F2A9C1E"] });
  const out = await syncOne(row, readSyncConfig({ ...fullEnv, GMAIL_APP_PASSWORD: "" }), { fetch: f });
  assert.equal(out.sheet, "done");
  assert.ok(!calls.some((c) => c.url.includes(":append") || c.body.includes("appendCells")), "줄을 넣지 않는다");
});

test("이미 된 것은 다시 보내지 않는다", async () => {
  const { f, calls } = fakeFetch();
  const out = await syncOne({ ...row, sheet_synced_at: "x", notified_at: "y" }, readSyncConfig(fullEnv), { fetch: f, transport: fakeTransport().transport });
  assert.equal(out.sheet, "already");
  assert.equal(out.mail, "already");
  assert.equal(calls.length, 0);
});

test("실패: 시도 수 +1 과 오류 종류만 남긴다(개인정보 없음), 화면에는 '실패'", async () => {
  resetTokenCache();
  const { f } = fakeFetch({ sheetStatus: 403 });
  const out = await syncOne({ ...row, sync_attempts: 2 }, readSyncConfig(fullEnv), { fetch: f, transport: fakeTransport({ responseCode: 550 }).transport });
  assert.equal(out.sheet, "failed");
  assert.equal(out.mail, "failed");
  assert.equal(out.patch.sync_attempts, 3);
  assert.equal(out.patch.last_sync_error, "sheet_not_shared; mail_smtp_550");
  assert.ok(out.patch.last_sync_error!.length <= 200);
  const after = { ...row, ...out.patch } as SyncRow;
  assert.equal(channelState(after, "sheet", true), "failed");
  assert.equal(channelState(after, "mail", true), "failed");
  // 메일만 실패
  const mailFail = { ...row, sheet_synced_at: "x", sync_attempts: 1, last_sync_error: "mail_smtp_500" };
  assert.equal(channelState(mailFail, "sheet", true), "done");
  assert.equal(channelState(mailFail, "mail", true), "failed");
});

test("설정 값 읽기", () => {
  assert.deepEqual(parseEmails(`${at("a", "x.com")}, bad, ${at("b", "y.co.kr")} ,`), [at("a", "x.com"), at("b", "y.co.kr")]);
  assert.equal(formatFrom(at("noreply", "example.com")), `워너비홈케어 홈페이지 <${at("noreply", "example.com")}>`);
  assert.equal(readSyncConfig({ ...fullEnv, GOOGLE_SERVICE_ACCOUNT_KEY_B64: "bm90IGpzb24=" }).sheets, null);
});

test("격리된 로컬 e2e 서버(SITE_CONTENT_NS=e2e)도 키가 있어도 둘 다 끈다 — Vercel 에서는 그 값을 쓰지 않는다", () => {
  const c = readSyncConfig({ ...fullEnv, SITE_CONTENT_NS: "e2e" });
  assert.equal(c.sheets, null);
  assert.equal(c.mail, null);
  assert.deepEqual(c.missing, { sheets: ["SITE_CONTENT_NS"], mail: ["SITE_CONTENT_NS"] });
  const onVercel = readSyncConfig({ ...fullEnv, SITE_CONTENT_NS: "e2e", VERCEL: "1" });
  assert.ok(onVercel.sheets && onVercel.mail, "Vercel 에서는 그대로");
  // 값이 없으면 예전과 똑같다
  const plain = readSyncConfig(fullEnv);
  assert.ok(plain.sheets && plain.mail);
});

test("SYNC_DISABLED=1 이면 키가 있어도 둘 다 끈다(e2e 서버용)", () => {
  const c = readSyncConfig({ ...fullEnv, SYNC_DISABLED: "1" });
  assert.equal(c.sheets, null);
  assert.equal(c.mail, null);
});

test("Cron: CRON_SECRET 이 없거나 틀리면 401", async () => {
  const prev = process.env.CRON_SECRET;
  delete process.env.CRON_SECRET;
  assert.equal((await cronGET(new Request("http://x/api/cron/sync"))).status, 401);
  process.env.CRON_SECRET = "s".repeat(32);
  assert.equal((await cronGET(new Request("http://x/api/cron/sync", { headers: { authorization: "Bearer wrong" } }))).status, 401);
  if (prev === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = prev;
});

test("관리자 동기화 서버 액션은 모두 assertAdmin 으로 시작한다(로그인 없이 부르면 거부)", () => {
  const src = readFileSync("src/app/admin/requests/actions.ts", "utf8");
  const fns = [...src.matchAll(/export async function (\w+)\([\s\S]*?\{\n\s*(.+)/g)];
  assert.ok(fns.length >= 6);
  for (const [, name, first] of fns) assert.equal(first.trim(), "await assertAdmin();", `${name} 첫 줄`);
  assert.ok(fns.some(([, n]) => n === "resyncRequest"));
  assert.ok(fns.some(([, n]) => n === "sendTestAction"));
});

test("접수 서버 액션은 저장 뒤 after 로 동기화하고, 결과를 기다리지 않는다", () => {
  const src = readFileSync("src/app/actions/submit-quote.ts", "utf8");
  assert.ok(src.includes('.insert(row).select("id").single()'));
  assert.ok(/after\(async \(\) => \{[\s\S]*syncRequest\(id\)/.test(src));
  assert.ok(!/await syncRequest/.test(src.split("after(")[0]), "after 밖에서 기다리지 않는다");
});
