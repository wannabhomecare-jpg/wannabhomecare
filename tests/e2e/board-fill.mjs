/**
 * 실시간 견적 접수 현황(티커) — 2026-12-09 부터의 규칙.
 *
 * 값을 쓰는 시험이다 — 격리된 로컬 e2e 서버(SITE_CONTENT_NS=e2e)에서만 돈다.
 * - site_content 는 'e2e:live_board' 만 읽고 쓰고, 끝나면 시작 전 값으로 되돌린다.
 * - 격리 서버의 목록은 실제 접수 대신 시험 접수(010-0000-0001, 공개 목록에 안 보이는 줄)만 읽는다(src/lib/board.ts).
 *   시험 접수 하나를 견적 폼으로 넣고, 끝나면 지운다.
 *
 * 목록은 '실제 줄 + 티커 줄(화면용으로 만든 줄)'이다. 모든 줄이 data-demo="false" 라서 둘은 줄 id 로 나눈다(티커 줄 id 는 'ticker-' 로 시작).
 * 티커는 약 1.5초마다 새 줄을 맨 위에 넣고(방금 · NEW · 견적접수), 약 1.8초마다 보이는 줄 하나의 상태를 한 단계 넘긴다.
 *
 * 확인
 *  1. 메인 390 · 1440(동작 줄이기): 8줄 · 머리줄 LIVE(실제 접수가 없어도) · 목록 이름 · 줄마다 시각 · 상태 · 전부 티커 줄 · 7초 동안 그대로
 *  1-1. 하이드레이션: 브라우저 시계를 9분 앞으로(묵은 캐시 HTML 과 같은 조건) 열어도 React 오류(#418) 0 · 목록 8줄 그대로 — 서버 HTML 의 NEW 는 서버가 그린 시각으로 정해지므로
 *       첫 화면을 브라우저 시각으로 그리면 10분 경계 근처 줄이 어긋난다
 *  2. 티커(1440 · 390): 10초 동안 새 줄이 맨 위로 약 1.5초마다 들어옴 · 방금 · NEW · 견적접수 · 늘 8줄 · 같은 줄 두 번 0 · 상태는 앞으로만 · 밀림 기록
 *  3. 멈춤: 동작 줄이기 · 마우스를 올림 → 새 줄 · 상태 넘김 0, 마우스를 치우면 다시 움직임
 *  4. 시험 접수 하나 → 열어 둔 메인에 15초(+ 읽는 시간) 안에 맨 위 실제 줄(NEW) · LIVE · 아래 티커 7줄(동작 줄이기), 티커가 도는 화면에도 나타남.
 *     새로 연 메인도 맨 위가 실제 줄 + 티커 7줄
 *  5. 관리자: '지금 실제 1건 · 티커 7줄'(티커 줄을 실제로 세지 않는다) · 스위치는 '실시간 목록 보이기' 하나뿐('예시 줄 함께 보이기' · '촬영용 보기'는 2026-12-09 에 없앴다) · 메인은 8줄 · LIVE
 * 실행: node --env-file=.env.local tests/e2e/run-isolated.mjs --only=board-fill
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { adminClient, assertWriteTarget, freshPages, newTestQuoteCount, nsKey, E2E_PHONE, testQuoteIds } from "./lib/isolation.mjs";
import { login, open as openAdmin } from "./lib/repeat.mjs";
import { readBoard, sampleTicker } from "./lib/board-flow.mjs";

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
const HEAD = "지금도 견적 신청이 들어오고 있습니다";
const LABEL = "실시간 견적 접수 목록";
// 티커 줄의 시각(relative): 방금 · N초 전 · N분 전 · N시간 전. 실제 줄의 시각(board): 방금 · N분 전 · N시간 전 · M월 D일
const TICKER_TIME = /^(방금|\d+초 전|\d+분 전|\d+시간 전)$/;
const REAL_TIME = /^(방금|\d+분 전|\d+시간 전|\d{1,2}월 \d{1,2}일)$/;

const rows = [];
let failed = false;
let phase = "";
async function check(name, fn) {
  phase = name.slice(0, 2).trim();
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
await sb.from("site_content").upsert({ key: nsKey("live_board"), value: { enabled: true } }, { onConflict: "key" });
const startTests = (await sb.from("quote_requests").select("id", { count: "exact", head: true }).eq("phone", E2E_PHONE)).count ?? 0;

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
  page.on("pageerror", (e) => errors.push(`[${phase}] ${width} ${String(e).slice(0, 160)}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`[${phase}] ${width} console ${m.text().slice(0, 160)}`));
  return { ctx, page };
}

/** 메인 첫 화면 오른쪽 목록의 상태 */
async function board(page) {
  await page.locator('aside[aria-label="견적 접수 현황"]').waitFor({ timeout: 15000 });
  return readBoard(page);
}
/** 동작 줄이기로 연 메인(티커가 멈춘 서버가 그린 그대로의 줄) */
async function homeBoard(width, tag) {
  const { ctx, page } = await newPage(width);
  await page.goto(`${BASE}/?b=${tag}${Date.now()}`, { waitUntil: "load" });
  const b = await board(page);
  await ctx.close();
  return b;
}

try {
  await freshPages(BASE, ["/"]);

  await check("1. 메인 390 · 1440(동작 줄이기): 8줄 · 머리줄 LIVE · 줄마다 시각 · 상태 · 전부 티커 줄 · 7초 동안 그대로", async () => {
    assert.equal(startTests, 0, `시작할 때 시험 접수가 ${startTests}건 남아 있음`);
    const out = [];
    for (const w of [390, 1440]) {
      const { ctx, page } = await newPage(w);
      await page.goto(`${BASE}/?b=s${w}${Date.now()}`, { waitUntil: "load" });
      const b = await until(async () => {
        const x = await board(page);
        return x.rows.length === 8 && x.rows.every((r) => r.ticker) ? { ok: true, ...x } : { ok: false, rows: x.rows.length, kinds: x.rows.map((r) => r.id.slice(0, 7)) };
      });
      // 24시간 안 실제 접수가 없어도 머리줄은 LIVE
      assert.equal(b.head, "live");
      assert.ok(b.headText.includes("LIVE") && b.headText.includes(HEAD), b.headText);
      assert.equal(b.label, LABEL);
      for (const r of b.rows) {
        assert.ok(TICKER_TIME.test(r.time), `시각 '${r.time}': ${r.text}`);
        assert.ok(r.status, `상태 글자 없음: ${r.text}`);
        assert.ok(/[가-힣]○○/.test(r.text), `가린 이름 없음: ${r.text}`);
      }
      // 동작 줄이기: 7초 동안 줄 · 상태가 그대로
      const f = await sampleTicker(page, 7000, 500);
      await ctx.close();
      assert.equal(f.arrivals, 0, `${w}: 동작 줄이기인데 새 줄 ${f.arrivals}번`);
      assert.equal(f.statusAdvances + f.statusBackwards, 0, `${w}: 동작 줄이기인데 상태가 바뀜`);
      assert.deepEqual(f.last.rows.map((r) => [r.id, r.status]), b.rows.map((r) => [r.id, r.status]), `${w}: 줄이 바뀜`);
      out.push(`${w}: 8줄(티커 8) · '${b.headText}' · 7초 동안 그대로`);
    }
    return out.join(" / ");
  });

  await check("1-1. 브라우저 시계 +9분(묵은 캐시 HTML)으로 열어도 하이드레이션 오류 0 · 목록 8줄 그대로 · NEW 는 시각에 맞게 줄어듦", async () => {
    const out = [];
    for (const w of [1440, 390]) {
      const { ctx, page } = await newPage(w);
      const before = errors.length;
      // 서버 HTML 의 NEW 는 서버가 그린 시각으로 정해졌다. 브라우저 시계를 9분 앞으로 두면(시간은 그대로 흐른다) 캐시된 HTML 이 9분 묵었을 때와 같다 —
      // 첫 화면을 브라우저 시각으로 그리면 NEW 가 있던 줄이 달라져 React 가 목록을 다시 그린다(오류 #418)
      await ctx.clock.install({ time: Date.now() + 9 * 60_000 });
      await page.goto(`${BASE}/?b=late${w}${Date.now()}`, { waitUntil: "load" });
      const b = await board(page);
      await sleep(3000);
      const after = await readBoard(page);
      await ctx.close();
      assert.deepEqual(errors.slice(before), [], `${w}: 화면 오류`);
      assert.equal(after.rows.length, 8, `${w}: 목록 ${after.rows.length}줄`);
      assert.deepEqual(
        after.rows.map((r) => r.id),
        b.rows.map((r) => r.id),
        `${w}: 줄이 바뀜`,
      );
      assert.equal(after.head, "live");
      out.push(`${w}: 8줄 · 오류 0 · NEW ${b.rows.filter((r) => r.news).length}줄 → 3초 뒤 ${after.rows.filter((r) => r.news).length}줄`);
    }
    return out.join(" / ");
  });

  await check("2. 티커(1440 · 390): 10초 동안 새 줄이 약 1.5초마다 맨 위로 · 방금 · NEW · 견적접수 · 늘 8줄 · 같은 줄 두 번 0 · 상태는 앞으로만", async () => {
    const out = [];
    for (const w of [1440, 390]) {
      const { ctx, page } = await newPage(w, "no-preference");
      await page.goto(`${BASE}/?b=tick${w}${Date.now()}`, { waitUntil: "load" });
      await board(page);
      // 화면 밖이면 티커가 멈춘다 — 목록을 화면 가운데로(locator 동작이 아니라 evaluate: 하이드레이션과 겹쳐도 안전)
      await page.evaluate(() => document.querySelector('aside[aria-label="견적 접수 현황"]')?.scrollIntoView({ block: "center" }));
      await page.mouse.move(0, 0);
      const f = await sampleTicker(page, 10_000);
      await ctx.close();
      assert.ok(f.arrivals >= 5 && f.arrivals <= 8, `${w}: 10초 동안 새 줄 ${f.arrivals}번(약 1.5초마다 한 줄)`);
      assert.deepEqual(f.badArrivals, [], `${w}: 들어온 줄이 방금 · NEW · 견적접수가 아님 — ${JSON.stringify(f.badArrivals.slice(0, 2))}`);
      assert.equal(f.dupes, 0, `${w}: 같은 줄이 두 번 보임`);
      assert.deepEqual([...f.rowCounts], [8], `${w}: 줄 수 ${[...f.rowCounts]}`);
      assert.ok(f.statusAdvances >= 1, `${w}: 10초 동안 상태가 넘어간 적 없음`);
      assert.equal(f.statusBackwards, 0, `${w}: 상태가 거꾸로 감`);
      assert.equal(f.last.head, "live");
      // 새 줄이 끼어들 때마다 아래 줄이 밀린다 — 한 번의 밀림이 0.1(좋음 기준)을 넘지 않는지만 본다. 합은 기록만
      assert.ok(f.clsMax <= 0.1, `${w}: 한 번의 밀림 ${f.clsMax}`);
      out.push(`${w}: 새 줄 ${f.arrivals}번(${f.arrivalTimes.join("·")}초) · 상태 넘김 ${f.statusAdvances}번 · 같은 줄 0 · 밀림 한 번 최대 ${f.clsMax} · 합 ${f.cls}`);
    }
    return out.join(" / ");
  });

  await check("3. 멈춤: 동작 줄이기 → 7초 동안 그대로 · 마우스를 올림 → 7초 동안 그대로 · 치우면 다시 움직임", async () => {
    const r = await newPage(1440, "reduce");
    await r.page.goto(`${BASE}/?b=reduce${Date.now()}`, { waitUntil: "load" });
    const a = await sampleTicker(r.page, 7000, 500);
    await r.ctx.close();
    assert.equal(a.arrivals, 0, `동작 줄이기인데 새 줄 ${a.arrivals}번`);
    assert.equal(a.statusAdvances, 0, `동작 줄이기인데 상태가 ${a.statusAdvances}번 넘어감`);
    const h = await newPage(1440, "no-preference");
    await h.page.goto(`${BASE}/?b=hover${Date.now()}`, { waitUntil: "load" });
    await h.page.locator('aside[aria-label="견적 접수 현황"] [data-board-list]').hover();
    await h.page.waitForTimeout(500);
    const b = await sampleTicker(h.page, 7000, 500);
    await h.page.mouse.move(0, 0);
    const c = await sampleTicker(h.page, 7000, 500);
    await h.ctx.close();
    assert.equal(b.arrivals, 0, `마우스를 올렸는데 새 줄 ${b.arrivals}번`);
    assert.equal(b.statusAdvances, 0, `마우스를 올렸는데 상태가 ${b.statusAdvances}번 넘어감`);
    assert.ok(c.arrivals >= 1, "마우스를 치운 뒤 다시 움직이지 않음");
    return `동작 줄이기 0번 · 마우스 올림 0번 · 치운 뒤 새 줄 ${c.arrivals}번`;
  });

  await check("4. 메인을 열어 둔 채 시험 접수 하나 → 새로 고침 없이 맨 위 실제 줄(NEW) · LIVE · 아래 티커 7줄 · 걸린 시간 · 티커가 도는 화면에도 나타남", async () => {
    const watchers = [];
    for (const [w, motion] of [
      [1440, "reduce"],
      [390, "reduce"],
      [1440, "no-preference"],
    ]) {
      const v = await newPage(w, motion);
      await v.page.goto(`${BASE}/?b=watch${w}${motion[0]}${Date.now()}`, { waitUntil: "load" });
      const b0 = await board(v.page);
      assert.ok(b0.rows.every((r) => r.ticker), `${w}: 시작 때 실제 줄이 있음`);
      watchers.push({ w, motion, ...v });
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
    await page.getByPlaceholder("010-0000-0000").fill(E2E_PHONE);
    await page.getByRole("checkbox", { name: /개인정보 수집/ }).check();
    await q.getByRole("button", { name: "다음" }).click();
    await ask("특이사항");
    await q.getByRole("button", { name: "견적 요청하기" }).click();
    await ask("접수되었습니다");
    const submittedAt = Date.now();
    await ctx.close();
    const { data } = await sb.from("quote_requests").select("id, visible_on_board").eq("phone", E2E_PHONE).eq("customer_name", NAME);
    assert.equal(data?.length, 1, "시험 접수가 저장되지 않음");
    assert.equal(data[0].visible_on_board, false, "시험 접수는 실제 공개 목록에 안 보여야 한다");
    const realId = data[0].id;
    // 열어 둔 화면: 새로 고침 없이 15초마다 읽는 것으로 나타나야 한다(최악 15초 + 읽는 시간)
    const appear = [];
    for (const v of watchers) {
      const moving = v.motion !== "reduce";
      const end = submittedAt + 25_000;
      let at = null;
      let b;
      while (Date.now() < end) {
        b = await readBoard(v.page);
        // 동작 줄이기: 맨 위가 실제 줄. 티커가 도는 화면: 티커 줄이 계속 위로 들어오므로 보이는 줄 안에 실제 줄이 있으면 나타난 것
        const real = moving ? b.rows.find((r) => r.id === realId) : b.rows[0]?.id === realId ? b.rows[0] : null;
        if (real && real.news >= 1 && b.head === "live") {
          at = Date.now();
          break;
        }
        await v.page.waitForTimeout(200);
      }
      assert.ok(at, `${v.w}${moving ? "(티커)" : ""}: 25초 안에 나타나지 않음 — 맨 위 '${b?.rows[0]?.text}' · 머리줄 ${b?.head}`);
      const sec = Math.round((at - submittedAt) / 100) / 10;
      assert.ok(sec <= 16, `${v.w}: ${sec}초 걸림(15초 + 읽는 시간 1초까지)`);
      assert.equal(b.rows.length, 8);
      assert.equal(b.rows.filter((r) => !r.ticker).length, 1, "실제 줄이 하나가 아님");
      if (!moving) assert.equal(b.rows.slice(1).filter((r) => r.ticker).length, 7);
      appear.push(`${v.w}${moving ? " 티커" : ""} 열어 둔 화면 ${sec}초`);
      await v.ctx.close();
    }
    await freshPages(BASE, ["/"]);
    const out = [...appear];
    for (const w of [1440, 390]) {
      const b = await until(async () => {
        const x = await homeBoard(w, "r");
        return x.rows.length === 8 && !x.rows[0].ticker ? { ok: true, ...x } : { ok: false, rows: x.rows.length, first: x.rows[0]?.text };
      });
      assert.equal(b.rows[0].ticker, false);
      assert.ok(b.rows[0].news >= 1, `맨 위 실제 줄에 NEW 없음: ${b.rows[0].text}`);
      assert.ok(REAL_TIME.test(b.rows[0].time), `실제 줄 시각 '${b.rows[0].time}'`);
      assert.ok(/에어컨청소/.test(b.rows[0].text) && /시○○/.test(b.rows[0].text), b.rows[0].text);
      assert.equal(b.rows.slice(1).filter((r) => r.ticker).length, 7, "아래 티커 7줄");
      assert.equal(b.head, "live");
      assert.ok(b.headText.includes("LIVE") && b.headText.includes(HEAD), b.headText);
      out.push(`${w}: 1줄 '${b.rows[0].text}' + 티커 7줄 · '${b.headText}'`);
    }
    return out.join(" / ");
  });

  await check("5. 관리자: '지금 실제 1건 · 티커 7줄' · 스위치는 '실시간 목록 보이기' 하나뿐(예시 줄 · 촬영용 보기 없음) · 메인은 8줄 · LIVE", async () => {
    const { ctx, page } = await newPage(1280);
    await login(page, BASE, PW);
    await openAdmin(page, `${BASE}/admin/live-board`);
    // 스위치는 하나(실시간 목록 보이기 · 켜짐). '예시 줄 함께 보이기' · '촬영용 보기'는 없앴다
    assert.equal(await page.locator("[data-board-switch]").count(), 1, "실시간 목록 스위치가 하나가 아님");
    assert.equal(await page.locator('[data-board-switch="enabled"]').getAttribute("aria-checked"), "true");
    assert.equal(await page.locator('[data-board-switch="fillDemo"], [data-board-shoot-switch], [data-board-shoot-state]').count(), 0, "없앤 스위치가 남음");
    const main = await page.locator("main").innerText();
    for (const gone of ["예시 줄 함께 보이기", "촬영용 보기", "이 스위치는 지금 메인 목록을 바꾸지 않습니다"]) assert.ok(!main.includes(gone), `'${gone}' 글자가 남음`);
    const counts = await page.locator("[data-board-counts]").innerText();
    assert.ok(counts.includes("지금 실제 1건 · 티커 7줄"), counts);
    assert.equal(await page.locator("[data-board-counts]").getAttribute("data-board-counts"), "1/7", "티커 줄을 실제로 셈");
    assert.ok(main.includes("티커 줄은 실제 접수가 아니라 화면용으로 만든 줄"), "티커 줄 설명");
    assert.equal((await readNs("live_board"))?.enabled, true, "목록 스위치 값");
    const live = await homeBoard(1440, "adm");
    assert.equal(live.rows.length, 8, `메인 목록 ${live.rows.length}줄`);
    assert.equal(live.start, 0, "견적 시작 카드가 보임");
    assert.equal(live.head, "live");
    await ctx.close();
    return `관리자 '${counts.trim()}' · 스위치 하나(실시간 목록 보이기) · 예시 줄 · 촬영용 보기 없음 · 메인 ${live.rows.length}줄 · LIVE`;
  });

  await check("콘솔 오류 0", async () => {
    assert.equal(errors.length, 0, `${errors.length}건: ${errors.slice(0, 4).join(" | ")}`);
    return "0";
  });
} finally {
  const { data } = await sb.from("quote_requests").select("id").eq("phone", E2E_PHONE).eq("customer_name", NAME);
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
