/**
 * 실제 주소 실시간 접수 현황 확인(티커). 읽기만 한다(견적을 보내지 않는다. 방문 숫자는 브라우저에서 막는다).
 * 2026-12-09 부터의 규칙: 목록은 '실제 줄 + 티커 줄(화면용으로 만든 줄)'이고, 머리줄은 늘 LIVE 다.
 * 모든 줄이 data-demo="false" 라서 실제 줄과 티커 줄은 줄 id 로 나눈다(티커 줄 id 는 'ticker-' 로 시작).
 * - 메인 390 · 1440(동작 줄이기): 목록 8줄 · 실제 줄(공개 목록 최근 것, 최대 8)이 맨 위 · 아래는 티커 줄 · 줄마다 시각 · 상태 · 머리줄 LIVE · 목록 이름
 * - 티커(동작 줄이기를 끈 창): 10초 동안 새 줄이 약 1.5초마다 맨 위로(5번 이상) · 방금 · NEW · 견적접수 · 늘 8줄 · 같은 줄 두 번 0 · 상태는 앞으로만 ·
 *   한 번의 레이아웃 밀림 0.1 이하(합은 기록만). 캡처(OUT 이 있으면 board-<폭>.webp)
 * 실행: BASE_URL=https://wannabhomecare.com node --env-file=.env.local tests/e2e/live-board.mjs
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import sharp from "sharp";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { readBoard, sampleTicker } from "./lib/board-flow.mjs";

const OUT = process.env.OUT || "";
if (OUT) mkdirSync(OUT, { recursive: true });

const BASE = (process.env.BASE_URL || "https://wannabhomecare.com").replace(/\/$/, "");
const supa = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const HEAD = "지금도 견적 신청이 들어오고 있습니다";
const LABEL = "실시간 견적 접수 목록";
// 티커 줄의 시각(relative): 방금 · N초 전 · N분 전 · N시간 전. 실제 줄의 시각(board): 방금 · N분 전 · N시간 전 · M월 D일
const TICKER_TIME = /^(방금|\d+초 전|\d+분 전|\d+시간 전)$/;
const REAL_TIME = /^(방금|\d+분 전|\d+시간 전|\d{1,2}월 \d{1,2}일)$/;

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

// 공개 목록(공개 키로 읽기만) — 홈페이지 접수 + 직접 넣은 실제 문의(Phase 4h), 최근 60일
let board = [];
if (supa && anon) {
  const since = new Date(Date.now() - 60 * 24 * 3600 * 1000).toISOString();
  for (const view of ["quote_request_board", "board_manual_board"]) {
    const r = await fetch(`${supa}/rest/v1/${view}?select=id,created_at&created_at=gte.${encodeURIComponent(since)}&order=created_at.desc&limit=40`, { headers: { apikey: anon } });
    if (r.ok) board.push(...(await r.json()));
  }
  board = board.sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 40);
}
const recent = board.some((b) => Date.now() - new Date(b.created_at).getTime() <= 24 * 3600 * 1000);
const wantReal = Math.min(board.length, 8);

const browser = await chromium.launch();
const errors = [];
async function open(width, motion, tag) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, reducedMotion: motion });
  await ctx.route("**/api/visit", (r) => r.fulfill({ status: 204, body: "" }));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${width} ${String(e).slice(0, 160)}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${width} console ${m.text().slice(0, 160)}`));
  await page.goto(`${BASE}/?${tag}=${Date.now()}`, { waitUntil: "load" });
  const aside = page.locator('aside[aria-label="견적 접수 현황"]');
  await aside.waitFor();
  return { ctx, page, aside };
}

try {
  for (const width of [390, 1440]) {
    await check(`메인 ${width}(동작 줄이기): 8줄 · 실제 줄이 맨 위 · 아래 티커 줄 · 시각 · 상태 · 머리줄 LIVE · 목록 이름`, async () => {
      const { ctx, page } = await open(width, "reduce", "lb");
      const b = await readBoard(page);
      await ctx.close();
      const n = b.rows.length;
      assert.equal(n, 8, `목록 ${n}줄`);
      let seenTicker = false;
      let real = 0;
      for (const r of b.rows) {
        assert.ok(r.status, `상태 글자 없음: ${r.text}`);
        if (r.ticker) {
          seenTicker = true;
          assert.match(r.time, TICKER_TIME, `티커 줄 시각 '${r.time}': ${r.text}`);
        } else {
          real++;
          assert.ok(!seenTicker, `티커 줄 아래에 실제 줄: ${r.text}`);
          assert.match(r.time, REAL_TIME, `실제 줄 시각 '${r.time}': ${r.text}`);
        }
      }
      assert.equal(real, wantReal, `실제 줄 ${real} · 공개 목록 ${wantReal}`);
      assert.equal(b.head, "live", `머리줄 ${b.head}`);
      assert.ok(b.headText.includes("LIVE") && b.headText.includes(HEAD), b.headText);
      assert.equal(b.label, LABEL);
      return `실제 ${real}건 · 티커 ${n - real}줄 · '${b.headText}'`;
    });
  }
  for (const width of [390, 1440]) {
    await check(`티커 ${width}: 10초 동안 새 줄이 약 1.5초마다 맨 위로 · 방금 · NEW · 견적접수 · 늘 8줄 · 같은 줄 두 번 0 · 상태는 앞으로만 · 한 번의 밀림 0.1 이하`, async () => {
      const { ctx, page, aside } = await open(width, "no-preference", "lbt");
      // 화면 밖이면 티커가 멈춘다 — 목록을 화면 가운데로
      await page.evaluate(() => document.querySelector('aside[aria-label="견적 접수 현황"]')?.scrollIntoView({ block: "center" }));
      await page.mouse.move(0, 0);
      const t0 = Date.now();
      const f = await sampleTicker(page, 10_000, 250);
      if (OUT) {
        const box = await aside.boundingBox();
        const png = await page.screenshot({ clip: { x: box.x, y: box.y, width: box.width, height: box.height } });
        await sharp(png).webp({ quality: 74 }).toFile(path.join(OUT, `board-${width}.webp`));
      }
      await ctx.close();
      assert.ok(f.arrivals >= 5 && f.arrivals <= 8, `10초 동안 새 줄 ${f.arrivals}번(약 1.5초마다 한 줄)`);
      assert.deepEqual(f.badArrivals, [], `들어온 줄이 방금 · NEW · 견적접수가 아님 — ${JSON.stringify(f.badArrivals.slice(0, 2))}`);
      assert.equal(f.dupes, 0, "같은 줄이 두 번 보임");
      assert.deepEqual([...f.rowCounts], [8], `줄 수 ${[...f.rowCounts]}`);
      assert.ok(f.statusAdvances >= 1, "10초 동안 상태가 넘어간 적 없음");
      assert.equal(f.statusBackwards, 0, "상태가 거꾸로 감");
      assert.equal(f.last.head, "live");
      assert.ok(f.clsMax <= 0.1, `한 번의 레이아웃 밀림 ${f.clsMax}`);
      return `${Math.round((Date.now() - t0) / 1000)}초 · 새 줄 ${f.arrivals}번(${f.arrivalTimes.join(" · ")}초) · 상태 넘김 ${f.statusAdvances}번 · 같은 줄 0 · 밀림 한 번 최대 ${f.clsMax} · 합 ${f.cls}${OUT ? ` · 캡처 board-${width}.webp` : ""}`;
    });
  }
  await check("콘솔 오류 0", async () => {
    assert.equal(errors.length, 0, `${errors.length}건: ${errors.slice(0, 4).join(" | ")}`);
    return "0";
  });
} finally {
  await browser.close();
}
console.log(`\n실시간 접수 현황 · 읽기만(${BASE}) · 공개 목록 ${board.length}건 · 24시간 안 ${recent ? "있음" : "없음"}\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
process.exit(failed ? 1 : 0);
