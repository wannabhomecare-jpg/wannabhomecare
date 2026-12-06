/**
 * 공개 화면 한 바퀴 — 실제 주소에서 읽기만 한다(Phase 4d 마무리).
 * 메인 · 카테고리 6개 × 390 · 1440:
 *   응답 200 · 깨진 사진 0(끝까지 내려 늦게 불러오는 사진까지) · 사진 응답 오류 0 · 콘솔 오류 0 · 가로 스크롤 0 · axe 심각 · 중대 0
 * /api/visit 은 브라우저 안에서 가로채 서버에 닿지 않는다(방문 숫자 그대로). 아무것도 제출하지 않는다.
 * 실행: BASE_URL=https://wannabhomecare.com node tests/e2e/live-pages.mjs
 */
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";

const BASE = (process.env.BASE_URL || "https://wannabhomecare.com").replace(/\/$/, "");
const PAGES = ["/", "/clean", "/aircon", "/kirby", "/grout", "/coating", "/newhome"];
const rows = [];
let failed = false;

const browser = await chromium.launch();
try {
  for (const width of [390, 1440]) {
    const mobile = width < 768;
    const ctx = await browser.newContext({
      viewport: { width, height: mobile ? 844 : 900 },
      deviceScaleFactor: mobile ? 2 : 1,
      isMobile: mobile,
      hasTouch: mobile,
      reducedMotion: "reduce",
    });
    await ctx.route(/\/api\/visit(\?|$)/, (route) => route.fulfill({ status: 204, body: "" }));
    await ctx.addInitScript(() => {
      navigator.sendBeacon = () => false;
    });
    for (const p of PAGES) {
      const page = await ctx.newPage();
      const errors = [];
      const bad = [];
      page.on("pageerror", (e) => errors.push(String(e).slice(0, 140)));
      page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 140)));
      page.on("response", (r) => r.request().resourceType() === "image" && r.status() >= 400 && bad.push(r.status()));
      try {
        const res = await page.goto(`${BASE}${p}?lp=${Date.now()}`, { waitUntil: "load" });
        const status = res?.status() ?? 0;
        await page.evaluate(async () => {
          for (let y = 0; y < document.body.scrollHeight; y += 600) {
            window.scrollTo(0, y);
            await new Promise((r) => setTimeout(r, 120));
          }
          window.scrollTo(0, 0);
        });
        await page.waitForTimeout(1500);
        const img = await page.evaluate(() => ({
          total: document.images.length,
          broken: [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.getAttribute("src")).map((i) => i.alt || i.src).slice(0, 2),
          hscroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        }));
        const axe = (await new AxeBuilder({ page }).analyze()).violations.filter((v) => v.impact === "serious" || v.impact === "critical");
        const ok = status === 200 && img.broken.length === 0 && bad.length === 0 && errors.length === 0 && img.hscroll <= 0 && axe.length === 0;
        if (!ok) failed = true;
        const extra = [
          img.broken.length ? `깨진 사진: ${img.broken.join(" / ")}` : "",
          errors.length ? `콘솔: ${errors[0]}` : "",
          axe.length ? `axe: ${axe.map((v) => `${v.id}(${v.nodes.length})`).join(", ")}` : "",
        ].filter(Boolean);
        rows.push(
          `| ${width} ${p} | ${ok ? "통과" : "실패"} | ${status} · 사진 ${img.total} · 깨진 사진 ${img.broken.length} · 사진 응답 오류 ${bad.length} · 콘솔 오류 ${errors.length} · 가로 스크롤 ${Math.max(0, img.hscroll)} · axe 심각·중대 ${axe.length}${extra.length ? ` — ${extra.join(" · ")}` : ""} |`,
        );
      } catch (e) {
        failed = true;
        rows.push(`| ${width} ${p} | 실패 | ${String(e?.message ?? e).split("\n")[0].slice(0, 200)} |`);
      } finally {
        await page.close();
      }
    }
    await ctx.close();
  }
} finally {
  await browser.close();
}
console.log(`\n공개 화면 한 바퀴(${BASE}, 읽기만)\n| 화면 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
process.exit(failed ? 1 : 0);
