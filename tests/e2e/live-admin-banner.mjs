/**
 * Phase 4h — 실제 주소 관리자 빨간 띠 확인(읽기만). 로그인해서 화면을 열기만 한다: 알림 구독 · 시험 알림 · 저장 없음.
 * 알림 띠는 '알림 받는 휴대폰 0대 · 메일 알림 설정 전'일 때만 보인다. 그래서 먼저 알림 설정 화면의 '알림 받는 기기 N대'를 읽고
 *  - 0대: 모든 화면 맨 위에 띠(알림 설정 화면만 단추 없음)
 *  - 1대 이상: 어느 화면에도 띠 없음(2026-12-08 새벽 실제 주소는 3대)
 * 기기 이름은 읽지도 적지도 않는다(개수만).
 * 실행: BASE_URL=https://wannabhomecare.com node --env-file=.env.local tests/e2e/live-admin-banner.mjs
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";

const BASE = (process.env.BASE_URL || "https://wannabhomecare.com").replace(/\/$/, "");
const PW = process.env.ADMIN_PASSWORD;
const PAGES = ["/admin", "/admin/requests", "/admin/live-board", "/admin/alerts", "/admin/replies", "/admin/hero", "/admin/instagram", "/admin/pixel"];
const rows = [];
let failed = false;
const browser = await chromium.launch();
try {
  for (const width of [390, 1440]) {
    const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, reducedMotion: "reduce" });
    await ctx.route("**/api/visit", (r) => r.fulfill({ status: 204, body: "" }));
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 120)));
    await page.goto(`${BASE}/admin/login`);
    await page.locator("#password").fill(PW);
    await page.getByRole("button").first().click();
    await page.waitForURL((u) => !u.pathname.startsWith("/admin/login"), { timeout: 20000 });
    // 알림 받는 기기 수(개수만)
    await page.goto(`${BASE}/admin/alerts`, { waitUntil: "load" });
    await page.getByText(/알림 받는 기기 \d+대/).first().waitFor({ timeout: 20000 });
    const devices = Number(((await page.locator("main").innerText()).replace(/\s+/g, " ").match(/알림 받는 기기 (\d+)대/) ?? [])[1]);
    assert.ok(Number.isFinite(devices), "기기 수를 읽지 못함");
    const expectBanner = devices === 0;
    rows.push(`| ${width} 알림 받는 기기 | 통과 | ${devices}대 → 알림 띠 ${expectBanner ? "있어야 함" : "없어야 함"} |`);
    for (const p of PAGES) {
      try {
        await page.goto(`${BASE}${p}`, { waitUntil: "load" });
        const banner = page.locator("[data-push-banner]");
        let note;
        if (expectBanner) {
          await banner.waitFor({ timeout: 10000 });
          const text = (await banner.innerText()).replace(/\s+/g, " ").trim();
          assert.ok(text.includes("지금은 견적이 들어와도 알림이 가지 않습니다. 휴대폰 알림을 켜 주세요."), text);
          const link = await banner.getByRole("link", { name: "알림 설정으로" }).count();
          assert.equal(link, p === "/admin/alerts" ? 0 : 1);
          const first = await page.evaluate(() => document.querySelector("main section")?.hasAttribute("data-push-banner"));
          assert.equal(first, true);
          note = `알림 띠 맨 위 · 단추 ${link}`;
        } else {
          await page.locator("main h1").first().waitFor({ timeout: 10000 });
          assert.equal(await banner.count(), 0, "기기가 있는데 알림 띠가 보임");
          note = "알림 띠 없음";
        }
        const ig = await page.locator("[data-instagram-banner]").count();
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        assert.ok(overflow <= 0, `가로 넘침 ${overflow}px`);
        rows.push(`| ${width} ${p} | 통과 | ${note} · 인스타 띠 ${ig} · 가로 넘침 0 |`);
      } catch (e) {
        failed = true;
        rows.push(`| ${width} ${p} | 실패 | ${String(e.message).replace(/\s+/g, " ").slice(0, 200)} |`);
      }
    }
    await page.goto(`${BASE}/admin/alerts`, { waitUntil: "load" });
    const guide = await page.locator("[data-alert-guide]").count();
    rows.push(`| ${width} 알림 설정 안내 카드 | ${guide ? "통과" : "실패"} | data-alert-guide ${guide} · 페이지 오류 ${errors.length} |`);
    if (!guide || errors.length) failed = true;
    await ctx.close();
  }
} finally {
  await browser.close();
}
console.log(`실제 주소 관리자 빨간 띠(읽기만, ${BASE})\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
process.exit(failed ? 1 : 0);
