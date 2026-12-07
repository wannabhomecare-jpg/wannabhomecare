/**
 * Phase 4g 1단계 — 첫 화면 6장 글자 크기 · 줄 바꿈 · 넘침 · 점 겹침을 잰다. 읽기만 한다(화면을 열고 재고 찍기만).
 *
 * 장마다(6장) × 폭마다(390 · 768 · 1024 · 1440 · 1920)
 *  - 제목 · 굵은 한 줄(lead) · 아래 두 줄(slogan)의 글자 크기 · 굵기 · 줄 간격
 *  - 줄 수, 마지막 줄의 글자 수(띄어쓰기 · 문장부호 뺌) — 줄이 둘 이상인데 마지막 줄이 3글자 이하면 '한 마디 넘김'
 *  - 가로 넘침: 칩 · 해시태그 · 글이 장의 오른쪽 끝을 넘거나 문서가 화면보다 넓음
 *  - 점(넘기기 표시) · 화살표와 글 묶음의 겹침
 *  - 글 묶음의 왼쪽 시작선 · 위 · 아래 위치
 * 방문 숫자는 올리지 않는다(/api/visit 를 브라우저에서 막는다). 견적을 보내지 않는다.
 *
 * 실행: BASE_URL=https://wannabhomecare.com OUT=docs/reports/phase-4g PREFIX=before- node tests/e2e/hero-type.mjs
 *       SHOTS=390,1440(찍을 폭) WIDTHS=390,768,1024,1440,1920(잴 폭) STRICT=1(규칙을 어기면 실패로 끝남)
 */
import { chromium } from "playwright";
import sharp from "sharp";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const BASE = (process.env.BASE_URL || "http://localhost:3100").replace(/\/$/, "");
const OUT = process.env.OUT || "docs/reports/phase-4g";
const PREFIX = process.env.PREFIX || "";
const WIDTHS = (process.env.WIDTHS || "390,768,1024,1440,1920").split(",").map(Number);
const SHOTS = new Set((process.env.SHOTS ?? "390,1440").split(",").filter(Boolean).map(Number));
const STRICT = process.env.STRICT === "1";
mkdirSync(OUT, { recursive: true });

/** 장 안의 글을 재는 함수(브라우저 안에서 돈다) */
function measure(i) {
  const root = document.querySelector('[aria-roledescription="carousel"][aria-label="서비스 소개"]');
  const slide = root.querySelectorAll('[aria-roledescription="slide"]')[i];
  const rootBox = root.getBoundingClientRect();
  const title = slide.querySelector("h1, h2");
  const block = title.parentElement;
  const ps = [...block.querySelectorAll(":scope > p")];
  // 새 코드는 data-hero 로, 예전 코드는 순서로 찾는다(p 가 둘이면 첫째가 굵은 줄)
  const lead = block.querySelector('[data-hero="lead"]') ?? (ps.length > 1 ? ps[0] : null);
  const slogan = block.querySelector('[data-hero="slogan"]') ?? ps[ps.length - 1];
  const lists = [...block.querySelectorAll(":scope > ul")];
  const chips = lists[0];
  const tags = lists[lists.length - 1];

  const isWordChar = (c) => /[\p{L}\p{N}]/u.test(c);
  /** 글자마다 줄(위치)을 모아 줄 수와 마지막 줄 글자 수를 센다 */
  function lines(el) {
    const tops = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      for (let k = 0; k < n.data.length; k++) {
        range.setStart(n, k);
        range.setEnd(n, k + 1);
        const r = range.getClientRects()[0];
        if (!r || r.width === 0) continue;
        const top = Math.round(r.top + r.height / 2);
        let row = tops.find((t) => Math.abs(t.top - top) < r.height / 2);
        if (!row) tops.push((row = { top, text: "" }));
        row.text += n.data[k];
      }
    }
    tops.sort((a, b) => a.top - b.top);
    const last = tops[tops.length - 1]?.text ?? "";
    return { count: tops.length, last: last.trim(), lastChars: [...last].filter(isWordChar).length };
  }
  function typo(el) {
    if (!el) return null;
    const cs = getComputedStyle(el);
    // 블록 줄(span.block)마다 따로 센다 — 한 블록 줄이 두 줄로 넘어가면 그 블록의 마지막 줄을 본다
    const parts = [...el.querySelectorAll(":scope > span")];
    const units = (parts.length ? parts : [el]).map(lines);
    return {
      size: parseFloat(cs.fontSize),
      weight: Number(cs.fontWeight),
      lineHeight: cs.lineHeight === "normal" ? null : Math.round((parseFloat(cs.lineHeight) / parseFloat(cs.fontSize)) * 1000) / 1000,
      wordBreak: cs.wordBreak,
      textWrap: cs.textWrapStyle ?? cs.textWrap ?? "",
      lines: units.reduce((a, u) => a + u.count, 0),
      orphan: units.filter((u) => u.count > 1 && u.lastChars <= 3).map((u) => u.last),
      text: el.textContent.trim(),
    };
  }
  const slideBox = slide.getBoundingClientRect();
  const right = Math.min(slideBox.right, rootBox.right, window.innerWidth);
  const overflow = [];
  for (const el of [title, lead, slogan, ...(chips ? chips.children : []), ...(tags ? tags.children : [])]) {
    if (!el) continue;
    const b = el.getBoundingClientRect();
    if (b.right > right + 0.5) overflow.push(`${el.textContent.trim().slice(0, 12)}(+${Math.round(b.right - right)}px)`);
  }
  if (document.documentElement.scrollWidth > window.innerWidth) overflow.push(`문서 가로 넘침 ${document.documentElement.scrollWidth - window.innerWidth}px`);

  const bb = block.getBoundingClientRect();
  const dotsBtns = [...root.querySelectorAll('button[aria-label$="번째 장 보기"]')];
  const dots = dotsBtns.map((d) => d.querySelector("span").getBoundingClientRect());
  const dotsTop = Math.min(...dots.map((d) => d.top));
  const arrows = [...root.querySelectorAll('button[aria-label$=" 장"]')]
    .map((a) => a.getBoundingClientRect())
    .filter((r) => r.width > 0);
  const hit = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  const overlaps = [];
  // 글 묶음의 실제 글자들(칩 · 해시태그 포함)이 점 · 화살표와 겹치는지
  const pieces = [title, lead, slogan, ...(chips ? chips.children : []), ...(tags ? tags.children : [])].filter(Boolean).map((e) => e.getBoundingClientRect());
  for (const p of pieces) {
    for (const d of dots) if (hit(p, d)) overlaps.push("점");
    for (const a of arrows) if (hit(p, a)) overlaps.push("화살표");
  }
  return {
    slide: i + 1,
    title: typo(title),
    lead: typo(lead),
    slogan: typo(slogan),
    chipSize: chips ? parseFloat(getComputedStyle(chips.children[0]).fontSize) : null,
    tagSize: tags ? parseFloat(getComputedStyle(tags.children[0]).fontSize) : null,
    overflow,
    overlaps: [...new Set(overlaps)],
    gapToDots: Math.round(dotsTop - bb.bottom),
    // 글 묶음 가운데 높이가 첫 화면 가운데에서 얼마나 떨어졌나(태블릿 · PC 는 가운데 정렬이라 장마다 같아야 한다)
    mid: Math.round((bb.top + bb.bottom) / 2 - (rootBox.top + rootBox.bottom) / 2),
    left: Math.round(bb.left - rootBox.left),
    top: Math.round(bb.top - rootBox.top),
    bottom: Math.round(rootBox.bottom - bb.bottom),
    heroH: Math.round(rootBox.height),
  };
}

const results = [];
const browser = await chromium.launch();
try {
  for (const width of WIDTHS) {
    const ctx = await browser.newContext({ viewport: { width, height: width < 768 ? 844 : 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
    await ctx.route("**/api/visit", (r) => r.fulfill({ status: 204, body: "" }));
    const page = await ctx.newPage();
    await page.goto(`${BASE}/?hero=${Date.now()}`, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(800);
    const hero = page.locator('[aria-roledescription="carousel"][aria-label="서비스 소개"]');
    const n = await hero.locator('[aria-roledescription="slide"]').count();
    for (let i = 0; i < n; i++) {
      await hero.locator(`button[aria-label="${i + 1}번째 장 보기"]`).click();
      await page.waitForTimeout(700);
      const m = await page.evaluate(measure, i);
      results.push({ width, ...m });
      if (SHOTS.has(width)) {
        const box = await hero.boundingBox();
        const png = await page.screenshot({ clip: { x: 0, y: Math.max(0, box.y), width, height: Math.ceil(box.height) } });
        await sharp(png).webp({ quality: 74 }).toFile(path.join(OUT, `${PREFIX}hero-${i + 1}-${width}.webp`));
      }
    }
    await ctx.close();
  }
} finally {
  await browser.close();
}

writeFileSync(path.join(OUT, `${PREFIX}hero-type.json`), JSON.stringify(results, null, 1));

// 표: 폭 · 장 · 제목 · 굵은 줄 · 두 줄 · 한 마디 넘김 · 넘침 · 겹침
const f = (t) => (t ? `${t.size}px/${t.weight}${t.lineHeight ? `/${t.lineHeight}` : ""}` : "—");
console.log("| 폭 | 장 | 제목 | 굵은 줄 | 두 줄 | 줄 수(제·굵·두) | 한 마디 넘김 | 가로 넘침 | 점·화살표 겹침 | 점까지 | 왼쪽·위·가운데 |");
console.log("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
const bad = [];
for (const r of results) {
  const orphans = [r.title, r.lead, r.slogan].flatMap((t) => t?.orphan ?? []);
  console.log(
    `| ${r.width} | ${r.slide} | ${f(r.title)} | ${f(r.lead)} | ${f(r.slogan)} | ${r.title.lines}·${r.lead?.lines ?? "—"}·${r.slogan.lines} | ${orphans.length ? orphans.join(", ") : "0"} | ${r.overflow.length ? r.overflow.join(", ") : "0"} | ${r.overlaps.length ? r.overlaps.join(", ") : "0"} | ${r.gapToDots}px | ${r.left}·${r.top}·${r.mid} |`,
  );
  if (r.lead && (r.lead.size !== r.slogan.size)) bad.push(`${r.width}/${r.slide} 굵은 줄 ${r.lead.size} ≠ 두 줄 ${r.slogan.size}`);
  if (orphans.length) bad.push(`${r.width}/${r.slide} 한 마디 넘김 ${orphans.join(",")}`);
  if (r.overflow.length) bad.push(`${r.width}/${r.slide} 넘침 ${r.overflow.join(",")}`);
  if (r.overlaps.length) bad.push(`${r.width}/${r.slide} 겹침 ${r.overlaps.join(",")}`);
}
// 같은 역할의 크기가 6장 모두 같은지(폭마다)
for (const width of WIDTHS) {
  const rs = results.filter((r) => r.width === width);
  for (const role of ["title", "lead", "slogan"]) {
    const sizes = new Set(rs.map((r) => r[role] && f(r[role])).filter(Boolean));
    if (sizes.size > 1) bad.push(`${width} ${role} 장마다 다름: ${[...sizes].join(" · ")}`);
  }
}
console.log(`\n규칙 어김 ${bad.length}건${bad.length ? `\n- ${bad.join("\n- ")}` : ""}`);
if (STRICT && bad.length) process.exit(1);
