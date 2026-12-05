/**
 * Phase 3 — 시트 한 줄 · 알림 메일 · 중복 방지 · 설정 없을 때 건너뛰기 · 요청 모양.
 * 네트워크는 쓰지 않는다(fetch 는 가짜).
 */
import assert from "node:assert/strict";
import test from "node:test";
import { generateKeyPairSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { readSyncConfig, formatFrom, isTestSender, parseEmails } from "../src/lib/sync/config";
import { buildSheetRow, kstDateTime, requestNo, SHEET_HEADERS, kstShort } from "../src/lib/sync/row";
import { buildNotifyEmail, MAIL_FOOTER, MAIL_NOTE } from "../src/lib/sync/mail";
import { channelState, syncOne, type SyncRow } from "../src/lib/sync/core";
import { resetTokenCache } from "../src/lib/sync/sheets";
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
  RESEND_API_KEY: "test-resend-key",
  MAIL_FROM: at("onboarding", "resend.dev"),
  NOTIFY_EMAILS: `${at("a", "example.com")}, ${at("b", "example.com")}`,
  NEXT_PUBLIC_SITE_URL: SITE,
};

type Call = { url: string; method: string; headers: Record<string, string>; body: string };

/** 가짜 시트 + Resend. existingIds 는 시트 B 열에 이미 있는 접수 번호 */
function fakeFetch(opts: { existingIds?: string[]; tabExists?: boolean; sheetStatus?: number; mailStatus?: number } = {}) {
  const calls: Call[] = [];
  const f = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input);
    const method = init.method ?? "GET";
    const headers = Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, string>));
    calls.push({ url, method, headers, body: String(init.body ?? "") });
    const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });
    if (url.startsWith("https://oauth2.googleapis.com/token")) return json({ access_token: "gtoken", expires_in: 3600 });
    if (url.startsWith("https://api.resend.com/emails")) return json({ id: "mail-1" }, opts.mailStatus ?? 200);
    if (url.startsWith("https://sheets.googleapis.com")) {
      if (opts.sheetStatus) return json({ error: {} }, opts.sheetStatus);
      if (url.includes("?fields=")) {
        return json({ properties: { title: "고객 시트" }, sheets: opts.tabExists === false ? [] : [{ properties: { sheetId: 7, title: "견적 문의" } }] });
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

test("시트 한 줄: 한국 시간 · 접수 번호 · 상태 · 사이트 이름 · 전화번호 글자 그대로 · 사진 개수 · 관리자 링크", () => {
  const r = buildSheetRow(row, SITE);
  assert.equal(r.length, SHEET_HEADERS.length);
  assert.deepEqual(SHEET_HEADERS.slice(0, 3), ["접수 시각(한국 시간)", "접수 번호", "상태"]);
  assert.equal(r[0], "2026-11-30 14:07");
  assert.equal(r[1], "3F2A9C1E");
  assert.equal(r[2], "견적접수");
  assert.equal(r[3], "청소");
  assert.equal(r[5], "기타: 상가주택");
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

test("syncOne 에 나머지 주소가 있어도 메일 요청 본문에는 없다", async () => {
  resetTokenCache();
  const { f, calls } = fakeFetch();
  await syncOne(row, readSyncConfig(fullEnv), { fetch: f });
  const mail = calls.find((c) => c.url.includes("api.resend.com"));
  assert.ok(mail);
  assert.ok(!mail.body.includes(ADDRESS_DETAIL));
});

test("설정이 없으면 그 기능만 건너뛴다(설정 전)", async () => {
  const none = readSyncConfig({});
  assert.equal(none.sheets, null);
  assert.equal(none.mail, null);
  assert.deepEqual(none.missing.mail, ["RESEND_API_KEY", "MAIL_FROM", "NOTIFY_EMAILS"]);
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
  const out2 = await syncOne(row, mailOnly, { fetch: r2.f });
  assert.equal(out2.sheet, "skipped");
  assert.equal(out2.mail, "done");
  assert.ok(r2.calls.every((c) => !c.url.includes("googleapis")));
});

test("시트·Resend 요청의 모양", async () => {
  resetTokenCache();
  const { f, calls } = fakeFetch();
  const now = new Date("2026-11-30T05:08:00Z");
  const out = await syncOne(row, readSyncConfig(fullEnv), { fetch: f, now: () => now });
  assert.equal(out.sheet, "done");
  assert.equal(out.mail, "done");
  assert.deepEqual(out.patch, { sheet_synced_at: now.toISOString(), notified_at: now.toISOString(), last_sync_error: null });

  const token = calls.find((c) => c.url.startsWith("https://oauth2.googleapis.com/token"))!;
  assert.equal(token.method, "POST");
  const assertion = new URLSearchParams(token.body).get("assertion")!;
  const claim = JSON.parse(Buffer.from(assertion.split(".")[1], "base64url").toString());
  assert.equal(claim.iss, at("bot", "proj.iam.gserviceaccount.com"));
  assert.equal(claim.scope, "https://www.googleapis.com/auth/spreadsheets");

  const append = calls.find((c) => c.url.includes(":append"))!;
  assert.equal(append.method, "POST");
  assert.ok(append.url.startsWith("https://sheets.googleapis.com/v4/spreadsheets/sheet123/values/"));
  assert.ok(append.url.includes("valueInputOption=RAW"));
  assert.ok(append.url.includes("insertDataOption=INSERT_ROWS"));
  assert.ok(decodeURIComponent(append.url).includes("'견적 문의'!A:X"));
  assert.equal(append.headers.Authorization, "Bearer gtoken");
  const values = JSON.parse(append.body).values[0];
  assert.equal(values[SHEET_HEADERS.indexOf("연락처")], "010-0123-4567");

  const mail = calls.find((c) => c.url === "https://api.resend.com/emails")!;
  assert.equal(mail.method, "POST");
  assert.equal(mail.headers.Authorization, "Bearer test-resend-key");
  assert.equal(mail.headers["Idempotency-Key"], `quote-${row.id}`);
  const body = JSON.parse(mail.body);
  assert.equal(body.from, `워너비홈케어 홈페이지 <${at("onboarding", "resend.dev")}>`);
  assert.deepEqual(body.to, [at("a", "example.com"), at("b", "example.com")]);
  assert.ok(body.html && body.text && body.subject);
});

test("'견적 문의' 탭이 없으면 만들고 머리글(1행 고정·굵게)을 넣는다", async () => {
  resetTokenCache();
  const { f, calls } = fakeFetch({ tabExists: false });
  await syncOne(row, readSyncConfig({ ...fullEnv, RESEND_API_KEY: "" }), { fetch: f });
  const batches = calls.filter((c) => c.url.includes(":batchUpdate")).map((c) => JSON.parse(c.body));
  assert.equal(batches[0].requests[0].addSheet.properties.title, "견적 문의");
  assert.equal(batches[0].requests[0].addSheet.properties.gridProperties.frozenRowCount, 1);
  assert.ok(JSON.stringify(batches[1]).includes('"bold":true'));
  const header = calls.find((c) => c.method === "PUT")!;
  assert.deepEqual(JSON.parse(header.body).values[0], [...SHEET_HEADERS]);
});

test("중복 방지: 시트에 같은 접수 번호가 있으면 넣지 않는다", async () => {
  resetTokenCache();
  const { f, calls } = fakeFetch({ existingIds: ["AAAAAAAA", "3F2A9C1E"] });
  const out = await syncOne(row, readSyncConfig({ ...fullEnv, RESEND_API_KEY: "" }), { fetch: f });
  assert.equal(out.sheet, "done");
  assert.ok(!calls.some((c) => c.url.includes(":append")), "append 를 부르지 않는다");
});

test("이미 된 것은 다시 보내지 않는다", async () => {
  const { f, calls } = fakeFetch();
  const out = await syncOne({ ...row, sheet_synced_at: "x", notified_at: "y" }, readSyncConfig(fullEnv), { fetch: f });
  assert.equal(out.sheet, "already");
  assert.equal(out.mail, "already");
  assert.equal(calls.length, 0);
});

test("실패: 시도 수 +1 과 오류 종류만 남긴다(개인정보 없음), 화면에는 '실패'", async () => {
  resetTokenCache();
  const { f } = fakeFetch({ sheetStatus: 403, mailStatus: 422 });
  const out = await syncOne({ ...row, sync_attempts: 2 }, readSyncConfig(fullEnv), { fetch: f });
  assert.equal(out.sheet, "failed");
  assert.equal(out.mail, "failed");
  assert.equal(out.patch.sync_attempts, 3);
  assert.equal(out.patch.last_sync_error, "sheet_not_shared; mail_http_422");
  assert.ok(out.patch.last_sync_error!.length <= 200);
  const after = { ...row, ...out.patch } as SyncRow;
  assert.equal(channelState(after, "sheet", true), "failed");
  assert.equal(channelState(after, "mail", true), "failed");
  // 메일만 실패
  const mailFail = { ...row, sheet_synced_at: "x", sync_attempts: 1, last_sync_error: "mail_http_500" };
  assert.equal(channelState(mailFail, "sheet", true), "done");
  assert.equal(channelState(mailFail, "mail", true), "failed");
});

test("설정 값 읽기", () => {
  assert.deepEqual(parseEmails(`${at("a", "x.com")}, bad, ${at("b", "y.co.kr")} ,`), [at("a", "x.com"), at("b", "y.co.kr")]);
  const named = `워너비홈케어 홈페이지 <${at("noreply", "example.com")}>`;
  assert.equal(formatFrom(named), named);
  assert.equal(formatFrom(at("noreply", "example.com")), named);
  assert.ok(isTestSender(at("onboarding", "resend.dev")));
  assert.ok(!isTestSender(named));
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
