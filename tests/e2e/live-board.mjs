/**
 * 실제 주소 최근 견적 접수 현황 확인(Phase 4j). 읽기만 한다(견적을 보내지 않는다. 방문 숫자는 브라우저에서 막는다).
 * - 메인 390 · 1440: 보이는 줄 = 공개 목록의 실제 줄(홈페이지 접수 + 직접 넣은 문의, 최신순 최대 8). 만든 줄 0 · 시각 글자 · 머리말 · 가로 넘침 0.
 *   줄이 하나도 없으면 목록 상자 대신 견적 시작 카드.
 * - 관찰(기본 120초, WATCH_MS 로 바꿈): 그동안 실제 접수가 없으면 줄 수 · 줄 내용(시각 글자는 빼고)이 그대로. 있으면 맨 위에 붙은 것만 다르다.
 * 실행: BASE_URL=https://wannabhomecare.com node --env-file=.env.local tests/e2e/live-board.mjs
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { readBoard, REAL_TIME } from "./lib/board-flow.mjs";

const BASE = (process.env.BASE_URL || "https://wannabhomecare.com").replace(/\/$/, "");
const WATCH_MS = Number(process.env.WATCH_MS || 120_000);
const supa = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const HEAD = "최근 견적 접수 현황";
const LABEL = "최근 견적 접수 목록";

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

/** 공개 목록(공개 키로 읽기만) — 홈페이지 접수 + 직접 넣은 실제 문의, 최근 60일 최신순 8줄 */
async function publicTop() {
  const out = [];
  const since = new Date(Date.now() - 60 * 24 * 3600 * 1000).toISOString();
  for (const view of ["quote_request_board", "board_manual_board"]) {
    const r = await fetch(`${supa}/rest/v1/${view}?select=id,created_at&created_at=gte.${encodeURIComponent(since)}&order=created_at.desc&limit=8`, { headers: { apikey: anon } });
    if (r.ok) out.push(...(await r.json()));
  }
  return out.sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 8);
}
assert.ok(supa && anon, "공개 키가 없어 공개 목록을 읽을 수 없음");
const before = await publicTop();

const browser = await chromium.launch();
const errors = [];
async function open(width, tag) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 } });
  await ctx.route("**/api/visit", (r) => r.fulfill({ status: 204, body: "" }));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${width} ${String(e).slice(0, 160)}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${width} console ${m.text().slice(0, 160)}`));
  await page.goto(`${BASE}/?${tag}=${Date.now()}`, { waitUntil: "load" });
  await page.locator('aside[aria-label="견적 접수 현황"]').waitFor();
  return { ctx, page };
}
/** 줄 내용에서 시각 글자만 뺀 값 */
const sig = (b) => b.rows.map((r) => `${r.id}|${r.text.replace(r.time, "").replace(/NEW/g, "").replace(/\s+/g, " ").trim()}`);

try {
  for (const width of [390, 1440]) {
    await check(`메인 ${width}: 보이는 줄 = 공개 목록의 실제 줄(최신순 최대 8) · 만든 줄 0 · 시각 글자 · 머리말 · 가로 넘침 0`, async () => {
      const { ctx, page } = await open(width, "lb");
      const b = await readBoard(page);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      await ctx.close();
      assert.ok(over <= 0, `가로 넘침 ${over}px`);
      const now = await publicTop();
      const want = now.map((x) => x.id);
      const got = b.rows.map((r) => r.id);
      // 목록은 몇 분 묵은 화면일 수 있다 — 지금과 읽은 때(실행 시작) 중 하나와 같으면 된다
      assert.ok([want, before.map((x) => x.id)].some((w) => JSON.stringify(w) === JSON.stringify(got)), `줄 ${got.length} · 공개 목록 ${want.length}`);
      assert.ok(got.every((id) => !id.startsWith("ticker-")), "만든 줄(ticker-)이 있음");
      if (got.length === 0) {
        assert.equal(b.start, 1, "줄이 없는데 견적 시작 카드가 아님");
        return "보일 줄 0 · 견적 시작 카드(빈 상자 없음)";
      }
      for (const r of b.rows) {
        assert.ok(r.status, `상태 글자 없음: ${r.text}`);
        assert.match(r.time, REAL_TIME, `시각 '${r.time}': ${r.text}`);
      }
      assert.equal(b.head, "recent");
      assert.equal(b.headText, HEAD);
      assert.equal(b.label, LABEL);
      assert.ok(!/LIVE|지금도 견적/.test(b.headText));
      return `${got.length}줄 · 시각 ${b.rows.map((r) => r.time).join(" / ")} · '${b.headText}' · 넘침 ${over}px`;
    });
  }

  await check(`${Math.round(WATCH_MS / 1000)}초 관찰(1440): 실제 접수가 없으면 줄 수 · 내용이 그대로, 있으면 맨 위에 붙은 것만 다르다`, async () => {
    const { ctx, page } = await open(1440, "lbw");
    await page.evaluate(() => document.querySelector('aside[aria-label="견적 접수 현황"]')?.scrollIntoView({ block: "center" }));
    await page.mouse.move(0, 0);
    const first = await readBoard(page);
    const firstSig = sig(first);
    const pubStart = (await publicTop()).map((x) => x.id);
    const t0 = Date.now();
    let samples = 0;
    let lastSig = firstSig;
    while (Date.now() - t0 < WATCH_MS) {
      await page.waitForTimeout(5_000);
      const b = await readBoard(page);
      samples++;
      lastSig = sig(b);
      assert.ok(b.rows.every((r) => !r.id.startsWith("ticker-")), "만든 줄이 생김");
      assert.ok(b.rows.length <= 8, `줄 ${b.rows.length}`);
    }
    const pubEnd = (await publicTop()).map((x) => x.id);
    await ctx.close();
    const same = JSON.stringify(lastSig) === JSON.stringify(firstSig);
    if (JSON.stringify(pubStart) === JSON.stringify(pubEnd)) {
      assert.ok(same, `실제 접수가 없었는데 줄이 바뀜: ${JSON.stringify(firstSig.slice(0, 2))} → ${JSON.stringify(lastSig.slice(0, 2))}`);
      return `${samples}번 읽음 · 실제 접수 없음 · 줄 ${firstSig.length}개 · 내용 그대로`;
    }
    return `${samples}번 읽음 · 그동안 실제 접수가 있었음(줄 ${firstSig.length} → ${lastSig.length})`;
  });

  await check("콘솔 오류 0", async () => {
    assert.equal(errors.length, 0, `${errors.length}건: ${errors.slice(0, 4).join(" | ")}`);
    return "0";
  });
} finally {
  await browser.close();
}
console.log(`\n최근 견적 접수 현황 · 읽기만(${BASE}) · 공개 목록 ${before.length}줄\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
process.exit(failed ? 1 : 0);
