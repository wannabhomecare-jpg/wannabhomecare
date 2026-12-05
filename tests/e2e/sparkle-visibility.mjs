/**
 * 줄눈 '시공 후' 펄 반짝임이 보이는지 — 읽기만 한다(값을 쓰지 않는다. 실제 주소에서도 돌릴 수 있다).
 *
 * 1440 · 390 에서 /grout 욕실 바닥 짝의 반짝임 캔버스를 0.3초 간격 10번 읽는다.
 * 손잡이 0%(후 사진 전체):
 *  - 반짝임 덩어리(불투명도 0.30 이상이 이어진 것) 수: 장면 평균 PC 8 – 36 · 휴대폰 5 – 22
 *  - 반짝임 면적(불투명도가 조금이라도 있는 픽셀): 틀의 0.5% 이하
 *  - 줄눈 선(scripts/data/grout-bath-lines.json)에서 틀 너비 1% 안에 있는 덩어리: 95% 이상
 *  - 이웃 장면 차이: 있음(멈춰 있지 않다)
 * 손잡이 100%(전 사진 전체): 반짝임 픽셀 0
 * 움직임 줄이기 · 손잡이 0%: 덩어리 10 – 16개 · 변화 0
 * 그 밖에: 화면 밖이면 그리기를 멈춘다 · 표시 'AI 연출 이미지' · 안내 문장 · 대체 텍스트 그대로 · 콘솔 에러 0
 * 성능: 휴대폰 흉내 + CPU 4배 느리게에서 반짝임을 그린 장면 평균 4ms 이하
 *
 * 실행: BASE_URL=http://localhost:3000 node tests/e2e/sparkle-visibility.mjs
 *      SHOTS=docs/reports/phase-2g SHOT_PREFIX=fix2 를 더하면 캡처도 남긴다
 *        (손잡이 0% 이어 붙인 8장 · 0/50/100 · 움직임 줄이기 0/50: <PREFIX>-grout-strip · -grout-0-50-100 · -grout-reduced)
 */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import sharp from "sharp";

const BASE = (process.env.BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const SHOTS = process.env.SHOTS || "";
const PREFIX = process.env.SHOT_PREFIX || "fix2";
const PATH = `/grout?sv=${Date.now()}`;
const KIND = "AI 연출 이미지";
const NOTE = "이해를 돕기 위해 AI로 만든 연출 이미지입니다. 실제 시공 사진은 준비되는 대로 바꿔 올립니다.";
const ALTS = ["욕실 바닥 시공 후 (연출 이미지)", "욕실 바닥 시공 전 (연출 이미지)"];
const LINES = JSON.parse(readFileSync(new URL("../../scripts/data/grout-bath-lines.json", import.meta.url), "utf8")).map((e) => ({ x: e.x, y: e.y, x2: e.x2, y2: e.y2 }));
const VIEWS = [
  { w: 1440, h: 1000, dsf: 1, mobile: false, count: [8, 36] },
  { w: 390, h: 844, dsf: 3, mobile: true, count: [5, 22] },
];
const LIMITS = { area: 0.005, near: 0.95, nearDist: 0.01, still: [10, 16], perfMs: 4 };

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

/** 욕실 바닥 전·후 틀(반짝임 캔버스가 있는 것)을 화면 가운데로 */
async function openFrame(page) {
  await page.goto(`${BASE}${PATH}`, { waitUntil: "load" });
  const frame = page.locator("#before-after [data-ba-pair]:not([aria-hidden]) [data-ba-frame]").filter({ has: page.locator("canvas[data-sparkle]") });
  await frame.first().waitFor({ timeout: 15000 });
  await frame.first().evaluate((el) => el.scrollIntoView({ block: "center" }));
  return frame.first();
}

/** 손잡이를 옮긴다(키보드). 0 = Home, 100 = End, 50 = End 뒤 ← 5번 */
async function setHandle(page, frame, at) {
  const slider = frame.locator("[role=slider]");
  await slider.focus();
  if (at === 0) await page.keyboard.press("Home");
  else {
    await page.keyboard.press("End");
    for (let i = 0; i < (100 - at) / 10; i++) await page.keyboard.press("ArrowLeft");
  }
  assert.equal(await slider.getAttribute("aria-valuenow"), String(at));
  await slider.blur();
}

/**
 * 캔버스 한 번 읽기: 덩어리(불투명도 0.30 이상이 8방향으로 이어진 것) 수 · 가운데,
 * 면적(불투명도 > 0 · ≥ 0.30), 줄눈 선까지 거리(틀 너비 단위), 같은 key 로 읽은 이전 장면과의 차이
 */
const sample = (canvas, key) =>
  canvas.evaluate(
    (c, { key, lines }) => {
      const W = c.width;
      const H = c.height;
      const d = c.getContext("2d").getImageData(0, 0, W, H).data;
      const a = new Uint8Array(W * H);
      let any = 0;
      let strong = 0;
      for (let i = 0; i < W * H; i++) {
        a[i] = d[i * 4 + 3];
        if (a[i] > 0) any++;
        if (a[i] >= 77) strong++;
      }
      const lab = new Int32Array(W * H);
      const blobs = [];
      const stack = [];
      let n = 0;
      for (let i = 0; i < W * H; i++) {
        if (a[i] < 77 || lab[i]) continue;
        n++;
        let sx = 0;
        let sy = 0;
        let cnt = 0;
        lab[i] = n;
        stack.push(i);
        while (stack.length) {
          const j = stack.pop();
          const x = j % W;
          const y = (j - x) / W;
          sx += x;
          sy += y;
          cnt++;
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) {
              const xx = x + dx;
              const yy = y + dy;
              if ((!dx && !dy) || xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
              const k = yy * W + xx;
              if (a[k] >= 77 && !lab[k]) {
                lab[k] = n;
                stack.push(k);
              }
            }
        }
        blobs.push({ x: (sx / cnt + 0.5) / W, y: (sy / cnt + 0.5) / H });
      }
      // 선분까지 거리(틀 너비 단위 — 세로는 너비/높이로 바꿔 잰다)
      const asp = W / H;
      const dist = (p) =>
        Math.min(
          ...lines.map((l) => {
            const vx = l.x2 - l.x;
            const vy = (l.y2 - l.y) / asp;
            const px = p.x - l.x;
            const py = (p.y - l.y) / asp;
            const t = Math.max(0, Math.min(1, (px * vx + py * vy) / (vx * vx + vy * vy)));
            return Math.hypot(px - t * vx, py - t * vy);
          }),
        );
      const ds = blobs.map(dist);
      window.__svPrev = window.__svPrev || {};
      const prev = window.__svPrev[key];
      window.__svPrev[key] = a;
      let diff = -1;
      if (prev && prev.length === a.length) {
        let s = 0;
        let m = 0;
        for (let i = 0; i < a.length; i++)
          if (a[i] || prev[i]) {
            s += Math.abs(a[i] - prev[i]);
            m++;
          }
        diff = m ? s / m : 0;
      }
      return { W, H, count: blobs.length, any: any / (W * H), strong: strong / (W * H), near: blobs.length ? ds.filter((x) => x <= 0.01).length / blobs.length : 1, far: ds.length ? Math.max(...ds) : 0, minX: blobs.length ? Math.min(...blobs.map((b) => b.x)) : 1, diff };
    },
    { key, lines: LINES },
  );

const pct = (x, n = 2) => `${(x * 100).toFixed(n)}%`;

async function stripShot(page, frame, name) {
  const shots = [];
  for (let i = 0; i < 8; i++) {
    shots.push(await frame.screenshot());
    await page.waitForTimeout(300);
  }
  const meta = await sharp(shots[0]).metadata();
  const tw = Math.min(460, meta.width);
  const th = Math.round((tw * meta.height) / meta.width);
  const tiles = await Promise.all(shots.map((s) => sharp(s).resize({ width: tw, height: th }).toBuffer()));
  await sharp({ create: { width: tw * 4 + 18, height: th * 2 + 6, channels: 3, background: "#ffffff" } })
    .composite(tiles.map((t, i) => ({ input: t, left: (i % 4) * (tw + 6), top: Math.floor(i / 4) * (th + 6) })))
    .webp({ quality: 80 })
    .toFile(`${SHOTS}/${name}`);
}

async function rowShot(buffers, name) {
  const meta = await sharp(buffers[0]).metadata();
  const tw = Math.min(600, meta.width);
  const th = Math.round((tw * meta.height) / meta.width);
  const tiles = await Promise.all(buffers.map((s) => sharp(s).resize({ width: tw, height: th }).toBuffer()));
  await sharp({ create: { width: tw * buffers.length + 6 * (buffers.length - 1), height: th, channels: 3, background: "#ffffff" } })
    .composite(tiles.map((t, i) => ({ input: t, left: i * (tw + 6), top: 0 })))
    .webp({ quality: 80 })
    .toFile(`${SHOTS}/${name}`);
}

for (const v of VIEWS) {
  const ctx = await browser.newContext({ viewport: { width: v.w, height: v.h }, deviceScaleFactor: v.dsf, isMobile: v.mobile, hasTouch: v.mobile });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  await check(`${v.w}: 손잡이 0%(후 사진 전체) · 반짝임(0.3초 × 10번)`, async () => {
    const frame = await openFrame(page);
    await page.waitForTimeout(1200);
    await setHandle(page, frame, 0);
    await page.mouse.move(0, 0);
    await page.waitForTimeout(800);
    const canvas = frame.locator("canvas[data-sparkle]");
    const list = [];
    for (let i = 0; i < 10; i++) {
      list.push(await sample(canvas, "zero"));
      await page.waitForTimeout(300);
    }
    const counts = list.map((x) => x.count);
    const avg = counts.reduce((s, x) => s + x, 0) / counts.length;
    const any = Math.max(...list.map((x) => x.any));
    const strong = list.reduce((s, x) => s + x.strong, 0) / list.length;
    const near = Math.min(...list.map((x) => x.near));
    const far = Math.max(...list.map((x) => x.far));
    const diffs = list.map((x) => x.diff).filter((x) => x >= 0);
    const diff = diffs.reduce((s, x) => s + x, 0) / diffs.length;
    numbers.push({ w: v.w, at: 0, counts, avg, any, strong, near, far, diff, canvas: `${list[0].W}×${list[0].H}` });
    const text = `덩어리 장면마다 ${Math.min(...counts)}–${Math.max(...counts)}(평균 ${avg.toFixed(1)}) · 면적 ${pct(any, 3)}(가장 클 때, ≥0.30 은 ${pct(strong, 3)}) · 줄눈 1% 안 ${pct(near, 1)}(가장 먼 ${(far * 100).toFixed(2)}%) · 변화 ${diff.toFixed(1)}/255 · 캔버스 ${list[0].W}×${list[0].H}`;
    assert.ok(avg >= v.count[0] && avg <= v.count[1], `평균 ${avg.toFixed(1)} (${v.count.join("–")}) · ${text}`);
    assert.ok(any <= LIMITS.area, `면적 ${pct(any, 3)} (≤0.5%) · ${text}`);
    assert.ok(near >= LIMITS.near, `줄눈 1% 안 ${pct(near, 1)} (≥95%) · ${text}`);
    assert.ok(diff > 0, `변화 없음 · ${text}`);
    if (SHOTS) await stripShot(page, frame, `${PREFIX}-grout-strip-${v.w}.webp`);
    return text;
  });

  await check(`${v.w}: 손잡이 100%(전 사진 전체) · 반짝임 픽셀 0, 50% 면 후 쪽에만`, async () => {
    const frame = await openFrame(page);
    await page.waitForTimeout(1200);
    const canvas = frame.locator("canvas[data-sparkle]");
    await setHandle(page, frame, 100);
    await page.mouse.move(0, 0);
    const full = [];
    for (let i = 0; i < 4; i++) {
      await page.waitForTimeout(300);
      full.push(await sample(canvas, "hundred"));
    }
    const px = Math.max(...full.map((x) => x.any));
    assert.equal(px, 0, `손잡이 100% 에서 반짝임 ${pct(px, 4)}`);
    await setHandle(page, frame, 50);
    await page.mouse.move(0, 0);
    await page.waitForTimeout(400);
    const half = await sample(canvas, "fifty");
    assert.ok(half.minX >= 0.5, `손잡이 50% 왼쪽에 반짝임(가장 왼쪽 ${half.minX.toFixed(3)})`);
    numbers.push({ w: v.w, at: 100, px, at50: { count: half.count, minX: half.minX } });
    if (SHOTS) {
      const shots = [];
      for (const at of [0, 50, 100]) {
        await setHandle(page, frame, at);
        await page.mouse.move(0, 0);
        await page.waitForTimeout(400);
        shots.push(await frame.screenshot());
      }
      await rowShot(shots, `${PREFIX}-grout-0-50-100-${v.w}.webp`);
    }
    return `100%: 0 픽셀(0.3초 × 4번) · 50%: ${half.count}개, 가장 왼쪽 x ${half.minX.toFixed(3)}`;
  });

  await check(`${v.w}: 표시 '${KIND}' · 안내 문장 · 대체 텍스트 그대로, 캔버스는 aria-hidden`, async () => {
    const frame = await openFrame(page);
    assert.equal((await frame.locator("[data-ba-kind]").innerText()).trim(), KIND);
    assert.equal((await page.locator("#before-after [data-ba-note]").innerText()).trim(), NOTE);
    const alts = await frame.locator("img").evaluateAll((els) => els.map((e) => e.alt));
    assert.deepEqual(alts, ALTS);
    assert.equal(await frame.locator("canvas[data-sparkle]").getAttribute("aria-hidden"), "true");
    // 반짝임은 잘리는 전 층 밖(후 사진 위)
    assert.ok(await frame.locator("canvas[data-sparkle]").evaluate((c) => !c.closest("[style*='clip-path']")));
    return `${KIND} · ${alts.join(" / ")}`;
  });

  await check(`${v.w}: 화면 밖이면 그리기를 멈춘다`, async () => {
    const frame = await openFrame(page);
    const canvas = frame.locator("canvas[data-sparkle]");
    await page.waitForTimeout(800);
    await setHandle(page, frame, 0);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(500);
    await sample(canvas, "offscreen");
    await page.waitForTimeout(800);
    const r = await sample(canvas, "offscreen");
    assert.equal(r.diff, 0, `화면 밖에서 바뀜 ${r.diff}`);
    return "화면 밖 0.8초 동안 변화 0";
  });

  await check(`${v.w}: 콘솔 에러 0`, async () => {
    assert.deepEqual(errors, []);
    return "0";
  });
  await ctx.close();

  // 움직임 줄이기: 멈춘 빛 점 10 – 16개
  const rctx = await browser.newContext({ viewport: { width: v.w, height: v.h }, deviceScaleFactor: v.dsf, isMobile: v.mobile, hasTouch: v.mobile, reducedMotion: "reduce" });
  const rpage = await rctx.newPage();
  await check(`${v.w}: 움직임 줄이기 · 손잡이 0% — 멈춘 반짝임 10 – 16개`, async () => {
    const frame = await openFrame(rpage);
    await rpage.waitForTimeout(800);
    await setHandle(rpage, frame, 0);
    await rpage.mouse.move(0, 0);
    await rpage.waitForTimeout(300);
    const canvas = frame.locator("canvas[data-sparkle]");
    await sample(canvas, "reduced");
    await rpage.waitForTimeout(800);
    const r = await sample(canvas, "reduced");
    assert.ok(r.count >= LIMITS.still[0] && r.count <= LIMITS.still[1], `${r.count}개`);
    assert.equal(r.diff, 0, "멈춘 장면");
    assert.ok(r.near >= LIMITS.near, `줄눈 1% 안 ${pct(r.near, 1)}`);
    numbers.push({ w: v.w, reduced: { count: r.count, diff: r.diff, near: r.near } });
    if (SHOTS) {
      const zero = await frame.screenshot();
      await setHandle(rpage, frame, 50);
      await rpage.mouse.move(0, 0);
      await rpage.waitForTimeout(300);
      await rowShot([zero, await frame.screenshot()], `${PREFIX}-grout-reduced-${v.w}.webp`);
    }
    return `${r.count}개 · 변화 0 · 줄눈 1% 안 ${pct(r.near, 1)}`;
  });
  await rctx.close();
}

// 성능: 휴대폰 흉내 + CPU 4배 느리게. 반짝임을 그린 장면(rAF 한 번)의 시간을 잰다
await check(`성능: 휴대폰 · CPU 4배 느리게에서 반짝임 장면 평균 ${LIMITS.perfMs}ms 이하`, async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => {
    const times = [];
    window.__sparkleFrames = times;
    let drew = false;
    const clear = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      if (this.canvas?.hasAttribute?.("data-sparkle")) drew = true;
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
  await page.waitForTimeout(1500);
  await setHandle(page, frame, 0);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.evaluate(() => (window.__sparkleFrames.length = 0));
  await page.waitForTimeout(5000);
  const t = await page.evaluate(() => window.__sparkleFrames.slice());
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  await ctx.close();
  assert.ok(t.length >= 40, `장면 ${t.length}개(5초)`);
  const avg = t.reduce((s, x) => s + x, 0) / t.length;
  const p95 = t.slice().sort((a, b) => a - b)[Math.floor(t.length * 0.95)];
  numbers.push({ perf: { frames: t.length, avg, p95 } });
  assert.ok(avg <= LIMITS.perfMs, `평균 ${avg.toFixed(2)}ms`);
  return `5초 동안 ${t.length}장면(약 ${(t.length / 5).toFixed(0)}fps) · 평균 ${avg.toFixed(2)}ms · 95% ${p95.toFixed(2)}ms`;
});

await browser.close();
console.log(`\n대상: ${BASE}/grout\n`);
console.log("| 무엇을 | 결과 | 값 |\n| --- | --- | --- |");
console.log(rows.join("\n"));
if (process.env.JSON_OUT) {
  const { writeFileSync } = await import("node:fs");
  writeFileSync(process.env.JSON_OUT, JSON.stringify(numbers, null, 2));
}
if (failed) process.exit(1);
