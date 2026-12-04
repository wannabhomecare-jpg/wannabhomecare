import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { OVERSEAS_REFUSAL, OVERSEAS_TRANSFERS } from "../src/content/privacy";

test("국외 이전: Supabase · Vercel · Google · Resend 네 곳, 항목이 모두 채워짐", () => {
  assert.deepEqual(
    OVERSEAS_TRANSFERS.map((t) => t.company.split(" ")[0]),
    ["Supabase", "Vercel", "Google", "Resend,"],
  );
  for (const t of OVERSEAS_TRANSFERS) {
    for (const k of ["items", "country", "when", "purpose", "retention"] as const) assert.ok(t[k].length > 3, `${t.company} ${k}`);
    assert.match(t.contact.href, /^https:\/\//);
  }
  assert.match(OVERSEAS_REFUSAL, /전화/);
});

test("국외 이전: 메일(Resend)에는 나머지 주소와 사진을 보내지 않는다고 적음", () => {
  const resend = OVERSEAS_TRANSFERS.find((t) => t.company.startsWith("Resend"))!;
  assert.match(resend.items, /나머지 주소와 사진은 보내지 않습니다/);
});

test("방침 확인(2026-12-04): 초안 표시 없음, 1절에 '자동으로 남는 정보' 한 줄", async () => {
  const { PRIVACY_OVERSEAS_DRAFT, PRIVACY_ITEMS } = await import("../src/content/privacy");
  assert.equal(PRIVACY_OVERSEAS_DRAFT, false);
  assert.equal(PRIVACY_ITEMS.auto, "접속 기록(서버 운영사 보관)");
  const page = readFileSync("src/app/privacy/page.tsx", "utf8");
  assert.match(page, /자동으로 남는 정보: \{PRIVACY_ITEMS\.auto\}/);
  assert.match(page, /const EFFECTIVE_DATE = "2026-12-04"/);
});

test("견적 폼 동의 안내: 방침과 같은 문장(같은 상수)으로 항목 · 쓰는 곳 · 보관 기간 · 거부 방법을 체크 칸 위에", () => {
  const w = readFileSync("src/components/landing/QuoteWizard.tsx", "utf8");
  for (const name of ["PRIVACY_ITEMS.required", "PRIVACY_ITEMS.optional", "PRIVACY_PURPOSES", "PRIVACY_RETENTION", "OVERSEAS_REFUSAL"])
    assert.ok(w.includes(`{${name}`), name);
  for (const label of ["받는 개인정보", "쓰는 곳", "보관 기간", "거부하는 방법과 그 결과"]) assert.ok(w.includes(`>${label}</dt>`), label);
  // 안내가 체크 칸보다 먼저, 체크 칸이 안내를 가리킨다
  assert.ok(w.indexOf('id="consent-info"') < w.indexOf('aria-describedby="consent-info"'));
  assert.match(w, /href="\/privacy"/);
});
