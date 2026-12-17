/**
 * 실제 주소 견적 현황 확인(Phase 4j · 7c). 읽기만 한다(견적을 보내지 않는다. 방문 숫자는 브라우저에서 막는다).
 * - 공개 키로 읽은 값(공개 목록 뷰 7일 안 8줄 · 홈페이지 견적 수 뷰)에서 바라는 모양을 정한다:
 *   가장 새 실제 접수가 48시간 안이면 목록 + 숫자 한 줄, 아니면 숫자 카드만, 0건이면 견적 시작 카드.
 * - 메인 390 · 1440: 모양 · 숫자 = 공개 숫자 · 보이는 줄 = 공개 목록 줄 · 만든 줄 0 · 시각 글자 · 머리말 · 가로 넘침 0.
 * - /api/board 의 total = 공개 숫자 · 직접 넣은 줄 뷰는 공개 키로 읽히지 않는다.
 * - 관찰(기본 120초, WATCH_MS 로 바꿈): 그동안 실제 접수가 없으면 모양 · 숫자 · 줄이 그대로.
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
const HOUR = 3_600_000;
const totalLine = (n) => `지금까지 홈페이지로 받은 견적 문의 ${n.toLocaleString("en-US")}건`;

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

/** 공개 키로 읽은 값 — 목록(7일 안 최신순 8줄) · 숫자 · 바라는 모양 */
async function publicState() {
  const since = new Date(Date.now() - 7 * 24 * HOUR).toISOString();
  const r = await fetch(`${supa}/rest/v1/quote_request_board?select=id,created_at&created_at=gte.${encodeURIComponent(since)}&order=created_at.desc&limit=8`, { headers: { apikey: anon } });
  assert.ok(r.ok, `공개 목록 뷰 ${r.status}`);
  const list = await r.json();
  const c = await fetch(`${supa}/rest/v1/quote_request_count?select=total`, { headers: { apikey: anon } });
  assert.ok(c.ok, `숫자 뷰 ${c.status}`);
  const total = (await c.json())[0]?.total ?? 0;
  const newest = list[0] ? Date.parse(list[0].created_at) : null;
  const mode = newest !== null && Date.now() - newest <= 48 * HOUR ? "list" : total > 0 ? "count" : "start";
  return { ids: list.map((x) => x.id), total, mode, newest: list[0]?.created_at ?? null };
}
assert.ok(supa && anon, "공개 키가 없어 공개 목록을 읽을 수 없음");
const before = await publicState();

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
  await check("공개 값: /api/board total = 공개 숫자 · 직접 넣은 줄 뷰는 공개 키로 읽히지 않는다", async () => {
    const api = await (await fetch(`${BASE}/api/board?t=${Date.now()}`, { cache: "no-store" })).json();
    assert.deepEqual(Object.keys(api).sort(), ["rows", "total"]);
    const now = await publicState();
    assert.ok([before.total, now.total].includes(api.total), `/api/board ${api.total} · 공개 숫자 ${now.total}`);
    const manual = await fetch(`${supa}/rest/v1/board_manual_board?select=id&limit=1`, { headers: { apikey: anon } });
    assert.ok(!manual.ok, `직접 넣은 줄 뷰가 공개 키로 읽힘(${manual.status})`);
    return `total ${api.total} · 줄 ${api.rows.length} · 직접 넣은 줄 뷰 ${manual.status}`;
  });

  for (const width of [390, 1440]) {
    await check(`메인 ${width}: 모양 · 숫자 · 줄 = 공개 값 · 만든 줄 0 · 시각 글자 · 머리말 · 가로 넘침 0`, async () => {
      const { ctx, page } = await open(width, "lb");
      const b = await readBoard(page);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      await ctx.close();
      assert.ok(over <= 0, `가로 넘침 ${over}px`);
      const now = await publicState();
      // 화면은 몇 분 묵었을 수 있다 — 지금과 읽은 때(실행 시작) 중 하나와 같으면 된다
      const match = [now, before].find((w) => w.mode === b.mode && (w.mode !== "list" || JSON.stringify(w.ids) === JSON.stringify(b.rows.map((r) => r.id))));
      assert.ok(match, `화면 ${b.mode}(줄 ${b.rows.length}) · 공개 값 ${now.mode}(줄 ${now.ids.length}, 가장 새 ${now.newest})`);
      assert.ok(b.rows.every((r) => !r.id.startsWith("ticker-")), "만든 줄(ticker-)이 있음");
      if (b.mode === "start") {
        assert.equal(b.start, 1);
        return "견적 시작 카드(홈페이지 견적 0건)";
      }
      if (b.mode === "count") {
        assert.equal(b.rows.length, 0, "숫자 카드인데 목록 줄");
        assert.equal(b.count, match.total);
        assert.equal(b.countText, totalLine(match.total));
        return `숫자 카드만 · '${b.countText}' · 가장 새 접수 ${match.newest ?? "7일 넘음"} · 넘침 ${over}px`;
      }
      assert.equal(b.total, match.total);
      assert.equal(b.totalText, totalLine(match.total));
      for (const r of b.rows) {
        assert.ok(r.status, `상태 글자 없음: ${r.text}`);
        assert.match(r.time, REAL_TIME, `시각 '${r.time}': ${r.text}`);
      }
      assert.equal(b.head, "recent");
      assert.equal(b.headText, HEAD);
      assert.equal(b.label, LABEL);
      return `목록 ${b.rows.length}줄 + '${b.totalText}' · 시각 ${b.rows.map((r) => r.time).join(" / ")} · 넘침 ${over}px`;
    });
  }

  await check(`${Math.round(WATCH_MS / 1000)}초 관찰(1440): 실제 접수가 없으면 모양 · 숫자 · 줄이 그대로`, async () => {
    const { ctx, page } = await open(1440, "lbw");
    await page.evaluate(() => document.querySelector('aside[aria-label="견적 접수 현황"]')?.scrollIntoView({ block: "center" }));
    await page.mouse.move(0, 0);
    const look = (b) => JSON.stringify([b.mode, b.count, b.total, sig(b)]);
    const first = look(await readBoard(page));
    const pubStart = await publicState();
    const t0 = Date.now();
    let samples = 0;
    let last = first;
    while (Date.now() - t0 < WATCH_MS) {
      await page.waitForTimeout(5_000);
      const b = await readBoard(page);
      samples++;
      last = look(b);
      assert.ok(b.rows.every((r) => !r.id.startsWith("ticker-")), "만든 줄이 생김");
      assert.ok(b.rows.length <= 8, `줄 ${b.rows.length}`);
    }
    const pubEnd = await publicState();
    await ctx.close();
    if (pubStart.total === pubEnd.total && JSON.stringify(pubStart.ids) === JSON.stringify(pubEnd.ids)) {
      assert.equal(last, first, "실제 접수가 없었는데 화면이 바뀜");
      return `${samples}번 읽음 · 실제 접수 없음 · 그대로`;
    }
    return `${samples}번 읽음 · 그동안 실제 접수가 있었음(숫자 ${pubStart.total} → ${pubEnd.total})`;
  });

  await check("콘솔 오류 0", async () => {
    assert.equal(errors.length, 0, `${errors.length}건: ${errors.slice(0, 4).join(" | ")}`);
    return "0";
  });
} finally {
  await browser.close();
}
console.log(`\n견적 현황 · 읽기만(${BASE}) · 공개 숫자 ${before.total} · 7일 안 줄 ${before.ids.length} · 바라는 모양 ${before.mode}\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
process.exit(failed ? 1 : 0);
