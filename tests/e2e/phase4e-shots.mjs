/**
 * Phase 4e 캡처 — 읽기만 한다(화면을 열고 찍기만. 견적을 보내지 않는다).
 * - first-view-<폭>.webp: 메인 첫 화면(머리말 ~ 실시간 목록 · 전화 카드 끝까지)
 * - instagram-area-<폭>.webp: 후기 구역 끝 ~ 30초 무료 견적 머리(인스타그램 구역이 있으면 그 구역)
 * 방문 숫자는 올리지 않는다(자동화 브라우저는 visit-client 가 보내지 않고, 혹시 몰라 /api/visit 도 브라우저에서 막는다).
 *
 * 실행: BASE_URL=https://wannabhomecare.com OUT=docs/reports/phase-4e PREFIX=before- node tests/e2e/phase4e-shots.mjs
 */
import { chromium } from "playwright";
import sharp from "sharp";
import { mkdirSync } from "node:fs";
import path from "node:path";

const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
const OUT = process.env.OUT || "docs/reports/phase-4e";
const PREFIX = process.env.PREFIX || "";
const WIDTHS = (process.env.WIDTHS || "390,1440").split(",").map(Number);
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
try {
  for (const width of WIDTHS) {
    const ctx = await browser.newContext({ viewport: { width, height: width < 768 ? 844 : 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
    await ctx.route("**/api/visit", (r) => r.fulfill({ status: 204, body: "" }));
    const page = await ctx.newPage();
    await page.goto(`${BASE}/?shot=${Date.now()}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(500);

    // 첫 화면: 페이지 맨 위부터 첫 화면 구역 끝까지
    const hero = page.locator('section[aria-label="첫 화면"]');
    const hb = await hero.boundingBox();
    const top = 0;
    const bottom = hb ? hb.y + hb.height : 900;
    const first = await page.screenshot({ fullPage: true, clip: { x: 0, y: top, width, height: Math.ceil(bottom - top) } });
    await sharp(first).webp({ quality: 72 }).toFile(path.join(OUT, `${PREFIX}first-view-${width}.webp`));

    // 인스타그램 자리: 후기 끝 120px ~ 견적 구역 머리 160px(인스타그램 구역이 있으면 그 사이에 보인다)
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 600) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 60));
      }
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(400);
    const ig = await page.locator("#instagram").boundingBox().catch(() => null);
    const quote = await page.locator("#quote").first().boundingBox().catch(() => null);
    let y0;
    let y1;
    if (ig) {
      y0 = ig.y - 40;
      y1 = ig.y + ig.height + 40;
    } else if (quote) {
      y0 = quote.y - 360;
      y1 = quote.y + 160;
    } else {
      y0 = 0;
      y1 = 600;
    }
    y0 = Math.max(0, Math.floor(y0));
    const area = await page.screenshot({ fullPage: true, clip: { x: 0, y: y0, width, height: Math.ceil(y1 - y0) } });
    await sharp(area).webp({ quality: 72 }).toFile(path.join(OUT, `${PREFIX}instagram-area-${width}.webp`));
    console.log(`${width}: 첫 화면 높이 ${Math.round(bottom)}px · 인스타그램 구역 ${ig ? `있음(${Math.round(ig.height)}px)` : "없음"}`);
    await ctx.close();
  }
} finally {
  await browser.close();
}
