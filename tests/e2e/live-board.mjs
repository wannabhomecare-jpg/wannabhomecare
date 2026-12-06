/**
 * Phase 4e 1단계 — 실제 주소 실시간 접수 현황 확인. 읽기만 한다(견적을 보내지 않는다. 방문 숫자는 브라우저에서 막는다).
 * - 메인 390 · 1440: 목록 8줄 · 예시 줄마다 '예시' · 예시 줄에 시각 글자 · NEW 없음 · 안내 한 줄
 * - 머리줄: 24시간 안 실제 접수(공개 목록)가 없으면 LIVE · '지금도…' 없음, 있으면 LIVE
 * - 실제 줄이 예시 줄보다 위 · 실제 줄 수는 공개 목록(최대 8)과 같다
 * 실행: BASE_URL=https://wannabhomecare.com node --env-file=.env.local tests/e2e/live-board.mjs
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";

const BASE = (process.env.BASE_URL || "https://wannabhomecare.com").replace(/\/$/, "");
const supa = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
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

// 공개 목록(공개 키로 읽기만)
let board = [];
if (supa && anon) {
  const r = await fetch(`${supa}/rest/v1/quote_request_board?select=id,created_at&order=created_at.desc&limit=40`, { headers: { apikey: anon } });
  board = r.ok ? await r.json() : [];
}
const recent = board.some((b) => Date.now() - new Date(b.created_at).getTime() <= 24 * 3600 * 1000);
const wantReal = Math.min(board.length, 8);

const browser = await chromium.launch();
const errors = [];
try {
  for (const width of [390, 1440]) {
    await check(`메인 ${width}: 8줄 · 예시 표시 · 시각 · NEW 없음 · 안내 한 줄 · 머리줄`, async () => {
      const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, reducedMotion: "reduce" });
      await ctx.route("**/api/visit", (r) => r.fulfill({ status: 204, body: "" }));
      const page = await ctx.newPage();
      page.on("pageerror", (e) => errors.push(`${width} ${String(e).slice(0, 160)}`));
      page.on("console", (m) => m.type() === "error" && errors.push(`${width} console ${m.text().slice(0, 160)}`));
      await page.goto(`${BASE}/?lb=${Date.now()}`, { waitUntil: "load" });
      const aside = page.locator('aside[aria-label="견적 접수 현황"]');
      await aside.waitFor();
      const items = aside.locator("li[data-row-id]");
      const n = await items.count();
      assert.equal(n, 8, `목록 ${n}줄`);
      let demo = 0;
      let seenDemo = false;
      for (let i = 0; i < n; i++) {
        const li = items.nth(i);
        const isDemo = (await li.getAttribute("data-demo")) === "true";
        const text = (await li.innerText()).replace(/\s+/g, " ").trim();
        if (isDemo) {
          demo++;
          seenDemo = true;
          assert.ok((await li.locator("[data-board-demo-tag]:visible").count()) >= 1, `예시 표시 없음: ${text}`);
          assert.equal(await li.locator("[data-board-new]").count(), 0, `예시 줄 NEW: ${text}`);
          assert.ok(!TIME_TEXT.test(text), `예시 줄 시각 글자: ${text}`);
        } else {
          assert.ok(!seenDemo, `예시 줄 아래에 실제 줄: ${text}`);
        }
      }
      assert.equal(n - demo, wantReal, `실제 줄 ${n - demo} · 공개 목록 ${wantReal}`);
      const head = aside.locator("[data-board-head]");
      const headText = (await head.innerText()).replace(/\s+/g, " ").trim();
      if (recent) assert.ok(headText.includes("LIVE") && headText.includes("지금도 견적 신청이 들어오고 있습니다"), headText);
      else {
        assert.ok(!headText.includes("LIVE") && !headText.includes("지금도"), `24시간 안 실제 접수가 없는데: ${headText}`);
        assert.ok(headText.startsWith("최근 견적 접수 현황"), headText);
      }
      if (demo > 0) {
        assert.equal((await aside.locator("[data-board-note]").innerText()).trim(), NOTE);
        assert.ok(headText.endsWith("예시"), `머리줄 '예시' 칩: ${headText}`);
        assert.equal(await aside.locator("ul[aria-label]").getAttribute("aria-label"), "최근 견적 접수 목록(예시 포함)");
      }
      await ctx.close();
      return `실제 ${n - demo}건 · 예시 ${demo}줄 · '${headText}'`;
    });
  }
  await check("콘솔 오류 0", async () => {
    assert.deepEqual(errors, []);
    return "0";
  });
} finally {
  await browser.close();
}
console.log(`\n실시간 접수 현황 · 읽기만(${BASE}) · 공개 목록 ${board.length}건 · 24시간 안 ${recent ? "있음" : "없음"}\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
process.exit(failed ? 1 : 0);
