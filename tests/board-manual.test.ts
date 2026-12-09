/**
 * Phase 4h 3단계 — 실제 접수 직접 넣기 · 목록 구성(순수 함수와 마이그레이션 글자).
 * 격리 서버 화면 시험은 tests/e2e/board-manual.mjs.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  BOARD_MAX_AGE_DAYS,
  checkManualEntry,
  isoToKstLocal,
  kstLocalToIso,
  manualBoardItem,
  manualEntryColumns,
  MANUAL_GUIDE,
  mergeBoardItems,
  type ManualEntryInput,
} from "../src/lib/board-manual";
import { boardCountsLine, buildDemoRows, planBoard } from "../src/lib/live-board";
import { formatScrollTime } from "../src/lib/time";
import type { QuoteBoardItem } from "../src/types/database";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const NOW = new Date("2026-12-07T05:00:00.000Z"); // 한국 14:00
const kst = (ms: number) => isoToKstLocal(new Date(NOW.getTime() - ms).toISOString());
const good = (over: Partial<ManualEntryInput> = {}): ManualEntryInput => ({
  service: "clean",
  cleanType: "이사청소",
  sido: "서울",
  sigungu: "중구",
  surname: "김",
  receivedAt: kst(2 * HOUR),
  status: "quote",
  channel: "phone",
  ...over,
});
const errorsOf = (input: ManualEntryInput) => {
  const r = checkManualEntry(input, NOW);
  return r.ok ? {} : r.errors;
};

test("직접 넣기 확인: 맞는 값은 ISO 시각과 함께 통과, 받은 경로는 관리자 값으로만 남는다", () => {
  const r = checkManualEntry(good(), NOW);
  assert.ok(r.ok);
  assert.deepEqual(r.value, {
    service: "clean",
    cleanType: "이사청소",
    sido: "서울",
    sigungu: "중구",
    surname: "김",
    receivedAt: new Date(NOW.getTime() - 2 * HOUR).toISOString(),
    status: "quote",
    channel: "phone",
  });
  // 청소가 아니면 청소 형태는 버린다
  const ac = checkManualEntry(good({ service: "aircon", cleanType: "이사청소" }), NOW);
  assert.ok(ac.ok && ac.value.cleanType === null);
  assert.equal(manualEntryColumns(ac.ok ? ac.value : (null as never)).clean_type, null);
  // 청소 형태를 고르지 않은 청소도 된다(목록에는 '청소')
  const plain = checkManualEntry(good({ cleanType: "" }), NOW);
  assert.ok(plain.ok && plain.value.cleanType === null);
  // 성 앞뒤 빈칸은 지운다
  assert.ok(checkManualEntry(good({ surname: " 박 " }), NOW).ok);
});

test("직접 넣기 확인: 칸마다 쉬운 말 한 문장 — 서비스 · 청소 형태 · 지역 · 성 한 글자 · 시각(미래 · 60일) · 상태 · 받은 경로", () => {
  assert.equal(errorsOf(good({ service: "" })).service, "서비스를 골라 주세요.");
  assert.equal(errorsOf(good({ service: "kirby" })).service, "서비스를 골라 주세요.", "컬비청소는 첫 선택지가 아니다");
  assert.equal(errorsOf(good({ cleanType: "청소" })).cleanType, "청소 형태를 다시 골라 주세요.");
  assert.equal(errorsOf(good({ sigungu: "없는구" })).region, "시/도와 시/군/구를 골라 주세요.");
  assert.equal(errorsOf(good({ sido: "부산", sigungu: "중구" })).region, "시/도와 시/군/구를 골라 주세요.");
  for (const s of ["", "김철", "남궁", "K", "1", "○"]) assert.equal(errorsOf(good({ surname: s })).surname, "성을 한 글자로 적어 주세요. 예: 김", s);
  assert.equal(errorsOf(good({ receivedAt: "" })).receivedAt, "받은 날짜와 시각을 넣어 주세요.");
  assert.equal(errorsOf(good({ receivedAt: "2026-02-30T10:00" })).receivedAt, "받은 날짜와 시각을 넣어 주세요.");
  assert.equal(errorsOf(good({ receivedAt: "2026-12-07 10:00" })).receivedAt, "받은 날짜와 시각을 넣어 주세요.");
  assert.equal(errorsOf(good({ receivedAt: kst(-5 * MIN) })).receivedAt, "지금보다 뒤의 시각은 넣을 수 없습니다.");
  assert.ok(checkManualEntry(good({ receivedAt: kst(-1 * MIN) }), NOW).ok, "기기 시계 차이 2분까지는 받는다");
  assert.equal(errorsOf(good({ receivedAt: kst(61 * DAY) })).receivedAt, `${BOARD_MAX_AGE_DAYS}일보다 오래된 문의는 넣을 수 없습니다.`);
  assert.ok(checkManualEntry(good({ receivedAt: kst(60 * DAY - MIN) }), NOW).ok, "60일 안은 받는다");
  assert.equal(errorsOf(good({ status: "new" })).status, "상태를 골라 주세요.");
  assert.equal(errorsOf(good({ channel: "email" })).channel, "받은 경로를 골라 주세요.");
  // 괄호 조사 · 확인할 수 없는 말 없음
  const all = Object.values(errorsOf({ service: "", sido: "", sigungu: "", surname: "", receivedAt: "", status: "", channel: "" }));
  assert.equal(all.length, 6);
  for (const t of [...all, MANUAL_GUIDE]) assert.doesNotMatch(t, /\((을|를|이|가|은|는|와|과)\)/);
});

test("한국 시각 칸 값 ↔ ISO", () => {
  assert.equal(kstLocalToIso("2026-12-07T14:00"), "2026-12-07T05:00:00.000Z");
  assert.equal(isoToKstLocal("2026-12-07T05:00:00.000Z"), "2026-12-07T14:00");
  assert.equal(kstLocalToIso("2026-12-31T23:59"), "2026-12-31T14:59:00.000Z");
  assert.equal(kstLocalToIso("2026-13-01T10:00"), null);
  assert.equal(kstLocalToIso("abc"), null);
});

test("공개 줄: 6개 열 · 가린 이름 · 시/구 · 서비스 이름. 받은 경로 · 성 글자 열은 나가지 않는다", () => {
  const row = { id: "m1", service: "clean", clean_type: null, sido: "경기", sigungu: "수원시 영통구", surname: "이", received_at: "2026-12-07T04:00:00.000Z", status: "done" };
  const item = manualBoardItem({ ...row, channel: "kakao" } as typeof row);
  assert.deepEqual(Object.keys(item).sort(), ["created_at", "id", "masked_name", "region", "service_label", "status"]);
  assert.deepEqual(item, { id: "m1", masked_name: "이○○", region: "경기 수원시 영통구", service_label: "청소", status: "done", created_at: row.received_at });
  assert.equal(manualBoardItem({ ...row, clean_type: "입주청소" }).service_label, "입주청소");
  assert.equal(manualBoardItem({ ...row, service: "coating" }).service_label, "탄성코트");
});

const item = (id: string, agoMs: number): QuoteBoardItem => ({
  id,
  masked_name: "김○○",
  region: "서울 중구",
  service_label: "청소",
  status: "pending",
  created_at: new Date(NOW.getTime() - agoMs).toISOString(),
});

test("두 출처 합치기: 최신순 · 같은 id 한 번 · 60일 밖은 뺌 · 최대 40줄", () => {
  const site = [item("s1", 3 * HOUR), item("s2", 61 * DAY), item("dup", 5 * HOUR)];
  const manual = [item("m1", 1 * HOUR), item("m2", 2 * DAY), item("dup", 5 * HOUR)];
  const merged = mergeBoardItems([site, manual], { now: NOW });
  assert.deepEqual(
    merged.map((m) => m.id),
    ["m1", "s1", "dup", "m2"],
  );
  const many = Array.from({ length: 50 }, (_, i) => item(`x${i}`, (i + 1) * HOUR));
  assert.equal(mergeBoardItems([many, []], { now: NOW }).length, 40);
  assert.equal(mergeBoardItems([many, []], { now: NOW })[0].id, "x0");
});

test("목록 구성: 실제 0 · 3 · 7 · 8 · 9 · 10 · 25줄 × 예시 줄 켬 · 끔 — 실제 줄이 맨 위, 아래는 티커 줄 전체, 켬 · 끔이 같은 목록", () => {
  const ticker = buildDemoRows(NOW);
  for (const n of [0, 3, 7, 8, 9, 10, 25]) {
    // 하나만 24시간 안, 나머지는 2일 넘게 지난 실제 줄(r0 이 가장 최신 → 최신순이 곧 이 순서)
    const real = Array.from({ length: n }, (_, i) => item(`r${i}`, i === 0 ? 30 * MIN : (2 + i) * DAY));
    const on = planBoard({ stage: "production", enabled: true, fillDemo: true, real, now: NOW });
    const off = planBoard({ stage: "production", enabled: true, fillDemo: false, real, now: NOW });
    assert.deepEqual(off, on, `${n} 예시 줄 끔도 같은 목록`);
    assert.equal(on.mode, "list", `${n} 목록(실제가 적어도 견적 시작 카드 없음)`);
    if (on.mode !== "list") continue;
    assert.deepEqual(
      on.rows.slice(0, n).map((r) => r.id),
      real.map((r) => r.id),
      `${n} 실제 줄이 맨 위 · 최신순`,
    );
    assert.deepEqual(on.rows.slice(n), ticker, `${n} 그 아래는 그날의 티커 줄 전체`);
    assert.equal(on.reals.length, n, "실제 줄 전체가 목록 부품으로 간다");
    assert.ok(on.reals.every((r) => !r.demo && r.time_variant === "board"));
    assert.ok(on.rows.every((r) => !r.demo), `${n} 모든 줄 demo=false`);
    assert.equal(on.live, true, "LIVE 는 늘 켠다");
  }
  // 티커 줄을 DB 에 넣지 않는다 — 티커 줄 id 는 'ticker-' 로 시작하고 시각이 있다
  const p = planBoard({ stage: "production", enabled: true, fillDemo: true, real: [item("r0", HOUR)], now: NOW });
  assert.ok(p.mode === "list" && p.rows.slice(1).every((r) => r.id.startsWith("ticker-") && r.created_at !== ""));
});

test("관리자 줄 수 안내: 실제 접수 건수(홈페이지 · 직접 넣은)와 '실시간 티커 가동 중' — 예시 줄 켬 · 끔 · 줄 수와 상관없이 같은 모양", () => {
  for (const fillDemo of [true, false]) {
    assert.equal(boardCountsLine({ site: 2, manual: 5, fillDemo }), "실제 접수 7건(홈페이지 2 · 직접 넣은 5) · 실시간 티커 가동 중");
    assert.equal(boardCountsLine({ site: 0, manual: 0, fillDemo }), "실제 접수 0건(홈페이지 0 · 직접 넣은 0) · 실시간 티커 가동 중");
    assert.equal(boardCountsLine({ site: 3, manual: 5, fillDemo }), "실제 접수 8건(홈페이지 3 · 직접 넣은 5) · 실시간 티커 가동 중");
    assert.equal(boardCountsLine({ site: 0, manual: 10, fillDemo }), "실제 접수 10건(홈페이지 0 · 직접 넣은 10) · 실시간 티커 가동 중");
    assert.equal(boardCountsLine({ site: 20, manual: 5, fillDemo }), "실제 접수 25건(홈페이지 20 · 직접 넣은 5) · 실시간 티커 가동 중");
  }
  assert.equal(boardCountsLine({ site: 1, manual: 2, fillDemo: true, rows: 6 }), "실제 접수 3건(홈페이지 1 · 직접 넣은 2) · 실시간 티커 가동 중", "줄 수 값도 문장을 바꾸지 않는다");
});

test("실제 줄 시각: 24시간 안 '25분 전' · '3시간 전', 그보다 오래되면 '12월 5일'", () => {
  const at = (ms: number) => formatScrollTime(new Date(NOW.getTime() - ms), NOW, "board");
  assert.equal(at(20_000), "방금");
  assert.equal(at(25 * MIN), "25분 전");
  assert.equal(at(3 * HOUR), "3시간 전");
  assert.equal(at(23 * HOUR + 59 * MIN), "23시간 전");
  assert.equal(at(2 * DAY), "12월 5일");
  assert.equal(formatScrollTime("2026-12-04T16:00:00.000Z", NOW, "board"), "12월 5일", "한국 날짜(12/5 01:00)");
});

test("마이그레이션: 표는 서버 키로만 · 공개 뷰는 6개 열(받은 경로 · 시험 줄 없음) · 이름 · 연락처 · 메모 열 없음", () => {
  const sql = readFileSync("supabase/migrations/20261207000003_board_manual_entries.sql", "utf8");
  const table = sql.match(/create table if not exists public\.board_manual_entries \(([\s\S]*?)\n\);/)?.[1] ?? "";
  assert.ok(table, "표 정의");
  for (const col of ["phone", "customer_name", "name", "address", "dong", "memo", "message", "note"]) assert.doesNotMatch(table, new RegExp(`^\\s+${col}\\b`, "m"), col);
  assert.match(table, /surname text not null check \(surname ~ '\^\[가-힣\]\$'\)/);
  assert.match(table, /channel text not null check \(channel in \('phone', 'kakao', 'naver', 'other'\)\)/);
  assert.match(sql, /alter table public\.board_manual_entries enable row level security;/);
  assert.match(sql, /revoke all on table public\.board_manual_entries from public, anon, authenticated;/);
  assert.doesNotMatch(sql, /create policy/i);
  const view = sql.match(/create or replace view public\.board_manual_board[\s\S]*?;/)?.[0] ?? "";
  const cols = view.slice(view.indexOf("select"), view.indexOf("from public.board_manual_entries"));
  assert.doesNotMatch(cols, /channel|is_test|m\.surname,|updated_at/);
  assert.match(view, /where not m\.is_test;/);
  assert.match(sql, /grant select on table public\.board_manual_board to anon, authenticated;/);
});

test("관리자 화면: 한 줄씩만 — 여러 줄 · 자동 · 무작위 · 샘플 단추와 전화번호 · 이름 · 메모 칸이 없다", () => {
  const ui = readFileSync("src/app/admin/live-board/ManualEntries.tsx", "utf8");
  for (const word of ["무작위", "랜덤", "샘플", "자동", "여러 줄", "한꺼번에", "일괄"]) assert.ok(!ui.includes(word), word);
  for (const field of ["phone", "memo", "customer_name", "address", "type=\"tel\""]) assert.ok(!ui.includes(field), field);
  // 입력 칸: 서비스 · 청소 형태 · 지역 · 성 · 받은 시각 · 상태 · 받은 경로
  for (const mark of ["data-manual-service", "data-manual-clean-type", "data-manual-region", "data-manual-surname", "data-manual-received", "data-manual-status", "data-manual-channel"]) assert.ok(ui.includes(mark), mark);
  assert.ok(ui.includes("MANUAL_GUIDE"));
  assert.equal(MANUAL_GUIDE, "전화 · 카카오톡 등으로 실제로 받은 문의만 넣어 주세요. 홈페이지 목록에 실제 접수로 보입니다.");
  // 받은 시각에 기본값(지금)을 넣지 않는다
  assert.match(ui, /receivedAt: ""/);
});
