/**
 * 새집증후군 연무가 한눈에 보이는지 — 읽기만 한다(값을 쓰지 않는다. 실제 주소에서도 돌릴 수 있다).
 *
 * 1440 · 390 에서 /newhome 전·후 손잡이를 100%(전 사진 전체)로 두고, 연무 캔버스의 불투명도를 0.3초 간격 10번 읽어 평균한다.
 *  - 불투명도 0.30 이상 픽셀: 틀의 14 – 45%
 *  - 0.60 이상: 2 – 12%
 *  - 가장 짙은 곳: 0.85 이상
 *  - 바닥 가운데(x 25 – 75%, y 65 – 95%) 평균: 0.20 이하(방이 보이게)
 *  - 연기 픽셀의 이웃 장면 차이 평균: 6/255 이상(멈춰 있지 않게)
 * 그 밖에: 화면 밖이면 그리기를 멈춘다 · 움직임 줄이기면 한 장면(멈춤) · 밝은 띠 없음 · 표시와 안내 문장 그대로 · 콘솔 에러 0
 * 성능: 휴대폰 흉내 + CPU 4배 느리게에서 한 장면 계산 · 그리기 평균 8ms 이하
 *
 * 실행: BASE_URL=http://localhost:3000 node tests/e2e/fumes-visibility.mjs
 *      SHOTS=docs/reports/phase-2g SHOT_PREFIX=fix1 를 더하면 캡처도 남긴다(이어 붙인 8장 · 후 0/50/100 · 움직임 줄이기)
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import sharp from "sharp";

const BASE = (process.env.BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const SHOTS = process.env.SHOTS || "";
const PREFIX = process.env.SHOT_PREFIX || "fix1";
const PATH = `/newhome?fv=${Date.now()}`;
const NOTE = "눈에 보이지 않는 유해물질을 이해하기 쉽게 표현한 연출 이미지입니다.";
const LIMITS = { p30: [0.14, 0.45], p60: [0.02, 0.12], max: 0.85, floor: 0.2, diff: 6 };
const VIEWS = [
  { w: 1440, h: 1000, dsf: 1, mobile: false },
  { w: 390, h: 844, dsf: 3, mobile: true },
];

const rows = [];
const numbers = [];
let failed = false;
async function check(name, fn) {
  try {
    const v = await fn();
    rows.push(`| ${name} | 통과 | ${v ?? ""} |`);
  } catch (e) {
    failed = true;
    rows.push(`| ${name} | 실패 | ${String(e.message || e).replace(/\s+/g, " ").slice(0, 600)} |`);
  }
}

const browser = await chromium.launch();
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

/** 아래 전·후 틀(연무 캔버스가 있는 것)을 화면 가운데로 */
async function openFrame(page) {
  await page.goto(`${BASE}${PATH}`, { waitUntil: "load" });
  const frame = page.locator("#before-after [data-ba-pair]:not([aria-hidden]) [data-ba-frame]").filter({ has: page.locator("canvas[data-fumes]") });
  await frame.first().waitFor({ timeout: 15000 });
  await frame.first().evaluate((el) => el.scrollIntoView({ block: "center" }));
  return frame.first();
}

/** 손잡이를 옮긴다(키보드). 100 = End, 0 = Home, 50 = End 뒤 ← 5번 */
async function setHandle(page, frame, at) {
  const slider = frame.locator("[role=slider]");
  await slider.focus();
  if (at === 0) await page.keyboard.press("Home");
  else {
    await page.keyboard.press("End");
    for (let i = 0; i < (100 - at) / 10; i++) await page.keyboard.press("ArrowLeft");
  }
  assert.equal(await slider.getAttribute("aria-valuenow"), String(at));
  // 손잡이 둘레 초점 테두리가 캡처에 남지 않게
  await slider.blur();
}

/** 캔버스 불투명도 한 번 읽기(이전 값과 차이도) */
const sample = (canvas) =>
  canvas.evaluate((c) => {
    const g = c.getContext("2d");
    const { width: W, height: H } = c;
    const d = g.getImageData(0, 0, W, H).data;
    let n30 = 0;
    let n60 = 0;
    let max = 0;
    let floorSum = 0;
    let floorN = 0;
    const alpha = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) {
      const inY = y >= H * 0.65 && y < H * 0.95;
      for (let x = 0; x < W; x++) {
        const a = d[(y * W + x) * 4 + 3];
        alpha[y * W + x] = a;
        if (a >= 77) n30++;
        if (a >= 153) n60++;
        if (a > max) max = a;
        if (inY && x >= W * 0.25 && x < W * 0.75) {
          floorSum += a;
          floorN++;
        }
      }
    }
    const prev = window.__fvPrev;
    window.__fvPrev = alpha;
    let diff = -1;
    if (prev && prev.length === alpha.length) {
      // 연기 픽셀(지금이나 전에 0.1 이상)의 차이 평균
      let s = 0;
      let n = 0;
      for (let i = 0; i < alpha.length; i++) {
        if (alpha[i] >= 26 || prev[i] >= 26) {
          s += Math.abs(alpha[i] - prev[i]);
          n++;
        }
      }
      diff = n ? s / n : 0;
    }
    return { p30: n30 / (W * H), p60: n60 / (W * H), max: max / 255, floor: floorSum / floorN / 255, diff, W, H };
  });

async function stripShot(page, frame, name) {
  const shots = [];
  for (let i = 0; i < 8; i++) {
    shots.push(await frame.screenshot());
    await page.waitForTimeout(250);
  }
  const meta = await sharp(shots[0]).metadata();
  const tw = Math.min(460, meta.width);
  const th = Math.round((tw * meta.height) / meta.width);
  const tiles = await Promise.all(shots.map((s) => sharp(s).resize({ width: tw, height: th }).toBuffer()));
  await sharp({ create: { width: tw * 4 + 18, height: th * 2 + 6, channels: 3, background: "#ffffff" } })
    .composite(tiles.map((t, i) => ({ input: t, left: (i % 4) * (tw + 6), top: Math.floor(i / 4) * (th + 6) })))
    .webp({ quality: 74 })
    .toFile(`${SHOTS}/${name}`);
}

async function rowShot(buffers, name) {
  const meta = await sharp(buffers[0]).metadata();
  const tw = Math.min(600, meta.width);
  const th = Math.round((tw * meta.height) / meta.width);
  const tiles = await Promise.all(buffers.map((s) => sharp(s).resize({ width: tw, height: th }).toBuffer()));
  await sharp({ create: { width: tw * buffers.length + 6 * (buffers.length - 1), height: th, channels: 3, background: "#ffffff" } })
    .composite(tiles.map((t, i) => ({ input: t, left: i * (tw + 6), top: 0 })))
    .webp({ quality: 76 })
    .toFile(`${SHOTS}/${name}`);
}

for (const v of VIEWS) {
  const ctx = await browser.newContext({ viewport: { width: v.w, height: v.h }, deviceScaleFactor: v.dsf, isMobile: v.mobile, hasTouch: v.mobile });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  await check(`${v.w}: 연무 숫자(손잡이 100%, 0.3초 × 10번 평균)`, async () => {
    const frame = await openFrame(page);
    // 첫 움직임(3.4초)이 끝난 뒤 손잡이를 100% 로
    await page.waitForTimeout(4000);
    await setHandle(page, frame, 100);
    await page.mouse.move(0, 0);
    await page.waitForTimeout(800);
    const canvas = frame.locator("canvas[data-fumes]");
    const list = [];
    for (let i = 0; i < 10; i++) {
      list.push(await sample(canvas));
      await page.waitForTimeout(300);
    }
    const avg = (k) => list.reduce((s, r) => s + r[k], 0) / list.length;
    const diffs = list.map((r) => r.diff).filter((d) => d >= 0);
    const r = { p30: avg("p30"), p60: avg("p60"), max: avg("max"), floor: avg("floor"), diff: diffs.reduce((s, d) => s + d, 0) / diffs.length };
    numbers.push({ w: v.w, ...r, canvas: `${list[0].W}×${list[0].H}` });
    const pct = (x) => `${(x * 100).toFixed(1)}%`;
    const text = `≥0.30 ${pct(r.p30)} · ≥0.60 ${pct(r.p60)} · 최대 ${r.max.toFixed(3)} · 바닥 가운데 ${r.floor.toFixed(3)} · 변화 ${r.diff.toFixed(1)}/255 · 캔버스 ${list[0].W}×${list[0].H}`;
    assert.ok(r.p30 >= LIMITS.p30[0] && r.p30 <= LIMITS.p30[1], `≥0.30 ${pct(r.p30)} (14–45%) · ${text}`);
    assert.ok(r.p60 >= LIMITS.p60[0] && r.p60 <= LIMITS.p60[1], `≥0.60 ${pct(r.p60)} (2–12%) · ${text}`);
    assert.ok(r.max >= LIMITS.max, `최대 ${r.max} (≥0.85) · ${text}`);
    assert.ok(r.floor <= LIMITS.floor, `바닥 가운데 ${r.floor} (≤0.20) · ${text}`);
    assert.ok(r.diff >= LIMITS.diff, `변화 ${r.diff} (≥6) · ${text}`);
    assert.ok(list[0].W <= Math.ceil((await canvas.evaluate((c) => c.getBoundingClientRect().width)) * 1.5) + 1, "화면 픽셀 배율 1.5 이하");
    if (SHOTS) await stripShot(page, frame, `${PREFIX}-strip-${v.w}.webp`);
    return text;
  });

  await check(`${v.w}: 표시 '연출 이미지' · 안내 문장 · 대체 텍스트 그대로, 밝은 띠는 후 쪽`, async () => {
    const frame = await openFrame(page);
    assert.equal((await frame.locator("[data-ba-kind]").innerText()).trim(), "연출 이미지");
    assert.equal((await page.locator("#before-after [data-ba-note]").innerText()).trim(), NOTE);
    const alts = await frame.locator("img").evaluateAll((els) => els.map((e) => e.alt));
    assert.ok(alts.length === 2 && alts.every((a) => a.endsWith("(연출 이미지)")), alts.join(" / "));
    assert.equal(await frame.locator("[data-ba-glow]").count(), 1, "밝은 띠");
    // 밝은 띠는 잘리는 전 층 밖(후 사진 위)
    assert.ok(await frame.locator("[data-ba-glow]").evaluate((g) => !g.closest("[style*='clip-path']")));
    if (SHOTS) {
      const shots = [];
      for (const at of [0, 50, 100]) {
        await setHandle(page, frame, at);
        await page.mouse.move(0, 0);
        await page.waitForTimeout(400);
        shots.push(await frame.screenshot());
      }
      await rowShot(shots, `${PREFIX}-after-0-50-100-${v.w}.webp`);
    }
    return alts.join(" / ");
  });

  await check(`${v.w}: 화면 밖이면 그리기를 멈춘다`, async () => {
    const frame = await openFrame(page);
    const canvas = frame.locator("canvas[data-fumes]");
    await page.waitForTimeout(600);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(500);
    await sample(canvas);
    await page.waitForTimeout(800);
    const r = await sample(canvas);
    assert.equal(r.diff, 0, `화면 밖에서 바뀜 ${r.diff}`);
    return "화면 밖 0.8초 동안 변화 0";
  });

  await check(`${v.w}: 콘솔 에러 0`, async () => {
    assert.deepEqual(errors, []);
    return "0";
  });
  await ctx.close();

  // 움직임 줄이기: 한 장면(멈춤) · 첫 움직임 · 밝은 띠 없음
  const rctx = await browser.newContext({ viewport: { width: v.w, height: v.h }, deviceScaleFactor: v.dsf, isMobile: v.mobile, hasTouch: v.mobile, reducedMotion: "reduce" });
  const rpage = await rctx.newPage();
  await check(`${v.w}: 움직임 줄이기 — 연기 가득한 한 장면, 첫 움직임 · 밝은 띠 없음`, async () => {
    const frame = await openFrame(rpage);
    await rpage.waitForTimeout(1200);
    const slider = frame.locator("[role=slider]");
    assert.equal(await slider.getAttribute("aria-valuenow"), "50", "첫 움직임 없음");
    assert.equal(await frame.locator("[data-ba-glow]").count(), 0, "밝은 띠 없음");
    const canvas = frame.locator("canvas[data-fumes]");
    const a = await sample(canvas);
    await rpage.waitForTimeout(800);
    const b = await sample(canvas);
    assert.equal(b.diff, 0, "멈춘 장면");
    assert.ok(a.p30 >= LIMITS.p30[0], `연기 ${(a.p30 * 100).toFixed(1)}%`);
    if (SHOTS) {
      await rpage.mouse.move(0, 0);
      const full = await frame.screenshot();
      await setHandle(rpage, frame, 100);
      await rpage.waitForTimeout(300);
      await rowShot([full, await frame.screenshot()], `${PREFIX}-reduced-${v.w}.webp`);
    }
    return `손잡이 50 · 띠 0 · 변화 0 · ≥0.30 ${(a.p30 * 100).toFixed(1)}%`;
  });
  await rctx.close();
}

// 성능: 휴대폰 흉내 + CPU 4배 느리게. 연무가 그리는 장면(rAF 한 번)의 시간을 잰다
await check("성능: 휴대폰 · CPU 4배 느리게에서 한 장면 평균 8ms 이하", async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => {
    const times = [];
    window.__fumeFrames = times;
    let drew = false;
    const clear = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      if (this.canvas?.hasAttribute?.("data-fumes")) drew = true;
      return clear.apply(this, args);
    };
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) =>
      raf((ts) => {
        drew = false;
        const t0 = performance.now();
        cb(ts);
        if (drew) times.push(performance.now() - t0);
      });
  });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  const frame = await openFrame(page);
  await page.waitForTimeout(4000);
  await setHandle(page, frame, 100);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.evaluate(() => (window.__fumeFrames.length = 0));
  await page.waitForTimeout(5000);
  const t = await page.evaluate(() => window.__fumeFrames.slice());
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  await ctx.close();
  assert.ok(t.length >= 40, `장면 ${t.length}개(5초)`);
  const avg = t.reduce((s, x) => s + x, 0) / t.length;
  const p95 = t.slice().sort((a, b) => a - b)[Math.floor(t.length * 0.95)];
  numbers.push({ perf: { frames: t.length, avg, p95 } });
  assert.ok(avg <= 8, `평균 ${avg.toFixed(2)}ms`);
  return `5초 동안 ${t.length}장면(약 ${(t.length / 5).toFixed(0)}fps) · 평균 ${avg.toFixed(2)}ms · 95% ${p95.toFixed(2)}ms`;
});

await browser.close();
console.log(`\n대상: ${BASE}/newhome\n`);
console.log("| 무엇을 | 결과 | 값 |\n| --- | --- | --- |");
console.log(rows.join("\n"));
if (process.env.JSON_OUT) {
  const { writeFileSync } = await import("node:fs");
  writeFileSync(process.env.JSON_OUT, JSON.stringify(numbers, null, 2));
}
if (failed) process.exit(1);
