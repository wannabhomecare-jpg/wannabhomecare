/**
 * Phase 4g 2단계 — 메타 픽셀이 늦게 떠도 Lead 가 한 번만 가고, fbclid 유입이 화면 이동 뒤에도 남는지(격리 서버).
 *
 * 메타에는 아무것도 보내지 않는다:
 *  - 격리 서버는 E2E_PIXEL=1 일 때 시험 ID(100000000000001)와 가짜 라이브러리 주소(/e2e-fake/pixel-lib.js)만 싣는다.
 *    시험 창이 표시(window.__E2E_PIXEL__)를 세운 창에서만 돈다. 메타 코드(fbevents.js) · 메타 주소는 쓰지 않는다.
 *  - 이 시험은 가짜 라이브러리를 가로채 10초 넘게 늦게 준다. 메타 주소(facebook.com · facebook.net …) 요청은 모두 막고 센다(0 이어야 한다).
 * 값을 쓰는 시험이다 — 격리 서버(SITE_CONTENT_NS=e2e)에서만 돈다. 시험 접수 하나(공개 목록에 안 보이는 줄)를 만들고 끝나면 지운다.
 *
 * 확인
 *  1. 가짜 메타 코드를 10초 넘게 늦춘 채 견적 접수 성공 → 성공 때는 대기열에 Lead 1개 · 메타 코드가 뜬 뒤 처리된 Lead 1번(서비스 이름만) ·
 *     대기열 순서(자동 설정 끄기 → init(고급 매칭 없음) → PageView)
 *  2. 성공 화면 새로 고침 → 메타 코드가 다시 떠도 Lead 0번
 *  3. /?fbclid=… 로 들어와 메타 코드가 뜨기 전에 /kirby 로 옮김 → _fbc 쿠키(fb.1.<밀리초>.<fbclid 그대로>)가 남고, 메타 코드가 뜰 때 그 값을 읽는다
 *  4. 메타 주소 요청 0 · 콘솔 오류 0
 * 실행: node --env-file=.env.local tests/e2e/run-isolated.mjs --only=pixel-late
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { adminClient, assertWriteTarget, newTestQuoteCount, TEST_PHONE, testQuoteIds } from "./lib/isolation.mjs";

const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
await assertWriteTarget(BASE);
const sb = adminClient();
// 시험 전부터 있던 시험 번호 줄(사람이 넣은 시험 접수)은 세지도 지우지도 않는다(Phase 4h)
const KEEP = await testQuoteIds(sb);
const NAME = `시험늦은픽셀${Date.now().toString().slice(-5)}`;
const DELAY_MS = 10_000;
const TEST_ID = "100000000000001";
const FBCLID = "TEST_4g-AbC";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const META = /(^|\.)(facebook\.com|facebook\.net|fbcdn\.net|instagram\.com)$/i;

// 가짜 메타 코드: 대기열을 차례로 적고, 그 뒤 부름도 적는다. 뜬 때의 주소 · _fbc 쿠키를 적는다
const FAKE_LIB = `(function(){var f=window.fbq;var log=window.__pixelLog=[];var cp=function(a){return JSON.parse(JSON.stringify(Array.prototype.slice.call(a)))};
f.callMethod=function(){log.push(cp(arguments))};var q=f.queue||[];for(var i=0;i<q.length;i++)log.push(cp(q[i]));f.queue=[];
window.__pixelLoadedAt=Date.now();window.__pixelUrlAtLoad=location.href;var m=document.cookie.match(/(?:^|; )_fbc=([^;]+)/);window.__pixelFbcAtLoad=m?m[1]:null;})();`;

const rows = [];
let failed = false;
async function check(name, fn) {
  try {
    rows.push(`| ${name} | 통과 | ${(await fn()) ?? ""} |`);
  } catch (e) {
    failed = true;
    rows.push(`| ${name} | 실패 | ${String(e?.message ?? e).replace(/\s+/g, " ").slice(0, 300)} |`);
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 30000, step = 200) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    last = await fn().catch((e) => `오류 ${e.message}`);
    if (last === true) return;
    await sleep(step);
  }
  throw new Error(`시간 안에 되지 않음: ${last}`);
}

const browser = await chromium.launch();
const errors = [];
const metaRequests = [];
const libRequests = [];

/** 시험 창: 시험 표시 · 메타 주소 막기 · 가짜 메타 코드(요청 뒤 DELAY_MS 넘게, release 가 풀릴 때까지 늦춤) */
async function context(hold) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, userAgent: UA, reducedMotion: "reduce", extraHTTPHeaders: { "x-forwarded-for": "198.51.100.47" } });
  await ctx.addInitScript(() => {
    window.__E2E_PIXEL__ = true;
  });
  await ctx.route("**/api/visit", (r) => r.fulfill({ status: 204, body: "" }));
  await ctx.route(
    (u) => META.test(u.hostname),
    (r) => {
      metaRequests.push(new URL(r.request().url()).hostname);
      return r.abort();
    },
  );
  await ctx.route("**/e2e-fake/pixel-lib.js", async (r) => {
    const at = Date.now();
    libRequests.push(at);
    await sleep(DELAY_MS);
    if (hold) await hold.promise;
    await r.fulfill({ status: 200, contentType: "application/javascript", body: FAKE_LIB }).catch(() => {});
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
  page.on("console", (m) => m.type() === "error" && !/e2e-fake|Failed to load resource/.test(m.text()) && errors.push(`console ${m.text().slice(0, 160)}`));
  return { ctx, page };
}
const leadsIn = (log) => (log ?? []).filter((a) => a[0] === "track" && a[1] === "Lead");

async function submitQuote(page) {
  const q = page.locator("#quote");
  const ask = (t) => q.locator("h3").filter({ hasText: t }).waitFor({ timeout: 15000 });
  await ask("어떤 서비스가 필요하세요?");
  await q.getByRole("radio", { name: "에어컨청소", exact: false }).first().click();
  await ask("에어컨 종류와 대수");
  await q.getByRole("checkbox", { name: "벽걸이에어컨", exact: true }).click();
  await q.getByRole("button", { name: "다음" }).click();
  await ask("작업할 주소");
  await q.getByRole("button", { name: "서울", exact: true }).click();
  await q.getByRole("button", { name: "중구", exact: true }).click();
  await page.getByPlaceholder("아파트 이름, 동 · 호수").fill("시험아파트 101동 101호");
  await q.getByRole("button", { name: "다음" }).click();
  await ask("원하시는 날짜");
  await page.getByPlaceholder("예: 12월 8일").fill("날짜 미정");
  await q.getByRole("button", { name: "다음" }).click();
  await ask("성함과 휴대폰 번호");
  await page.getByPlaceholder("성함").fill(NAME);
  await page.getByPlaceholder("010-0000-0000").fill(TEST_PHONE);
  await page.getByRole("checkbox", { name: /개인정보 수집/ }).check();
  await q.getByRole("button", { name: "다음" }).click();
  await ask("특이사항");
  await q.getByRole("button", { name: "견적 요청하기" }).click();
  await ask("접수되었습니다");
}

try {
  let page1;
  let ctx1;
  await check("1. 메타 코드를 10초 넘게 늦춘 채 견적 접수 성공 → 대기열에 Lead 1개 → 메타 코드가 뜬 뒤 Lead 1번(서비스 이름만) · 대기열 순서", async () => {
    let release;
    const hold = { promise: new Promise((r) => (release = r)) };
    ({ ctx: ctx1, page: page1 } = await context(hold));
    const t0 = Date.now();
    await page1.goto(`${BASE}/?px=late#quote`, { waitUntil: "load" });
    await until(async () => (await page1.evaluate(() => typeof window.fbq)) === "function", 15000);
    await submitQuote(page1);
    const atSuccess = await page1.evaluate(() => ({
      loaded: typeof window.__pixelLoadedAt === "number",
      queue: (window.fbq?.queue ?? []).map((a) => JSON.parse(JSON.stringify(Array.prototype.slice.call(a)))),
    }));
    assert.equal(atSuccess.loaded, false, "성공 때 이미 메타 코드가 떠 있음(늦은 경우를 시험하지 못함)");
    assert.deepEqual(leadsIn(atSuccess.queue), [["track", "Lead", { content_name: "에어컨청소" }]], `성공 때 대기열의 Lead: ${JSON.stringify(leadsIn(atSuccess.queue))}`);
    assert.ok(libRequests.length >= 1, "메타 코드를 부르지 않음");
    const successAt = Date.now();
    release();
    await until(async () => page1.evaluate(() => typeof window.__pixelLoadedAt === "number"), DELAY_MS + 20000);
    await sleep(3000);
    const r = await page1.evaluate(() => ({ log: window.__pixelLog, loadedAt: window.__pixelLoadedAt }));
    const lateBy = Math.round((r.loadedAt - libRequests[0]) / 100) / 10;
    assert.ok(lateBy >= DELAY_MS / 1000, `메타 코드가 ${lateBy}초 만에 뜸`);
    assert.deepEqual(r.log.slice(0, 3), [["set", "autoConfig", false, TEST_ID], ["init", TEST_ID], ["track", "PageView"]], `대기열 순서: ${JSON.stringify(r.log.slice(0, 3))}`);
    assert.equal(r.log.filter((a) => a[0] === "init").length, 1);
    assert.equal(r.log.find((a) => a[0] === "init").length, 2, "init 에 고급 매칭 값");
    const leads = leadsIn(r.log);
    assert.deepEqual(leads, [["track", "Lead", { content_name: "에어컨청소" }]], `처리된 Lead: ${JSON.stringify(leads)}`);
    const text = JSON.stringify(r.log);
    for (const pii of [NAME, TEST_PHONE, "01000000000", "시험아파트", "중구", "날짜 미정"]) assert.ok(!text.includes(pii), `메타 코드로 간 값에 ${pii}`);
    return `접수 성공 ${Math.round((successAt - t0) / 100) / 10}초 · 그때 대기열 Lead 1 · 메타 코드는 요청 뒤 ${lateBy}초에 뜸 · 처리된 Lead 1(content_name 에어컨청소) · set autoConfig → init(값 2개) → PageView`;
  });

  await check("2. 성공 화면 새로 고침 → 메타 코드가 다시 떠도 Lead 0번", async () => {
    assert.ok(page1, "1번이 실패해 창이 없음");
    const before = libRequests.length;
    await page1.reload({ waitUntil: "load" });
    const done = await page1.locator("#quote h3").filter({ hasText: "접수되었습니다" }).count();
    assert.equal(done, 0, "새로 고침 뒤에도 완료 화면");
    await until(async () => page1.evaluate(() => typeof window.__pixelLoadedAt === "number"), DELAY_MS + 25000);
    await sleep(3000);
    const log = await page1.evaluate(() => window.__pixelLog);
    assert.equal(leadsIn(log).length, 0, `새로 고침 뒤 Lead ${leadsIn(log).length}번`);
    assert.ok(libRequests.length > before);
    await ctx1.close();
    return `새로 고침 뒤 처리된 부름 ${log.length}개(${log.map((a) => a[1]).join(" · ")}) · Lead 0`;
  });

  await check("3. /?fbclid=… 로 들어와 메타 코드가 뜨기 전에 /kirby 로 옮김 → _fbc 가 남고 메타 코드가 뜰 때 그 값을 읽는다", async () => {
    const { ctx, page } = await context(null);
    const t = Date.now();
    await page.goto(`${BASE}/?fbclid=${FBCLID}`, { waitUntil: "domcontentloaded" });
    await until(async () => (await page.evaluate(() => typeof window.fbq)) === "function", 15000);
    await page.locator('a[href="/kirby"]:visible').first().click();
    await page.waitForURL((u) => u.pathname === "/kirby", { timeout: 15000 });
    const early = await page.evaluate(() => ({ loaded: typeof window.__pixelLoadedAt === "number", cookie: document.cookie, url: location.href }));
    assert.equal(early.loaded, false, "옮기기 전에 메타 코드가 이미 떠 있음(늦은 경우를 시험하지 못함)");
    assert.ok(!early.url.includes("fbclid"), "옮긴 주소에 fbclid 가 남아 있음");
    const m = /(?:^|; )_fbc=(fb\.1\.(\d+)\.([^;]+))/.exec(early.cookie);
    assert.ok(m, `_fbc 쿠키 없음: ${early.cookie.replace(/=[^;]*/g, "=…")}`);
    assert.equal(m[3], FBCLID, "fbclid 를 고쳐 남김(대소문자 포함 그대로여야 한다)");
    const ms = Number(m[2]);
    assert.ok(ms >= t - 1000 && ms <= Date.now(), `만든 때(밀리초) ${ms}`);
    await until(async () => page.evaluate(() => typeof window.__pixelLoadedAt === "number"), DELAY_MS + 20000);
    const atLoad = await page.evaluate(() => ({ url: window.__pixelUrlAtLoad, fbc: window.__pixelFbcAtLoad }));
    assert.equal(new URL(atLoad.url).pathname, "/kirby");
    assert.equal(atLoad.fbc, m[1], "메타 코드가 뜰 때 _fbc 가 다름");
    // 같은 클릭으로 다시 들어와도 만든 때를 바꾸지 않는다
    await page.goto(`${BASE}/?fbclid=${FBCLID}`, { waitUntil: "load" });
    await sleep(1500);
    const again = /(?:^|; )_fbc=([^;]+)/.exec(await page.evaluate(() => document.cookie))?.[1];
    assert.equal(again, m[1], "같은 클릭인데 _fbc 를 새로 씀");
    await ctx.close();
    return `옮긴 뒤 주소 /kirby(fbclid 없음) · _fbc=fb.1.<밀리초>.${FBCLID} · 메타 코드가 뜰 때 같은 값 · 같은 클릭으로 다시 와도 그대로`;
  });

  await check("4. 메타 주소 요청 0 · 콘솔 오류 0", async () => {
    assert.deepEqual(metaRequests, []);
    assert.deepEqual(errors, []);
    return "0 · 0";
  });
} finally {
  const { data } = await sb.from("quote_requests").select("id").eq("phone", TEST_PHONE).eq("customer_name", NAME);
  if (data?.length) await sb.from("quote_requests").delete().in("id", data.map((r) => r.id));
  const count = await newTestQuoteCount(sb, KEEP);
  rows.push(`| 정리: 시험 접수 | ${count === 0 ? "통과" : "실패"} | 지운 접수 ${data?.length ?? 0} · 남은 시험 접수 ${count} |`);
  if (count !== 0) failed = true;
  await browser.close();
}
console.log(`\n메타 픽셀 늦은 로딩 · 격리 서버(${BASE})\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
process.exit(failed ? 1 : 0);
