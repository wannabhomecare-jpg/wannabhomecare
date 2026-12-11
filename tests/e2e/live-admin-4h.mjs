/**
 * Phase 4h 2 · 3단계 — 실제 주소 관리자 확인(읽기만). 로그인해서 화면을 열기만 한다: 저장 · 직접 넣기 · 숨김 바꾸기 없음.
 *  - 견적 신청: 기본 목록에 '시험' 줄 0 · [시험 접수 보기 N건] · ?test=1 은 시험 줄만(모두 '시험' 표시 · 잠긴 '숨김(시험)')
 *  - 실시간 현황판: 줄 수 안내가 공개 목록 수와 맞다 · 직접 넣기 안내 문장 · 칸 · 실제 주소의 직접 넣기 줄 0
 * 실행: BASE_URL=https://wannabhomecare.com node --env-file=.env.local tests/e2e/live-admin-4h.mjs
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";

const BASE = (process.env.BASE_URL || "https://wannabhomecare.com").replace(/\/$/, "");
const PW = process.env.ADMIN_PASSWORD;
const supa = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const GUIDE = "전화 · 카카오톡 등으로 실제로 받은 문의만 넣어 주세요. 홈페이지 목록에 실제 접수로 보입니다.";
if (!PW || !supa || !anon) {
  console.error("ADMIN_PASSWORD · 공개 Supabase 값이 필요합니다(값은 출력하지 않음)");
  process.exit(2);
}
const rows = [];
let failed = false;
async function check(name, fn) {
  try {
    rows.push(`| ${name} | 통과 | ${(await fn()) ?? ""} |`);
  } catch (e) {
    failed = true;
    rows.push(`| ${name} | 실패 | ${String(e?.message ?? e).split("\n")[0].slice(0, 300)} |`);
  }
}

// 공개 목록 수(공개 키 · 읽기만): 홈페이지 접수 · 직접 넣은 실제 문의, 최근 60일
const since = new Date(Date.now() - 60 * 86400e3).toISOString();
const count = async (view) => {
  const r = await fetch(`${supa}/rest/v1/${view}?select=id&created_at=gte.${encodeURIComponent(since)}`, { headers: { apikey: anon } });
  assert.ok(r.ok, `${view} ${r.status}`);
  return (await r.json()).length;
};
const site = await count("quote_request_board");
const manual = await count("board_manual_board");

const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, reducedMotion: "reduce" });
  await ctx.route("**/api/visit", (r) => r.fulfill({ status: 204, body: "" }));
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 140)));
  await page.goto(`${BASE}/admin/login`);
  await page.locator("#password").fill(PW);
  await page.getByRole("button").first().click();
  await page.waitForURL((u) => !u.pathname.startsWith("/admin/login"), { timeout: 20000 });

  let testCount = 0;
  await check("견적 신청 기본 목록: '시험' 줄 0 · [시험 접수 보기 N건]", async () => {
    await page.goto(`${BASE}/admin/requests`, { waitUntil: "load" });
    const chip = page.locator("[data-test-filter]");
    await chip.waitFor();
    const t = (await chip.innerText()).replace(/\s+/g, " ").trim();
    const m = t.match(/^시험 접수 보기 (\d+)건$/);
    assert.ok(m, `단추 '${t}'`);
    testCount = Number(m[1]);
    assert.equal(await page.locator("[data-request-row] [data-test-badge]").count(), 0, "기본 목록에 시험 줄");
    const n = await page.locator("li[data-request-row]").count();
    return `보이는 줄 ${n} · 시험 줄 0 · '${t}'`;
  });

  await check("?test=1: 시험 줄만 · 모두 '시험' 표시 · 홈페이지 목록 단추는 잠긴 '숨김(시험)'", async () => {
    await page.goto(`${BASE}/admin/requests?test=1`, { waitUntil: "load" });
    await page.locator("[data-test-only-note]").waitFor();
    const items = page.locator("li[data-request-row]");
    const n = await items.count();
    assert.equal(n, testCount, `시험 줄 ${n} · 단추 ${testCount}`);
    assert.equal(await page.locator("li[data-request-row] [data-test-badge]").count(), n, "'시험' 표시가 빠진 줄");
    assert.equal(await page.locator("li[data-request-row] [data-board-locked]").count(), n, "잠기지 않은 노출 단추");
    return `시험 줄 ${n} · '시험' ${n} · 잠긴 단추 ${n}`;
  });

  await check("실시간 현황판: 줄 수 안내가 공개 목록과 같다 · 직접 넣기 안내 · 실제 주소의 직접 넣기 줄 0", async () => {
    await page.goto(`${BASE}/admin/live-board`, { waitUntil: "load" });
    const counts = (await page.locator("[data-board-real-counts]").innerText()).trim();
    const real = site + manual;
    const head = `실제 접수 ${real}건(홈페이지 ${site} · 직접 넣은 ${manual})`;
    assert.ok(counts.startsWith(head), `'${counts}' · 기대 '${head}'`);
    // 메인이 지금 보이는 줄(최신순 최대 8): 홈페이지 접수 + 직접 넣은 실제 문의만. 만든 줄(티커)은 없다
    const shown = Math.min(real, 8);
    const shownLine = page.locator("[data-board-counts]");
    const [ss, sm] = (await shownLine.getAttribute("data-board-counts")).split("/").map(Number);
    assert.equal(ss + sm, shown, `보이는 줄 ${ss}+${sm} · 기대 ${shown}`);
    const shownText = (await shownLine.innerText()).replace(/\s+/g, " ").trim();
    assert.ok(shown === 0 ? shownText.startsWith("지금 보이는 줄이 없습니다") : shownText.startsWith(`지금 보이는 줄 ${shown}개(홈페이지 접수 ${ss} · 직접 넣은 ${sm})`), shownText);
    assert.equal(await page.locator("[data-board-demo-link]").count(), 0, "시연 화면 링크가 남음");
    await page.locator("[data-manual-guide]").getByText(GUIDE, { exact: true }).waitFor();
    assert.equal(await page.locator("[data-manual-row]").count(), manual, "직접 넣기 줄 수");
    const fields = await page.locator("[data-manual-form]").evaluate((f) => [...f.querySelectorAll("input, select, textarea")].length);
    return `'${counts}' · '${shownText}' · 직접 넣기 줄 ${manual} · 입력 칸 ${fields}`;
  });

  await check("화면 오류 0", async () => {
    assert.deepEqual(errors, []);
    return "0";
  });
  await ctx.close();
} finally {
  await browser.close();
}
console.log(`\n관리자 시험 번호 · 직접 넣기(실제 주소 읽기만 · ${BASE})\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
process.exit(failed ? 1 : 0);
