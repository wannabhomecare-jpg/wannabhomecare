/**
 * Phase 4d 화면 찍기 · 비교 — 읽기만 한다.
 * 견적은 제출하지 않고, /api/visit 요청은 브라우저 안에서 가로채 서버에 닿지 않게 한다(실제 숫자 그대로).
 *
 * - 견적: 서비스 선택 화면 · 청소(이사청소 · 아파트) 평수 화면 · 새집증후군 평수 화면 — 390 · 1440, #quote 구역만
 *   (머리말 · 고정된 단추가 사진에 겹치지 않게 sticky · fixed 요소는 숨기고 찍는다)
 * - 머리말: 360 · 390 · 768 · 1440 — <header> 만. 위 띠의 글자 · 줄 수 · 높이 · 잘림, 화면 가로 스크롤을 잰다
 *
 * OUT=<폴더>     PNG 로 저장(비교용 원본)
 * COMPARE=<폴더> 같은 이름의 PNG 와 화소를 비교한다(한 채널이라도 8 넘게 다른 화소 수와 그 범위)
 * 실행: BASE_URL=http://localhost:3200 OUT=materials/raw/phase4d/start node tests/e2e/quote-area-shots.mjs
 *       격리 서버로: OUT=... node --env-file=.env.local tests/e2e/run-isolated.mjs --only=quote-area-shots
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import sharp from "sharp";

const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
const OUT = process.env.OUT;
const COMPARE = process.env.COMPARE;
if (OUT) mkdirSync(OUT, { recursive: true });

const rows = [];
let failed = false;
const add = (what, ok, value = "") => {
  rows.push(`| ${what} | ${ok ? "통과" : "실패"} | ${value} |`);
  if (!ok) failed = true;
};
const shots = {};

const browser = await chromium.launch();
const errors = [];

async function open(width, height = 900) {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: "reduce", deviceScaleFactor: 1 });
  await ctx.route(/\/api\/visit(\?|$)/, (route) => route.fulfill({ status: 204, body: "" }));
  await ctx.addInitScript(() => {
    navigator.sendBeacon = () => false;
  });
  const page = await ctx.newPage();
  page.on("console", (m) => m.type() === "error" && errors.push(`${width}: ${m.text().slice(0, 160)}`));
  page.on("pageerror", (e) => errors.push(`${width}: ${e.message.slice(0, 160)}`));
  return { ctx, page };
}

async function save(name, buf) {
  shots[name] = buf;
  if (OUT) writeFileSync(path.join(OUT, `${name}.png`), buf);
}

// ---------------------------------------------------------------- 견적 화면

const HIDE = "header, .sticky, .fixed { visibility: hidden !important; }";
const q = (page) => page.locator("#quote");
const ask = (page, text) => q(page).locator("h3").filter({ hasText: text }).waitFor({ timeout: 10000 });
const pick = (page, name) => q(page).getByRole("radio", { name, exact: false }).first().click();
const next = (page) => q(page).getByRole("button", { name: "다음" }).click();

async function quoteShot(page, name) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  await save(name, await q(page).screenshot({ animations: "disabled", caret: "hide" }));
}

async function quoteScreens(width) {
  // 1) 서비스 선택 → 2) 청소 길의 평수
  {
    const { ctx, page } = await open(width);
    await page.goto(`${BASE}/#quote`, { waitUntil: "load" });
    await page.addStyleTag({ content: HIDE });
    await ask(page, "어떤 서비스가 필요하세요?");
    await q(page).scrollIntoViewIfNeeded();
    await quoteShot(page, `quote-service-${width}`);
    await pick(page, "청소");
    await ask(page, "청소의 형태");
    await pick(page, "이사청소");
    await ask(page, "건물의 형태");
    await pick(page, "아파트");
    await ask(page, "방 · 화장실 · 베란다");
    await page.getByRole("radiogroup", { name: "방" }).getByRole("radio", { name: "3" }).click();
    await page.getByRole("radiogroup", { name: "화장실" }).getByRole("radio", { name: "2" }).click();
    await page.getByRole("radiogroup", { name: "베란다" }).getByRole("radio", { name: "2" }).click();
    await next(page);
    await ask(page, "구조의 형태");
    await pick(page, "해당 사항 없음");
    await ask(page, "함께 알아보시는 견적");
    await next(page);
    await ask(page, "공급 평수");
    await quoteShot(page, `quote-clean-area-${width}`);
    await ctx.close();
  }
  // 3) 새집증후군 길의 평수
  {
    const { ctx, page } = await open(width);
    await page.goto(`${BASE}/#quote`, { waitUntil: "load" });
    await page.addStyleTag({ content: HIDE });
    await ask(page, "어떤 서비스가 필요하세요?");
    await pick(page, "새집증후군");
    await ask(page, "공급 평수");
    await quoteShot(page, `quote-newhome-area-${width}`);
    await ctx.close();
  }
}

// ---------------------------------------------------------------- 머리말

async function headerShot(width) {
  const { ctx, page } = await open(width, 800);
  await page.goto(`${BASE}/`, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  const m = await page.evaluate(() => {
    const header = document.querySelector("header");
    const strip = header?.firstElementChild;
    const de = document.documentElement;
    const out = {
      shown: !!strip && getComputedStyle(strip).display !== "none",
      hscroll: Math.max(0, de.scrollWidth - de.clientWidth),
      headerH: Math.round(header?.getBoundingClientRect().height ?? 0),
    };
    if (!out.shown || !strip) return out;
    const box = strip.getBoundingClientRect();
    const row = strip.firstElementChild;
    const items = [...row.children].filter((el) => getComputedStyle(el).display !== "none");
    const lineCount = (el) => {
      const r = document.createRange();
      r.selectNodeContents(el);
      return new Set([...r.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top))).size;
    };
    return {
      ...out,
      text: row.textContent.replace(/\s+/g, " ").trim(),
      items: items.map((el) => el.textContent.trim()),
      stripH: Math.round(box.height),
      lines: Math.max(...items.map(lineCount)),
      clipped: items.filter((el) => {
        const r = el.getBoundingClientRect();
        return r.left < box.left - 0.5 || r.right > box.right + 0.5 || el.scrollWidth > el.clientWidth + 1;
      }).length,
      rowOverflow: row.scrollWidth > row.clientWidth + 1,
      minFontPx: Math.min(...items.map((el) => parseFloat(getComputedStyle(el).fontSize))),
    };
  });
  await save(`header-${width}`, await page.locator("header").screenshot({ animations: "disabled", caret: "hide" }));
  await ctx.close();
  const ok = m.hscroll === 0 && (!m.shown || (m.lines === 1 && m.clipped === 0 && !m.rowOverflow));
  add(
    `머리말 ${width}px`,
    ok,
    m.shown
      ? `띠 '${m.items.join(" | ")}' · ${m.lines}줄 · 띠 높이 ${m.stripH}px · 잘림 ${m.clipped} · 가로 스크롤 ${m.hscroll} · 가장 작은 글자 ${m.minFontPx}px · 머리말 높이 ${m.headerH}px`
      : `띠 안 보임(768px 이상에서만 보이는 띠) · 가로 스크롤 ${m.hscroll} · 머리말 높이 ${m.headerH}px`,
  );
  return m;
}

// ---------------------------------------------------------------- 비교

async function diff(name, buf) {
  const file = path.join(COMPARE, `${name}.png`);
  if (!existsSync(file)) return { name, missing: true };
  const [a, b] = await Promise.all([sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true })]);
  if (a.info.width !== b.info.width || a.info.height !== b.info.height) {
    return { name, size: `${a.info.width}×${a.info.height} → ${b.info.width}×${b.info.height}` };
  }
  const { width, height } = a.info;
  let n = 0;
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let i = 0; i < a.data.length; i += 4) {
    if (Math.abs(a.data[i] - b.data[i]) > 8 || Math.abs(a.data[i + 1] - b.data[i + 1]) > 8 || Math.abs(a.data[i + 2] - b.data[i + 2]) > 8) {
      n++;
      const p = i / 4;
      const x = p % width;
      const y = (p - x) / width;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
  }
  return { name, width, height, n, box: n ? { x0, y0, x1, y1 } : null };
}

try {
  const header = {};
  for (const w of [360, 390, 768, 1440]) header[w] = await headerShot(w);
  for (const w of [390, 1440]) await quoteScreens(w);
  add("콘솔 오류", errors.length === 0, errors.length ? errors.slice(0, 3).join(" / ") : "0");
  if (COMPARE) {
    for (const [name, buf] of Object.entries(shots)) {
      const d = await diff(name, buf);
      if (d.missing) add(`비교 ${name}`, false, "비교할 사진 없음");
      else if (d.size) add(`비교 ${name}`, false, `크기 다름 ${d.size}`);
      else if (name.startsWith("quote-")) add(`비교 ${name}`, d.n === 0, `다른 화소 ${d.n}/${d.width * d.height}`);
      else {
        // 머리말: 띠(위 36px) 안에서만 다를 수 있다. 띠가 안 보이는 폭은 같아야 한다
        const stripH = header[name.split("-")[1]]?.stripH ?? 0;
        const inStrip = !d.box || d.box.y1 < stripH;
        add(`비교 ${name}`, inStrip, d.n ? `다른 화소 ${d.n} · 범위 x ${d.box.x0}–${d.box.x1}, y ${d.box.y0}–${d.box.y1}(띠 높이 ${stripH}px)` : "같음");
      }
    }
  }
} catch (e) {
  add("실행", false, String(e?.message ?? e).split("\n")[0].slice(0, 300));
} finally {
  await browser.close();
}
console.log(`\n화면 찍기 · 비교(${BASE})\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
process.exit(failed ? 1 : 0);
