/**
 * 관리자 화면을 가만히 있는 상태로 찍는다(Phase 4c 보완 1 — 고치기 전 · 후 비교용). 아무것도 저장하지 않는다.
 *
 * 찍기: 격리 서버에서 run-isolated.mjs --only=admin-idle-shots 로, E2E_SHOTS=<폴더>
 * 비교: node tests/e2e/admin-idle-shots.mjs --compare=<고치기 전 폴더>,<고친 뒤 폴더>
 *   같은 이름의 PNG 끼리 크기와 픽셀을 비교해 다른 픽셀 수를 적는다(0 이어야 한다).
 * 시간에 따라 바뀌는 곳(대시보드의 '접수 후 N분' 등)이 있는 화면은 그 부품만 찍는다.
 */
import { readdirSync, existsSync, mkdirSync } from "node:fs";
import sharp from "sharp";

const cmp = process.argv.find((a) => a.startsWith("--compare="))?.slice(10);
if (cmp) {
  const [a, b] = cmp.split(",");
  const names = readdirSync(a).filter((n) => n.endsWith(".png")).sort();
  let bad = 0;
  console.log(`| 화면 | 크기 | 다른 픽셀 |\n| --- | --- | --- |`);
  for (const n of names) {
    if (!existsSync(`${b}/${n}`)) {
      bad++;
      console.log(`| ${n} | - | 고친 뒤 캡처 없음 |`);
      continue;
    }
    const [x, y] = await Promise.all([sharp(`${a}/${n}`).raw().toBuffer({ resolveWithObject: true }), sharp(`${b}/${n}`).raw().toBuffer({ resolveWithObject: true })]);
    if (x.info.width !== y.info.width || x.info.height !== y.info.height) {
      bad++;
      console.log(`| ${n} | ${x.info.width}×${x.info.height} → ${y.info.width}×${y.info.height} | 크기 다름 |`);
      continue;
    }
    let diff = 0;
    const ch = x.info.channels;
    for (let i = 0; i < x.data.length; i += ch) {
      for (let c = 0; c < ch; c++) {
        if (x.data[i + c] !== y.data[i + c]) {
          diff++;
          break;
        }
      }
    }
    if (diff) bad++;
    console.log(`| ${n} | ${x.info.width}×${x.info.height} | ${diff} |`);
  }
  console.log(`\n다른 화면 ${bad}개 / ${names.length}개`);
  process.exit(bad ? 1 : 0);
}

const { chromium } = await import("playwright");
const { assertWriteTarget } = await import("./lib/isolation.mjs");
const { login } = await import("./lib/repeat.mjs");
const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
await assertWriteTarget(BASE);
const SHOTS = process.env.E2E_SHOTS;
if (!SHOTS) {
  console.error("E2E_SHOTS=<폴더> 가 필요합니다");
  process.exit(2);
}
mkdirSync(SHOTS, { recursive: true });

/** [이름, 주소, 찍을 부분(없으면 화면 전체)] */
const TARGETS = [
  ["hero", "/admin/hero", null],
  ["content", "/admin/content", null],
  ["categories-clean", "/admin/categories?c=clean", null],
  ["category-media-clean", "/admin/category-media?c=clean", null],
  ["before-after", "/admin/before-after", null],
  ["before-after-new", "/admin/before-after/new", null],
  ["reviews", "/admin/reviews", null],
  ["live-board", "/admin/live-board", null],
  ["dashboard-sync-card", "/admin", "[data-sync-card]"],
  ["cases", "/admin/cases", null],
  ["cases-new", "/admin/cases/new", "[data-case-editor]"],
];

const browser = await chromium.launch();
let failed = false;
try {
  for (const width of [390, 1280]) {
    const mobile = width < 600;
    const ctx = await browser.newContext({
      viewport: { width, height: mobile ? 844 : 900 },
      ...(mobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
      reducedMotion: "reduce",
    });
    const page = await ctx.newPage();
    await login(page, BASE, process.env.ADMIN_PASSWORD);
    for (const [name, path, sel] of TARGETS) {
      await page.goto(`${BASE}${path}`, { waitUntil: "load" });
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 600) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 50));
        }
        window.scrollTo(0, 0);
      });
      // 늦게 불러오는 사진(loading=lazy)이 덜 뜬 채 찍히면 같은 화면도 달라 보인다: 모두 바로 불러오게 하고 다 뜰 때까지 기다린다
      await page.evaluate(() => document.querySelectorAll('img[loading="lazy"]').forEach((i) => (i.loading = "eager")));
      await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 30000 });
      await page.addStyleTag({ content: "*,*::before,*::after{caret-color:transparent!important;transition:none!important;animation:none!important}" });
      await page.waitForTimeout(400);
      const file = `${SHOTS}/${name}-${width}.png`;
      if (sel) await page.locator(sel).first().screenshot({ path: file });
      else await page.screenshot({ path: file, fullPage: true });
    }
    await ctx.close();
  }
  console.log(`캡처 ${TARGETS.length * 2}장 → ${SHOTS}`);
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await browser.close();
  process.exit(failed ? 1 : 0);
}
