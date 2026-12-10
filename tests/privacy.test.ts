import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { META_PIXEL_ITEMS, META_PIXEL_SECTION, OVERSEAS_REFUSAL, OVERSEAS_TRANSFERS } from "../src/content/privacy";

test("국외 이전: Supabase · Vercel · Google · Meta 네 곳, 항목이 모두 채워짐", () => {
  assert.deepEqual(
    OVERSEAS_TRANSFERS.map((t) => t.company.split(" ")[0]),
    ["Supabase", "Vercel", "Google", "Meta"],
  );
  for (const t of OVERSEAS_TRANSFERS) {
    for (const k of ["items", "country", "when", "purpose", "retention"] as const) assert.ok(t[k].length > 3, `${t.company} ${k}`);
    assert.match(t.contact.href, /^https:\/\//);
  }
  assert.match(OVERSEAS_REFUSAL, /전화/);
});

test("국외 이전: 메일(Gmail)에는 나머지 주소와 사진을 보내지 않는다고 적음, 이전 메일 회사 이름은 없음", () => {
  const google = OVERSEAS_TRANSFERS.find((t) => t.company.startsWith("Google"))!;
  assert.match(google.items, /메일\(Gmail\):.*나머지 주소와 사진은 보내지 않습니다/);
  assert.ok(!OVERSEAS_TRANSFERS.some((t) => /resend/i.test(JSON.stringify(t))));
  assert.ok(!/resend/i.test(readFileSync("src/app/privacy/page.tsx", "utf8")));
});

test("방침 확인(2026-12-04): 초안 표시 없음, 1절에 '자동으로 남는 정보' 한 줄", async () => {
  const { PRIVACY_OVERSEAS_DRAFT, PRIVACY_ITEMS } = await import("../src/content/privacy");
  assert.equal(PRIVACY_OVERSEAS_DRAFT, false);
  assert.equal(PRIVACY_ITEMS.auto, "접속 기록(서버 운영사 보관)");
  const page = readFileSync("src/app/privacy/page.tsx", "utf8");
  assert.match(page, /자동으로 남는 정보: \{PRIVACY_ITEMS\.auto\}/);
  assert.match(page, /const EFFECTIVE_DATE = "2026-12-10"/);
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

test("메타 픽셀(Phase 4e): 8절 — 장치 · 종류 · 회사 · 정보 · 때 · 목적 · 보관 · 거부 방법, 국외 이전 표에도 Meta", () => {
  const labels = META_PIXEL_SECTION.rows.map((r) => r.label);
  assert.deepEqual(labels, ["장치 이름", "장치 종류", "수집해 가는 회사", "수집해 가는 정보", "수집해 가는 때", "수집해 가는 목적", "보관 기간"]);
  assert.equal(META_PIXEL_SECTION.rows.find((r) => r.label === "수집해 가는 회사")!.value, "Meta Platforms, Inc.");
  // 보관 기간은 지어내지 않는다: 숫자 없이 Meta 의 방침을 가리킨다
  const keep = META_PIXEL_SECTION.rows.find((r) => r.label === "보관 기간")!.value;
  assert.ok(!/\d/.test(keep) && keep.includes("Meta 의 개인정보처리방침"), keep);
  const meta = OVERSEAS_TRANSFERS.find((t) => t.company === "Meta Platforms, Inc.")!;
  assert.equal(meta.items, META_PIXEL_ITEMS);
  assert.ok(!/\d/.test(meta.retention));
  assert.ok(meta.refusal && meta.refusal.includes("8. 자동 수집 장치와 행태정보"));
  // 보내지 않는 것(개인정보) · 거부 방법(브라우저 · 휴대폰 · Meta 광고 설정)
  for (const w of ["성함", "휴대폰 번호", "주소", "평수", "요청사항", "현장 사진"]) assert.ok(META_PIXEL_SECTION.notSent.includes(w), w);
  for (const w of ["성함", "휴대폰 번호", "나머지 주소", "요청사항", "사진"]) assert.ok(!META_PIXEL_ITEMS.includes(w), w);
  assert.deepEqual(META_PIXEL_SECTION.refusal.map((g) => g.head), ["웹 브라우저(PC)", "휴대폰 브라우저", "휴대폰 광고 추적 제한"]);
  assert.match(META_PIXEL_SECTION.metaAds.href, /^https:\/\/www\.facebook\.com\/adpreferences/);
  assert.match(META_PIXEL_SECTION.metaPolicy.href, /^https:\/\/www\.facebook\.com\/privacy\/policy/);
  // 단정 · 보장 문구 · 괄호 조사를 쓰지 않는다
  const all = JSON.stringify(META_PIXEL_SECTION) + JSON.stringify(meta);
  assert.ok(!/준수|지켰|적법|합법|완벽|무조건|최고|보장합니다|을\(를\)|이\(가\)/.test(all), "단정 · 보장 문구");
  const page = readFileSync("src/app/privacy/page.tsx", "utf8");
  assert.match(page, /\{META_PIXEL_SECTION\.title\}/);
  assert.match(page, /<h2>9\. 문의처<\/h2>/);
});
