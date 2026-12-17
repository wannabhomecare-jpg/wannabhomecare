/**
 * 메인 첫 화면의 견적 현황.
 * Phase 4j — 실제 접수만(만든 줄 0 · 최신순 · 시간 글자 · NEW · 시험 번호 제외).
 * Phase 7c — 숫자 카드(지금까지 홈페이지로 받은 견적 문의 N건) · 48시간 안 접수가 있을 때만 목록(7일 안 · 최대 8줄) ·
 *            숫자에서 빼는 줄 세 종류(시험 번호 · 실제 문의 아님 · 직접 넣은 줄) · 숫자 = 실제 줄 수 · 스위치를 끄면 둘 다 숨음.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  BOARD_HEAD,
  BOARD_ROWS,
  boardDataFrom,
  boardRows,
  boardView,
  countsAsQuote,
  formatCount,
  isFresh,
  LIST_WINDOW_MS,
  MANUAL_RETIRED,
  newestRows,
  NEW_WINDOW_MS,
  planBoard,
  REFRESH_MS,
  ROW_MAX_AGE_MS,
  shownLine,
  totalText,
  type QuoteLike,
} from "../src/lib/live-board";
import { notRealCell, summarizeFunnel, withoutNotReal } from "../src/lib/source-stats";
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
const quote = (id: string, agoMs: number, over: Partial<QuoteLike> = {}): QuoteLike => ({
  ...item(id, agoMs),
  phone: "010-1234-5678",
  not_real: false,
  visible_on_board: true,
  ...over,
});

test("48시간 경계: 가장 새 실제 접수가 48시간 안(48시간째 포함)이면 목록 + 숫자, 지나면 숫자 카드만", () => {
  assert.equal(LIST_WINDOW_MS, 48 * HOUR);
  const at48 = boardView({ rows: [item("a", 48 * HOUR), item("b", 3 * DAY)], total: 5 }, NOW);
  assert.equal(at48.mode, "list");
  if (at48.mode === "list") {
    assert.deepEqual(at48.rows.map((r) => r.id), ["a", "b"], "목록에는 7일 안 줄이 모두(48시간이 지난 줄도)");
    assert.equal(at48.total, 5);
  }
  assert.deepEqual(boardView({ rows: [item("a", 48 * HOUR + 1)], total: 5 }, NOW), { mode: "count", total: 5 });
  assert.deepEqual(boardView({ rows: [item("a", 47 * HOUR)], total: 1 }, NOW).mode, "list");
  // 48시간 안 접수가 없으면 목록 대신 숫자 카드만
  assert.deepEqual(boardView({ rows: [], total: 47 }, NOW), { mode: "count", total: 47 });
  // 홈페이지 견적이 0건이면 견적 시작 카드
  assert.deepEqual(boardView({ rows: [], total: 0 }, NOW), { mode: "start" });
  // 시간이 지나면(1분마다 다시 정한다) 목록이 숫자 카드로 바뀐다
  const later = new Date(NOW.getTime() + 2 * HOUR);
  assert.equal(boardView({ rows: [item("a", 47 * HOUR)], total: 1 }, later).mode, "count");
});

test("7일 경계: 7일째 그 시각까지만 목록에 · 최대 8줄 · 최신순 · 같은 id 한 번 · 깨진 시각은 뺀다", () => {
  assert.equal(ROW_MAX_AGE_MS, 7 * DAY);
  const rows = boardRows([item("in", 7 * DAY), item("out", 7 * DAY + 1), item("new", MIN)], NOW);
  assert.deepEqual(rows.map((r) => r.id), ["new", "in"]);
  const many = Array.from({ length: 20 }, (_, i) => item(`x${i}`, (20 - i) * MIN)); // x19 가 가장 최신
  assert.deepEqual(boardRows(many, NOW).map((r) => r.id), ["x19", "x18", "x17", "x16", "x15", "x14", "x13", "x12"]);
  assert.equal(BOARD_ROWS, 8);
  assert.deepEqual(newestRows([item("d", HOUR), item("d", HOUR), item("e", 2 * HOUR)]).map((r) => r.id), ["d", "e"]);
  assert.deepEqual(boardRows([{ ...item("bad", 0), created_at: "" }, item("ok", MIN)], NOW).map((r) => r.id), ["ok"]);
  // 목록이 보일 때도 7일이 지난 줄은 빠진다
  const v = boardView({ rows: [item("fresh", HOUR), item("old", 8 * DAY)], total: 2 }, NOW);
  assert.equal(v.mode, "list");
  if (v.mode === "list") assert.deepEqual(v.rows.map((r) => r.id), ["fresh"]);
});

test("빼는 줄 세 종류: 시험 번호(010-0000-0000 · 010-0000-0001) · 실제 문의 아님 · 직접 넣은 줄은 숫자 · 목록 어디에도 없다", () => {
  assert.equal(countsAsQuote({ phone: "010-1234-5678" }), true);
  assert.equal(countsAsQuote({ phone: "010-1234-5678", not_real: true }), false, "실제 문의 아님");
  assert.equal(countsAsQuote({ phone: "010-0000-0000" }), false, "시험 번호");
  assert.equal(countsAsQuote({ phone: "01000000000" }), false, "시험 번호(붙여 씀)");
  assert.equal(countsAsQuote({ phone: "010-0000-0001" }), false, "격리 시험 번호");
  const quotes = [
    quote("real1", 30 * MIN),
    quote("real2", 3 * DAY),
    quote("hidden", 2 * HOUR, { visible_on_board: false }), // 실제지만 목록에서 숨김: 숫자에는 들어간다
    quote("old", 20 * DAY), // 7일이 지난 실제: 숫자에는 들어간다
    quote("test", 10 * MIN, { phone: TEST_QUOTE_PHONE }),
    quote("e2e", 5 * MIN, { phone: "010-0000-0001" }),
    quote("notreal", MIN, { not_real: true }),
  ];
  const manual = [item("manual1", 2 * MIN), item("manual2", 4 * MIN)];
  const data = boardDataFrom(quotes, NOW);
  assert.deepEqual(data.rows.map((r) => r.id), ["real1", "real2"]);
  assert.equal(data.total, 4, "real1 · real2 · hidden · old");
  for (const gone of ["test", "e2e", "notreal", ...manual.map((m) => m.id)]) assert.ok(!data.rows.some((r) => r.id === gone), gone);
  // 직접 넣은 줄은 받는 칸이 없다(다른 표) — 넣어도 숫자 · 목록이 그대로다
  assert.deepEqual(boardDataFrom([...quotes], NOW), data);
  assert.equal(isTestPhone(TEST_QUOTE_PHONE), true);
});

test("숫자 = 실제 줄 수(시작값 · 반올림 · '+' 없음)", () => {
  for (const n of [0, 1, 7, 47, 100, 999, 1000, 12345]) {
    const quotes = Array.from({ length: n }, (_, i) => quote(`q${i}`, (i + 1) * HOUR));
    const extra = [quote("t", MIN, { phone: TEST_QUOTE_PHONE }), quote("n", MIN, { not_real: true })];
    const data = boardDataFrom([...quotes, ...extra], NOW);
    assert.equal(data.total, n);
    const text = totalText(data.total);
    assert.equal(text.replace(/[^0-9]/g, ""), String(n), text);
    assert.ok(!text.includes("+") && !/약|이상|넘/.test(text), text);
  }
  assert.equal(totalText(47), "지금까지 홈페이지로 받은 견적 문의 47건");
  assert.equal(totalText(1234), "지금까지 홈페이지로 받은 견적 문의 1,234건");
  assert.equal(formatCount(1000000), "1,000,000");
  // 숫자가 0 이거나 깨졌으면 숫자 카드 대신 견적 시작 카드(0건을 보이지 않는다)
  assert.deepEqual(boardView({ rows: [], total: Number.NaN }, NOW), { mode: "start" });
  assert.deepEqual(boardView({ rows: [], total: -3 }, NOW), { mode: "start" });
});

test("스위치를 끄면 숫자 카드와 목록이 모두 숨는다 · 켜면 규칙대로", () => {
  const data = { rows: [item("a", MIN)], total: 3 };
  assert.deepEqual(planBoard({ enabled: false, data, now: NOW }), { mode: "off" });
  assert.equal(planBoard({ enabled: true, data, now: NOW }).mode, "list");
  assert.equal(shownLine({ mode: "off" }), "목록을 꺼 두어 메인에는 견적 시작 카드가 보입니다");
  assert.equal(shownLine({ mode: "count", total: 47 }), "48시간 안 접수가 없어 메인에는 숫자 카드만 보입니다(47건)");
  assert.equal(shownLine({ mode: "list", rows: [item("a", MIN)], total: 3 }), "메인에 목록 1줄과 숫자(3건)가 보입니다");
  const hero = readFileSync("src/components/landing/v2/HeroV2.tsx", "utf8");
  assert.match(hero, /settings\.enabled \? \(\s*<LiveStatusTableClient/, "켜 두었을 때만 숫자 · 목록 부품");
  assert.match(hero, /empty=\{<QuoteStartCard/);
});

test("화면: 숫자 카드 글자 · [30초 무료 견적] · 목록 위 숫자 한 줄 · 같은 주기로 숫자도 다시 읽음", () => {
  const table = readFileSync("src/components/landing/v2/LiveStatusTableClient.tsx", "utf8");
  for (const w of ["지금까지 홈페이지로 받은", "견적 문의", "30초 무료 견적", "data-board-total", "data-board-count", "data-board-mode"]) assert.ok(table.includes(w), w);
  assert.match(table, /body\.rows[\s\S]*body\.total/, "한 번 읽을 때 줄과 숫자를 함께");
  assert.match(table, /setInterval\(read, REFRESH_MS\)/);
  const route = readFileSync("src/app/api/board/route.ts", "utf8");
  assert.match(route, /getBoardData\(\)/);
  const board = readFileSync("src/lib/board.ts", "utf8");
  assert.ok(!/from\("board_manual/.test(board), "공개 화면은 직접 넣은 줄을 읽지 않는다");
  assert.match(board, /quote_request_count/);
});

test("관리자: '직접 넣기' 입력 칸 없이 안내 한 줄 · 이미 넣은 줄은 지우지 않는다", () => {
  assert.equal(MANUAL_RETIRED, "이제 홈페이지 목록에는 홈페이지로 들어온 실제 견적만 보입니다. 따로 넣지 않으셔도 됩니다.");
  const page = readFileSync("src/app/admin/live-board/page.tsx", "utf8");
  assert.match(page, /\{MANUAL_RETIRED\}/);
  assert.ok(!/<form|<input|<select|ManualEntries/.test(page), "입력 칸이 남아 있음");
  assert.ok(!/\.delete\(|\.insert\(|\.update\(/.test(page), "관리자 화면이 줄을 바꿈");
  assert.ok(!existsSync("src/app/admin/live-board/manual-actions.ts"), "직접 넣기 저장 함수가 남아 있음");
});

test("'어디서 오셨나' · '견적 문의 어디까지 가나': 실제 문의 아님은 견적 접수에서 뺀다(0 밑으로는 안 감)", () => {
  const rows = [
    { day: "2026-12-10", source: "naver_search", kind: "submit", count: 3 },
    { day: "2026-12-10", source: "direct", kind: "submit", count: 2 },
    { day: "2026-12-10", source: "direct", kind: "a:service", count: 25 },
  ];
  const f = summarizeFunnel(rows, "2026-12-10", "2026-12-10");
  assert.equal(f.submitted, 5);
  assert.equal(withoutNotReal(f, 2).submitted, 3);
  assert.equal(withoutNotReal(f, 9).submitted, 0);
  assert.equal(withoutNotReal(f, 0).submitted, 5);
  assert.equal(notRealCell(2), "-2");
});

test("마이그레이션: 공개 목록 뷰 · 숫자 뷰는 시험 번호 2개 · 실제 문의 아님을 빼고, 직접 넣은 줄 뷰는 공개 키로 못 읽는다", () => {
  const sql = readdirSync("supabase/migrations")
    .sort()
    .map((f) => readFileSync(path.join("supabase/migrations", f), "utf8"))
    .join("\n");
  const last = (name: string) => [...sql.matchAll(new RegExp(`create or replace view public\\.${name}[\\s\\S]*?;`, "g"))].map((m) => m[0]).at(-1) ?? "";
  const board = last("quote_request_board");
  assert.match(board, /visible_on_board/);
  assert.match(board, /not r\.not_real/);
  assert.match(board, /not in \('01000000000', '01000000001'\)/);
  const count = last("quote_request_count");
  assert.match(count, /count\(\*\)::integer as total/);
  assert.match(count, /not r\.not_real/);
  assert.match(count, /not in \('01000000000', '01000000001'\)/);
  assert.ok(!/visible_on_board|created_at >=|interval/.test(count), "숫자는 기간 · 노출과 상관없이 전부");
  assert.match(sql, /grant select on table public\.quote_request_count to anon, authenticated;/);
  assert.match(sql, /revoke all on table public\.board_manual_board from public, anon, authenticated;\s*$/);
  assert.match(sql, /add column if not exists not_real boolean not null default false/);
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
});

test("NEW 는 접수 1시간 안인 줄만", () => {
  assert.equal(NEW_WINDOW_MS, HOUR);
  assert.equal(isFresh(item("a", 5 * MIN).created_at, NOW), true);
  assert.equal(isFresh(item("a", HOUR).created_at, NOW), true);
  assert.equal(isFresh(item("a", HOUR + 1).created_at, NOW), false);
  assert.equal(isFresh("", NOW), false);
  assert.equal(isFresh(new Date(NOW.getTime() + HOUR).toISOString(), NOW), false, "미래 시각");
});

test("머리말 · 새로 읽기: 늘 들어온다는 문장 없음 · 60초", () => {
  assert.equal(BOARD_HEAD, "최근 견적 접수 현황");
  assert.equal(REFRESH_MS, 60_000);
  assert.ok(!/지금도|들어오고 있/.test(BOARD_HEAD));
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
