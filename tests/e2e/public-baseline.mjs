/**
 * 공개 화면이 그대로인지 비교할 기준(Phase 4c) — 읽기 전용.
 *
 * 메인 구역 순서 · 머리말 메뉴 · 아래 고정 바 · 30초 무료 견적(첫 화면) · 개인정보처리방침의 글자와 캡처를 남긴다.
 * 실시간 접수 목록 · 첫 화면 슬라이드처럼 시간에 따라 바뀌는 곳은 글자 비교에서 뺀다.
 *   기준 만들기: BASE_URL=https://wannabhomecare.com OUT=docs/reports/phase-4c/baseline-before node tests/e2e/public-baseline.mjs
 *   비교:       BASE_URL=... OUT=.../baseline-after COMPARE=.../baseline-before node tests/e2e/public-baseline.mjs
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import sharp from "sharp";

const BASE = (process.env.BASE_URL || "https://wannabhomecare.com").replace(/\/$/, "");
const OUT = process.env.OUT || "docs/reports/phase-4c/baseline";
const COMPARE = process.env.COMPARE;
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const result = {};
for (const width of [390, 1440]) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/?t=${Date.now()}`, { waitUntil: "load" });
  await page.waitForTimeout(1500);
  await page.evaluate(() => document.fonts.ready);
  const main = await page.evaluate(() => {
    const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
    const header = document.querySelector("header");
    const nav = header ? [...header.querySelectorAll("a, button")].map((a) => clean(a.textContent) || a.getAttribute("aria-label")).filter(Boolean) : [];
    const sections = [...document.querySelectorAll("main > section, main > div > section")].map(
      (s) => s.id || s.getAttribute("aria-label") || clean(s.querySelector("h2, h1")?.textContent).slice(0, 30),
    );
    const quote = document.querySelector("#quote");
    const quoteText = quote ? clean(quote.innerText) : null;
    const bar = [...document.querySelectorAll("nav, div")].find((el) => getComputedStyle(el).position === "fixed" && el.getBoundingClientRect().bottom >= window.innerHeight - 2 && el.getBoundingClientRect().height < 140);
    const footer = document.querySelector("footer");
    const manifest = document.querySelectorAll('link[rel="manifest"]').length;
    return {
      nav,
      sections,
      quoteText,
      bottomBar: bar ? clean(bar.innerText) : null,
      footer: footer ? clean(footer.innerText) : null,
      manifest,
    };
  });
  const header = page.locator("header").first();
  await header.screenshot({ path: path.join(OUT, `header-${width}.png`) });
  const quote = page.locator("#quote");
  if (await quote.count()) {
    await quote.scrollIntoViewIfNeeded();
    await page.waitForTimeout(800);
    await quote.screenshot({ path: path.join(OUT, `quote-${width}.png`) });
  }
  await page.goto(`${BASE}/privacy?t=${Date.now()}`, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  const privacy = await page.evaluate(() => (document.querySelector("main")?.innerText || "").replace(/\s+/g, " ").trim());
  await page.locator("main").screenshot({ path: path.join(OUT, `privacy-${width}.png`) });
  result[width] = { ...main, privacy };
  await ctx.close();
}
await browser.close();
writeFileSync(path.join(OUT, "texts.json"), `${JSON.stringify(result, null, 2)}\n`);

if (COMPARE) {
  const before = JSON.parse(readFileSync(path.join(COMPARE, "texts.json"), "utf8"));
  const rows = [];
  let failed = false;
  for (const width of ["390", "1440"]) {
    for (const key of ["nav", "sections", "quoteText", "bottomBar", "privacy", "manifest"]) {
      const same = JSON.stringify(before[width][key]) === JSON.stringify(result[width][key]);
      if (!same) failed = true;
      rows.push(`| ${width} ${key} | ${same ? "같음" : "다름"} |`);
    }
    const footerSame = before[width].footer === result[width].footer;
    rows.push(`| ${width} footer(참고) | ${footerSame ? "같음" : "다름"} |`);
    for (const shot of ["header", "quote", "privacy"]) {
      const a = path.join(COMPARE, `${shot}-${width}.png`);
      const b = path.join(OUT, `${shot}-${width}.png`);
      if (!existsSync(a) || !existsSync(b)) continue;
      const [ia, ib] = await Promise.all([sharp(a).raw().toBuffer({ resolveWithObject: true }), sharp(b).raw().toBuffer({ resolveWithObject: true })]);
      let diff = -1;
      if (ia.info.width === ib.info.width && ia.info.height === ib.info.height) {
        diff = 0;
        for (let i = 0; i < ia.data.length; i++) if (Math.abs(ia.data[i] - ib.data[i]) > 24) diff++;
      }
      const ok = diff >= 0 && diff / ia.data.length < 0.001;
      if (!ok) failed = true;
      rows.push(`| ${width} ${shot} 캡처 | ${diff < 0 ? `크기 다름 ${ia.info.width}×${ia.info.height} → ${ib.info.width}×${ib.info.height}` : `다른 값 ${diff}개(${((diff / ia.data.length) * 100).toFixed(3)}%)`} |`);
    }
  }
  console.log(`| 무엇을 | 결과 |\n| --- | --- |\n${rows.join("\n")}`);
  process.exit(failed ? 1 : 0);
}
console.log(`기준을 남겼습니다: ${OUT}`);
