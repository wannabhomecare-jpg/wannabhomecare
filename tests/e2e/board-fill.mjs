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
 * 실행: node --env-file=.env.local tests/e2e/run-isolated.mjs --only=board-fill
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { adminClient, assertWriteTarget, freshPages, nsKey, TEST_PHONE } from "./lib/isolation.mjs";
import { login, open as openAdmin } from "./lib/repeat.mjs";

const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
await assertWriteTarget(BASE);
const PW = process.env.ADMIN_PASSWORD;
if (!PW) {
  console.error("ADMIN_PASSWORD 가 없어 멈춤");
  process.exit(2);
}
const sb = adminClient();
const NAME = `시험목록${Date.now().toString().slice(-5)}`;
const NOTE = "‘예시’ 표시 줄은 화면 이해를 돕기 위한 예시입니다. 실제 접수는 맨 위에 보입니다.";
const TIME_TEXT = /방금|분 전|시간 전|어제|오늘|\d{1,2}:\d{2}|\d+일 전/;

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

async function newPage(width) {
  const ctx = await browser.newContext({
    viewport: { width, height: width < 600 ? 844 : 900 },
    ...(width < 600 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
    reducedMotion: "reduce",
  });
  await ctx.route("**/api/visit", (r) => r.fulfill({ status: 204, body: "" }));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${width} ${String(e).slice(0, 160)}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${width} console ${m.text().slice(0, 160)}`));
  return { ctx, page };
}

/** 메인 첫 화면 오른쪽 목록의 상태 */
async function board(page) {
  const aside = page.locator('aside[aria-label="견적 접수 현황"]');
  await aside.waitFor({ timeout: 15000 });
  const items = aside.locator("li[data-row-id]");
  const n = await items.count();
  const list = [];
  for (let i = 0; i < n; i++) {
    const li = items.nth(i);
    list.push({
      demo: (await li.getAttribute("data-demo")) === "true",
      tag: await li.locator("[data-board-demo-tag]:visible").count(),
      news: await li.locator("[data-board-new]").count(),
      text: (await li.innerText()).replace(/\s+/g, " ").trim(),
    });
  }
  const headEl = aside.locator("[data-board-head]");
  return {
    rows: list,
    head: (await headEl.count()) ? await headEl.getAttribute("data-board-head") : null,
    headText: (await headEl.count()) ? (await headEl.innerText()).replace(/\s+/g, " ").trim() : "",
    note: (await aside.locator("[data-board-note]").count()) ? (await aside.locator("[data-board-note]").innerText()).trim() : null,
    label: (await aside.locator("ul[aria-label]").count()) ? await aside.locator("ul[aria-label]").getAttribute("aria-label") : null,
    start: await aside.getByText("FREE QUOTE").count(),
  };
}
async function homeBoard(width, tag) {
  const { ctx, page } = await newPage(width);
  await page.goto(`${BASE}/?b=${tag}${Date.now()}`, { waitUntil: "load" });
  const b = await board(page);
  await ctx.close();
  return b;
}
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

  await check("2. 시험 접수 하나 → 맨 위 실제 줄(NEW) · LIVE 머리줄 · 아래 예시 7줄", async () => {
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
    await ctx.close();
    const { data } = await sb.from("quote_requests").select("id, visible_on_board").eq("phone", TEST_PHONE).eq("customer_name", NAME);
    assert.equal(data?.length, 1, "시험 접수가 저장되지 않음");
    assert.equal(data[0].visible_on_board, false, "시험 접수는 실제 공개 목록에 안 보여야 한다");
    await freshPages(BASE, ["/"]);
    const out = [];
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

  await check("콘솔 오류 0", async () => {
    assert.deepEqual(errors, []);
    return "0";
  });
} finally {
  const { data } = await sb.from("quote_requests").select("id").eq("phone", TEST_PHONE).eq("customer_name", NAME);
  if (data?.length) await sb.from("quote_requests").delete().in("id", data.map((r) => r.id));
  if (original === undefined) await sb.from("site_content").delete().eq("key", nsKey("live_board"));
  else await sb.from("site_content").upsert({ key: nsKey("live_board"), value: original }, { onConflict: "key" });
  const { count } = await sb.from("quote_requests").select("id", { count: "exact", head: true }).eq("phone", TEST_PHONE);
  rows.push(`| 시험 행 정리 | ${count === 0 ? "통과" : "실패"} | 지운 행 ${data?.length ?? 0} · 남은 시험 행 ${count} · 'e2e:live_board' 되돌림 |`);
  if (count !== 0) failed = true;
  await browser.close();
}
console.log(`\n실시간 접수 현황(${BASE})\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
process.exit(failed ? 1 : 0);
