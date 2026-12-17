/**
 * Phase 4h 2-2 — 시험 번호(010-0000-0000) 접수: 공개 목록 0 · 통계 0 · 알림 · 메일 · 시트 0 · 메타 Lead 1.
 * 비교로 '실제 같은 시험 번호'(010-0000-0001, 격리 서버에서만 실제처럼 다룬다)는 알림 1 · 통계 1 · 격리 목록 맨 위(NEW · LIVE, 15초 안).
 *
 * 값을 쓰는 시험이다 — 격리 서버(SITE_CONTENT_NS=e2e · E2E_PRODUCTION=1 · E2E_PIXEL=1)에서만 돈다.
 * 메타에는 아무것도 보내지 않는다(시험 ID · 가짜 라이브러리, 메타 주소는 막고 센다). 끝나면 이 시험이 넣은 접수 두 줄만 지운다.
 * 실행: node --env-file=.env.local tests/e2e/run-isolated.mjs --only=test-number
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { adminClient, assertWriteTarget, E2E_PHONE, newTestQuoteCount, TEST_PHONE, TEST_STATS_DAY, testQuoteIds } from "./lib/isolation.mjs";

const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
await assertWriteTarget(BASE);
const PW = process.env.ADMIN_PASSWORD;
const sb = adminClient();
// 시험 전부터 있던 시험 번호 줄(사람이 넣은 시험 접수)은 세지도 지우지도 않는다
const KEEP = await testQuoteIds(sb);
const stamp = Date.now().toString().slice(-5);
const TEST_NAME = `시험번호${stamp}`;
const REAL_NAME = `시험실제${stamp}`;
const META = /(^|\.)(facebook\.com|facebook\.net|fbcdn\.net|instagram\.com)$/i;
// 봇으로 세지 않는 보통 크롬(헤드리스 표시가 있으면 '들어온 곳' 숫자를 세지 않는다)
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
// 접수 횟수 제한(같은 IP 10분 8번)을 다른 시험과 나눠 쓰지 않게 이 시험만의 주소(문서용 IP 대역)로 보낸다
const XFF = { "x-forwarded-for": "198.51.100.42" };
const FAKE_LIB = `(function(){var f=window.fbq;var log=window.__pixelLog=[];var cp=function(a){return JSON.parse(JSON.stringify(Array.prototype.slice.call(a)))};
f.callMethod=function(){log.push(cp(arguments))};var q=f.queue||[];for(var i=0;i<q.length;i++)log.push(cp(q[i]));f.queue=[];window.__pixelLoadedAt=Date.now();})();`;

const rows = [];
let failed = false;
async function check(name, fn) {
  try {
    rows.push(`| ${name} | 통과 | ${(await fn()) ?? ""} |`);
  } catch (e) {
    failed = true;
    rows.push(`| ${name} | 실패 | ${String(e?.message ?? e).replace(/\s+/g, " ").slice(0, 300)} |`);
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 20000, step = 250) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    last = await fn().catch((e) => `오류 ${e.message}`);
    if (last === true) return;
    await sleep(step);
  }
  throw new Error(`시간 안에 되지 않음: ${last}`);
}

/** 격리 서버가 '보냈을' 새 견적 알림 수(실제로는 보내지 않음) */
const alertCount = async () => (await (await fetch(`${BASE}/api/e2e?t=${Date.now()}`, { cache: "no-store" })).json()).alerts;
/** 시험 날짜의 '견적 접수' 숫자 합(어디서 오셨나) */
const submitStats = async () => {
  const { data, error } = await sb.from("source_stats").select("count").eq("day", TEST_STATS_DAY).eq("kind", "submit");
  if (error) throw new Error(`source_stats: ${error.message}`);
  return (data ?? []).reduce((n, r) => n + r.count, 0);
};
const rowOf = async (name, phone) =>
  (await sb.from("quote_requests").select("id, visible_on_board, sync_attempts, notified_at, sheet_synced_at, push_sent_at").eq("phone", phone).eq("customer_name", name).maybeSingle()).data;

const browser = await chromium.launch();
const metaRequests = [];
const errors = [];

async function visitor() {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, userAgent: UA, reducedMotion: "reduce", extraHTTPHeaders: XFF });
  await ctx.addInitScript(() => {
    window.__E2E_PIXEL__ = true;
  });
  await ctx.route("**/api/visit", (r) => r.fulfill({ status: 204, body: "" }));
  await ctx.route(
    (u) => META.test(u.hostname),
    (r) => {
      metaRequests.push(new URL(r.request().url()).hostname);
      return r.abort();
    },
  );
  await ctx.route("**/e2e-fake/pixel-lib.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: FAKE_LIB }));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
  return { ctx, page };
}

async function submit(page, name, phone) {
  await page.goto(`${BASE}/?tn=${stamp}#quote`, { waitUntil: "load" });
  const q = page.locator("#quote");
  const ask = (t) => q.locator("h3").filter({ hasText: t }).waitFor({ timeout: 15000 });
  await ask("어떤 서비스가 필요하세요?");
  await q.getByRole("radio", { name: "에어컨청소", exact: false }).first().click();
  await ask("에어컨 종류와 대수");
  await q.getByRole("checkbox", { name: "벽걸이에어컨", exact: true }).click();
  await q.getByRole("button", { name: "다음" }).click();
  await ask("작업할 주소");
  await q.getByRole("button", { name: "서울", exact: true }).click();
  await q.getByRole("button", { name: "중구", exact: true }).click();
  await page.getByPlaceholder("아파트 이름, 동 · 호수").fill("시험아파트 101동 101호");
  await q.getByRole("button", { name: "다음" }).click();
  await ask("원하시는 날짜");
  await page.getByPlaceholder("예: 12월 8일").fill("날짜 미정");
  await q.getByRole("button", { name: "다음" }).click();
  await ask("성함과 휴대폰 번호");
  await page.getByPlaceholder("성함").fill(name);
  await page.getByPlaceholder("010-0000-0000").fill(phone);
  await page.getByRole("checkbox", { name: /개인정보 수집/ }).check();
  await q.getByRole("button", { name: "다음" }).click();
  await ask("특이사항");
  await q.getByRole("button", { name: "견적 요청하기" }).click();
  await ask("접수되었습니다");
}

const leadsOf = async (page) => {
  await until(async () => page.evaluate(() => typeof window.__pixelLoadedAt === "number"), 20000);
  await sleep(800);
  return (await page.evaluate(() => window.__pixelLog ?? [])).filter((a) => a[0] === "track" && a[1] === "Lead");
};

let testRow = null;
let realRow = null;
try {
  await check("1. 시험 번호(010-0000-0000)로 접수 → 메타 Lead 1 · 공개 목록 0 · 알림 0 · 메일 · 시트 0 · 들어온 곳 숫자 0", async () => {
    const alerts0 = await alertCount();
    const stats0 = await submitStats();
    const { ctx, page } = await visitor();
    await submit(page, TEST_NAME, TEST_PHONE);
    const leads = await leadsOf(page);
    assert.deepEqual(leads, [["track", "Lead", { content_name: "에어컨청소" }]], `Lead: ${JSON.stringify(leads)}`);
    await until(async () => !!(await rowOf(TEST_NAME, TEST_PHONE)));
    testRow = await rowOf(TEST_NAME, TEST_PHONE);
    await sleep(3000); // 접수 응답 뒤(after) 일이 끝날 때까지
    testRow = await rowOf(TEST_NAME, TEST_PHONE);
    assert.equal(testRow.visible_on_board, false, "공개 목록에 보이게 저장됨");
    const { data: onView } = await sb.from("quote_request_board").select("id").eq("id", testRow.id);
    assert.equal(onView.length, 0, "공개 목록 뷰에 있음");
    const board = await (await fetch(`${BASE}/api/board?t=${Date.now()}`, { cache: "no-store" })).json();
    assert.ok(!board.rows.some((b) => b.id === testRow.id), "격리 목록(/api/board)에 있음");
    // Phase 7c: 시험 번호 접수는 숫자에도 없다(격리 서버의 숫자는 격리 시험 번호 접수만 센다)
    const { count: e2eCount } = await sb.from("quote_requests").select("id", { count: "exact", head: true }).eq("phone", E2E_PHONE).eq("not_real", false);
    assert.equal(board.total, e2eCount, `숫자 ${board.total} · 격리 시험 접수 ${e2eCount}`);
    assert.equal(await alertCount(), alerts0, "알림이 기록됨");
    assert.equal(await submitStats(), stats0, "'어디서 오셨나' 견적 접수 숫자가 오름");
    assert.ok(testRow.sync_attempts === 0 && !testRow.notified_at && !testRow.sheet_synced_at && !testRow.push_sent_at, "메일 · 시트 · 알림 기록이 있음");
    await ctx.close();
    return `Lead 1(content_name 에어컨청소) · 공개 뷰 0 · 격리 목록 0 · 알림 ${alerts0} → ${alerts0} · 견적 접수 숫자 ${stats0} → ${stats0} · 메일 · 시트 · 알림 기록 0`;
  });

  await check("2. 관리자: 목록 기본은 숨김 · '시험 접수 보기'에서 '시험' 표시 · 상세 안내 · 노출 단추 잠김 · 대시보드 숫자에서 빠짐", async () => {
    assert.ok(testRow, "1번이 실패해 시험 줄이 없음");
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
    await page.goto(`${BASE}/admin/login`);
    await page.locator("#password").fill(PW);
    await page.getByRole("button").first().click();
    await page.waitForURL((u) => !u.pathname.startsWith("/admin/login"), { timeout: 20000 });
    await page.goto(`${BASE}/admin/requests`, { waitUntil: "load" });
    assert.equal(await page.locator(`[data-request-row="${testRow.id}"]`).count(), 0, "기본 목록에 시험 접수가 보임");
    const filter = page.locator("[data-test-filter]");
    assert.match((await filter.innerText()).trim(), /^시험 접수 보기 \d+건$/);
    await filter.click();
    await page.waitForURL((u) => u.searchParams.get("test") === "1");
    await page.locator(`[data-request-row="${testRow.id}"]`).first().waitFor();
    assert.ok((await page.locator(`tr[data-request-row="${testRow.id}"] [data-test-badge]`).count()) === 1, "'시험' 표시 없음");
    assert.ok((await page.locator(`tr[data-request-row="${testRow.id}"] [data-board-locked]`).count()) === 1, "노출 단추가 잠기지 않음");
    await page.locator("[data-test-only-note]").waitFor();
    await page.goto(`${BASE}/admin/requests/${testRow.id}`, { waitUntil: "load" });
    await page.locator("[data-test-note]").getByText("시험 번호(010-0000-0000)로 들어온 접수입니다.", { exact: false }).waitFor();
    // 대시보드 '오늘 들어온 견적' = 오늘 들어온 시험 번호 아닌 접수 수(DB)
    const kst = 9 * 3600e3;
    const local = Date.now() + kst;
    const todayStart = new Date(local - (local % 86400000) - kst).toISOString();
    const dbToday = async () =>
      (await sb.from("quote_requests").select("id", { count: "exact", head: true }).neq("phone", TEST_PHONE).gte("created_at", todayStart)).count;
    const before = await dbToday();
    await page.goto(`${BASE}/admin`, { waitUntil: "load" });
    const shown = Number((await page.locator('[data-dash="summary"] a').first().locator("p").nth(1).innerText()).trim());
    const after = await dbToday();
    assert.ok(shown === before || shown === after, `대시보드 ${shown} · DB(시험 번호 뺌) ${before}/${after}`);
    const withTest = (await sb.from("quote_requests").select("id", { count: "exact", head: true }).gte("created_at", todayStart)).count;
    assert.ok(withTest > shown, "시험 번호까지 센 수와 같음(빠지지 않음)");
    await ctx.close();
    return `기본 목록 0 · 시험 접수 보기에 '시험' · 상세 안내 · 노출 잠김 · 대시보드 오늘 ${shown}(시험 번호까지 세면 ${withTest})`;
  });

  await check("3. 실제 같은 시험 번호(010-0000-0001)로 접수 → 알림 1 · 들어온 곳 숫자 1 · 격리 목록 맨 위에 NEW(60초 안)", async () => {
    const alerts0 = await alertCount();
    const stats0 = await submitStats();
    const watcher = await visitor();
    await watcher.page.goto(`${BASE}/?watch=${stamp}`, { waitUntil: "load" });
    await watcher.page.locator('aside[aria-label="견적 접수 현황"]').waitFor();
    const { ctx, page } = await visitor();
    await submit(page, REAL_NAME, E2E_PHONE);
    const leads = await leadsOf(page);
    assert.equal(leads.length, 1, "Lead 1");
    await until(async () => !!(await rowOf(REAL_NAME, E2E_PHONE)));
    realRow = await rowOf(REAL_NAME, E2E_PHONE);
    const t0 = Date.now();
    await until(async () => (await alertCount()) === alerts0 + 1, 10000);
    await until(async () => (await submitStats()) === stats0 + 1, 10000);
    assert.equal(realRow.visible_on_board, false, "격리 서버의 접수는 실제 공개 목록에 보이지 않게 저장");
    // 이미 열려 있던 메인: 60초마다 다시 읽어 맨 위에 NEW
    const row = watcher.page.locator(`[data-row-id="${realRow.id}"]`).first();
    await row.waitFor({ timeout: 75000 });
    const seenIn = Math.round((Date.now() - t0) / 100) / 10;
    // NEW 는 휴대폰 · PC 자리에 하나씩 있고 화면 폭에 맞는 하나만 보인다
    assert.ok((await row.locator("[data-board-new]:visible").count()) === 1, "보이는 NEW 가 하나가 아님");
    await watcher.page.locator('[data-board-head="recent"]').first().waitFor({ timeout: 5000 });
    const firstId = await watcher.page.locator("[data-board-list] [data-row-id]").first().getAttribute("data-row-id");
    assert.equal(firstId, realRow.id, "맨 위가 아님");
    await ctx.close();
    await watcher.ctx.close();
    return `알림 ${alerts0} → ${alerts0 + 1} · 견적 접수 숫자 ${stats0} → ${stats0 + 1} · 열려 있던 메인에 ${seenIn}초 만에 맨 위 · NEW`;
  });

  await check("4. 메타 주소 요청 0 · 화면 오류 0", async () => {
    assert.deepEqual(metaRequests, []);
    assert.deepEqual(errors, []);
    return "0 · 0";
  });
} finally {
  await browser.close();
  const mine = [testRow?.id, realRow?.id].filter(Boolean);
  const leftovers = ((await sb.from("quote_requests").select("id").in("phone", [TEST_PHONE, E2E_PHONE]).in("customer_name", [TEST_NAME, REAL_NAME])).data ?? [])
    .map((r) => r.id)
    .filter((id) => !KEEP.has(id));
  const ids = [...new Set([...mine, ...leftovers])];
  if (ids.length) await sb.from("quote_requests").delete().in("id", ids);
  const left = await newTestQuoteCount(sb, KEEP);
  rows.push(`| 정리: 이 시험의 접수 | ${left === 0 ? "통과" : "실패"} | 지운 줄 ${ids.length} · 남은 시험 줄 ${left} · 시험 전부터 있던 줄 ${KEEP.size}(그대로) |`);
  if (left !== 0) failed = true;
  console.log(`\n시험 번호(${BASE})\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
  process.exit(failed ? 1 : 0);
}
