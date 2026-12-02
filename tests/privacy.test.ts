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
