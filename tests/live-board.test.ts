import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { execSync } from "node:child_process";
import {
  advanceDemoStatus,
  BOARD_HEAD,
  BOARD_NOTE,
  BOARD_ROWS,
  buildDemoRows,
  buildDemoCycle,
  buildFillerRows,
  demoWindow,
  hasRecent,
  isFresh,
  NEW_BADGE_MS,
  planBoard,
  REFRESH_MS,
  ROW_INTERVAL_MS,
  STATUS_INTERVAL_MS,
} from "../src/lib/live-board";
import { DEMO_POOL } from "../src/data/live-board-demo";
import { normalizeLiveBoard } from "../src/lib/site-content";
import type { QuoteBoardItem } from "../src/types/database";

const now = new Date("2026-11-21T03:00:00.000Z");
const mk = (i: number, minutesAgo: number, status: QuoteBoardItem["status"] = "quote"): QuoteBoardItem => ({
  id: `r${i}`,
  masked_name: "김○○",
  region: "서울 중구",
  service_label: "입주청소",
  status,
  created_at: new Date(now.getTime() - minutesAgo * 60_000).toISOString(),
});
/** n건의 실제 접수(섞인 순서로 — 화면은 최신순으로 놓아야 한다). 첫 줄만 3분 전, 나머지는 이틀 넘게 전 */
const reals = (n: number, recent = true) =>
  Array.from({ length: n }, (_, i) => mk(i + 1, i === 0 && recent ? 3 : 3000 + i * 7, (["pending", "quote", "done"] as const)[i % 3])).reverse();

const COUNTS = [0, 1, 4, 5, 8, 12];

/*
 * 2026-12-09: 목록은 '실제 줄 + 티커 줄' 한 가지로 그린다. 티커 줄은 buildDemoRows 가 만든 줄로,
 * 실제 줄과 같은 모양이다(demo=false · 10초~8시간 전 시각 · 나이에 따른 상태 · 새 줄은 1.5초마다 맨 위로).
 * 예전의 단계(preview · production) · 흐름 창 · 시연 규칙은 화면이 더 이상 가르지 않는다. '예시 줄 함께 보이기' · '촬영용 보기' 스위치는 2026-12-09 에 없앴다.
 */

test("목록 켬: 실제 줄이 최신순으로 맨 위, 그 아래에 그날의 티커 줄 전체(demo=false) — 줄 수는 자르지 않는다(보이는 8줄은 화면이 자른다)", () => {
  const ticker = buildDemoRows(now);
  for (const n of COUNTS) {
    const real = reals(n);
    const plan = planBoard({ stage: "production", enabled: true, real, now });
    assert.equal(plan.mode, "list", `${n}건`);
    if (plan.mode !== "list") continue;
    const want = [...real].sort((a, b) => b.created_at.localeCompare(a.created_at));
    // 실제 줄: 최신순으로 맨 위, 시각 · 상태는 들어온 그대로(시각 모양은 'board')
    assert.deepEqual(
      plan.rows.slice(0, n).map((r) => [r.id, r.created_at, r.status, r.time_variant]),
      want.map((r) => [r.id, r.created_at, r.status, "board"]),
      `${n}건: 실제 줄`,
    );
    assert.deepEqual(
      plan.reals.map((r) => r.id),
      want.map((r) => r.id),
      `${n}건: 실제 줄 전체`,
    );
    // 그 아래는 그날의 티커 줄 전체(같은 순서)
    assert.deepEqual(plan.rows.slice(n), ticker, `${n}건: 티커 줄`);
    assert.deepEqual(plan.demoCycle, ticker, `${n}건: demoCycle`);
    assert.equal(plan.rows.length, n + DEMO_POOL.length, `${n}건: 줄 수`);
    // 모든 줄이 demo=false, 같은 줄(id)이 두 번 없다 — 티커 줄 id 는 실제 줄 id 와 겹치지 않는다
    assert.ok(plan.rows.every((r) => r.demo === false), `${n}건: demo 표시`);
    assert.equal(new Set(plan.rows.map((r) => r.id)).size, plan.rows.length, `${n}건: 같은 줄 두 번`);
    assert.equal(plan.demo, false);
    assert.equal(plan.preview, false);
  }
});

test("LIVE 머리줄(2026-12-09): 24시간 안 실제 접수가 없어도 늘 켜진다 — 예전에는 24시간 안 실제 접수가 있을 때만", () => {
  for (const n of COUNTS)
    for (const recent of [true, false]) {
      const plan = planBoard({ stage: "production", enabled: true, real: reals(n, recent), now });
      assert.equal(plan.mode === "list" && plan.live, true, `${n}건 · 24시간 안 접수 ${recent}`);
    }
});

test("단계(preview · production)는 목록을 바꾸지 않는다 — 실제 5건 미만이어도 목록(견적 시작 카드는 목록 끔일 때만)", () => {
  for (const n of COUNTS) {
    const base = planBoard({ stage: "production", enabled: true, real: reals(n), now });
    assert.equal(base.mode, "list", `${n}건`);
    assert.deepEqual(planBoard({ stage: "preview", enabled: true, real: reals(n), now }), base, `${n}건 · preview`);
  }
});

test("목록 끔: 실제 접수가 몇 건이든 견적 시작 카드", () => {
  for (const n of COUNTS)
    for (const stage of ["production", "preview"] as const)
      assert.equal(planBoard({ stage, enabled: false, real: reals(n), now }).mode, "start", `${n}건 · ${stage}`);
});

test("저장 값: 값이 없으면 켬 · 예전에 저장된 예시 줄 값(fillDemo)은 읽지 않는다 · 실제 접수가 없어도 목록이 그려진다(티커 줄만)", () => {
  const plan = planBoard({ stage: "production", enabled: true, real: [], now });
  assert.equal(plan.mode, "list");
  assert.deepEqual(plan.mode === "list" ? plan.rows : null, buildDemoRows(now));
  assert.deepEqual(normalizeLiveBoard({ enabled: true }), { enabled: true });
  assert.deepEqual(normalizeLiveBoard({ enabled: false, fillDemo: false }), { enabled: false });
  assert.deepEqual(normalizeLiveBoard({ fillDemo: false }), { enabled: true });
  assert.deepEqual(normalizeLiveBoard(null), { enabled: true });
});

test("티커 줄: 같은 날 같은 줄 · 같은 순서 · 같은 상태 · 상태는 나이로 정해짐 · 시각은 10초~8시간 전 · 같은 줄 두 번 없음", () => {
  const all = buildFillerRows(now, 8);
  assert.equal(all.length, 8);
  assert.equal(new Set(all.map((r) => r.id)).size, 8, "같은 줄 두 번 없음");
  // 같은 날이면 줄 · 순서 · 상태가 같다(시각만 지금에 맞춰 따라간다)
  const later = buildFillerRows(new Date(now.getTime() + 60 * 60_000), 8);
  assert.deepEqual(
    later.map((r) => [r.id, r.status]),
    all.map((r) => [r.id, r.status]),
    "같은 날 같은 결과",
  );
  for (let k = 0; k <= 8; k++) assert.deepEqual(buildFillerRows(now, k), all.slice(0, k), `${k}줄: 앞에서부터 같은 줄 · 같은 상태`);
  assert.equal(buildFillerRows(now, 99).length, BOARD_ROWS, "8줄까지만");
  assert.deepEqual(buildFillerRows(now, -3), []);
  const MIN = 60_000;
  for (const r of buildDemoRows(now)) {
    const age = now.getTime() - Date.parse(r.created_at);
    assert.ok(age >= 10_000 && age < 8 * 60 * MIN, `${r.id}: 10초~8시간 전(${age}ms)`);
    // 10분 안 견적접수 · 45분 안 상담진행 · 3시간 안 작업중 · 그 뒤 완료
    const want = age < 10 * MIN ? "pending" : age < 45 * MIN ? "quote" : age < 180 * MIN ? "active" : "done";
    assert.equal(r.status, want, `${r.id}: 나이 ${Math.round(age / MIN)}분의 상태`);
    assert.equal(r.demo, false);
    assert.equal(r.time_variant, "relative");
    assert.ok(r.id.startsWith("ticker-"), r.id);
  }
  assert.ok(all.every((r) => !r.service_label.includes("컬비")));
  assert.notDeepEqual(
    buildFillerRows(new Date("2026-11-25T03:00:00.000Z"), 8).map((r) => r.id),
    all.map((r) => r.id),
    "다른 날에는 다른 줄",
  );
});

test("hasRecent: 24시간 안에 시각이 있는 줄만 센다 — 시각이 없는 줄 · 이틀 전 줄 · 미래 시각은 세지 않는다(demo 표시와 상관없이 시각으로만)", () => {
  assert.equal(hasRecent([], now), false);
  assert.equal(hasRecent([{ created_at: "" }], now), false, "시각 없음");
  assert.equal(hasRecent([mk(1, 3000)], now), false, "이틀 전");
  assert.equal(hasRecent([mk(1, -5)], now), false, "미래 시각");
  assert.equal(hasRecent([mk(1, 3)], now), true);
  assert.equal(hasRecent([mk(1, 3000), mk(2, 24 * 60 - 1)], now), true, "23시간 59분 전");
  assert.equal(hasRecent(buildFillerRows(now, 8), now), true, "티커 줄은 24시간 안 시각이 있어 센다");
});

test("머리줄 · 목록 글자 — 안내 한 줄은 없다(2026-12-09)", () => {
  assert.equal(BOARD_HEAD.live, "지금도 견적 신청이 들어오고 있습니다");
  assert.equal(BOARD_HEAD.recent, "최근 견적 접수 현황");
  assert.equal(BOARD_NOTE, "");
  const ui = readFileSync("src/components/landing/v2/LiveStatusTableClient.tsx", "utf8");
  assert.match(ui, /\{BOARD_HEAD\.live\}/);
  assert.match(ui, /aria-label="실시간 견적 접수 목록"/);
  // NEW: 방금 들어온 줄(새 티커 줄 · 새 실제 접수) 또는 시각이 10분 안인 줄
  assert.match(ui, /const showNew = justAdded \|\| isFresh\(item\.created_at, now\);/);
});

test("NEW 는 시각이 10분 안인 줄에만(시각이 없으면 아님)", () => {
  assert.equal(isFresh(mk(1, 9).created_at, now), true);
  assert.equal(isFresh(mk(1, 11).created_at, now), false);
  assert.equal(isFresh("", now), false);
});

test("상태 넘김: 견적접수 → 상담진행 → 작업중 → 완료(완료는 그대로) · 티커 줄에 컬비청소 없음", () => {
  assert.equal(advanceDemoStatus("pending"), "quote");
  assert.equal(advanceDemoStatus("quote"), "active");
  assert.equal(advanceDemoStatus("active"), "done");
  assert.equal(advanceDemoStatus("done"), "done");
  const labels = new Set(buildDemoRows(now).map((r) => r.service_label));
  assert.ok(!labels.has("컬비청소" as never));
});

test("preview: 목록을 끄면 견적 시작 카드", () => {
  assert.equal(planBoard({ stage: "preview", enabled: false, real: [], now }).mode, "start");
});

// ── 티커 줄 순서 · 목록 부품 ───────────────────────────────────────

test("티커 줄 전체 순서: buildDemoRows 와 같고 · 앞 8줄은 buildFillerRows 와 같고 · 최신순 · 같은 줄 없음 · 같은 날 같은 순서", () => {
  const cycle = buildDemoCycle(now);
  assert.deepEqual(cycle, buildDemoRows(now));
  assert.equal(cycle.length, DEMO_POOL.length);
  assert.ok(cycle.length >= BOARD_ROWS + 1, "보이는 8줄보다 티커 줄이 많아야 같은 줄이 겹치지 않는다");
  assert.deepEqual(cycle.slice(0, BOARD_ROWS), buildFillerRows(now, BOARD_ROWS));
  assert.equal(new Set(cycle.map((r) => r.id)).size, cycle.length);
  for (const r of cycle) {
    assert.equal(r.demo, false);
    assert.ok(r.created_at !== "", "티커 줄에 시각");
  }
  assert.deepEqual(
    cycle.map((r) => r.created_at),
    cycle.map((r) => r.created_at).sort().reverse(),
    "최신순",
  );
  assert.deepEqual(
    buildDemoCycle(new Date(now.getTime() + 3 * 3600_000)).map((r) => r.id),
    cycle.map((r) => r.id),
    "같은 날 같은 순서",
  );
});

// 화면은 더 이상 흐름 창을 쓰지 않는다(2026-12-09) — 순수 함수 demoWindow 만 고정해 둔다
test("4g 흐름: 창이 한 줄씩 위로 — 다음 창은 지난 창을 한 줄 올린 것 · 맨 아래에 다른 예시 줄 · 한 창에 같은 줄 0 · 상태 바뀜 0", () => {
  const cycle = buildDemoCycle(now);
  const statusOf = new Map(cycle.map((r) => [r.id, r.status] as const));
  for (const realCount of [0, 1, 3, 7]) {
    const k = BOARD_ROWS - realCount;
    let prev = demoWindow(cycle, 0, k + 1);
    for (let offset = 1; offset <= cycle.length * 2 + 3; offset++) {
      const win = demoWindow(cycle, offset, k + 1);
      assert.equal(win.length, k + 1);
      assert.equal(new Set(win.map((r) => r.id)).size, win.length, `실제 ${realCount}건 · ${offset}번째: 같은 줄 두 번`);
      assert.deepEqual(win.slice(0, k).map((r) => r.id), prev.slice(1).map((r) => r.id), `실제 ${realCount}건 · ${offset}번째: 한 줄 올라감`);
      assert.ok(!prev.slice(0, k).some((r) => r.id === win[k].id), "들어오는 줄이 이미 보이던 줄");
      for (const r of win) assert.equal(r.status, statusOf.get(r.id), "흐르면서 상태가 바뀜");
      prev = win;
    }
  }
  assert.deepEqual(demoWindow(cycle, -1, 2).map((r) => r.id), [cycle.at(-1)!.id, cycle[0].id]);
  assert.equal(demoWindow(cycle, 0, 99).length, cycle.length, "전체보다 많이 달라고 해도 같은 줄을 되풀이하지 않는다");
  assert.deepEqual(demoWindow([], 3, 4), []);
  assert.deepEqual(demoWindow(cycle, 3, 0), []);
});

test("메인 첫 화면은 계획의 줄 · 티커 줄 · 실제 줄 · LIVE 를 그대로 목록 부품에 넘긴다", () => {
  const hero = readFileSync("src/components/landing/v2/HeroV2.tsx", "utf8");
  assert.match(hero, /initial=\{plan\.rows\}/);
  assert.match(hero, /live=\{plan\.live\}/);
  assert.match(hero, /demoCycle=\{plan\.demoCycle\}/);
  assert.match(hero, /allReals=\{plan\.reals\}/);
});

test("하이드레이션: 붙기 전 첫 화면의 NEW 는 서버가 그린 시각으로 정한다(묵은 캐시 HTML 과 어긋나 React #418 이 나던 것)", () => {
  // 서버(ISR)가 줄을 그린 시각 하나를 계획과 목록 부품에 함께 넘긴다
  const hero = readFileSync("src/components/landing/v2/HeroV2.tsx", "utf8");
  assert.match(hero, /const now = new Date\(\);/);
  assert.match(hero, /real, now \}\)/);
  assert.match(hero, /serverNow=\{now\.getTime\(\)\}/);
  const demo = readFileSync("src/app/admin/live-board/demo/page.tsx", "utf8");
  assert.match(demo, /serverNow=\{now\.getTime\(\)\}/);
  // 목록 부품: 붙기 전(서버 값)에는 serverNow, 붙은 뒤에는 지금 시각. 렌더 때 브라우저 시각을 바로 쓰지 않는다
  const ui = readFileSync("src/components/landing/v2/LiveStatusTableClient.tsx", "utf8");
  assert.match(ui, /serverNow\?: number;/);
  assert.match(ui, /useSyncExternalStore\(\s*noopSubscribe,\s*\(\) => true,\s*\(\) => false,?\s*\)/);
  assert.match(ui, /const now = hydrated \|\| serverNow === undefined \? new Date\(\) : new Date\(serverNow\);/);
  assert.ok(!/const now = new Date\(\);/.test(ui), "목록 부품이 렌더 때 브라우저 시각을 바로 씀");
});

test("티커 박자: 새 줄 약 1.5초 · 상태 넘김 약 1.8초 · 실제 접수 15초마다 · 멈추는 조건(마우스 · 동작 줄이기 · 화면 밖 · 탭 숨김)", () => {
  assert.ok(ROW_INTERVAL_MS >= 1000 && ROW_INTERVAL_MS <= 2000, `${ROW_INTERVAL_MS}`);
  assert.ok(STATUS_INTERVAL_MS >= 1000 && STATUS_INTERVAL_MS <= 2500, `${STATUS_INTERVAL_MS}`);
  assert.ok(NEW_BADGE_MS >= 2000 && NEW_BADGE_MS <= 5000, `${NEW_BADGE_MS}`);
  assert.equal(REFRESH_MS, 15_000);
  const ui = readFileSync("src/components/landing/v2/LiveStatusTableClient.tsx", "utf8");
  // 마우스를 올림 · 동작 줄이기 · 탭 숨김 · 화면 밖이면 새 줄 · 상태 넘김을 멈춘다
  assert.match(ui, /const paused = hovered \|\| reduced \|\| tabHidden \|\| !onScreen;/);
  assert.match(ui, /if \(paused \|\| pool\.current\.length === 0\) return;/);
  assert.match(ui, /\}, ROW_INTERVAL_MS\);/);
  assert.match(ui, /\}, \[paused, rows\]\);/);
  assert.match(ui, /\}, STATUS_INTERVAL_MS\);/);
  assert.match(ui, /\}, \[paused\]\);/);
  // 실제 접수 다시 읽기: 15초마다, 탭이 숨겨졌거나 목록이 화면 밖이면 쉰다
  assert.match(ui, /if \(tabHidden \|\| !onScreen\) return;/);
  assert.match(ui, /setInterval\(read, REFRESH_MS\)/);
  assert.match(ui, /\}, \[rows, tabHidden, onScreen\]\);/);
});

test("관리자 시연 화면: 관리자 확인 뒤에만 · 실제 접수가 아니라는 안내 · 메인은 시연 값을 넘기지 않는다", () => {
  // 목록 부품은 showcase 값으로 움직임을 가르지 않는다(2026-12-09) — 시연 화면도 메인과 같은 티커다
  const hero = readFileSync("src/components/landing/v2/HeroV2.tsx", "utf8");
  assert.ok(!/showcase/.test(hero), "메인이 시연 모드를 씀");
  // 시연 화면은 관리자 확인 뒤에만, 실제 접수가 아니라는 안내와 함께
  const demo = readFileSync("src/app/admin/live-board/demo/page.tsx", "utf8");
  assert.match(demo, /await assertAdmin\(\);/);
  assert.match(demo, /실제 접수가 아닙니다/);
  assert.match(demo, /buildDemoRows\(/);
});

test("스위치는 '실시간 목록 보이기' 하나뿐 — '예시 줄 함께 보이기' · '촬영용 보기'는 없앴다(2026-12-09)", () => {
  // 코드에 예시 줄 스위치 · 촬영용 보기가 남아 있지 않다(예전 저장 값을 읽지 않는다는 설명 주석 한 곳만 빼고)
  const grep = (word: string) => {
    try {
      return execSync(`grep -rl -i '${word}' src --include=*.tsx --include=*.ts --include=*.css`).toString().trim().split("\n").sort();
    } catch {
      return []; // grep 은 찾는 것이 없으면 1 로 끝난다
    }
  };
  assert.deepEqual(grep("board-shoot"), []);
  assert.deepEqual(grep("BoardShoot"), []);
  assert.deepEqual(grep("fillDemo"), ["src/lib/site-content.ts"]);
  for (const gone of ["src/lib/board-shoot.ts", "src/app/admin/live-board/BoardShootToggle.tsx"]) assert.equal(existsSync(gone), false, gone);
  assert.ok(!/data-board-shoot/.test(readFileSync("src/app/globals.css", "utf8")), "촬영용 보기 규칙이 CSS 에 남음");

  // 관리자 화면: 스위치 하나(실시간 목록 보이기) · 저장 함수 하나 · 실제 · 티커 줄 수 안내는 그대로
  const page = readFileSync("src/app/admin/live-board/page.tsx", "utf8");
  assert.equal(page.match(/<LiveBoardToggle /g)?.length, 1);
  assert.match(page, /await assertAdmin\(\);/);
  assert.match(page, /data-board-counts=/);
  assert.match(readFileSync("src/app/admin/live-board/LiveBoardToggle.tsx", "utf8"), /data-board-switch="enabled"/);
  const actions = readFileSync("src/app/admin/live-board/actions.ts", "utf8");
  assert.match(actions, /export async function saveLiveBoardEnabled/);
  assert.equal(actions.match(/export async function/g)?.length, 1, "저장 함수가 하나가 아님");

  // 목록 부품: 줄의 '예시' 표시는 뺐다(2026-12-09). 시각 · NEW 규칙은 방금 들어온 줄 또는 시각이 10분 안인 줄
  const ui = readFileSync("src/components/landing/v2/LiveStatusTableClient.tsx", "utf8");
  assert.ok(!/data-board-demo-tag/.test(ui), "줄의 '예시' 표시는 뺐다(2026-12-09)");
  assert.match(ui, /const showNew = justAdded \|\| isFresh\(item\.created_at, now\);/);
});
