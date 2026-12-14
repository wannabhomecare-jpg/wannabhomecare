/**
 * Phase 4e · 메타 픽셀 — 격리 서버 시험(메타에는 아무것도 보내지 않는다: 이 서버에서는 픽셀을 싣지 않고, 메타 주소 요청은 모두 막고 센다).
 *
 *  1. 관리자 › 사이트 설정 › 광고 픽셀: 메뉴 · 처음 값(켬 · 1038314261861352) · 스크립트를 붙여넣는 칸 없음
 *  2. 틀린 ID(글자 · 스크립트 · 주소 · 14자리 · 17자리) → 안내 · 저장 안 함
 *  3. 끄기 + 15자리 → 저장 · 새로 고침해도 그대로 · 켜기 + 16자리로 되돌림
 *  4. 4번 연속 저장 × 3 — 단추가 다시 눌리고 저장 횟수가 맞다(useSaving)
 *  5. 격리 서버 공개 화면(/ · /privacy) · 관리자 화면: HTML 에 메타 코드 없음 · 메타 주소 요청 0(사람 브라우저처럼 webdriver 를 끈 창에서도)
 *  6. Lead: 대신 세운 fbq 로 견적 접수 완료 때 한 번 · 서비스 이름만 · 새로 고침하면 다시 안 보냄(시험 접수, 끝나면 지움)
 *  7. 방침 화면: 8절 '자동 수집 장치와 행태정보' · 국외 이전 표의 Meta · 시행일
 *
 * 값을 쓰는 시험이다 — 격리 서버(SITE_CONTENT_NS=e2e)에서만 돈다. 'e2e:meta_pixel' 키와 시험 접수만 만들고 끝나면 지운다.
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import sharp from "sharp";
import { adminClient, assertWriteTarget, newTestQuoteCount, nsKey, TEST_PHONE, testQuoteIds } from "./lib/isolation.mjs";
import { hydrated, login } from "./lib/repeat.mjs";

const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
await assertWriteTarget(BASE);
const PW = process.env.ADMIN_PASSWORD;
if (!PW) {
  console.error("ADMIN_PASSWORD 가 없어 멈춤");
  process.exit(2);
}
const sb = adminClient();
// 시험 전부터 있던 시험 번호 줄(사람이 넣은 시험 접수)은 세지도 지우지도 않는다(Phase 4h)
const KEEP = await testQuoteIds(sb);
const DEFAULT_ID = "1038314261861352";
const NAME = `시험픽셀${Date.now().toString().slice(-5)}`;
const META = /(^|\.)(facebook\.com|facebook\.net|fbcdn\.net|instagram\.com)$/i;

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
async function until(fn, ms = 15000, step = 200) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    last = await fn().catch((e) => `오류 ${e.message}`);
    if (last === true) return;
    await sleep(step);
  }
  throw new Error(`시간 안에 되지 않음: ${last}`);
}
const readNs = async () => (await sb.from("site_content").select("value").eq("key", nsKey("meta_pixel")).maybeSingle()).data?.value;
const original = await readNs();
await sb.from("site_content").delete().eq("key", nsKey("meta_pixel"));

const browser = await chromium.launch({ args: ["--disable-blink-features=AutomationControlled"] });
const errors = [];
const metaRequests = [];
function watch(page, where) {
  page.on("pageerror", (e) => errors.push(`${where} ${String(e).slice(0, 160)}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${where} console ${m.text().slice(0, 160)}`));
}
async function guard(ctx, where) {
  await ctx.route("**/api/visit", (r) => r.fulfill({ status: 204, body: "" }));
  await ctx.route(
    (u) => META.test(u.hostname),
    (r) => {
      metaRequests.push(`${where} ${new URL(r.request().url()).hostname}`);
      return r.abort();
    },
  );
}

try {
  const admin = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, reducedMotion: "reduce" });
  await guard(admin, "관리자");
  const ap = await admin.newPage();
  watch(ap, "관리자");
  await login(ap, BASE, PW);
  const openPixel = async () => {
    await ap.goto(`${BASE}/admin/pixel`, { waitUntil: "load" });
    await hydrated(ap, "[data-pixel-save]");
  };
  const save = async () => {
    const before = Number(await ap.locator("[data-pixel-form]").getAttribute("data-pixel-saves"));
    const t0 = Date.now();
    await ap.locator("[data-pixel-save]").click();
    return { before, t0 };
  };

  await check("1. 관리자 › 사이트 설정 › 광고 픽셀: 메뉴 · 처음 값 켬 · 1038314261861352 · 붙여넣는 칸 없음", async () => {
    await openPixel();
    const nav = ap.locator('a[href="/admin/pixel"]');
    assert.ok((await nav.count()) >= 1, "메뉴");
    assert.equal(await ap.locator("h1").innerText(), "광고 픽셀");
    assert.equal(await ap.locator("[data-pixel-switch]").isChecked(), true);
    assert.equal(await ap.locator("[data-pixel-id]").inputValue(), DEFAULT_ID);
    assert.equal((await ap.locator("[data-pixel-now]").innerText()).trim(), `지금: 켜짐 · ID ${DEFAULT_ID}`);
    assert.equal(await ap.locator("main textarea").count(), 0, "붙여넣는 칸(textarea)");
    assert.equal(await ap.locator("main input").count(), 2, "입력 칸은 스위치 · ID 둘뿐");
    assert.ok((await ap.locator("main").innerText()).includes("메타 픽셀 켜기"));
    assert.equal(await ap.locator("[data-pixel-save]").innerText(), "저장");
    // Phase 4h: 데이터 세트 ID 안내
    assert.equal(
      (await ap.locator("[data-pixel-dataset-note]").innerText()).trim(),
      "메타 이벤트 관리자의 데이터 세트 ID 와 같아야 합니다. 다르면 광고에서 '리드'가 보이지 않습니다.",
    );
    // 캡처(격리 서버의 관리자 화면 — 공개 번호인 픽셀 ID 말고는 값이 없다)
    const dir = process.env.E2E_PIXEL_SHOTS ?? "docs/reports/phase-4e";
    mkdirSync(dir, { recursive: true });
    await sharp(await ap.screenshot({ fullPage: true })).webp({ quality: 80 }).toFile(`${dir}/pixel-admin-390.webp`);
    return "켬 · 16자리 · 입력 2칸(스위치 · ID) · 저장 단추 · 데이터 세트 안내 · 캡처 pixel-admin-390.webp";
  });

  await check("2. 틀린 ID(글자 · 스크립트 · 주소 · 14자리 · 17자리) → 안내 · 저장 안 함", async () => {
    const out = [];
    for (const bad of ["abc", "<script>fbq('init','1')</script>", "https://connect.facebook.net/en_US/fbevents.js", "12345678901234", "12345678901234567"]) {
      await ap.locator("[data-pixel-id]").fill(bad);
      await ap.locator("[data-pixel-save]").click();
      await until(async () => (await ap.locator("[data-pixel-id]").getAttribute("aria-invalid")) === "true");
      const hint = (await ap.locator("[data-pixel-hint]").innerText()).trim();
      assert.ok(/숫자/.test(hint), hint);
      assert.equal(await readNs(), undefined, "틀린 값이 저장됨");
      out.push(hint.slice(0, 18));
    }
    return [...new Set(out)].join(" / ");
  });

  await check("3. 끄기 + 15자리 저장 → 새로 고침해도 그대로 → 켜기 + 16자리로 되돌림", async () => {
    await ap.locator("[data-pixel-id]").fill("123456789012345");
    await ap.locator("[data-pixel-switch]").uncheck();
    const s = await save();
    await until(async () => Number(await ap.locator("[data-pixel-form]").getAttribute("data-pixel-saves")) === s.before + 1);
    assert.deepEqual(await readNs(), { enabled: false, id: "123456789012345" });
    assert.ok((await ap.locator("[data-pixel-message]").innerText()).includes("불러오지 않습니다"));
    await openPixel();
    assert.equal(await ap.locator("[data-pixel-switch]").isChecked(), false);
    assert.equal(await ap.locator("[data-pixel-id]").inputValue(), "123456789012345");
    assert.equal((await ap.locator("[data-pixel-now]").innerText()).trim(), "지금: 꺼짐");
    await ap.locator("[data-pixel-id]").fill(DEFAULT_ID);
    await ap.locator("[data-pixel-switch]").check();
    const s2 = await save();
    await until(async () => Number(await ap.locator("[data-pixel-form]").getAttribute("data-pixel-saves")) === s2.before + 1);
    assert.deepEqual(await readNs(), { enabled: true, id: DEFAULT_ID });
    return `저장 ${Date.now() - s2.t0}ms · 끔 → 켬 · 값 그대로`;
  });

  await check("4. 4번 연속 저장 × 3 — 매번 단추가 다시 눌리고 저장 횟수 · 값이 맞다", async () => {
    let max = 0;
    for (let round = 1; round <= 3; round++) {
      await openPixel();
      for (let i = 0; i < 4; i++) {
        const on = i % 2 === 0;
        await ap.locator("[data-pixel-switch]").setChecked(!on);
        const s = await save();
        await until(async () => Number(await ap.locator("[data-pixel-form]").getAttribute("data-pixel-saves")) === s.before + 1 && (await ap.locator("[data-pixel-save]").isEnabled()), 15000);
        max = Math.max(max, Date.now() - s.t0);
        assert.equal((await readNs())?.enabled, !on, `${round}회 ${i + 1}번째 값`);
      }
    }
    assert.deepEqual(await readNs(), { enabled: true, id: DEFAULT_ID });
    return `12번 저장 · 가장 긴 저장 ${max}ms · 마지막 값 켬`;
  });

  await check("5. 격리 서버 공개 화면 · 관리자 화면: 메타 코드 없음 · 메타 주소 요청 0(webdriver 끈 창)", async () => {
    const out = [];
    for (const path of ["/", "/privacy", "/kirby"]) {
      const html = await (await fetch(`${BASE}${path}?px=${Date.now()}`)).text();
      assert.ok(!/fbevents|connect\.facebook\.net|id="meta-pixel"|autoConfig/.test(html), `${path} HTML 에 메타 코드`);
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await guard(ctx, path);
      const page = await ctx.newPage();
      watch(page, path);
      await page.goto(`${BASE}${path}`, { waitUntil: "load" });
      assert.equal(await page.evaluate(() => navigator.webdriver), false, "webdriver 가 꺼지지 않음");
      await page.waitForTimeout(2500);
      assert.equal(await page.evaluate(() => typeof window.fbq), "undefined", `${path} fbq`);
      await ctx.close();
      out.push(path);
    }
    const adminHtml = await ap.content();
    assert.ok(!/fbevents|connect\.facebook\.net/.test(adminHtml), "관리자 HTML 에 메타 코드");
    assert.deepEqual(metaRequests, []);
    return `${out.join(" · ")} · 관리자: 코드 0 · 요청 0`;
  });

  await check("6. Lead: 견적 접수 완료 때 한 번 · 서비스 이름만 · 새로 고침하면 다시 안 보냄", async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", extraHTTPHeaders: { "x-forwarded-for": "198.51.100.46" } });
    await guard(ctx, "Lead");
    // 격리 서버에는 픽셀이 없으니 fbq 를 대신 세워 부른 값만 적는다(메타로 가지 않는다)
    await ctx.addInitScript(() => {
      const w = window;
      w.__fbqCalls = JSON.parse(sessionStorage.getItem("__fbqCalls") || "[]");
      w.fbq = (...a) => {
        w.__fbqCalls.push(a);
        sessionStorage.setItem("__fbqCalls", JSON.stringify(w.__fbqCalls));
      };
    });
    const page = await ctx.newPage();
    watch(page, "Lead");
    const q = page.locator("#quote");
    const ask = (t) => q.locator("h3").filter({ hasText: t }).waitFor({ timeout: 15000 });
    await page.goto(`${BASE}/?px=lead#quote`, { waitUntil: "load" });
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
    const beforeSubmit = await page.evaluate(() => window.__fbqCalls.length);
    assert.equal(beforeSubmit, 0, "접수 전에 fbq 를 부름");
    await q.getByRole("button", { name: "견적 요청하기" }).click();
    await ask("접수되었습니다");
    await page.waitForTimeout(800);
    const calls = await page.evaluate(() => window.__fbqCalls);
    assert.deepEqual(calls, [["track", "Lead", { content_name: "에어컨청소" }]]);
    const text = JSON.stringify(calls);
    for (const pii of [NAME, TEST_PHONE, "01000000000", "시험아파트", "중구", "날짜 미정"]) assert.ok(!text.includes(pii), `Lead 에 ${pii}`);
    await page.reload({ waitUntil: "load" });
    await page.waitForTimeout(1500);
    assert.equal(await page.evaluate(() => window.__fbqCalls.length), 1, "새로 고침 뒤 Lead 를 다시 보냄");
    await ctx.close();
    const { data } = await sb.from("quote_requests").select("id, visible_on_board").eq("phone", TEST_PHONE).eq("customer_name", NAME);
    assert.equal(data?.length, 1, "시험 접수 저장");
    assert.equal(data[0].visible_on_board, false);
    return "fbq('track','Lead',{content_name:'에어컨청소'}) 한 번 · 개인정보 0 · 새로 고침 뒤 0";
  });

  await check("7. 방침 화면: 8절 '자동 수집 장치와 행태정보' · 국외 이전 표의 Meta · 시행일 2026-12-10 · 9절 문의처", async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await guard(ctx, "방침");
    const page = await ctx.newPage();
    watch(page, "방침");
    await page.goto(`${BASE}/privacy`, { waitUntil: "load" });
    const t = await page.locator("main").innerText();
    for (const w of ["시행일: 2026-12-10", "8. 자동 수집 장치와 행태정보", "메타 픽셀(Meta Pixel)", "Meta Platforms, Inc.", "거부하는 방법", "9. 문의처", "Meta 광고 기본 설정"]) assert.ok(t.includes(w), w);
    assert.equal(await page.locator('[data-overseas="Meta Platforms, Inc."]').count(), 1);
    await ctx.close();
    return "8절 · 국외 이전 Meta · 시행일 · 9절";
  });

  await check("메타 주소 요청 0 · 콘솔 오류 0", async () => {
    assert.deepEqual(metaRequests, []);
    assert.deepEqual(errors, []);
    return "0 · 0";
  });
  await admin.close();
} finally {
  const { data } = await sb.from("quote_requests").select("id").eq("phone", TEST_PHONE).eq("customer_name", NAME);
  if (data?.length) await sb.from("quote_requests").delete().in("id", data.map((r) => r.id));
  if (original === undefined) await sb.from("site_content").delete().eq("key", nsKey("meta_pixel"));
  else await sb.from("site_content").upsert({ key: nsKey("meta_pixel"), value: original }, { onConflict: "key" });
  const count = await newTestQuoteCount(sb, KEEP);
  rows.push(`| 정리: 시험 접수 · 'e2e:meta_pixel' | ${count === 0 ? "통과" : "실패"} | 지운 접수 ${data?.length ?? 0} · 남은 시험 접수 ${count} |`);
  if (count !== 0) failed = true;
  await browser.close();
}
console.log(`\n메타 픽셀 · 격리 서버(${BASE})\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
process.exit(failed ? 1 : 0);
