/**
 * Phase 4h 2 · 3단계 — 실제 주소 관리자 확인(읽기만). 로그인해서 화면을 열기만 한다: 저장 · 직접 넣기 · 숨김 바꾸기 없음.
 *  - 견적 신청: 기본 목록에 '시험' 줄 0 · [시험 접수 보기 N건] · ?test=1 은 시험 줄만(모두 '시험' 표시 · 잠긴 '숨김(시험)')
 *  - 실시간 현황판(Phase 7c): 메인 안내 한 줄이 공개 숫자 · 모양과 같다 · '직접 넣기'는 입력 칸 없이 안내 한 줄
 *  - 대시보드: 손님이 보는 숫자 = 공개 숫자
 * 실행: BASE_URL=https://wannabhomecare.com node --env-file=.env.local tests/e2e/live-admin-4h.mjs
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";

const BASE = (process.env.BASE_URL || "https://wannabhomecare.com").replace(/\/$/, "");
const PW = process.env.ADMIN_PASSWORD;
const supa = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const RETIRED = "이제 홈페이지 목록에는 홈페이지로 들어온 실제 견적만 보입니다. 따로 넣지 않으셔도 됩니다.";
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

// 공개 값(공개 키 · 읽기만): 홈페이지 견적 수 · 7일 안 목록(최신순 8) — 메인의 모양을 정한다(Phase 7c)
const publicState = async () => {
  const since = new Date(Date.now() - 7 * 86400e3).toISOString();
  const r = await fetch(`${supa}/rest/v1/quote_request_board?select=created_at&created_at=gte.${encodeURIComponent(since)}&order=created_at.desc&limit=8`, { headers: { apikey: anon } });
  assert.ok(r.ok, `quote_request_board ${r.status}`);
  const list = await r.json();
  const c = await fetch(`${supa}/rest/v1/quote_request_count?select=total`, { headers: { apikey: anon } });
  assert.ok(c.ok, `quote_request_count ${c.status}`);
  const total = (await c.json())[0]?.total ?? 0;
  const fresh = list[0] && Date.now() - Date.parse(list[0].created_at) <= 48 * 3600e3;
  return { total, rows: list.length, mode: fresh ? "list" : total > 0 ? "count" : "start" };
};
const pub = await publicState();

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
    // 시험 접수가 0건이면 숫자 없이 '시험 접수 보기'(src/components/admin/RequestFilters.tsx)
    const m = t.match(/^시험 접수 보기(?: (\d+)건)?$/);
    assert.ok(m, `단추 '${t}'`);
    testCount = Number(m[1] ?? 0);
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

  await check("실시간 현황판: 메인 안내 = 공개 숫자 · 모양 · '직접 넣기'는 입력 칸 없이 안내 한 줄", async () => {
    await page.goto(`${BASE}/admin/live-board`, { waitUntil: "load" });
    const line = page.locator("[data-board-shown]");
    const mode = await line.getAttribute("data-board-shown");
    const text = (await line.innerText()).replace(/\s+/g, " ").trim();
    const want =
      pub.mode === "count"
        ? `48시간 안 접수가 없어 메인에는 숫자 카드만 보입니다(${pub.total}건)`
        : pub.mode === "list"
          ? `메인에 목록 ${pub.rows}줄과 숫자(${pub.total}건)가 보입니다`
          : "홈페이지 견적이 아직 없어 메인에는 견적 시작 카드가 보입니다";
    // 스위치를 꺼 두었으면 'off'
    assert.ok(mode === "off" || (mode === pub.mode && text === want), `'${text}' · 기대 '${want}'`);
    assert.equal((await page.locator("[data-manual-retired]").innerText()).trim(), RETIRED);
    assert.equal(await page.locator("#manual").locator("input, select, textarea, button").count(), 0, "직접 넣기 칸이 남음");
    assert.equal(await page.locator("[data-board-demo-link]").count(), 0, "시연 화면 링크가 남음");
    return `'${text}' · 직접 넣기 안내 한 줄 · 입력 칸 0`;
  });

  await check("대시보드: 손님이 보는 숫자 = 공개 숫자", async () => {
    await page.goto(`${BASE}/admin`, { waitUntil: "load" });
    const el = page.locator('[data-dash="public-total"]');
    const n = Number(await el.getAttribute("data-public-total"));
    const now = await publicState();
    assert.ok([pub.total, now.total].includes(n), `대시보드 ${n} · 공개 숫자 ${now.total}`);
    return (await el.innerText()).replace(/\s+/g, " ").trim();
  });

  await check("화면 오류 0", async () => {
    assert.deepEqual(errors, []);
    return "0";
  });
  await ctx.close();
} finally {
  await browser.close();
}
console.log(`\n관리자 시험 번호 · 견적 현황(실제 주소 읽기만 · ${BASE})\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
process.exit(failed ? 1 : 0);
