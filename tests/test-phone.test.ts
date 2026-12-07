/**
 * Phase 4h 2-2 — 시험 번호(010-0000-0000): 판단 함수와 그 번호가 빠지는 자리(코드 · 마이그레이션)를 확인한다.
 * 실제 접수 · 알림 · 메일은 격리 서버 시험(tests/e2e/test-number.mjs)이 본다.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { formatPhone, isTestPhone, TEST_QUOTE_PHONE } from "../src/lib/quote";
import { E2E_BOARD_PHONE, TEST_QUOTE_PHONE as BOARD_TEST_PHONE } from "../src/lib/board";

const read = (p: string) => readFileSync(p, "utf8");

test("isTestPhone: 010-0000-0000 만 시험 번호(하이픈 · 띄어쓰기 상관없음)", () => {
  for (const p of ["010-0000-0000", "01000000000", "010 0000 0000", " 010-0000-0000 "]) assert.equal(isTestPhone(p), true, p);
  for (const p of ["010-0000-0001", "010-1234-5678", "011-0000-0000", "010-000-0000", "", null, undefined]) assert.equal(isTestPhone(p), false, String(p));
  // 저장되는 모양(formatPhone)과 비교 값이 같다 — DB 질의는 이 값으로 거른다
  assert.equal(formatPhone("01000000000"), TEST_QUOTE_PHONE);
  assert.equal(BOARD_TEST_PHONE, TEST_QUOTE_PHONE);
  // 격리 서버의 '실제 같은' 번호는 시험 번호가 아니다(격리 목록 · 통계 · 알림에 잡힌다)
  assert.equal(isTestPhone(E2E_BOARD_PHONE), false);
});

test("접수: 시험 번호는 공개 목록에 안 보이게 저장하고 시트 · 메일 · 알림 · 들어온 곳 숫자 전에 끝낸다", () => {
  const src = read("src/app/actions/submit-quote.ts");
  assert.match(src, /const testRow = isTestPhone\(p\.phone\)/);
  assert.match(src, /contentNamespace\(\) \|\| testRow \? \{ visible_on_board: false \}/);
  const stop = src.indexOf("if (testRow) return");
  assert.ok(stop > 0, "시험 번호에서 멈추는 줄 없음");
  for (const later of ["syncRequest(id)", "notifyNewQuote(id)", 'rpc("bump_source_stat"']) {
    const at = src.indexOf(later);
    assert.ok(at > stop, `${later} 가 시험 번호 확인보다 앞에 있음`);
  }
});

test("관리자 숫자 · 알림 · 시트가 시험 번호를 뺀다", () => {
  const dash = read("src/app/admin/page.tsx");
  // 오늘 · 상태별 숫자 · 최근 · 연락 기다림 · 첫 연락 시간 — quote_requests 를 읽는 곳마다 시험 번호를 뺀다
  const reads = dash.match(/quotes\(\)/g)?.length ?? 0;
  const excluded = dash.match(/\.neq\("phone", TEST_QUOTE_PHONE\)/g)?.length ?? 0;
  assert.ok(reads >= 5 && excluded >= reads, `대시보드 읽기 ${reads} · 뺌 ${excluded}`);
  assert.doesNotMatch(dash, /from\("quote_requests"\)\s*\.select/);
  assert.match(read("src/components/admin/VisitStatsCard.tsx"), /\.neq\("phone", TEST_QUOTE_PHONE\)/);
  const notify = read("src/lib/push/notify.ts");
  assert.match(notify, /if \(isTestPhone\(row\.phone\)\) return \{ ok: false, why: "test" \}/);
  assert.equal(notify.match(/\.neq\("phone", TEST_QUOTE_PHONE\)/g)?.length, 2, "배지 수 · 아침 요약");
  const sync = read("src/lib/sync/index.ts");
  assert.match(sync, /if \(isTestPhone\(row\.phone\)\) return null;/);
  assert.equal(sync.match(/\.neq\("phone", TEST_QUOTE_PHONE\)/g)?.length, 2, "다시 시도 · 알림 · 시트 상태");
  const list = read("src/app/admin/requests/page.tsx");
  assert.match(list, /testOnly \? query\.eq\("phone", TEST_QUOTE_PHONE\) : query\.neq\("phone", TEST_QUOTE_PHONE\)/);
});

test("마이그레이션: 이 번호의 줄만 숨기고(지우지 않음) 공개 목록 뷰가 이 번호를 늘 뺀다", () => {
  const sql = read("supabase/migrations/20261207000002_test_phone.sql");
  assert.doesNotMatch(sql, /\bdelete\b/i);
  assert.doesNotMatch(sql, /\btruncate\b/i);
  const update = sql.match(/update public\.quote_requests[\s\S]*?;/)?.[0] ?? "";
  assert.match(update, /set visible_on_board = false/);
  assert.match(update, /where regexp_replace\(phone, '\[\^0-9\]', '', 'g'\) = '01000000000'/);
  const view = sql.match(/create or replace view public\.quote_request_board[\s\S]*?;/)?.[0] ?? "";
  assert.match(view, /where r\.visible_on_board\s+and regexp_replace\(r\.phone, '\[\^0-9\]', '', 'g'\) <> '01000000000'/);
  // 공개 열은 그대로 6개(연락처 · 이름 원문 없음)
  const cols = view.slice(view.indexOf("select"), view.indexOf("from public.quote_requests"));
  assert.doesNotMatch(cols, /r\.phone|customer_name|address_detail|message/);
  assert.match(sql, /grant select on table public\.quote_request_board to anon, authenticated;/);
});
