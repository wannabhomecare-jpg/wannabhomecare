/**
 * Phase 4e 메타 픽셀 — 실제 주소 확인. 읽기만 한다: 견적을 보내지 않는다(Lead 시험 없음).
 * 메타로 가는 이벤트(facebook.com/tr 등)는 브라우저에서 막고 센다 — 메타에는 이벤트가 닿지 않는다.
 * 방문 숫자(/api/visit)도 막는다. 메타 코드(fbevents.js)와 픽셀 설정 파일은 받는다(그래야 실리는지 본다).
 *
 *  1. 사람 브라우저(webdriver 끔 · 휴대폰 UA): 메인에 메타 코드(script#meta-pixel → fbevents.js) · 그때 대기열이 자동 설정 끄기 → init → PageView(4g) · fbevents.js 받음
 *     · 첫 화면 PageView 1번 · id 가 관리자 값과 같음 · 사용자 정보(ud[...]) 없음
 *  2. 화면 이동(메뉴 링크 · 뒤로)마다 PageView 가 정확히 1번씩 는다 · 자동 이벤트(버튼 누름 등) 0
 *  3. 자동화 브라우저(webdriver 켬) · 봇 UA · 관리자 로그인 화면: 메타 코드 · 메타 요청 0
 * 실행: BASE_URL=https://wannabhomecare.com node --env-file=.env.local tests/e2e/live-pixel.mjs
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";

const BASE = (process.env.BASE_URL || "https://wannabhomecare.com").replace(/\/$/, "");
const ID = process.env.LIVE_PIXEL_ID || "1038314261861352";
const PHONE_UA = "Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const BOT_UA = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
const kst = () => new Date(Date.now() + 9 * 3600e3).toISOString().replace("T", " ").slice(0, 19);

const rows = [];
let failed = false;
async function check(name, fn) {
  const at = kst();
  try {
    rows.push(`| ${name} | 통과 | ${(await fn()) ?? ""} | ${at} |`);
  } catch (e) {
    failed = true;
    rows.push(`| ${name} | 실패 | ${String(e?.message ?? e).replace(/\s+/g, " ").slice(0, 300)} | ${at} |`);
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 메타 이벤트는 막고 적는다. 방문 숫자도 막는다 */
async function context(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, reducedMotion: "reduce", ...opts });
  const events = [];
  const loads = [];
  await ctx.route("**/api/visit", (r) => r.fulfill({ status: 204, body: "" }));
  await ctx.route(
    (u) => /(^|\.)facebook\.com$/i.test(u.hostname),
    (r) => {
      const u = new URL(r.request().url());
      const body = r.request().postData() ?? "";
      const params = new URLSearchParams(u.search);
      for (const [k, v] of new URLSearchParams(body)) params.append(k, v);
      events.push({ path: u.pathname, ev: params.get("ev"), id: params.get("id"), dl: params.get("dl"), keys: [...params.keys()] });
      return r.abort();
    },
  );
  ctx.on("request", (r) => {
    const u = r.url();
    if (/connect\.facebook\.net/.test(u)) loads.push(new URL(u).pathname);
  });
  // (Phase 4g) 메타 코드를 받으러 갈 때 그 창의 fbq 대기열(공식 기본 코드의 대기열)을 적는다 — 자동 설정 끄기가 init 앞인지 본다
  const queues = [];
  await ctx.route("**/en_US/fbevents.js", async (r) => {
    try {
      queues.push(await r.request().frame().evaluate(() => (window.fbq?.queue ?? []).map((a) => Array.prototype.slice.call(a).map(String))));
    } catch {
      queues.push(null);
    }
    await r.continue();
  });
  return { ctx, events, loads, queues };
}
const pageViews = (events) => events.filter((e) => e.path.startsWith("/tr") && e.ev === "PageView");
async function waitFor(fn, ms = 20000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return true;
    await sleep(250);
  }
  return false;
}

const human = await chromium.launch({ args: ["--disable-blink-features=AutomationControlled"] });
const robot = await chromium.launch();
try {
  const { ctx, events, loads, queues } = await context(human, { userAgent: PHONE_UA });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));

  await check("1. 사람 브라우저 메인: 기본 코드 · 자동 설정 끄기(init 앞) · fbevents.js · 첫 화면 PageView 1번 · 사용자 정보 없음", async () => {
    await page.goto(`${BASE}/?px=${Date.now()}`, { waitUntil: "load" });
    assert.equal(await page.evaluate(() => navigator.webdriver), false);
    assert.ok(await waitFor(async () => pageViews(events).length >= 1), "PageView 가 오지 않음");
    await sleep(2500);
    // Phase 4g: 대기열(fbq)은 화면이 뜨자마자, 메타 코드(script#meta-pixel → fbevents.js)는 늦게
    const src = await page.locator("script#meta-pixel").getAttribute("src");
    assert.ok(src?.endsWith("/en_US/fbevents.js"), `script#meta-pixel src ${src}`);
    assert.ok(queues[0], "메타 코드를 받을 때 대기열을 읽지 못함");
    assert.deepEqual(queues[0].slice(0, 3), [["set", "autoConfig", "false", ID], ["init", ID], ["track", "PageView"]], `대기열 ${JSON.stringify(queues[0])}`);
    assert.ok(loads.some((p) => p.endsWith("/fbevents.js")), "fbevents.js");
    const pv = pageViews(events);
    assert.equal(pv.length, 1, `첫 화면 PageView ${pv.length}번`);
    assert.equal(pv[0].id, ID);
    const all = events.flatMap((e) => e.keys);
    assert.ok(!all.some((k) => /^ud\[|^udff\[/.test(k)), `사용자 정보 칸: ${all.filter((k) => /^ud/.test(k)).join(",")}`);
    return `PageView 1 · id ${ID} · ud 칸 0 · 받은 메타 파일 ${[...new Set(loads)].map((p) => p.split("/").slice(-2).join("/")).join(", ").slice(0, 120)}`;
  });

  await check("2. 화면 이동(메뉴 링크 2번 · 뒤로 1번)마다 PageView 1번씩 · 자동 이벤트 0", async () => {
    const counts = [pageViews(events).length];
    const go = async (action) => {
      const before = pageViews(events).length;
      await action();
      assert.ok(await waitFor(async () => pageViews(events).length > before, 15000), "이동 뒤 PageView 가 오지 않음");
      await sleep(2500);
      counts.push(pageViews(events).length);
      assert.equal(counts.at(-1) - counts.at(-2), 1, `한 번 이동에 PageView ${counts.at(-1) - counts.at(-2)}번`);
    };
    const nav = async (href) => {
      const link = page.locator(`header a[href="${href}"], a[href="${href}"]`).first();
      if (!(await link.isVisible().catch(() => false))) {
        const menu = page.getByRole("button", { name: /메뉴/ }).first();
        if (await menu.isVisible().catch(() => false)) await menu.click();
      }
      await page.locator(`a[href="${href}"]:visible`).first().click();
      await page.waitForURL((u) => u.pathname === href, { timeout: 15000 });
    };
    await go(() => nav("/kirby"));
    await go(() => nav("/grout"));
    await go(async () => {
      await page.goBack();
      await page.waitForURL((u) => u.pathname === "/kirby", { timeout: 15000 });
    });
    const paths = pageViews(events).map((e) => (e.dl ? new URL(e.dl).pathname : "?"));
    const other = events.filter((e) => e.path.startsWith("/tr") && e.ev && e.ev !== "PageView");
    assert.deepEqual(other.map((e) => e.ev), [], "자동 이벤트(버튼 누름 · 화면 정보 등)");
    assert.equal(await page.evaluate(() => document.querySelectorAll("script#meta-pixel").length), 1, "기본 코드가 두 번 실림");
    assert.deepEqual(errors, []);
    return `PageView ${counts.join(" → ")} (${paths.join(" → ")}) · 다른 이벤트 0`;
  });
  await ctx.close();

  await check("3. 자동화 브라우저(webdriver 켬) · 봇 UA · 관리자 로그인 화면: 메타 코드 · 메타 요청 0", async () => {
    const out = [];
    for (const [label, browser, opts, path] of [
      ["webdriver 켬", robot, { userAgent: PHONE_UA }, "/"],
      ["봇 UA", human, { userAgent: BOT_UA }, "/"],
      ["관리자 로그인", human, { userAgent: PHONE_UA }, "/admin/login"],
      ["webdriver 켬 /privacy", robot, {}, "/privacy"],
    ]) {
      const c = await context(browser, opts);
      const p = await c.ctx.newPage();
      await p.goto(`${BASE}${path}${path.includes("?") ? "&" : "?"}px=${Date.now()}`, { waitUntil: "load" });
      await sleep(4000);
      const scripts = await p.locator("script#meta-pixel").count();
      const fbq = await p.evaluate(() => typeof window.fbq);
      assert.equal(scripts, 0, `${label}: 기본 코드`);
      assert.equal(fbq, "undefined", `${label}: fbq`);
      assert.equal(c.loads.length + c.events.length, 0, `${label}: 메타 요청 ${c.loads.length + c.events.length}`);
      out.push(label);
      await c.ctx.close();
    }
    return `${out.join(" · ")}: 코드 0 · 요청 0`;
  });
} finally {
  await human.close();
  await robot.close();
}
console.log(`\n메타 픽셀 · 실제 주소 읽기만(${BASE}) · 메타 이벤트는 막음 · 견적 접수 없음\n| 무엇을 | 결과 | 값 | 시각(KST) |\n| --- | --- | --- | --- |\n${rows.join("\n")}`);
process.exit(failed ? 1 : 0);
