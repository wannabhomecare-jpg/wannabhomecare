/**
 * Phase 4c 3단계 — 대시보드 '어디서 오셨나' · '견적 문의 어디까지 가나' 계산.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { FUNNEL_MIN, summarizeFunnel, summarizeSources, type SourceStatRow } from "../src/lib/source-stats";

const row = (day: string, source: string, kind: string, count: number): SourceStatRow => ({ day, source, kind, count });

test("묶음별 합계: 기간 안만 · 방문 많은 순 · 0 인 줄 숨김 · 목록 밖은 '그 밖'", () => {
  const rows = [
    row("2026-12-05", "instagram", "visit", 3),
    row("2026-12-05", "instagram", "submit", 1),
    row("2026-12-04", "instagram", "visit", 2),
    row("2026-12-05", "naver_search", "visit", 7),
    row("2026-12-05", "naver_search", "tel", 2),
    row("2026-12-05", "naver_search", "a:service", 5), // 질문 답함은 표에 넣지 않는다
    row("2026-12-05", "weird value", "visit", 1),
    row("2026-11-01", "google", "visit", 99), // 기간 밖
    row("2026-12-05", "kakao", "view", 4), // 표에 없는 종류
  ];
  const lines = summarizeSources(rows, "2026-12-04", "2026-12-05");
  assert.deepEqual(
    lines.map((l) => [l.source, l.visit, l.tel, l.kakao, l.quote, l.submit]),
    [
      ["naver_search", 7, 2, 0, 0, 0],
      ["instagram", 5, 0, 0, 0, 1],
      ["other", 1, 0, 0, 0, 0],
    ],
  );
  assert.deepEqual(summarizeSources([], "2026-12-04", "2026-12-05"), []);
});

test("견적 진행: 질문 순서대로, 청소만 나오는 질문은 답한 수가 있을 때만, 첫 질문 20 미만이면 '아직 적음'", () => {
  const rows = [
    row("2026-12-05", "direct", "a:service", 12),
    row("2026-12-05", "instagram", "a:service", 10),
    row("2026-12-05", "direct", "a:cleanType", 9),
    row("2026-12-05", "direct", "a:area", 15),
    row("2026-12-05", "direct", "a:contact", 6),
    row("2026-12-05", "direct", "submit", 4),
    row("2026-12-01", "direct", "a:service", 100), // 기간 밖
  ];
  const f = summarizeFunnel(rows, "2026-12-05", "2026-12-05");
  assert.equal(f.first, 22);
  assert.equal(f.enough, true);
  assert.equal(f.submitted, 4);
  assert.deepEqual(
    f.steps.map((s) => [s.step, s.count, s.cleanOnly]),
    [
      ["service", 22, false],
      ["cleanType", 9, true],
      ["area", 15, false],
      ["address", 0, false],
      ["date", 0, false],
      ["contact", 6, false],
      ["message", 0, false],
    ],
  );
  const few = summarizeFunnel([row("2026-12-05", "direct", "a:service", FUNNEL_MIN - 1)], "2026-12-05", "2026-12-05");
  assert.equal(few.enough, false);
  assert.equal(summarizeFunnel([row("2026-12-05", "direct", "a:service", FUNNEL_MIN)], "2026-12-05", "2026-12-05").enough, true);
});
