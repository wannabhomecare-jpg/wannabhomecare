/**
 * Phase 4h 6단계 — 실제 주소 관리자 휴대폰(390) 누르는 곳 크기 확인. 읽기만 한다.
 * 로그인해서 화면을 열고 재기만 한다: 저장 · 단추 누르기 · 견적 상세 열기 없음(상세는 격리 서버의 admin-mobile-check 에서 본다).
 * 재는 방법은 lib/taps.mjs(격리 서버 점검과 같다).
 * 실행: BASE_URL=https://wannabhomecare.com node --env-file=.env.local tests/e2e/live-admin-taps.mjs
 */
import { chromium } from "playwright";
import { login, open } from "./lib/repeat.mjs";
import { ADMIN_PAGES, measureTaps, tapCell } from "./lib/taps.mjs";

const BASE = (process.env.BASE_URL || "https://wannabhomecare.com").replace(/\/$/, "");
const PW = process.env.ADMIN_PASSWORD;
if (!PW) {
  console.error("ADMIN_PASSWORD 가 없어 멈춤(값은 출력하지 않음)");
  process.exit(2);
}
const rows = [];
let failed = false;
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, reducedMotion: "reduce" });
  await ctx.route("**/api/visit", (r) => r.fulfill({ status: 204, body: "" }));
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 140)));
  await login(page, BASE, PW);
  for (const p of ADMIN_PAGES.filter((x) => x !== "DETAIL")) {
    try {
      errors.length = 0;
      await open(page, `${BASE}${p}`);
      await page.waitForTimeout(300);
      const m = await measureTaps(page);
      const ok = m.over <= 0 && m.tiny.length === 0 && errors.length === 0;
      if (!ok) failed = true;
      rows.push(`| 390 ${p} | ${ok ? "통과" : "실패"} | ${tapCell(m)} · 화면 오류 ${errors.length} |`);
    } catch (e) {
      failed = true;
      rows.push(`| 390 ${p} | 실패 | ${String(e?.message ?? e).split("\n")[0].slice(0, 200)} |`);
    }
  }
  try {
    await open(page, `${BASE}/admin`);
    await page.getByRole("button", { name: /메뉴/ }).first().click();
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
} finally {
  await browser.close();
}
console.log(`\n관리자 휴대폰(390) 누르는 곳(실제 주소 읽기만 · ${BASE})\n| 화면 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
process.exit(failed ? 1 : 0);
