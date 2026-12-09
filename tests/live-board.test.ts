import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { execSync } from "node:child_process";
import { runInNewContext } from "node:vm";
import {
  advanceDemoStatus,
  BOARD_HEAD,
  BOARD_NOTE,
  BOARD_ROWS,
  buildDemoRows,
  buildDemoCycle,
  buildFillerRows,
  demoWindow,
  FLOW_INTERVAL_MS,
  FLOW_SLIDE_MS,
  flowStopped,
  hasRecent,
  isFresh,
  mergeRealRows,
  planBoard,
  REFRESH_MS,
} from "../src/lib/live-board";
import { SHOOT_ATTR, SHOOT_KEY, SHOOT_MS, SHOOT_SCRIPT, shootUntil } from "../src/lib/board-shoot";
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

test("production · 목록 켬 · 예시 켬: 늘 8줄, 실제 줄이 최신순으로 위, 남는 칸만 예시 줄", () => {
  for (const n of COUNTS) {
    const real = reals(n);
    const plan = planBoard({ stage: "production", enabled: true, fillDemo: true, real, now });
    assert.equal(plan.mode, "list", `${n}건`);
    if (plan.mode !== "list") continue;
    assert.equal(plan.rows.length, BOARD_ROWS, `${n}건: 8줄`);
    const realShown = Math.min(n, BOARD_ROWS);
    const demoShown = BOARD_ROWS - realShown;
    assert.equal(plan.rows.filter((r) => !r.demo).length, realShown, `${n}건: 실제 줄 수`);
    assert.equal(plan.rows.filter((r) => r.demo).length, demoShown, `${n}건: 예시 줄 수`);
    // 실제 줄이 모두 예시 줄보다 위
    const firstDemo = plan.rows.findIndex((r) => r.demo);
    if (firstDemo >= 0) assert.ok(plan.rows.slice(firstDemo).every((r) => r.demo), `${n}건: 예시 줄 아래에 실제 줄 없음`);
    // 실제 줄은 최신순, 시각 · 상태는 들어온 그대로
    const shown = plan.rows.filter((r) => !r.demo);
    const want = [...real].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, BOARD_ROWS);
    assert.deepEqual(
      shown.map((r) => [r.id, r.created_at, r.status]),
      want.map((r) => [r.id, r.created_at, r.status]),
    );
    // 예시 줄에는 시각이 없고, NEW 가 붙지 않는다
    for (const r of plan.rows.filter((x) => x.demo)) {
      assert.equal(r.created_at, "", "예시 줄 시각 없음");
      assert.equal(isFresh(r.created_at, now), false, "예시 줄 NEW 없음");
    }
    assert.equal(plan.demo, demoShown > 0);
    assert.equal(plan.preview, false);
    // 머리줄: 24시간 안에 실제 접수가 있을 때만 LIVE
    assert.equal(plan.live, n > 0, `${n}건: LIVE`);
  }
});

test("production · 예시 켬: 24시간 안 실제 접수가 없으면 LIVE 아님(예시 줄만 있어도)", () => {
  for (const n of COUNTS) {
    const plan = planBoard({ stage: "production", enabled: true, fillDemo: true, real: reals(n, false), now });
    assert.equal(plan.mode === "list" && plan.live, false, `${n}건`);
  }
});

test("production · 예시 끔: 실제 5건 미만이면 견적 시작 카드, 5건 이상이면 실제 줄만(최대 8)", () => {
  for (const n of COUNTS) {
    const plan = planBoard({ stage: "production", enabled: true, fillDemo: false, real: reals(n), now });
    if (n < 5) {
      assert.equal(plan.mode, "start", `${n}건`);
      continue;
    }
    assert.equal(plan.mode, "list", `${n}건`);
    if (plan.mode !== "list") continue;
    assert.equal(plan.rows.length, Math.min(n, BOARD_ROWS));
    assert.ok(plan.rows.every((r) => !r.demo), "예시 줄 0");
    assert.equal(plan.demo, false);
  }
});

test("production · 목록 끔: 예시 켬 · 끔 모두 견적 시작 카드", () => {
  for (const n of COUNTS)
    for (const fillDemo of [true, false])
      assert.equal(planBoard({ stage: "production", enabled: false, fillDemo, real: reals(n), now }).mode, "start", `${n}건 · 예시 ${fillDemo}`);
});

test("production: 예시 값이 없으면(예전 저장 값) 켬으로 본다", () => {
  const plan = planBoard({ stage: "production", enabled: true, real: [], now });
  assert.equal(plan.mode === "list" && plan.rows.length, BOARD_ROWS);
  assert.deepEqual(normalizeLiveBoard({ enabled: true }), { enabled: true, fillDemo: true });
  assert.deepEqual(normalizeLiveBoard({ enabled: false, fillDemo: false }), { enabled: false, fillDemo: false });
  assert.deepEqual(normalizeLiveBoard(null), { enabled: true, fillDemo: true });
});

test("예시 줄: 같은 날 같은 줄 · 상태는 줄마다 고정(실제 줄 수가 바뀌어도) · 세 가지 상태가 섞임 · 같은 줄 두 번 없음", () => {
  const all = buildFillerRows(now, 8);
  assert.equal(all.length, 8);
  assert.equal(new Set(all.map((r) => r.id)).size, 8, "같은 줄 두 번 없음");
  assert.deepEqual(buildFillerRows(new Date(now.getTime() + 60 * 60_000), 8), all, "같은 날 같은 결과");
  for (let k = 0; k <= 8; k++) assert.deepEqual(buildFillerRows(now, k), all.slice(0, k), `${k}줄: 앞에서부터 같은 줄 · 같은 상태`);
  assert.deepEqual(new Set(all.map((r) => r.status)), new Set(["pending", "quote", "done"]));
  assert.ok(all.every((r) => !r.service_label.includes("컬비")));
  assert.notDeepEqual(
    buildFillerRows(new Date("2026-11-25T03:00:00.000Z"), 8).map((r) => r.id),
    all.map((r) => r.id),
    "다른 날에는 다른 줄",
  );
});

test("새로 읽은 실제 접수: 맨 위에 더하고 예시 줄이 아래에서 빠짐 · 같은 실제 줄 두 번 없음 · 실제 줄은 최신순", () => {
  const plan = planBoard({ stage: "production", enabled: true, fillDemo: true, real: [mk(1, 3000)], now });
  assert.ok(plan.mode === "list");
  if (plan.mode !== "list") return;
  const fresh = mk(2, 1, "pending");
  const next = mergeRealRows(plan.rows, [fresh, mk(1, 3000)]);
  assert.equal(next.length, 8);
  assert.deepEqual(next.slice(0, 2).map((r) => r.id), ["r2", "r1"]);
  assert.equal(next.filter((r) => r.demo).length, 6);
  assert.deepEqual(next.slice(2).map((r) => r.id), plan.rows.filter((r) => r.demo).slice(0, 6).map((r) => r.id), "남은 예시 줄은 그대로");
  // 같은 목록을 다시 읽어도 그대로
  assert.deepEqual(mergeRealRows(next, [fresh, mk(1, 3000)]), next);
  // 실제가 8줄을 넘으면 예시 줄 0, 최신 8줄
  const many = mergeRealRows(next, Array.from({ length: 10 }, (_, i) => mk(10 + i, 2 + i)));
  assert.equal(many.length, 8);
  assert.ok(many.every((r) => !r.demo));
  assert.equal(new Set(many.map((r) => r.id)).size, 8);
  assert.equal(hasRecent(many, now), true);
});

test("hasRecent 는 예시 줄을 세지 않는다", () => {
  assert.equal(hasRecent(buildFillerRows(now, 8), now), false);
});

test("머리줄 · 안내 한 줄 글자(그대로)", () => {
  assert.equal(BOARD_HEAD.live, "지금도 견적 신청이 들어오고 있습니다");
  assert.equal(BOARD_HEAD.recent, "최근 견적 접수 현황");
  assert.equal(BOARD_NOTE, "‘예시’ 표시 줄은 화면 이해를 돕기 위한 예시입니다. 실제 접수는 맨 위에 보입니다.");
  const ui = readFileSync("src/components/landing/v2/LiveStatusTableClient.tsx", "utf8");
  assert.match(ui, /최근 견적 접수 목록\(예시 포함\)/);
  // production 예시 줄에는 시각 대신 '예시', NEW 는 실제 줄(10분 안)만
  assert.match(ui, /!item\.demo && isFresh\(item\.created_at, now\)/);
});

test("NEW 는 10분 안의 실제 요청에만", () => {
  assert.equal(isFresh(mk(1, 9).created_at, now), true);
  assert.equal(isFresh(mk(1, 11).created_at, now), false);
  assert.equal(isFresh("", now), false);
});

test("preview: 예전 그대로 — 예시 행이 '예시'로 붙고, 상태는 상담진행까지만 넘어간다", () => {
  const plan = planBoard({ stage: "preview", enabled: true, real: [], now });
  assert.equal(plan.mode === "list" && plan.demo && plan.preview, true);
  assert.equal(advanceDemoStatus("pending"), "quote");
  assert.equal(advanceDemoStatus("quote"), "quote");
  const labels = new Set(buildDemoRows(now).map((r) => r.service_label));
  assert.ok(!labels.has("컬비청소" as never));
});

test("preview: 목록을 끄면 견적 시작 카드", () => {
  assert.equal(planBoard({ stage: "preview", enabled: false, real: [], now }).mode, "start");
});

// ── Phase 4g: 예시 줄 흐름 ──────────────────────────────────────────

test("4g 흐름: 그날의 예시 줄 전체 순서 — 앞 8줄은 빈 칸 채우기와 같고, 줄마다 상태 고정 · 시각 없음 · 같은 줄 없음", () => {
  const cycle = buildDemoCycle(now);
  assert.equal(cycle.length, DEMO_POOL.length);
  assert.ok(cycle.length >= BOARD_ROWS + 1, "창(8칸 + 들어오는 1줄)보다 예시 줄이 많아야 같은 줄이 겹치지 않는다");
  assert.deepEqual(cycle.slice(0, BOARD_ROWS), buildFillerRows(now, BOARD_ROWS));
  assert.equal(new Set(cycle.map((r) => r.id)).size, cycle.length);
  for (const r of cycle) {
    assert.equal(r.demo, true);
    assert.equal(r.created_at, "", "예시 줄에 시각");
    assert.equal(isFresh(r.created_at, now), false, "예시 줄에 NEW");
  }
  assert.deepEqual(buildDemoCycle(new Date(now.getTime() + 3 * 3600_000)), cycle, "같은 날 같은 순서");
});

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

test("4g 흐름: 실제 줄은 맨 위에 고정(흐름 창에 실제 줄 없음) · production 계획에 그날 순서 · 다른 단계 · 예시 끔에는 없음", () => {
  const real = reals(3);
  const plan = planBoard({ stage: "production", enabled: true, fillDemo: true, real, now });
  assert.ok(plan.mode === "list");
  if (plan.mode !== "list") return;
  assert.deepEqual(plan.rows.slice(0, 3).map((r) => r.demo), [false, false, false]);
  assert.deepEqual(plan.demoCycle.map((r) => r.id), buildDemoCycle(now).map((r) => r.id));
  assert.ok(plan.demoCycle.every((r) => r.demo && !real.some((x) => x.id === r.id)));
  assert.deepEqual(plan.rows.slice(3), plan.demoCycle.slice(0, 5));
  const off = planBoard({ stage: "production", enabled: true, fillDemo: false, real: reals(6), now });
  assert.ok(off.mode === "list" && off.demoCycle.length === 0);
  const pv = planBoard({ stage: "preview", enabled: true, real: [], now });
  assert.ok(pv.mode === "list" && pv.demoCycle.length === 0);
});

test("4g 흐름: 간격 약 1초 · 실제 접수 15초마다 · 멈추는 조건(마우스 · 동작 줄이기 · 화면 밖 · 탭 숨김 · 예시 칸 없음)", () => {
  // 2026-12-07 팀장님 요청으로 3초 → 2초 → 약 1초
  assert.ok(FLOW_INTERVAL_MS >= 800 && FLOW_INTERVAL_MS <= 1200, `${FLOW_INTERVAL_MS}`);
  // 한 줄이 다 올라간 뒤 멈춰 있는 시간이 있어야 읽힌다
  assert.ok(FLOW_SLIDE_MS <= FLOW_INTERVAL_MS / 2, `${FLOW_SLIDE_MS}`);
  assert.equal(REFRESH_MS, 15_000);
  const go = { hovered: false, reducedMotion: false, onScreen: true, tabHidden: false, demoSlots: 7 };
  assert.equal(flowStopped(go), false);
  assert.equal(flowStopped({ ...go, hovered: true }), true);
  assert.equal(flowStopped({ ...go, reducedMotion: true }), true);
  assert.equal(flowStopped({ ...go, onScreen: false }), true);
  assert.equal(flowStopped({ ...go, tabHidden: true }), true);
  assert.equal(flowStopped({ ...go, demoSlots: 0 }), true);
  const ui = readFileSync("src/components/landing/v2/LiveStatusTableClient.tsx", "utf8");
  // 흐름은 transform 만 움직인다(줄 높이는 그대로 — 화면이 밀리지 않게). 예시 줄 흐름 · 실제 줄 흐름(Phase 4h)이 같은 틀(flowStyles)을 쓴다
  assert.match(ui, /translateY\(-\$\{100 \/ \(k \+ 1\)\}%\)/);
  assert.match(ui, /const demoFlow = flowStyles\(demoSlots, moving\);/);
  assert.match(ui, /const realFlowBox = flowStyles\(rows, realMoving\);/);
  assert.match(ui, /flowStopped\(\{ hovered, reducedMotion: reduced, onScreen, tabHidden, demoSlots \}\)/);
  // 15초 다시 읽기(Phase 4h): 탭이 숨겨졌거나 목록이 화면 밖이면 쉰다 · 돌아오면 마지막 읽기에서 15초가 차는 때(지났으면 바로) 읽는다
  assert.match(ui, /const readPaused = tabHidden \|\| !onScreen;/);
  assert.match(ui, /if \(lively \|\| readPaused\) return;/);
  assert.match(ui, /Math\.max\(0, lastRead\.current \+ REFRESH_MS - Date\.now\(\)\)/);
  assert.match(ui, /\}, \[lively, rows, readPaused\]\);/);
});

test("시연 화면(2026-12-07): '예시' 글자 없는 움직임은 관리자 시연 화면에서만 — 공개 화면은 쓰지 않는다", () => {
  const ui = readFileSync("src/components/landing/v2/LiveStatusTableClient.tsx", "utf8");
  // 시연 모드는 실제 접수를 읽지 않고, 공개 목록의 안내 줄 · 칩 규칙을 바꾸지 않는다
  assert.match(ui, /const lively = preview \|\| showcase;/);
  assert.match(ui, /\{!showcase && \(preview \|\| shownDemo\) && \(/);
  // 공개 화면(메인 첫 화면)은 showcase 를 넘기지 않는다
  const hero = readFileSync("src/components/landing/v2/HeroV2.tsx", "utf8");
  assert.ok(!/showcase/.test(hero), "메인이 시연 모드를 씀");
  // 시연 화면은 관리자 확인 뒤에만, 실제 접수가 아니라는 안내와 함께
  const demo = readFileSync("src/app/admin/live-board/demo/page.tsx", "utf8");
  assert.match(demo, /await assertAdmin\(\);/);
  assert.match(demo, /실제 접수가 아닙니다/);
  assert.match(demo, /buildDemoRows\(/);
  // 시연 모드를 쓰는 곳은 이 화면 하나뿐
  const users = execSync("grep -rl 'showcase' src --include=*.tsx --include=*.ts").toString().trim().split("\n").sort();
  assert.deepEqual(users, ["src/app/admin/live-board/demo/page.tsx", "src/components/landing/v2/LiveStatusTableClient.tsx"]);
});

test("촬영용 보기(2026-12-07 · 잠깐 기능): 켠 브라우저에서만 '예시' 표시를 숨긴다 — 서버가 그리는 화면 · 방문자 화면은 그대로", () => {
  const t0 = now.getTime();
  // 끝나는 시각: 지금보다 뒤이고 24시간 안일 때만
  assert.equal(SHOOT_MS, 24 * 60 * 60 * 1000);
  assert.equal(shootUntil(String(t0 + 1000), t0), t0 + 1000);
  assert.equal(shootUntil(String(t0 + SHOOT_MS), t0), t0 + SHOOT_MS);
  assert.equal(shootUntil(String(t0 + SHOOT_MS + 1), t0), null, "24시간보다 먼 값");
  assert.equal(shootUntil(String(t0), t0), null, "끝나는 시각이 지금");
  assert.equal(shootUntil(String(t0 - 1), t0), null, "지난 값");
  for (const bad of [null, undefined, "", "1", "on", "true", "NaN", "Infinity"]) assert.equal(shootUntil(bad, t0), null, `${bad}`);

  // 목록 앞 스크립트도 같은 규칙: 유효한 값일 때만 <html> 에 속성을 붙인다. 저장소를 못 읽어도 멈추지 않는다
  const run = (stored: string | null, broken = false) => {
    const attrs: string[] = [];
    runInNewContext(SHOOT_SCRIPT, {
      localStorage: {
        getItem: (k: string) => {
          if (broken) throw new Error("저장소 없음");
          return k === SHOOT_KEY ? stored : null;
        },
      },
      document: { documentElement: { setAttribute: (k: string) => attrs.push(k) } },
      Date: { now: () => t0 },
    });
    return attrs;
  };
  assert.deepEqual(run(String(t0 + 60_000)), [SHOOT_ATTR]);
  assert.deepEqual(run(String(t0 + SHOOT_MS)), [SHOOT_ATTR]);
  for (const v of [null, "", "on", String(t0), String(t0 - 1), String(t0 + SHOOT_MS + 1)]) assert.deepEqual(run(v), [], `${v}`);
  assert.deepEqual(run(String(t0 + 60_000), true), []);

  // 숨기는 것은 '예시' 표시 세 가지뿐(줄의 '예시' · 머리 칩 · 아래 안내), <html> 에 속성이 있을 때만
  const css = readFileSync("src/app/globals.css", "utf8");
  assert.match(
    css,
    /html\[data-board-shoot\] \[data-board-demo-tag\],\s*html\[data-board-shoot\] \[data-board-demo-chip\],\s*html\[data-board-shoot\] \[data-board-note\] \{\s*display: none;\s*\}/,
  );
  assert.equal(css.match(/data-board-shoot/g)?.length, 3, "촬영용 보기가 숨기는 것이 늘어남");
  assert.equal(SHOOT_ATTR, "data-board-shoot");

  // 목록 부품은 여전히 '예시' 표시를 그린다(서버가 내보내는 화면은 그대로). 시각 · NEW 규칙도 그대로
  const ui = readFileSync("src/components/landing/v2/LiveStatusTableClient.tsx", "utf8");
  assert.ok(!/data-board-demo-tag/.test(ui), "줄의 '예시' 표시는 뺐다(2026-12-09)");
  assert.match(ui, /data-board-demo-chip\s*>\s*예시\s*<\/span>/);
  assert.match(ui, /data-board-note>\s*\{BOARD_NOTE\}/);
  assert.match(ui, /!item\.demo && isFresh\(item\.created_at, now\)/);
  assert.ok(!/readShoot|writeShoot|shootUntil/.test(ui), "목록 부품이 촬영용 보기 값으로 그리는 것을 바꿈");

  // 켜는 곳은 관리자 실시간 현황판 하나뿐. 서버 저장(저장 함수 · DB)은 쓰지 않는다
  const grep = (word: string) => execSync(`grep -rl '${word}' src --include=*.tsx --include=*.ts`).toString().trim().split("\n").sort();
  assert.deepEqual(grep("writeShoot"), ["src/app/admin/live-board/BoardShootToggle.tsx", "src/lib/board-shoot.ts"]);
  // 이 값을 읽는 곳: 관리자 스위치 · 메인 목록 앞 스크립트 · 목록 부품(속성 맞추기)
  assert.deepEqual(grep("lib/board-shoot\""), [
    "src/app/admin/live-board/BoardShootToggle.tsx",
    "src/components/landing/v2/HeroV2.tsx",
    "src/components/landing/v2/LiveStatusTableClient.tsx",
  ]);
  const lib = readFileSync("src/lib/board-shoot.ts", "utf8");
  assert.ok(!/fetch\(|setSiteContent|supabase|document\.cookie/.test(lib), "촬영용 보기가 서버 · 쿠키에 씀");
  const toggle = readFileSync("src/app/admin/live-board/BoardShootToggle.tsx", "utf8");
  assert.ok(!/actions|setSiteContent|fetch\(/.test(toggle), "촬영용 보기 스위치가 서버에 저장함");
  assert.match(toggle, /방문자가 보는 화면은 바뀌지 않습니다/);
  // 관리자 화면은 로그인 뒤에만(실시간 현황판 화면이 확인한다)
  assert.match(readFileSync("src/app/admin/live-board/page.tsx", "utf8"), /await assertAdmin\(\);[\s\S]*<BoardShootToggle \/>/);
});
