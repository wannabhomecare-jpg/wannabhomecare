/**
 * Phase 4e 1단계 — 실시간 견적 접수 현황(예시 줄로 빈 칸 채우기).
 *
 * 값을 쓰는 시험이다 — 격리된 로컬 e2e 서버(SITE_CONTENT_NS=e2e)에서만 돈다.
 * - site_content 는 'e2e:live_board' 만 읽고 쓰고, 끝나면 시작 전 값으로 되돌린다.
 * - 격리 서버의 목록은 실제 접수 대신 시험 접수(010-0000-0000, 공개 목록에 안 보이는 줄)만 읽는다(src/lib/board.ts).
 *   시험 접수 하나를 견적 폼으로 넣고, 끝나면 지운다.
 *
 * 확인
 *  1. 메인 390 · 1440: 8줄 · 예시 줄마다 '예시' · 예시 줄의 NEW 0 · 시각 글자 없음 · 안내 한 줄 · 머리줄 '최근 견적 접수 현황'(LIVE 없음)
 *  2. 시험 접수 하나 → 맨 위에 실제 줄(NEW) · 머리줄 LIVE · 그 아래 예시 7줄
 *  3. 관리자 '예시 줄 함께 보이기' 끄기 → 견적 시작 카드(실제 5건 미만) → 켜기 → 목록 8줄
 * Phase 4g(흐름)
 *  4. 10초 동안 예시 줄 순서가 바뀐다(약 1초마다 한 줄 — 처음 3초 → 2초 → 1초) · 모든 예시 줄에 '예시' · NEW · 시각 · 상태 바뀜 0 · 같은 줄 두 번 0 · 레이아웃 밀림 0
 *  5. 동작 줄이기 · 마우스를 올림 → 흐르지 않는다
 * 촬영용 보기(2026-12-07 · 잠깐 기능 — src/lib/board-shoot.ts)
 *  6. 관리자에서 켠 브라우저에서만 '예시' 표시(줄 · 머리 칩 · 아래 안내)가 안 보인다 — 화면이 살아나기 전부터. 서버가 내보낸 화면에는 그대로 있고
 *     서버 값('e2e:live_board')은 바뀌지 않는다. 다른 브라우저는 그대로 · 끄면 돌아옴 · 지난 값과 24시간보다 먼 값은 읽지 않는다
 *  2번은 메인을 열어 둔 채 시험 접수를 넣고, 새로 고침 없이 15초(+ 읽는 시간) 안에 맨 위 실제 줄(NEW)과 LIVE 가 나타나는지 잰다
 * 실행: node --env-file=.env.local tests/e2e/run-isolated.mjs --only=board-fill
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { adminClient, assertWriteTarget, freshPages, newTestQuoteCount, nsKey, TEST_PHONE, testQuoteIds } from "./lib/isolation.mjs";
import { login, open as openAdmin } from "./lib/repeat.mjs";
import { readBoard, sampleFlow } from "./lib/board-flow.mjs";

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
const NAME = `시험목록${Date.now().toString().slice(-5)}`;
const NOTE = "‘예시’ 표시 줄은 화면 이해를 돕기 위한 예시입니다. 실제 접수는 맨 위에 보입니다.";
const TIME_TEXT = /방금|분 전|시간 전|어제|오늘|\d{1,2}:\d{2}|\d+일 전/;
// 마우스를 올린 뒤 올라가던 한 줄이 끝나기를 기다리는 시간(FLOW_SLIDE_MS 0.45초 + 여유)
const FLOW_SETTLE_MS = 1000;
// 촬영용 보기의 localStorage 키(src/lib/board-shoot.ts 의 SHOOT_KEY)
const SHOOT_KEY = "wb-board-shoot";
const HOUR_MS = 3600_000;

const rows = [];
let failed = false;
async function check(name, fn) {
  try {
    rows.push(`| ${name} | 통과 | ${(await fn()) ?? ""} |`);
  } catch (e) {
    failed = true;
    rows.push(`| ${name} | 실패 | ${String(e?.message ?? e).split("\n")[0].slice(0, 300)} |`);
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 90000, step = 1500) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    last = await fn().catch((e) => `오류 ${e.message}`);
    if (last === true || (last && typeof last === "object" && last.ok)) return last;
    await sleep(step);
  }
  throw new Error(`시간 안에 되지 않음: ${typeof last === "object" ? JSON.stringify(last) : last}`);
}

const readNs = async (key) => (await sb.from("site_content").select("value").eq("key", nsKey(key)).maybeSingle()).data?.value;
const original = await readNs("live_board");
await sb.from("site_content").upsert({ key: nsKey("live_board"), value: { enabled: true, fillDemo: true } }, { onConflict: "key" });
const startTests = (await sb.from("quote_requests").select("id", { count: "exact", head: true }).eq("phone", TEST_PHONE)).count ?? 0;

const browser = await chromium.launch();
const errors = [];

async function newPage(width, motion = "reduce") {
  const ctx = await browser.newContext({
    viewport: { width, height: width < 600 ? 844 : 900 },
    ...(width < 600 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
    reducedMotion: motion,
  });
  await ctx.route("**/api/visit", (r) => r.fulfill({ status: 204, body: "" }));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${width} ${String(e).slice(0, 160)}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${width} console ${m.text().slice(0, 160)}`));
  return { ctx, page };
}

/** 메인 첫 화면 오른쪽 목록의 상태(보이는 줄 — 아래에서 들어오는 줄은 뺀다, Phase 4g) */
async function board(page) {
  await page.locator('aside[aria-label="견적 접수 현황"]').waitFor({ timeout: 15000 });
  return readBoard(page);
}
async function homeBoard(width, tag) {
  const { ctx, page } = await newPage(width);
  await page.goto(`${BASE}/?b=${tag}${Date.now()}`, { waitUntil: "load" });
  const b = await board(page);
  await ctx.close();
  return b;
}
/** 촬영용 보기 확인: <html> 속성 · 화면이 살아났는지 · 보이는 '예시' 표시 수 · 서버가 그린 '예시' 수 · 목록에 보이는 글자 */
const marks = (page) =>
  page.evaluate(() => {
    const aside = document.querySelector('aside[aria-label="견적 접수 현황"]');
    const shown = (sel) => [...aside.querySelectorAll(sel)].filter((el) => el.getClientRects().length > 0).length;
    const list = aside.querySelector("[data-board-list]");
    return {
      attr: document.documentElement.hasAttribute("data-board-shoot"),
      alive: !!list && Object.keys(list).some((k) => k.startsWith("__react")),
      tags: shown("[data-board-demo-tag]"),
      chip: shown("[data-board-demo-chip]"),
      note: shown("[data-board-note]"),
      drawn: aside.querySelectorAll("[data-board-demo-tag]").length,
      text: aside.innerText.replace(/\s+/g, " ").trim(),
    };
  });
function assertDemoRows(b) {
  for (const r of b.rows.filter((x) => x.demo)) {
    assert.ok(r.tag >= 1, `예시 줄에 '예시' 표시 없음: ${r.text}`);
    assert.equal(r.news, 0, `예시 줄에 NEW: ${r.text}`);
    assert.ok(!TIME_TEXT.test(r.text), `예시 줄에 시각 글자: ${r.text}`);
  }
}

try {
  await freshPages(BASE, ["/"]);

  await check("1. 메인 390 · 1440: 8줄 · 예시 줄마다 '예시' · NEW 0 · 시각 없음 · 안내 한 줄 · LIVE 없음", async () => {
    assert.equal(startTests, 0, `시작할 때 시험 접수가 ${startTests}건 남아 있음`);
    const out = [];
    for (const w of [390, 1440]) {
      const b = await until(async () => {
        const x = await homeBoard(w, "s");
        return x.rows.length === 8 && x.rows.every((r) => r.demo) ? { ok: true, ...x } : { ok: false, rows: x.rows.length };
      });
      assertDemoRows(b);
      assert.equal(b.head, "recent", "머리줄이 LIVE 이면 안 된다(24시간 안 실제 접수 없음)");
      assert.ok(!/LIVE|지금도 견적 신청이/.test(b.headText), b.headText);
      assert.ok(b.headText.startsWith("최근 견적 접수 현황"), b.headText);
      assert.ok(b.headText.endsWith("예시"), `머리줄 오른쪽 '예시' 칩: ${b.headText}`);
      assert.equal(b.note, NOTE);
      assert.equal(b.label, "최근 견적 접수 목록(예시 포함)");
      out.push(`${w}: 8줄(예시 8) · '${b.headText}' · 안내 한 줄`);
    }
    return out.join(" / ");
  });

  await check("4. 흐름(1440 · 390): 10초 동안 예시 줄 순서가 바뀜 · '예시' 빠짐 0 · NEW · 시각 · 상태 바뀜 0 · 같은 줄 두 번 0 · 레이아웃 밀림 0", async () => {
    const out = [];
    for (const w of [1440, 390]) {
      const { ctx, page } = await newPage(w, "no-preference");
      await page.goto(`${BASE}/?b=flow${Date.now()}`, { waitUntil: "load" });
      await page.locator('aside[aria-label="견적 접수 현황"]').scrollIntoViewIfNeeded();
      await page.mouse.move(0, 0);
      const f = await sampleFlow(page, 10_000);
      await ctx.close();
      assert.ok(f.changes >= 6, `${w}: 10초 동안 순서가 ${f.changes}번 바뀜(약 1초마다 한 줄)`);
      assert.equal(f.dupes, 0, `${w}: 같은 줄이 두 번 보임`);
      assert.deepEqual(f.missingTag, [], `${w}: '예시' 빠짐`);
      assert.equal(f.demoNew, 0, `${w}: 예시 줄 NEW`);
      assert.deepEqual(f.demoTime, [], `${w}: 예시 줄 시각`);
      assert.equal(f.statusFlips, 0, `${w}: 상태 바뀜`);
      assert.equal(f.last.rows.length, 8, `${w}: ${f.last.rows.length}줄`);
      assert.equal(f.last.flow, "on");
      assert.ok(f.cls <= 0.001, `${w}: 레이아웃 밀림 ${f.cls}`);
      out.push(`${w}: ${f.changes}번(${f.changeTimes.join("·")}초) · 같은 줄 0 · '예시' 빠짐 0 · CLS ${f.cls}`);
    }
    return out.join(" / ");
  });

  await check("5. 멈춤: 동작 줄이기 → 7초 동안 그대로 · 마우스를 올림 → 7초 동안 그대로", async () => {
    const r = await newPage(1440, "reduce");
    await r.page.goto(`${BASE}/?b=reduce${Date.now()}`, { waitUntil: "load" });
    const a = await sampleFlow(r.page, 7000, 500);
    await r.ctx.close();
    assert.equal(a.changes, 0, `동작 줄이기인데 ${a.changes}번 바뀜`);
    assert.equal(a.last.flow, "off");
    const h = await newPage(1440, "no-preference");
    await h.page.goto(`${BASE}/?b=hover${Date.now()}`, { waitUntil: "load" });
    await h.page.locator('aside[aria-label="견적 접수 현황"] [data-board-list]').hover();
    await h.page.waitForTimeout(FLOW_SETTLE_MS);
    const b = await sampleFlow(h.page, 7000, 500);
    await h.page.mouse.move(0, 0);
    const c = await sampleFlow(h.page, 7000, 500);
    await h.ctx.close();
    assert.equal(b.changes, 0, `마우스를 올렸는데 ${b.changes}번 바뀜`);
    assert.ok(c.changes >= 1, "마우스를 치운 뒤 다시 흐르지 않음");
    return `동작 줄이기 0번 · 마우스 올림 0번 · 치운 뒤 ${c.changes}번`;
  });

  await check("2. 메인을 열어 둔 채 시험 접수 하나 → 새로 고침 없이 맨 위 실제 줄(NEW) · LIVE · 아래 예시 7줄 · 걸린 시간", async () => {
    const watchers = [];
    for (const w of [1440, 390]) {
      const v = await newPage(w, "no-preference");
      await v.page.goto(`${BASE}/?b=watch${w}${Date.now()}`, { waitUntil: "load" });
      const b0 = await board(v.page);
      assert.ok(b0.rows.every((r) => r.demo), `${w}: 시작 때 실제 줄이 있음`);
      watchers.push({ w, ...v });
    }
    const { ctx, page } = await newPage(1440);
    const q = page.locator("#quote");
    const ask = (t) => q.locator("h3").filter({ hasText: t }).waitFor({ timeout: 15000 });
    await page.goto(`${BASE}/?r=board#quote`, { waitUntil: "load" });
    await ask("어떤 서비스가 필요하세요?");
    await q.getByRole("radio", { name: "에어컨청소", exact: false }).first().click();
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
    const submittedAt = Date.now();
    await ctx.close();
    const { data } = await sb.from("quote_requests").select("id, visible_on_board").eq("phone", TEST_PHONE).eq("customer_name", NAME);
    assert.equal(data?.length, 1, "시험 접수가 저장되지 않음");
    assert.equal(data[0].visible_on_board, false, "시험 접수는 실제 공개 목록에 안 보여야 한다");
    // 열어 둔 화면: 새로 고침 없이 15초마다 읽는 것으로 나타나야 한다(최악 15초 + 읽는 시간)
    const appear = [];
    for (const v of watchers) {
      const end = submittedAt + 25_000;
      let at = null;
      let b;
      while (Date.now() < end) {
        b = await readBoard(v.page);
        if (b.rows[0] && !b.rows[0].demo && b.rows[0].news >= 1 && b.head === "live") {
          at = Date.now();
          break;
        }
        await v.page.waitForTimeout(200);
      }
      assert.ok(at, `${v.w}: 25초 안에 나타나지 않음 — 맨 위 '${b?.rows[0]?.text}' · 머리줄 ${b?.head}`);
      const sec = Math.round((at - submittedAt) / 100) / 10;
      assert.ok(sec <= 16, `${v.w}: ${sec}초 걸림(15초 + 읽는 시간 1초까지)`);
      assert.equal(b.rows.length, 8);
      assert.equal(b.rows.slice(1).filter((r) => r.demo).length, 7);
      appear.push(`${v.w} 열어 둔 화면 ${sec}초`);
      await v.ctx.close();
    }
    await freshPages(BASE, ["/"]);
    const out = [...appear];
    for (const w of [1440, 390]) {
      const b = await until(async () => {
        const x = await homeBoard(w, "r");
        return x.rows.length === 8 && !x.rows[0].demo ? { ok: true, ...x } : { ok: false, rows: x.rows.length, first: x.rows[0]?.text };
      });
      assert.equal(b.rows[0].demo, false);
      assert.ok(b.rows[0].news >= 1, `맨 위 실제 줄에 NEW 없음: ${b.rows[0].text}`);
      assert.ok(/에어컨청소/.test(b.rows[0].text) && /시○○/.test(b.rows[0].text), b.rows[0].text);
      assert.equal(b.rows.slice(1).filter((r) => r.demo).length, 7, "아래 예시 7줄");
      assertDemoRows(b);
      assert.equal(b.head, "live");
      assert.ok(b.headText.includes("LIVE") && b.headText.includes("지금도 견적 신청이 들어오고 있습니다"), b.headText);
      assert.equal(b.note, NOTE);
      out.push(`${w}: 1줄 '${b.rows[0].text}' + 예시 7줄 · '${b.headText}'`);
    }
    return out.join(" / ");
  });

  await check("3. 관리자 '예시 줄 함께 보이기' 끄기 → 견적 시작 카드(실제 5건 미만) → 켜기 → 목록 8줄", async () => {
    const { ctx, page } = await newPage(1280);
    await login(page, BASE, PW);
    await openAdmin(page, `${BASE}/admin/live-board`);
    const sw = page.locator('[data-board-switch="fillDemo"]');
    assert.equal(await sw.getAttribute("aria-checked"), "true");
    const counts = await page.locator("[data-board-counts]").innerText();
    assert.ok(counts.includes("지금 실제 1건 · 예시 7줄"), counts);
    assert.ok(
      (await page.locator("main").innerText()).includes(
        "실제 접수가 8건보다 적을 때 빈 칸을 '예시' 표시 줄로 채웁니다. 끄면 실제 접수가 5건 이상일 때만 목록이 보입니다.",
      ),
      "설명 문장",
    );
    await sw.click();
    await until(async () => (await sw.getAttribute("aria-checked")) === "false" && (await readNs("live_board"))?.fillDemo === false, 10000, 300);
    assert.equal((await readNs("live_board"))?.enabled, true, "목록 스위치 값은 그대로");
    const off = await until(async () => {
      const x = await homeBoard(1440, "off");
      return x.rows.length === 0 && x.start > 0 ? { ok: true, ...x } : { ok: false, rows: x.rows.length };
    });
    await sw.click();
    await until(async () => (await sw.getAttribute("aria-checked")) === "true" && (await readNs("live_board"))?.fillDemo === true, 10000, 300);
    const on = await until(async () => {
      const x = await homeBoard(1440, "on");
      return x.rows.length === 8 ? { ok: true, ...x } : { ok: false, rows: x.rows.length };
    });
    await ctx.close();
    return `끔 → 견적 시작 카드(목록 ${off.rows.length}줄) · 켬 → ${on.rows.length}줄 · 관리자 '${counts.trim()}'`;
  });

  await check("6. 촬영용 보기: 관리자에서 켠 브라우저만 '예시' 표시 0(화면이 살아나기 전부터) · 흐름 · 줄 규칙 그대로 · 서버 값 그대로 · 다른 브라우저는 그대로 · 끄면 돌아옴 · 지난 값 · 먼 값은 읽지 않음", async () => {
    const out = [];
    const { ctx, page } = await newPage(1280, "no-preference");
    const saved = JSON.stringify(await readNs("live_board"));
    await login(page, BASE, PW);
    await openAdmin(page, `${BASE}/admin/live-board`);
    const sw = page.locator("[data-board-shoot-switch]");
    const stored = () => page.evaluate((k) => localStorage.getItem(k), SHOOT_KEY);
    assert.equal(await sw.getAttribute("aria-checked"), "false", "처음에는 꺼져 있어야 한다");
    assert.equal(await stored(), null);
    assert.ok((await page.locator("main").innerText()).includes("방문자가 보는 화면은 바뀌지 않습니다"), "설명 문장");
    await sw.click();
    await until(async () => (await sw.getAttribute("aria-checked")) === "true", 5000, 200);
    const left = Number(await stored()) - Date.now();
    assert.ok(left > 23.9 * HOUR_MS && left <= 24 * HOUR_MS, `끝나는 시각이 24시간 뒤가 아님(${left}ms)`);
    const label = (await page.locator("[data-board-shoot-text]").innerText()).trim();
    assert.match(label, /^촬영용 보기 — 켜짐\(\d{1,2}\/\d{1,2} \d{2}:\d{2}까지\)$/);
    assert.equal(JSON.stringify(await readNs("live_board")), saved, "서버 값이 바뀜");

    // 같은 브라우저의 메인: 스크립트 파일을 3초 늦춰, 화면이 살아나기 전에도 숨겨져 있는지 본다
    const open = [];
    for (const w of [1440, 390]) {
      const p = await ctx.newPage();
      await p.setViewportSize({ width: w, height: w < 600 ? 844 : 900 });
      p.on("pageerror", (e) => errors.push(`shoot ${w} ${String(e).slice(0, 160)}`));
      p.on("console", (m) => m.type() === "error" && errors.push(`shoot ${w} console ${m.text().slice(0, 160)}`));
      await p.route("**/_next/static/**/*.js", async (r) => {
        await sleep(3000);
        await r.continue().catch(() => {});
      });
      await p.goto(`${BASE}/?b=shoot${w}${Date.now()}`, { waitUntil: "commit" });
      await p.locator('aside[aria-label="견적 접수 현황"] [data-row-id]').first().waitFor({ state: "attached", timeout: 15000 });
      const early = await marks(p);
      assert.equal(early.alive, false, `${w}: 화면이 살아나기 전에 재지 못함`);
      assert.equal(early.attr, true, `${w}: 목록 앞 스크립트가 속성을 붙이지 않음`);
      assert.deepEqual([early.tags, early.chip, early.note], [0, 0, 0], `${w}: 살아나기 전에 '예시' 표시가 보임`);
      assert.ok(early.drawn >= 7, `${w}: 서버가 그린 '예시' 표시 ${early.drawn}개(서버 화면은 그대로여야 한다)`);
      assert.ok(!early.text.includes("예시"), `${w}: ${early.text.slice(0, 80)}`);
      await p.waitForFunction(() => Object.keys(document.querySelector("[data-board-list]") ?? {}).some((k) => k.startsWith("__react")), null, { timeout: 20000 });
      await p.locator('aside[aria-label="견적 접수 현황"]').scrollIntoViewIfNeeded();
      await p.mouse.move(0, 0);
      const f = await sampleFlow(p, 6000);
      const demos = f.first.rows.filter((r) => r.demo).length;
      assert.ok(demos >= 7, `${w}: 예시 줄 ${demos}`);
      assert.equal(f.missingTag.length, f.samples * demos, `${w}: 어느 표본에서 '예시' 표시가 보임`);
      assert.ok(f.changes >= 3, `${w}: 6초 동안 순서가 ${f.changes}번 바뀜`);
      assert.equal(f.dupes, 0, `${w}: 같은 줄이 두 번 보임`);
      assert.equal(f.demoNew, 0, `${w}: 예시 줄 NEW`);
      assert.deepEqual(f.demoTime, [], `${w}: 예시 줄 시각`);
      assert.equal(f.statusFlips, 0, `${w}: 상태 바뀜`);
      assert.equal(f.realBelowDemo, 0, `${w}: 예시 줄 아래에 실제 줄`);
      assert.ok(f.cls <= 0.001, `${w}: 레이아웃 밀림 ${f.cls}`);
      const late = await marks(p);
      assert.deepEqual([late.attr, late.tags, late.chip, late.note], [true, 0, 0, 0], `${w}: 살아난 뒤`);
      assert.ok(!late.text.includes("예시"), `${w}: ${late.text.slice(0, 80)}`);
      assert.ok(late.text.startsWith("LIVE") || late.text.startsWith("최근 견적 접수 현황"), late.text.slice(0, 40));
      out.push(`${w} 켠 브라우저: 살아나기 전 · 뒤 '예시' 0(서버가 그린 표시 ${early.drawn}개는 그대로) · 6초 동안 ${f.changes}번 · CLS ${f.cls}`);
      open.push({ w, p });
    }

    // 다른 브라우저(켜지 않은 방문자): 그대로
    const plain = await homeBoard(1440, "plain");
    assertDemoRows(plain);
    assert.equal(plain.note, NOTE);
    assert.ok(plain.headText.endsWith("예시"), plain.headText);
    assert.equal(plain.label, "최근 견적 접수 목록(예시 포함)");
    out.push("다른 브라우저: 줄마다 '예시' · 칩 · 안내 한 줄 그대로");

    // 끄기: 열어 둔 메인도 새로 고침 없이 돌아온다
    await sw.click();
    await until(async () => (await sw.getAttribute("aria-checked")) === "false", 5000, 200);
    assert.equal(await stored(), null);
    for (const { w, p } of open) {
      const back = await until(async () => {
        const m = await marks(p);
        return !m.attr && m.tags >= 7 && m.chip === 1 && m.note === 1 ? { ok: true, ...m } : { ok: false, attr: m.attr, tags: m.tags };
      }, 5000, 200);
      assert.ok(back.text.includes(NOTE), `${w}: 안내 한 줄`);
      await p.close();
    }
    out.push("끔: 열어 둔 메인에 '예시' 표시가 돌아옴");

    // 지난 값 · 24시간보다 먼 값: 읽지 않는다(스위치도 꺼짐)
    for (const [name, value] of [
      ["지난 값", Date.now() - 1000],
      ["25시간 뒤 값", Date.now() + 25 * HOUR_MS],
    ]) {
      await page.evaluate(([k, v]) => localStorage.setItem(k, String(v)), [SHOOT_KEY, value]);
      const p = await ctx.newPage();
      await p.goto(`${BASE}/?b=old${Date.now()}`, { waitUntil: "load" });
      await p.locator('aside[aria-label="견적 접수 현황"]').waitFor({ timeout: 15000 });
      const m = await marks(p);
      assert.equal(m.attr, false, `${name}: 속성이 붙음`);
      assert.ok(m.tags >= 7 && m.chip === 1 && m.note === 1, `${name}: '예시' 표시 ${m.tags} · 칩 ${m.chip} · 안내 ${m.note}`);
      await p.close();
      await openAdmin(page, `${BASE}/admin/live-board`);
      assert.equal(await sw.getAttribute("aria-checked"), "false", `${name}: 스위치가 켜짐으로 보임`);
    }
    await page.evaluate((k) => localStorage.removeItem(k), SHOOT_KEY);
    assert.equal(JSON.stringify(await readNs("live_board")), saved, "서버 값이 바뀜");
    await ctx.close();
    out.push("지난 값 · 25시간 뒤 값: '예시' 그대로 · 서버 값 그대로");
    return out.join(" / ");
  });

  await check("콘솔 오류 0", async () => {
    assert.deepEqual(errors, []);
    return "0";
  });
} finally {
  const { data } = await sb.from("quote_requests").select("id").eq("phone", TEST_PHONE).eq("customer_name", NAME);
  if (data?.length) await sb.from("quote_requests").delete().in("id", data.map((r) => r.id));
  if (original === undefined) await sb.from("site_content").delete().eq("key", nsKey("live_board"));
  else await sb.from("site_content").upsert({ key: nsKey("live_board"), value: original }, { onConflict: "key" });
  const count = await newTestQuoteCount(sb, KEEP);
  rows.push(`| 시험 행 정리 | ${count === 0 ? "통과" : "실패"} | 지운 행 ${data?.length ?? 0} · 남은 시험 행 ${count} · 'e2e:live_board' 되돌림 |`);
  if (count !== 0) failed = true;
  await browser.close();
}
console.log(`\n실시간 접수 현황(${BASE})\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
process.exit(failed ? 1 : 0);
