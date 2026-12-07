/**
 * Phase 4h 캡처 — 관리자 화면을 열고 찍기만 한다(저장 · 접수 · 알림 구독을 하지 않는다).
 * - 실제 주소에서도 쓸 수 있다: 로그인(ADMIN_PASSWORD)만 하고 화면을 읽는다. 방문 숫자(/api/visit)는 브라우저에서 막는다.
 * - 개인정보: 찍기 전에 견적 줄(성함 · 연락처가 있는 곳)의 글자를 모두 '○'로 바꾼다. 원래 글자는 파일에 남지 않는다.
 *
 * 실행: BASE_URL=https://wannabhomecare.com OUT=docs/reports/phase-4h PREFIX=start- node --env-file=.env.local tests/e2e/phase4h-shots.mjs
 *       PAGES="/admin,/admin/alerts" WIDTHS=390 로 고를 수 있다
 */
import { chromium } from "playwright";
import sharp from "sharp";
import { mkdirSync } from "node:fs";
import path from "node:path";

const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
const OUT = process.env.OUT || "docs/reports/phase-4h";
const PREFIX = process.env.PREFIX || "";
const WIDTHS = (process.env.WIDTHS || "390,1440").split(",").map(Number);
const PAGES = (process.env.PAGES || "/admin,/admin/alerts,/admin/live-board,/admin/pixel").split(",");
const PW = process.env.ADMIN_PASSWORD;
if (!PW) throw new Error("ADMIN_PASSWORD 가 없습니다(.env.local)");
mkdirSync(OUT, { recursive: true });

/** 성함 · 연락처가 나올 수 있는 곳 — 글자를 모두 ○ 로 바꾼다 */
const PII = ["[data-request-row]", '[data-dash="recent"] li', "[data-pii]", 'a[href^="tel:"]', 'a[href^="sms:"]'];

const name = (p) => (p === "/admin" ? "admin-dashboard" : p.replace(/^\//, "").replace(/\//g, "-"));

const browser = await chromium.launch();
try {
  for (const width of WIDTHS) {
    const ctx = await browser.newContext({ viewport: { width, height: width < 768 ? 844 : 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
    await ctx.route("**/api/visit", (r) => r.fulfill({ status: 204, body: "" }));
    const page = await ctx.newPage();
    await page.goto(`${BASE}/admin/login`);
    await page.locator("#password").fill(PW);
    await page.locator('button[type="submit"]').click();
    await page.waitForURL((u) => !u.pathname.startsWith("/admin/login"), { timeout: 20000 });
    for (const p of PAGES) {
      await page.goto(`${BASE}${p}`, { waitUntil: "networkidle" });
      await page.waitForTimeout(400);
      const masked = await page.evaluate((sels) => {
        let n = 0;
        for (const el of document.querySelectorAll(sels.join(","))) {
          const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          for (let t = walk.nextNode(); t; t = walk.nextNode()) {
            if (t.nodeValue && t.nodeValue.trim()) {
              t.nodeValue = t.nodeValue.replace(/\S/g, "○");
              n += 1;
            }
          }
        }
        return n;
      }, PII);
      const png = await page.screenshot({ fullPage: true });
      const file = path.join(OUT, `${PREFIX}${name(p)}-${width}.webp`);
      await sharp(png).webp({ quality: 70 }).toFile(file);
      console.log(`${file} · 가린 글자 묶음 ${masked}`);
    }
    await ctx.close();
  }
} finally {
  await browser.close();
}
