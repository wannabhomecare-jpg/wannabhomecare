/**
 * Phase 4h 3단계 — 실제 접수 직접 넣기(격리 서버).
 *
 * 값을 쓰는 시험이다 — 격리 서버(SITE_CONTENT_NS=e2e · E2E_PRODUCTION=1)에서만 돈다. 직접 넣기 줄은 시험 표시(is_test)로만 넣고 끝나면 지운다.
 * 실제 직접 넣기 줄(is_test=false)은 세기만 하고 건드리지 않는다. 메인 목록에는 시험 줄만 보인다(src/lib/board.ts).
 *
 * 확인
 *  1. 관리자 › 실시간 현황판: 안내 문장 · 줄 수 안내 · 칸 7개뿐(전화번호 · 이름 · 메모 칸 없음) · 묶어 넣거나 대신 채우는 단추 없음 ·
 *     틀린 값(성 두 글자 · 미래 시각 · 60일 넘음 · 빈 칸)은 안내만 하고 저장하지 않음
 *  2. 12줄을 한 줄씩 넣기 → 줄 수 안내 '실제 접수 12건(홈페이지 0 · 직접 넣은 12) · 예시 줄 없이 실제 접수만으로 흐릅니다'
 *  3. 메인 1440 · 390: '예시' 0(줄 · 칩 · 안내) · 실제 줄만 약 1초마다 흐름 · 한 화면에 같은 줄 0 · 시각 '분 전 · 시간 전 · 월 일' · LIVE · CLS 0
 *  4. 공개 목록 값(/api/board): 6개 열 · 가린 이름 · 받은 경로 없음
 *  5. 고치기(상태) → 공개 목록에 반영
 *  6. 9줄 지우기 → 3줄 → 예시 줄이 다시 보임(실제 3 + 예시 5, 줄마다 '예시' · 칩 · 안내 한 줄)
 *  7. 실제 같은 번호(010-0000-0001)로 접수 → 열어 둔 메인에 15초 안에 맨 위 NEW · LIVE
 *  8. 화면 오류 0
 * 실행: node --env-file=.env.local tests/e2e/run-isolated.mjs --only=board-manual
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { adminClient, assertWriteTarget, E2E_PHONE, manualState, newTestQuoteCount, testQuoteIds } from "./lib/isolation.mjs";
import { login, open as openAdmin } from "./lib/repeat.mjs";
import { readBoard, ROW_SEL } from "./lib/board-flow.mjs";

const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
await assertWriteTarget(BASE);
const PW = process.env.ADMIN_PASSWORD;
if (!PW) {
  console.error("ADMIN_PASSWORD 가 없어 멈춤");
  process.exit(2);
}
const sb = adminClient();
const KEEP = await testQuoteIds(sb);
const before = await manualState(sb);
const startedAt = new Date().toISOString();
const NAME = `시험직접${Date.now().toString().slice(-5)}`;
const NOTE = "‘예시’ 표시 줄은 화면 이해를 돕기 위한 예시입니다. 실제 접수는 맨 위에 보입니다.";
const GUIDE = "전화 · 카카오톡 등으로 실제로 받은 문의만 넣어 주세요. 홈페이지 목록에 실제 접수로 보입니다.";
const REAL_TIME = /^(방금|\d+분 전|\d+시간 전|\d{1,2}월 \d{1,2}일)$/;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const XFF = { "x-forwarded-for": "198.51.100.43" };
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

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
/** 한국 시각 'YYYY-MM-DDTHH:mm'(ago 밀리초 전) */
const kstLocal = (ago) => new Date(Date.now() - ago + 9 * HOUR).toISOString().slice(0, 16);

// 넣을 12줄(한 줄씩): 하나는 3분 전(NEW · LIVE), 나머지는 몇 시간 ~ 30일 전
const ENTRIES = [
  { service: "aircon", sido: "서울", sigungu: "중구", surname: "김", ago: 3 * MIN, status: "pending", channel: "phone" },
  { service: "clean", cleanType: "이사청소", sido: "서울", sigungu: "강동구", surname: "이", ago: 40 * MIN, status: "quote", channel: "kakao" },
  { service: "grout", sido: "경기", sigungu: "성남시", surname: "박", ago: 2 * HOUR, status: "quote", channel: "naver" },
  { service: "coating", sido: "인천", sigungu: "연수구", surname: "최", ago: 5 * HOUR, status: "active", channel: "phone" },
  { service: "newhome", sido: "서울", sigungu: "마포구", surname: "정", ago: 20 * HOUR, status: "done", channel: "other" },
  { service: "clean", sido: "서울", sigungu: "송파구", surname: "강", ago: 26 * HOUR, status: "done", channel: "phone" },
  { service: "aircon", sido: "경기", sigungu: "수원시", surname: "조", ago: 2 * DAY, status: "done", channel: "kakao" },
  { service: "clean", cleanType: "입주청소", sido: "서울", sigungu: "노원구", surname: "윤", ago: 3 * DAY, status: "done", channel: "phone" },
  { service: "grout", sido: "서울", sigungu: "강서구", surname: "장", ago: 5 * DAY, status: "done", channel: "naver" },
  { service: "coating", sido: "경기", sigungu: "고양시", surname: "임", ago: 8 * DAY, status: "done", channel: "phone" },
  { service: "newhome", sido: "인천", sigungu: "남동구", surname: "한", ago: 15 * DAY, status: "done", channel: "kakao" },
  { service: "aircon", sido: "서울", sigungu: "은평구", surname: "오", ago: 30 * DAY, status: "done", channel: "phone" },
];

const browser = await chromium.launch();
const errors = [];
async function newPage(width, motion = "no-preference") {
  const ctx = await browser.newContext({
    viewport: { width, height: width < 600 ? 844 : 900 },
    ...(width < 600 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
    reducedMotion: motion,
    userAgent: width < 600 ? undefined : UA,
    extraHTTPHeaders: XFF,
  });
  await ctx.route("**/api/visit", (r) => r.fulfill({ status: 204, body: "" }));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${width} ${String(e).slice(0, 160)}`));
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errors.push(`${width} console ${m.text().slice(0, 160)}`));
  page.on("dialog", (d) => d.accept());
  return { ctx, page };
}

const created = [];
let admin = null;
const form = () => admin.page.locator("[data-manual-form]");
const message = () => admin.page.locator("[data-manual-message]").innerText();

async function fill(e, { save = true } = {}) {
  const f = form();
  await f.locator("[data-manual-service]").selectOption(e.service);
  if (e.cleanType) await f.locator("[data-manual-clean-type]").selectOption(e.cleanType);
  const region = f.locator("[data-manual-region]");
  if (await region.getByRole("button", { name: "다시 선택" }).count()) await region.getByRole("button", { name: "다시 선택" }).click();
  await region.getByRole("button", { name: e.sido, exact: true }).click();
  await region.getByRole("button", { name: e.sigungu, exact: true }).click();
  await f.locator("[data-manual-surname]").fill(e.surname);
  await f.locator("[data-manual-received]").fill(e.at ?? kstLocal(e.ago));
  await f.locator("[data-manual-status]").selectOption(e.status);
  await f.locator("[data-manual-channel]").selectOption(e.channel);
  if (save) await f.locator("[data-manual-save]").click();
}
const testRows = async () =>
  (await sb.from("board_manual_entries").select("id, surname, status, channel, received_at").eq("is_test", true).gte("created_at", startedAt).order("received_at", { ascending: false })).data ?? [];

/** 메인 목록(ISR 이라 저장 뒤 첫 요청은 예전 화면일 수 있다 — 바라는 모양이 될 때까지 다시 연다) */
async function homeUntil(width, want, tag) {
  return until(async () => {
    const { ctx, page } = await newPage(width);
    await page.goto(`${BASE}/?bm=${tag}${Date.now()}`, { waitUntil: "load" });
    await page.locator('aside[aria-label="견적 접수 현황"]').waitFor({ timeout: 15000 });
    const b = await readBoard(page);
    if (want(b)) return { ok: true, ctx, page, b };
    await ctx.close();
    return { ok: false, rows: b.rows.length, demo: b.rows.filter((r) => r.demo).length, flow: b.flow };
  }, 90000, 1500);
}

/** ms 동안 실제 줄 흐름을 적는다: 순서가 바뀐 횟수 · 같은 줄 두 번 · '예시' · 칩 · 안내 · 시각 글자 · CLS */
async function sampleRealFlow(page, ms = 10000, step = 250) {
  await page.evaluate(() => {
    window.__cls = 0;
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value;
    }).observe({ type: "layout-shift", buffered: false });
  });
  const t0 = Date.now();
  let prev = null;
  const out = { changes: 0, dupes: 0, demo: 0, tags: 0, chip: 0, note: 0, badTime: [], heads: new Set(), offsets: [] };
  while (Date.now() - t0 < ms) {
    await page.waitForTimeout(step);
    const b = await readBoard(page);
    const s = await page.evaluate((sel) => {
      const aside = document.querySelector('aside[aria-label="견적 접수 현황"]');
      const shown = (q) => [...aside.querySelectorAll(q)].filter((el) => el.getClientRects().length > 0).length;
      // 줄마다 보이는 시각 글자(휴대폰 · PC 자리 중 보이는 것)
      const times = [...aside.querySelectorAll(sel)].map((li) => [...li.querySelectorAll("time")].filter((t) => t.getClientRects().length > 0).map((t) => t.textContent.trim())[0] ?? "");
      return { chip: shown("[data-board-demo-chip]"), note: shown("[data-board-note]"), tags: shown("[data-board-demo-tag]"), times };
    }, ROW_SEL);
    const ids = b.rows.map((r) => r.id);
    if (new Set(ids).size !== ids.length || new Set(b.all).size !== b.all.length) out.dupes++;
    out.demo += b.rows.filter((r) => r.demo).length;
    out.tags += s.tags;
    out.chip += s.chip;
    out.note += s.note;
    for (const t of s.times) if (!REAL_TIME.test(t)) out.badTime.push(t);
    out.heads.add(b.head);
    const key = ids.join(",");
    if (prev !== null && key !== prev) out.changes++;
    prev = key;
    out.offsets.push(b.offset);
    out.last = b;
  }
  out.cls = await page.evaluate(() => Math.round((window.__cls ?? 0) * 10000) / 10000);
  return out;
}

try {
  admin = await newPage(1440, "reduce");
  await login(admin.page, BASE, PW);
  await openAdmin(admin.page, `${BASE}/admin/live-board`);

  await check("1. 관리자: 안내 문장 · 줄 수 안내 · 칸 7개뿐 · 묶어 넣는 단추 없음 · 틀린 값은 안내만(저장 안 함)", async () => {
    const page = admin.page;
    await page.locator("[data-manual-guide]").getByText(GUIDE, { exact: true }).waitFor();
    const counts = await page.locator("[data-board-real-counts]").innerText();
    assert.match(counts, /^실제 접수 0건\(홈페이지 0 · 직접 넣은 0\) · 8건 더 있으면 예시 줄 없이 실제 접수만 보입니다 · 10건 더 있으면 실제 접수만으로 흐릅니다$/, counts);
    // 칸: 서비스 · 지역(단추) · 성 · 받은 시각 · 상태 · 받은 경로(+ 청소면 청소 형태). 전화번호 · 이름 · 메모 칸 없음
    const fields = await form().evaluate((f) => [...f.querySelectorAll("input, select, textarea")].map((el) => `${el.tagName.toLowerCase()}:${el.type}`));
    assert.deepEqual(fields, ["select:select-one", "input:text", "input:datetime-local", "select:select-one", "select:select-one"], JSON.stringify(fields));
    const text = await page.locator("[data-manual-entries]").innerText();
    for (const w of ["전화번호", "휴대폰", "메모", "무작위", "샘플", "자동", "한꺼번에", "여러 줄"]) assert.ok(!text.includes(w), `화면에 '${w}'`);
    const buttons = await form().locator("button").allInnerTexts();
    assert.ok(buttons.every((b) => /^(넣기|서울|경기|인천)$/.test(b.trim())), `단추 ${JSON.stringify(buttons)}`);
    // 틀린 값
    const bad = [
      [{ ...ENTRIES[0], surname: "김철" }, "surname", "성을 한 글자로 적어 주세요. 예: 김"],
      [{ ...ENTRIES[0], at: kstLocal(-30 * MIN) }, "receivedAt", "지금보다 뒤의 시각은 넣을 수 없습니다."],
      [{ ...ENTRIES[0], at: kstLocal(61 * DAY) }, "receivedAt", "60일보다 오래된 문의는 넣을 수 없습니다."],
    ];
    for (const [e, k, msg] of bad) {
      await fill(e);
      await page.locator(`[data-manual-error="${k}"]`).getByText(msg, { exact: true }).waitFor({ timeout: 5000 });
    }
    // 빈 칸으로 넣기
    await page.goto(`${BASE}/admin/live-board`, { waitUntil: "load" });
    await openAdmin(page, `${BASE}/admin/live-board`);
    await form().locator("[data-manual-save]").click();
    for (const k of ["service", "region", "surname", "receivedAt", "status", "channel"]) await page.locator(`[data-manual-error="${k}"]`).waitFor({ timeout: 5000 });
    await sleep(800);
    assert.equal((await testRows()).length, 0, "틀린 값이 저장됨");
    return `안내 문장 · '${counts}' · 칸 ${fields.length}개(+청소 형태) · 단추 '넣기'뿐 · 성 두 글자 · 미래 · 61일 전 · 빈 칸 → 안내 · 저장 0줄`;
  });

  await check("2. 12줄을 한 줄씩 넣기 → 줄 수 안내 '…직접 넣은 12) · 예시 줄 없이 실제 접수만으로 흐릅니다'", async () => {
    const page = admin.page;
    await openAdmin(page, `${BASE}/admin/live-board`);
    for (const [i, e] of ENTRIES.entries()) {
      await fill(e);
      await until(async () => (await message()).includes("넣었습니다"), 15000, 150);
      await until(async () => (await page.locator("[data-manual-row]").count()) === i + 1, 10000, 150);
    }
    const saved = await testRows();
    assert.equal(saved.length, 12);
    created.push(...saved.map((r) => r.id));
    const counts = await page.locator("[data-board-real-counts]").innerText();
    assert.equal(counts, "실제 접수 12건(홈페이지 0 · 직접 넣은 12) · 예시 줄 없이 실제 접수만으로 흐릅니다");
    // 받은 경로는 관리자 목록에만
    const list = await page.locator("[data-manual-list]").innerText();
    assert.ok(list.includes("카카오톡") && list.includes("네이버"), "관리자 목록에 받은 경로가 없음");
    return `저장 12줄(한 줄씩) · '${counts}'`;
  });

  for (const width of [1440, 390]) {
    await check(`3. 메인 ${width}: '예시' 0 · 실제 줄만 약 1초마다 흐름 · 같은 줄 0 · 시각 그대로 · LIVE · CLS 0`, async () => {
      const r = await homeUntil(width, (b) => b.flow === "on" && b.rows.length >= 8 && b.rows.every((x) => !x.demo), `flow${width}`);
      const { ctx, page } = r;
      const kind = await page.locator('[data-flow-kind="real"]').count();
      assert.equal(kind, 1, "실제 줄 흐름 칸이 없음");
      const s = await sampleRealFlow(page, 10000);
      await ctx.close();
      assert.ok(s.changes >= 6, `10초 동안 순서가 ${s.changes}번 바뀜`);
      assert.equal(s.dupes, 0, "한 화면에 같은 줄 두 번");
      assert.equal(s.demo + s.tags + s.chip + s.note, 0, `예시 줄 ${s.demo} · '예시' ${s.tags} · 칩 ${s.chip} · 안내 ${s.note}`);
      assert.deepEqual(s.badTime.slice(0, 3), [], `시각 글자 ${JSON.stringify(s.badTime.slice(0, 3))}`);
      assert.deepEqual([...s.heads], ["live"], `머리줄 ${[...s.heads]}`);
      assert.ok(s.cls < 0.001, `CLS ${s.cls}`);
      const offs = s.offsets.filter((o) => o !== null);
      return `순서 바뀜 ${s.changes}번(10초) · 흐름 자리 ${offs[0]} → ${offs.at(-1)} · 같은 줄 0 · 예시 0 · LIVE · CLS ${s.cls} · 마지막 맨 위 '${s.last.rows[0]?.text}'`;
    });
  }

  await check("3-1. 동작 줄이기(390): 흐르지 않고 최신 8줄 그대로(맨 위 3분 전 줄에 NEW)", async () => {
    const { ctx, page } = await newPage(390, "reduce");
    try {
      await page.goto(`${BASE}/?bm=still${Date.now()}`, { waitUntil: "load" });
      // 서버가 그린 첫 화면은 흐름 칸이 'on' 이다 — 브라우저가 동작 줄이기를 읽은 뒤 'off' 가 된다
      const r = await until(async () => {
        const b = await readBoard(page);
        return b.flow === "off" && b.rows.length === 8 ? { ok: true, b } : { ok: false, flow: b.flow, rows: b.rows.length };
      }, 15000, 250);
      await sleep(3000);
      const b2 = await readBoard(page);
      assert.deepEqual(b2.rows.map((x) => x.id), r.b.rows.map((x) => x.id), "동작 줄이기인데 움직임");
      assert.equal(b2.offset, r.b.offset, "흐름 자리가 바뀜");
      assert.ok(r.b.rows[0].news >= 1 && /김○○/.test(r.b.rows[0].text), `맨 위 '${r.b.rows[0].text}'`);
      return `3초 동안 그대로 · 맨 위 '${r.b.rows[0].text}'`;
    } finally {
      await ctx.close();
    }
  });

  await check("4. 공개 목록 값(/api/board): 6개 열 · 가린 이름 · 받은 경로 없음", async () => {
    const items = await (await fetch(`${BASE}/api/board?t=${Date.now()}`, { cache: "no-store" })).json();
    const mine = items.filter((it) => created.includes(it.id));
    assert.equal(mine.length, 12);
    for (const it of mine) {
      assert.deepEqual(Object.keys(it).sort(), ["created_at", "id", "masked_name", "region", "service_label", "status"]);
      assert.match(it.masked_name, /^[가-힣]○○$/);
    }
    const text = JSON.stringify(items);
    for (const w of ["phone", "kakao", "naver", "other", "카카오톡", "네이버", "channel", "surname", "is_test"]) assert.ok(!text.includes(w), `공개 값에 ${w}`);
    return `12줄 · 열 6개 · 예: '${mine[0].masked_name} ${mine[0].region} ${mine[0].service_label}'`;
  });

  await check("5. 고치기(상태 견적접수 → 작업완료) → 공개 목록에 반영", async () => {
    const page = admin.page;
    const first = (await testRows())[0];
    await page.locator(`[data-manual-row="${first.id}"] [data-manual-edit]`).click();
    await until(async () => (await form().getAttribute("data-manual-form")) === "edit", 5000, 100);
    assert.equal(await form().locator("[data-manual-surname]").inputValue(), first.surname);
    await form().locator("[data-manual-status]").selectOption("done");
    await form().locator("[data-manual-save]").click();
    await until(async () => (await message()).includes("고친 내용을 저장했습니다"), 15000, 150);
    const it = await until(async () => {
      const items = await (await fetch(`${BASE}/api/board?t=${Date.now()}`, { cache: "no-store" })).json();
      const x = items.find((i) => i.id === first.id);
      return x?.status === "done" ? { ok: true, x } : { ok: false, status: x?.status };
    }, 15000, 500);
    const { data } = await sb.from("board_manual_entries").select("status").eq("id", first.id).single();
    assert.equal(data.status, "done");
    return `${it.x.masked_name} 상태 pending → done(공개 목록)`;
  });

  await check("6. 9줄 지우기 → 3줄 → 예시 줄이 다시 보임(실제 3 + 예시 5 · '예시' 표시 · 칩 · 안내 한 줄)", async () => {
    const page = admin.page;
    const ids = (await testRows()).slice(3).map((r) => r.id);
    assert.equal(ids.length, 9);
    for (const id of ids) {
      await page.locator(`[data-manual-row="${id}"] [data-manual-delete]`).click();
      await until(async () => (await page.locator(`[data-manual-row="${id}"]`).count()) === 0, 10000, 150);
    }
    assert.equal((await testRows()).length, 3);
    const counts = await page.locator("[data-board-real-counts]").innerText();
    assert.equal(counts, "실제 접수 3건(홈페이지 0 · 직접 넣은 3) · 5건 더 있으면 예시 줄 없이 실제 접수만 보입니다 · 7건 더 있으면 실제 접수만으로 흐릅니다");
    const out = [];
    for (const width of [1440, 390]) {
      const r = await homeUntil(width, (b) => b.rows.filter((x) => !x.demo).length === 3 && b.rows.filter((x) => x.demo).length >= 5, `mix${width}`);
      const b = r.b;
      const marks = await r.page.evaluate(() => {
        const aside = document.querySelector('aside[aria-label="견적 접수 현황"]');
        const shown = (q) => [...aside.querySelectorAll(q)].filter((el) => el.getClientRects().length > 0).length;
        return { chip: shown("[data-board-demo-chip]"), note: aside.querySelector("[data-board-note]")?.textContent.trim() ?? null };
      });
      await r.ctx.close();
      assert.ok(b.rows.slice(0, 3).every((x) => !x.demo), "실제 줄이 맨 위가 아님");
      assert.ok(b.rows.filter((x) => x.demo).every((x) => x.tag >= 1 && x.news === 0), "예시 줄에 '예시' 빠짐 · NEW");
      assert.equal(marks.chip, 1, "'예시' 칩");
      assert.equal(marks.note, NOTE);
      assert.equal(b.flow === "on" || b.flow === "off", true, "예시 줄 흐름 칸");
      out.push(`${width}: 실제 3 + 예시 ${b.rows.filter((x) => x.demo).length} · 칩 · 안내 · '${b.headText}'`);
    }
    return `지운 9줄 · '${counts}' · ${out.join(" / ")}`;
  });

  await check("7. 실제 같은 번호(010-0000-0001)로 접수 → 열어 둔 메인(1440)에 15초 안에 맨 위 NEW · LIVE", async () => {
    const watcher = await newPage(1440, "reduce");
    await watcher.page.goto(`${BASE}/?bm=watch${Date.now()}`, { waitUntil: "load" });
    await watcher.page.locator("[data-board-list]").first().waitFor();
    const { ctx, page } = await newPage(1440, "reduce");
    await page.goto(`${BASE}/?bm=quote${Date.now()}#quote`, { waitUntil: "load" });
    const q = page.locator("#quote");
    const ask = (t) => q.locator("h3").filter({ hasText: t }).waitFor({ timeout: 15000 });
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
    const t0 = Date.now();
    await ctx.close();
    const row = await until(async () => {
      const { data } = await sb.from("quote_requests").select("id").eq("phone", E2E_PHONE).eq("customer_name", NAME).maybeSingle();
      return data ? { ok: true, id: data.id } : false;
    }, 10000, 300);
    const first = await until(async () => {
      const b = await readBoard(watcher.page);
      const top = b.rows[0];
      return top?.id === row.id && top.news >= 1 && b.head === "live" ? { ok: true, b } : { ok: false, top: top?.text };
    }, 20000, 250);
    const took = Math.round((Date.now() - t0) / 100) / 10;
    await watcher.ctx.close();
    assert.ok(took <= 16, `${took}초`);
    return `${took}초 · 맨 위 '${first.b.rows[0].text}' · LIVE`;
  });

  await check("8. 화면 오류 0", async () => {
    assert.deepEqual(errors, []);
    return "0";
  });
} finally {
  await browser.close();
  // 이 시험이 넣은 직접 넣기 줄(시험 표시)과 접수 한 줄만 지운다
  const mine = (await sb.from("board_manual_entries").select("id").eq("is_test", true).gte("created_at", startedAt)).data ?? [];
  if (mine.length) await sb.from("board_manual_entries").delete().in("id", mine.map((r) => r.id));
  const q = ((await sb.from("quote_requests").select("id").eq("phone", E2E_PHONE).eq("customer_name", NAME)).data ?? []).filter((r) => !KEEP.has(r.id));
  if (q.length) await sb.from("quote_requests").delete().in("id", q.map((r) => r.id));
  const after = await manualState(sb);
  const leftQuotes = await newTestQuoteCount(sb, KEEP);
  const ok = after.test === 0 && after.real === before.real && leftQuotes === 0;
  rows.push(`| 정리: 직접 넣기 시험 줄 · 시험 접수 | ${ok ? "통과" : "실패"} | 지운 직접 넣기 ${mine.length}줄 · 남은 시험 줄 ${after.test} · 실제 직접 넣기 ${before.real} → ${after.real} · 지운 접수 ${q.length} · 남은 시험 접수 ${leftQuotes} |`);
  if (!ok) failed = true;
  console.log(`\n실제 접수 직접 넣기(${BASE})\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
  process.exit(failed ? 1 : 0);
}
