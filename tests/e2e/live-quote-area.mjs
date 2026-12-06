/**
 * 실제 주소에서 견적의 평수 길 확인 — 읽기만 한다(Phase 4d).
 * 서비스를 고른 뒤 다음 화면만 본다. 제출하지 않고, /api/visit 요청은 브라우저 안에서 가로채 서버에 닿지 않는다.
 * - 에어컨청소 · 줄눈 · 탄성코트: 다음 화면이 '작업할 주소', 진행 표시 5단계
 * - 새집증후군: 다음 화면이 '공급 평수', 6단계 / 청소: '청소의 형태'
 * - 콘솔 오류 0
 * 실행: BASE_URL=https://wannabhomecare.com node tests/e2e/live-quote-area.mjs
 */
import { chromium } from "playwright";

const BASE = (process.env.BASE_URL || "https://wannabhomecare.com").replace(/\/$/, "");
const rows = [];
let failed = false;
const errors = [];

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
await ctx.route(/\/api\/visit(\?|$)/, (route) => route.fulfill({ status: 204, body: "" }));
await ctx.addInitScript(() => {
  navigator.sendBeacon = () => false;
});
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 160)));

const q = page.locator("#quote");
const CASES = [
  ["에어컨청소", "작업할 주소", 5],
  ["줄눈", "작업할 주소", 5],
  ["탄성코트", "작업할 주소", 5],
  ["새집증후군", "공급 평수", 6],
  ["청소", "청소의 형태", 7],
];

try {
  for (const [svc, nextTitle, steps] of CASES) {
    try {
      await page.goto(`${BASE}/?live-area=${Date.now()}#quote`, { waitUntil: "load" });
      await page.evaluate(() => sessionStorage.clear());
      await page.reload({ waitUntil: "load" });
      await q.locator("h3").filter({ hasText: "어떤 서비스가 필요하세요?" }).waitFor({ timeout: 15000 });
      await q.getByRole("radio", { name: svc, exact: false }).first().click();
      await q.locator("h3").filter({ hasText: nextTitle }).waitFor({ timeout: 10000 });
      const max = Number(await q.getByRole("progressbar", { name: "진행" }).getAttribute("aria-valuemax"));
      const sawArea = (await q.locator("h3").filter({ hasText: "공급 평수" }).count()) > 0;
      const ok = max === steps && (nextTitle === "공급 평수" ? sawArea : !sawArea);
      rows.push(`| ${svc} → 다음 화면 | ${ok ? "통과" : "실패"} | '${nextTitle}' · ${max}단계 |`);
      if (!ok) failed = true;
    } catch (e) {
      failed = true;
      rows.push(`| ${svc} → 다음 화면 | 실패 | ${String(e?.message ?? e).split("\n")[0].slice(0, 200)} |`);
    }
  }
  rows.push(`| 콘솔 오류 | ${errors.length ? "실패" : "통과"} | ${errors.length ? errors.slice(0, 2).join(" / ") : "0"} |`);
  if (errors.length) failed = true;
} finally {
  await browser.close();
}
console.log(`\n견적 평수 길(${BASE}, 읽기만 · 제출 안 함)\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
process.exit(failed ? 1 : 0);
