/**
 * Phase 4h 6단계 — 관리자 화면 휴대폰(390) 점검. 격리 서버에서만(시험 견적 1건을 넣고 끝나면 지운다).
 * 화면마다: 가로 넘침 0 · 누르는 것의 높이 44px 안팎 · 화면 오류 0 (재는 방법은 lib/taps.mjs)
 * 실행: node --env-file=.env.local tests/e2e/run-isolated.mjs --only=admin-mobile-check
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { adminClient, assertWriteTarget, E2E_PHONE, newTestQuoteCount, testQuoteIds } from "./lib/isolation.mjs";
import { login, open } from "./lib/repeat.mjs";
import { ADMIN_PAGES, measureTaps, tapCell } from "./lib/taps.mjs";

const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
await assertWriteTarget(BASE);
const PW = process.env.ADMIN_PASSWORD;
if (!PW) {
  console.error("ADMIN_PASSWORD 가 없어 멈춤");
  process.exit(2);
}
const sb = adminClient();
const KEEP = await testQuoteIds(sb);
const startedAt = new Date().toISOString();
const NAME = `시험모바일${Date.now().toString().slice(-4)}`;
const PAGES = ADMIN_PAGES;

const rows = [];
let failed = false;
// TAP_DUMP=<파일>: 낮은 것의 태그 · 클래스를 파일로 적는다(고칠 곳을 찾을 때만)
const DUMP = process.env.TAP_DUMP;
const dump = {};

const browser = await chromium.launch();
let quoteId = null;
try {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    reducedMotion: "reduce",
    userAgent: "Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    extraHTTPHeaders: { "x-forwarded-for": "198.51.100.45" },
  });
  await ctx.route("**/api/visit", (r) => r.fulfill({ status: 204, body: "" }));
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 140)));
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 140)));

  // 상세 화면용 시험 견적 1건(손님 화면에서)
  await page.goto(`${BASE}/?mc=${Date.now()}#quote`, { waitUntil: "load" });
  const q = page.locator("#quote");
  const ask = (t) => q.locator("h3").filter({ hasText: t }).waitFor({ timeout: 15000 });
  await ask("어떤 서비스가 필요하세요?");
  await q.getByRole("radio", { name: "줄눈", exact: false }).first().click();
  await ask("작업할 주소");
  await q.getByRole("button", { name: "서울", exact: true }).click();
  await q.getByRole("button", { name: "중구", exact: true }).click();
  await page.getByPlaceholder("아파트 이름, 동 · 호수").fill("시험아파트 101동 101호");
  await q.getByRole("button", { name: "다음" }).click();
  await ask("원하시는 날짜");
  await page.getByPlaceholder("예: 12월 8일").fill("날짜 미정");
  await q.getByRole("button", { name: "다음" }).click();
  await ask("성함과 휴대폰 번호");
  await page.getByPlaceholder("성함").fill(NAME);
  await page.getByPlaceholder("010-0000-0000").fill(E2E_PHONE);
  await page.getByRole("checkbox", { name: /개인정보 수집/ }).check();
  await q.getByRole("button", { name: "다음" }).click();
  await ask("특이사항");
  await q.getByRole("button", { name: "견적 요청하기" }).click();
  await ask("접수되었습니다");
  for (let i = 0; i < 40 && !quoteId; i++) {
    const { data } = await sb.from("quote_requests").select("id").eq("phone", E2E_PHONE).eq("customer_name", NAME).gte("created_at", startedAt).maybeSingle();
    quoteId = data?.id ?? null;
    if (!quoteId) await page.waitForTimeout(250);
  }
  assert.ok(quoteId, "시험 견적이 저장되지 않음");

  await login(page, BASE, PW);
  for (const p of PAGES) {
    const url = p === "DETAIL" ? `/admin/requests/${quoteId}` : p;
    const label = p === "DETAIL" ? "/admin/requests/[시험 견적]" : p;
    try {
      errors.length = 0;
      await open(page, `${BASE}${url}`);
      await page.waitForTimeout(300);
      const m = await measureTaps(page, DUMP);
      if (DUMP) dump[label] = m.detail;
      const ok = m.over <= 0 && m.tiny.length === 0 && errors.length === 0;
      if (!ok) failed = true;
      rows.push(`| 390 ${label} | ${ok ? "통과" : "실패"} | ${tapCell(m)} · 화면 오류 ${errors.length}${errors.length ? ` — ${errors[0]}` : ""} |`);
    } catch (e) {
      failed = true;
      rows.push(`| 390 ${label} | 실패 | ${String(e?.message ?? e).split("\n")[0].slice(0, 200)} |`);
    }
  }
  // 메뉴를 연 상태
  try {
    await open(page, `${BASE}/admin`);
    const menu = page.getByRole("button", { name: /메뉴/ }).first();
    await menu.click();
    await page.waitForTimeout(400);
    const m = await measureTaps(page);
    const ok = m.over <= 0 && m.tiny.length === 0;
    if (!ok) failed = true;
    rows.push(`| 390 메뉴 열기 | ${ok ? "통과" : "실패"} | ${tapCell(m)} |`);
  } catch (e) {
    failed = true;
    rows.push(`| 390 메뉴 열기 | 실패 | ${String(e?.message ?? e).split("\n")[0].slice(0, 200)} |`);
  }
  await ctx.close();
} catch (e) {
  failed = true;
  rows.push(`| 준비 | 실패 | ${String(e?.message ?? e).split("\n")[0].slice(0, 300)} |`);
} finally {
  await browser.close();
  const q = ((await sb.from("quote_requests").select("id").eq("phone", E2E_PHONE).eq("customer_name", NAME)).data ?? []).filter((r) => !KEEP.has(r.id));
  if (q.length) await sb.from("quote_requests").delete().in("id", q.map((r) => r.id));
  const left = await newTestQuoteCount(sb, KEEP);
  if (left !== 0) failed = true;
  rows.push(`| 정리: 시험 견적 | ${left === 0 ? "통과" : "실패"} | 지운 견적 ${q.length} · 남은 시험 견적 ${left} |`);
  if (DUMP) (await import("node:fs")).writeFileSync(DUMP, JSON.stringify(dump, null, 1));
  console.log(`\n관리자 휴대폰(390) 점검(${BASE})\n| 화면 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
  process.exit(failed ? 1 : 0);
}
