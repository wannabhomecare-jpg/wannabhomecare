/**
 * Phase 4j — 최근 견적 접수 현황은 실제 접수만 보인다(만든 줄 0 · 최신순 · 시간 글자 · 시험 번호 제외 · 줄이 없으면 숨김).
 * 직접 넣기 규칙은 tests/board-manual.test.ts.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { BOARD_HEAD, BOARD_ROWS, isFresh, newestRows, NEW_WINDOW_MS, planBoard, REFRESH_MS, shownCountsLine } from "../src/lib/live-board";
import { mergeBoardItems } from "../src/lib/board-manual";
import { formatScrollTime } from "../src/lib/time";
import { isTestPhone, TEST_QUOTE_PHONE } from "../src/lib/quote";
import type { QuoteBoardItem } from "../src/types/database";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const NOW = new Date("2026-12-11T03:00:00.000Z"); // 한국 12/11 12:00
const item = (id: string, agoMs: number): QuoteBoardItem => ({
  id,
  masked_name: "김○○",
  region: "서울 중구",
  service_label: "입주청소",
  status: "pending",
  created_at: new Date(NOW.getTime() - agoMs).toISOString(),
});

test("만든 줄 0: 넣은 줄만 그대로 나온다(이름 · 지역 · 서비스 · 상태 · 시각을 만들지 않는다)", () => {
  const real = [item("a", 5 * MIN), item("b", HOUR)];
  const plan = planBoard({ enabled: true, real });
  assert.equal(plan.mode, "list");
  if (plan.mode !== "list") return;
  assert.deepEqual(plan.rows, real, "넣은 줄 그대로");
  // 줄이 둘뿐이면 둘만 — 채우기 줄 없음
  assert.equal(plan.rows.length, 2);
});

test("최신순 · 같은 id 한 번 · 최대 8줄 · 깨진 시각은 뺀다", () => {
  const many = Array.from({ length: 20 }, (_, i) => item(`x${i}`, (20 - i) * MIN)); // x19 가 가장 최신
  const rows = newestRows(many);
  assert.equal(rows.length, BOARD_ROWS);
  assert.deepEqual(rows.map((r) => r.id), ["x19", "x18", "x17", "x16", "x15", "x14", "x13", "x12"]);
  assert.deepEqual(newestRows([item("d", HOUR), item("d", HOUR), item("e", 2 * HOUR)]).map((r) => r.id), ["d", "e"]);
  assert.deepEqual(newestRows([{ ...item("bad", 0), created_at: "" }, item("ok", MIN)]).map((r) => r.id), ["ok"]);
});

test("두 출처(홈페이지 접수 + 직접 넣은 문의)를 합쳐 최신순", () => {
  const merged = mergeBoardItems([[item("s1", 3 * HOUR), item("s2", 10 * MIN)], [item("m1", HOUR)]], { now: NOW, limit: BOARD_ROWS });
  assert.deepEqual(merged.map((r) => r.id), ["s2", "m1", "s1"]);
});

test("줄이 하나도 없으면 부품이 상자 대신 견적 시작 카드를 그린다(새 접수는 계속 읽는다) · 목록을 끄면 견적 시작 카드뿐", () => {
  assert.deepEqual(planBoard({ enabled: true, real: [] }), { mode: "list", rows: [] });
  const table = readFileSync("src/components/landing/v2/LiveStatusTableClient.tsx", "utf8");
  assert.match(table, /rows\.length === 0[\s\S]*?\{empty \?\? null\}/, "빈 줄이면 empty 만 그림");
  const hero = readFileSync("src/components/landing/v2/HeroV2.tsx", "utf8");
  assert.match(hero, /empty=\{<QuoteStartCard/);
  assert.deepEqual(planBoard({ enabled: false, real: [item("a", MIN)] }), { mode: "start" });
});

test("시간 글자: 1분 안 방금 · N분 전 · N시간 전 · 어제 · N일 전", () => {
  const at = (ms: number) => formatScrollTime(new Date(NOW.getTime() - ms), NOW, "board");
  assert.equal(at(10_000), "방금");
  assert.equal(at(59_999), "방금");
  assert.equal(at(MIN), "1분 전");
  assert.equal(at(59 * MIN), "59분 전");
  assert.equal(at(HOUR), "1시간 전");
  assert.equal(at(23 * HOUR), "23시간 전");
  assert.equal(at(25 * HOUR), "어제", "12/10 11:00");
  assert.equal(at(36 * HOUR), "어제", "12/9 24:00 = 12/10 00:00");
  assert.equal(at(37 * HOUR), "2일 전", "12/9 23:00");
  assert.equal(at(5 * DAY), "5일 전");
  assert.equal(at(30 * DAY), "30일 전");
});

test("NEW 는 접수 1시간 안인 줄만", () => {
  assert.equal(NEW_WINDOW_MS, HOUR);
  assert.equal(isFresh(item("a", 5 * MIN).created_at, NOW), true);
  assert.equal(isFresh(item("a", HOUR).created_at, NOW), true);
  assert.equal(isFresh(item("a", HOUR + 1).created_at, NOW), false);
  assert.equal(isFresh(item("a", 3 * HOUR).created_at, NOW), false);
  assert.equal(isFresh("", NOW), false);
  assert.equal(isFresh(new Date(NOW.getTime() + HOUR).toISOString(), NOW), false, "미래 시각");
});

test("시험 번호(010-0000-0000)는 시험 번호로 가려진다 — 공개 뷰는 시험 번호 접수를 거른다", () => {
  assert.equal(isTestPhone(TEST_QUOTE_PHONE), true);
  const sql = readdirSync("supabase/migrations")
    .sort()
    .map((f) => readFileSync(path.join("supabase/migrations", f), "utf8"))
    .join("\n");
  // 가장 나중에 정의된 quote_request_board 뷰가 노출중 + 시험 번호 제외인지
  const defs = [...sql.matchAll(/create or replace view public\.quote_request_board[\s\S]*?;/g)].map((m) => m[0]);
  const last = defs[defs.length - 1] ?? "";
  assert.match(last, /visible_on_board/);
  assert.match(last, /<> '01000000000'/);
});

test("머리말 · 새로 읽기: 늘 들어온다는 문장 없음 · 60초", () => {
  assert.equal(BOARD_HEAD, "최근 견적 접수 현황");
  assert.equal(REFRESH_MS, 60_000);
  assert.ok(!/지금도|들어오고 있/.test(BOARD_HEAD));
  assert.equal(shownCountsLine({ site: 0, manual: 0 }), "지금 보이는 줄이 없습니다");
  assert.equal(shownCountsLine({ site: 2, manual: 1 }), "지금 보이는 줄 3개(홈페이지 접수 2 · 직접 넣은 1)");
});

/** 소스 전체를 훑어 만든 줄 코드가 남아 있는지 본다 */
function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|mjs)$/.test(n)) out.push(p);
  }
  return out;
}
test("코드 검색: 줄을 만드는 함수 · 데이터 · 타이머 · 시연 화면이 없다", () => {
  const files = walk("src");
  const banned = [
    "buildDemoRows",
    "buildDemoCycle",
    "buildFillerRows",
    "demoWindow",
    "DEMO_POOL",
    "DEMO_SERVICE_LABELS",
    "advanceDemoStatus",
    "cyrb53",
    "mulberry32",
    "shuffleSeeded",
    "kstDateKey",
    "ROW_INTERVAL_MS",
    "STATUS_INTERVAL_MS",
    "FLOW_INTERVAL_MS",
    "initialTickerStatus",
    "SAMPLE_ITEMS",
    "fillDemo",
    "ticker-",
  ];
  for (const f of files) {
    if (f.endsWith(path.join("lib", "site-content.ts"))) continue; // 예전 저장값 fillDemo 를 읽지 않는다는 설명 글만 있다
    const text = readFileSync(f, "utf8");
    for (const w of banned) assert.ok(!text.includes(w), `${f} 에 ${w}`);
  }
  for (const gone of ["src/lib/live-board-rand.ts", "src/data/live-board-demo.ts", "src/data/liveStatusConfig.ts", "src/components/landing/v2/LiveStatusTicker.tsx", "src/app/admin/live-board/demo/page.tsx"]) {
    assert.ok(!existsSync(gone), `${gone} 남아 있음`);
  }
  const table = readFileSync("src/components/landing/v2/LiveStatusTableClient.tsx", "utf8");
  assert.ok(!/setInterval\([^)]*(1_?000|1_?500|1_?800)\b/.test(table), "1초대 타이머");
  assert.ok(!table.includes("Math.random"), "무작위");
  assert.ok(!table.includes("지금도 견적"), "늘 들어온다는 머리말");
});
