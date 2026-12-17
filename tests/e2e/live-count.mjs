/**
 * Phase 7c — 견적 현황을 실제 숫자로(격리 서버).
 *
 * 값을 쓰는 시험이다 — 격리 서버(SITE_CONTENT_NS=e2e · E2E_PRODUCTION=1)에서만 돈다. 격리 서버의 숫자 · 목록은 격리 시험 번호(010-0000-0001)의 접수만 센다.
 * 실제 주소의 숫자 · 목록은 이 번호를 세지 않으므로 시험이 실제 주소가 읽는 값을 바꾸지 않는다. 접수 시각을 만들거나 바꾸지 않는다
 * ('48시간이 지난 뒤'는 브라우저 시계만 앞으로 돌려 본다). 끝나면 이 시험이 넣은 접수 · 직접 넣기 시험 줄만 지운다.
 *
 * 확인
 *  1. 시작: 격리 시험 접수가 없으면 견적 시작 카드(숫자 0건을 보이지 않는다)
 *  2. 직접 넣은 줄(시험 표시)은 공개 화면 · /api/board 에 0줄 · 숫자에도 없음
 *  3. 새 접수(폼) 뒤: 목록 + 숫자 한 줄(1440 · 390) · /api/board 의 total = 숫자 · 줄 6개 열
 *  4. 조용할 때(브라우저 시계 +49시간 · +8일): 숫자 카드만(목록 0줄) · 글자 · [30초 무료 견적] → /#quote
 *  5. 관리자 '실제 문의 아님' 켬 → 숫자 · 목록 · 대시보드(손님이 보는 숫자 · 오늘 들어온 견적 · 견적접수) · '어디서 오셨나'가 함께 줄어든다 · 목록 표시 · 노출 잠김
 *  6. 다시 끔 → 모두 되돌아온다
 *  7. 스위치를 끄면 숫자 카드와 목록이 모두 숨는다 → 다시 켜면 목록 + 숫자
 *  8. 관리자 실시간 현황판: '직접 넣기' 입력 칸 없이 안내 한 줄 · 메인 미리보기 안내
 *  9. 화면 오류 0
 * 실행: node --env-file=.env.local tests/e2e/run-isolated.mjs --only=live-count
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { adminClient, assertWriteTarget, E2E_PHONE, newTestQuoteCount, nsKey, TEST_STATS_DAY, testQuoteIds } from "./lib/isolation.mjs";
import { login, open as openAdmin } from "./lib/repeat.mjs";
import { readBoard, REAL_TIME } from "./lib/board-flow.mjs";

const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
await assertWriteTarget(BASE);
const PW = process.env.ADMIN_PASSWORD;
if (!PW) {
  console.error("ADMIN_PASSWORD 가 없어 멈춤");
  process.exit(2);
}
const sb = adminClient();
const KEEP = await testQuoteIds(sb);
const startedAt = new Date().toISOString();
const NAME = `시험숫자${Date.now().toString().slice(-5)}`;
// 봇으로 세지 않는 보통 크롬 · 이 시험만의 주소(접수 횟수 제한을 다른 시험과 나눠 쓰지 않게)
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const XFF = { "x-forwarded-for": "198.51.100.44" };
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const MANUAL_RETIRED = "이제 홈페이지 목록에는 홈페이지로 들어온 실제 견적만 보입니다. 따로 넣지 않으셔도 됩니다.";
const totalLine = (n) => `지금까지 홈페이지로 받은 견적 문의 ${n}건`;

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
async function until(fn, ms = 60000, step = 500) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    last = await fn().catch((e) => `오류 ${e.message}`);
    if (last === true || (last && typeof last === "object" && last.ok)) return last;
    await sleep(step);
  }
  throw new Error(`시간 안에 되지 않음: ${typeof last === "object" ? JSON.stringify(last) : last}`);
}

/** 격리 서버의 숫자(격리 시험 번호 · 실제 문의 아님 아님) */
const e2eTotal = async () => (await sb.from("quote_requests").select("id", { count: "exact", head: true }).eq("phone", E2E_PHONE).eq("not_real", false)).count ?? 0;
const readKey = async (key) => (await sb.from("site_content").select("value").eq("key", nsKey(key)).maybeSingle()).data?.value ?? null;
const apiBoard = async () => (await fetch(`${BASE}/api/board?t=${Date.now()}`, { cache: "no-store" })).json();

const browser = await chromium.launch();
const errors = [];
async function newPage(width, { clockAt = null, motion = "reduce" } = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height: width < 600 ? 844 : 900 },
    ...(width < 600 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { userAgent: UA }),
    reducedMotion: motion,
    extraHTTPHeaders: XFF,
  });
  if (clockAt) await ctx.clock.install({ time: clockAt });
  await ctx.route("**/api/visit", (r) => r.fulfill({ status: 204, body: "" }));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${width} ${String(e).slice(0, 160)}`));
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errors.push(`${width} console ${m.text().slice(0, 160)}`));
  page.on("dialog", (d) => d.accept());
  return { ctx, page };
}

/** 메인 첫 화면 오른쪽. ISR 이라 바꾼 뒤 첫 요청은 예전 화면일 수 있다 — 바라는 모양이 될 때까지 다시 연다(브라우저 시계를 돌린 창은 붙은 뒤 모양이 바뀐다) */
async function homeUntil(width, want, tag, opts = {}) {
  return until(
    async () => {
      const { ctx, page } = await newPage(width, opts);
      await page.goto(`${BASE}/?lc=${tag}${Date.now()}`, { waitUntil: "load" });
      await page.locator('aside[aria-label="견적 접수 현황"]').waitFor({ timeout: 15000 });
      let b = await readBoard(page);
      for (let i = 0; i < 6 && !want(b); i++) {
        await sleep(500);
        b = await readBoard(page);
      }
      if (want(b)) return { ok: true, ctx, page, b };
      await ctx.close();
      return { ok: false, mode: b.mode, rows: b.rows.length, count: b.count, total: b.total };
    },
    90000,
    1500,
  );
}

async function submit(page, name, phone) {
  await page.goto(`${BASE}/?lc=quote${Date.now()}#quote`, { waitUntil: "load" });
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
  await page.getByPlaceholder("성함").fill(name);
  await page.getByPlaceholder("010-0000-0000").fill(phone);
  await page.getByRole("checkbox", { name: /개인정보 수집/ }).check();
  await q.getByRole("button", { name: "다음" }).click();
  await ask("특이사항");
  await q.getByRole("button", { name: "견적 요청하기" }).click();
  await ask("접수되었습니다");
}

/** 대시보드 숫자: 손님이 보는 숫자 · 요약 카드 · '어디서 오셨나'의 실제 문의 아님 줄 */
async function dashboard(page) {
  await openAdmin(page, `${BASE}/admin`);
  const pub = Number(await page.locator('[data-dash="public-total"]').getAttribute("data-public-total"));
  const pubText = (await page.locator('[data-dash="public-total"]').innerText()).replace(/\s+/g, " ").trim();
  const card = async (label) => {
    const a = page.locator('[data-dash="summary"] a').filter({ has: page.locator("p", { hasText: new RegExp(`^${label}$`) }) });
    return Number((await a.locator("p").nth(1).innerText()).trim());
  };
  const notRealRow = page.locator('[data-source-row="not_real"] [data-col="submit"]');
  return {
    pub,
    pubText,
    today: await card("오늘 들어온 견적"),
    pending: await card("견적접수"),
    notRealCell: (await notRealRow.count()) ? (await notRealRow.innerText()).trim() : "",
  };
}

let quoteId = null;
let admin = null;
let manualId = null;
let switchWasOn = null;

try {
  admin = await newPage(1440, { motion: "reduce" });
  await login(admin.page, BASE, PW);
  // 시작할 때 스위치는 켜 둔다(끝나면 처음 상태로 되돌린다)
  switchWasOn = (await readKey("live_board"))?.enabled !== false;
  if (!switchWasOn) {
    await openAdmin(admin.page, `${BASE}/admin/live-board`);
    await admin.page.locator('[data-board-switch="enabled"]').click();
    await until(async () => (await readKey("live_board"))?.enabled === true, 15000);
  }
  const base = await e2eTotal();

  await check(`1. 시작: 격리 시험 접수 ${base}건 → ${base === 0 ? "견적 시작 카드(0건을 보이지 않음)" : "숫자 · 목록 규칙대로"}`, async () => {
    const r = await homeUntil(1440, (b) => (base === 0 ? b.mode === "start" && b.start === 1 && b.count === null : b.mode !== "start"), "start");
    await r.ctx.close();
    assert.equal(r.b.rows.length === 0 || base > 0, true);
    return `mode ${r.b.mode} · 숫자 카드 ${r.b.count ?? "없음"} · 목록 ${r.b.rows.length}줄`;
  });

  await check("2. 직접 넣은 줄(시험 표시, 지금 받은 시각)은 공개 화면 · /api/board · 숫자 어디에도 없다", async () => {
    const { data, error } = await sb
      .from("board_manual_entries")
      .insert({ is_test: true, service: "grout", sido: "서울", sigungu: "중구", surname: "시", received_at: new Date().toISOString(), status: "pending", channel: "phone" })
      .select("id")
      .single();
    assert.ifError(error);
    manualId = data.id;
    const api = await apiBoard();
    assert.ok(!api.rows.some((x) => x.id === manualId), "/api/board 에 직접 넣은 줄");
    assert.equal(api.total, base, "숫자에 직접 넣은 줄이 들어감");
    const r = await homeUntil(1440, () => true, "manual");
    await r.ctx.close();
    assert.ok(!r.b.rows.some((x) => x.id === manualId), "메인에 직접 넣은 줄");
    assert.equal(r.b.count ?? r.b.total ?? 0, base);
    return `직접 넣은 줄 0 · /api/board ${api.rows.length}줄 · 숫자 ${api.total}(= 시험 접수 ${base})`;
  });

  await check("3. 새 접수(폼) 뒤: 목록 + 숫자 한 줄(1440 · 390) · /api/board total = 숫자 · 6개 열", async () => {
    const v = await newPage(1440);
    await submit(v.page, NAME, E2E_PHONE);
    await v.ctx.close();
    const row = await until(async () => {
      const { data } = await sb.from("quote_requests").select("id, stat_day, not_real").eq("phone", E2E_PHONE).eq("customer_name", NAME).maybeSingle();
      return data ? { ok: true, ...data } : false;
    }, 15000, 300);
    quoteId = row.id;
    assert.equal(row.not_real, false);
    assert.equal(row.stat_day, TEST_STATS_DAY, "들어온 곳 숫자에 센 날(격리 서버는 시험 날짜)");
    const want = base + 1;
    const out = [];
    for (const width of [1440, 390]) {
      const r = await homeUntil(width, (b) => b.mode === "list" && b.rows[0]?.id === quoteId, `list${width}`);
      const { ctx, page, b } = r;
      try {
        assert.equal(b.total, want, `숫자 한 줄 ${b.total}`);
        assert.equal(b.totalText, totalLine(want));
        assert.equal(b.count, null, "목록일 때 숫자 카드가 따로 있음");
        assert.equal(b.head, "recent");
        assert.equal(b.headText, "최근 견적 접수 현황");
        assert.match(b.rows[0].time, REAL_TIME);
        assert.ok(b.rows.length <= 8);
        // 숫자 한 줄이 목록(머리말) 위에 있다
        const above = await page.evaluate(() => {
          const t = document.querySelector("[data-board-total]");
          const h = document.querySelector('[data-board-head="recent"]');
          return !!t && !!h && t.getBoundingClientRect().bottom <= h.getBoundingClientRect().top + 1;
        });
        assert.ok(above, "숫자 한 줄이 목록 위에 있지 않음");
        const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        assert.ok(over <= 0, `가로 넘침 ${over}px`);
        out.push(`${width}: 목록 ${b.rows.length}줄 · '${b.totalText}'`);
      } finally {
        await ctx.close();
      }
    }
    const api = await apiBoard();
    assert.equal(api.total, want);
    assert.equal(api.rows[0]?.id, quoteId);
    for (const it of api.rows) assert.deepEqual(Object.keys(it).sort(), ["created_at", "id", "masked_name", "region", "service_label", "status"]);
    assert.deepEqual(Object.keys(api).sort(), ["rows", "total"]);
    return `${out.join(" / ")} · /api/board total ${api.total}`;
  });

  await check("4. 조용할 때(브라우저 시계 +49시간 · +8일 — 접수 시각은 그대로): 숫자 카드만 · 글자 · [30초 무료 견적]", async () => {
    const want = base + 1;
    const out = [];
    for (const [label, ahead, width] of [
      ["+49시간", 49 * HOUR, 1440],
      ["+49시간", 49 * HOUR, 390],
      ["+8일", 8 * DAY, 1440],
    ]) {
      const r = await homeUntil(width, (b) => b.mode === "count", `quiet${width}`, { clockAt: new Date(Date.now() + ahead) });
      const { ctx, page, b } = r;
      try {
        assert.equal(b.count, want, `숫자 카드 ${b.count}`);
        assert.equal(b.countText, totalLine(want));
        assert.equal(b.rows.length, 0, "숫자 카드인데 목록 줄이 있음");
        assert.equal(b.total, null, "숫자 카드인데 숫자 한 줄이 따로 있음");
        assert.equal(b.start, 0, "견적 시작 카드가 함께 있음");
        const btn = page.locator("[data-board-count] a");
        assert.equal((await btn.innerText()).replace(/\s+/g, " ").trim(), "30초 무료 견적");
        assert.equal(await btn.getAttribute("href"), "/#quote");
        const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        assert.ok(over <= 0, `가로 넘침 ${over}px`);
        out.push(`${label} ${width}: '${b.countText}'`);
      } finally {
        await ctx.close();
      }
    }
    return out.join(" / ");
  });

  let dashBefore = null;
  await check("5. '실제 문의 아님' 켬 → 숫자 · 목록 · 대시보드 수가 함께 줄어든다 · 목록에 표시 · 노출 잠김", async () => {
    const page = admin.page;
    dashBefore = await dashboard(page);
    assert.equal(dashBefore.pub, base + 1, `대시보드 손님 숫자 ${dashBefore.pub}`);
    assert.equal(dashBefore.pubText, `손님이 메인에서 보는 숫자: ${totalLine(base + 1)}`);
    await openAdmin(page, `${BASE}/admin/requests/${quoteId}`);
    const btn = page.locator("[data-not-real-card] [data-not-real]");
    assert.equal(await btn.getAttribute("aria-pressed"), "false");
    await btn.click();
    await until(async () => (await sb.from("quote_requests").select("not_real").eq("id", quoteId).single()).data?.not_real === true, 15000, 200);
    assert.equal(await btn.getAttribute("aria-pressed"), "true");
    // 메인: 숫자 -1 · 줄이 빠짐
    const r = await homeUntil(1440, (b) => !b.rows.some((x) => x.id === quoteId) && (b.count ?? b.total ?? 0) === base, "nr");
    await r.ctx.close();
    const api = await apiBoard();
    assert.equal(api.total, base);
    assert.ok(!api.rows.some((x) => x.id === quoteId));
    // 대시보드
    const d = await until(async () => {
      const x = await dashboard(page);
      return x.pub === base ? { ok: true, x } : { ok: false, pub: x.pub };
    }, 30000, 1000);
    const after = d.x;
    assert.equal(after.today, dashBefore.today - 1, `오늘 들어온 견적 ${dashBefore.today} → ${after.today}`);
    assert.equal(after.pending, dashBefore.pending - 1, `견적접수 ${dashBefore.pending} → ${after.pending}`);
    assert.equal(after.notRealCell, "-1", `'어디서 오셨나' 실제 문의 아님 줄 '${after.notRealCell}'`);
    // 견적 목록: 표시 · 노출 잠김
    await openAdmin(page, `${BASE}/admin/requests`);
    const tr = page.locator(`tr[data-request-row="${quoteId}"]`);
    await tr.locator("[data-not-real-badge]").waitFor({ timeout: 10000 });
    assert.equal((await tr.locator("[data-board-locked]").innerText()).trim(), "숨김(실제 문의 아님)");
    assert.equal(await tr.locator("[data-not-real]").getAttribute("aria-pressed"), "true");
    return `메인 ${r.b.mode} · 숫자 ${base + 1} → ${base} · 대시보드 손님 숫자 ${dashBefore.pub} → ${after.pub} · 오늘 ${dashBefore.today} → ${after.today} · 견적접수 ${dashBefore.pending} → ${after.pending} · 어디서 오셨나 '${after.notRealCell}'`;
  });

  await check("6. 다시 끔(목록에서) → 숫자 · 목록 · 대시보드가 되돌아온다", async () => {
    const page = admin.page;
    await page.locator(`tr[data-request-row="${quoteId}"] [data-not-real]`).click();
    await until(async () => (await sb.from("quote_requests").select("not_real").eq("id", quoteId).single()).data?.not_real === false, 15000, 200);
    const r = await homeUntil(1440, (b) => b.mode === "list" && b.rows[0]?.id === quoteId && b.total === base + 1, "back");
    await r.ctx.close();
    const d = await until(async () => {
      const x = await dashboard(page);
      return x.pub === base + 1 ? { ok: true, x } : { ok: false, pub: x.pub };
    }, 30000, 1000);
    assert.equal(d.x.today, dashBefore.today);
    assert.equal(d.x.pending, dashBefore.pending);
    assert.equal(d.x.notRealCell, "");
    return `메인 목록 맨 위 · 숫자 ${base + 1} · 대시보드 ${d.x.pub} · 오늘 ${d.x.today} · 견적접수 ${d.x.pending}`;
  });

  await check("7. 스위치를 끄면 숫자 카드와 목록이 모두 숨는다 → 다시 켜면 목록 + 숫자", async () => {
    const page = admin.page;
    await openAdmin(page, `${BASE}/admin/live-board`);
    const sw = page.locator('[data-board-switch="enabled"]');
    await sw.click();
    await until(async () => (await readKey("live_board"))?.enabled === false, 15000);
    const off = await homeUntil(1440, (b) => b.mode === null && b.rows.length === 0 && b.count === null && b.total === null && b.start === 1, "off");
    await off.ctx.close();
    await sw.click();
    await until(async () => (await readKey("live_board"))?.enabled === true, 15000);
    const on = await homeUntil(1440, (b) => b.mode === "list" && b.total === base + 1, "on");
    await on.ctx.close();
    return `끔 → 숫자 카드 0 · 숫자 한 줄 0 · 목록 0 · 견적 시작 카드 · 켬 → 목록 ${on.b.rows.length}줄 · '${on.b.totalText}'`;
  });

  await check("8. 관리자 실시간 현황판: '직접 넣기' 입력 칸 없이 안내 한 줄 · 메인 미리보기 안내", async () => {
    const page = admin.page;
    await openAdmin(page, `${BASE}/admin/live-board`);
    assert.equal((await page.locator("[data-manual-retired]").innerText()).trim(), MANUAL_RETIRED);
    assert.equal(await page.locator("#manual").locator("input, select, textarea, button").count(), 0, "직접 넣기 칸 · 단추가 남아 있음");
    assert.equal(await page.locator("[data-board-shown]").getAttribute("data-board-shown"), "list");
    const shown = (await page.locator("[data-board-shown]").innerText()).trim();
    assert.match(shown, new RegExp(`^메인에 목록 \\d줄과 숫자\\(${base + 1}건\\)가 보입니다$`));
    await page.locator("[data-board-preview] [data-board-total]").waitFor({ timeout: 5000 });
    return `안내 '${MANUAL_RETIRED}' · 입력 칸 0 · '${shown}'`;
  });

  await check("9. 화면 오류 0", async () => {
    assert.deepEqual(errors, []);
    return "0";
  });
} finally {
  // 스위치를 처음 상태로
  try {
    if (admin && switchWasOn === false && (await readKey("live_board"))?.enabled !== false) {
      await openAdmin(admin.page, `${BASE}/admin/live-board`);
      await admin.page.locator('[data-board-switch="enabled"]').click();
      await until(async () => (await readKey("live_board"))?.enabled === false, 15000);
    }
  } catch (e) {
    failed = true;
    rows.push(`| 스위치 되돌리기 | 실패 | ${String(e?.message ?? e).slice(0, 200)} |`);
  }
  await browser.close();
  // 이 시험이 넣은 접수 한 줄 · 직접 넣기 시험 줄만 지운다
  const q = ((await sb.from("quote_requests").select("id").eq("phone", E2E_PHONE).eq("customer_name", NAME)).data ?? []).filter((r) => !KEEP.has(r.id));
  if (q.length) await sb.from("quote_requests").delete().in("id", q.map((r) => r.id));
  const mine = (await sb.from("board_manual_entries").select("id").eq("is_test", true).gte("created_at", startedAt)).data ?? [];
  if (mine.length) await sb.from("board_manual_entries").delete().in("id", mine.map((r) => r.id));
  const leftQuotes = await newTestQuoteCount(sb, KEEP);
  const ok = leftQuotes === 0;
  rows.push(`| 정리: 시험 접수 · 직접 넣기 시험 줄 | ${ok ? "통과" : "실패"} | 지운 접수 ${q.length} · 지운 직접 넣기 ${mine.length} · 남은 시험 접수 ${leftQuotes} |`);
  if (!ok) failed = true;
  console.log(`\n견적 현황 숫자 · 목록(${BASE})\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
  process.exit(failed ? 1 : 0);
}
