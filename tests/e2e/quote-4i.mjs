/**
 * Phase 4i — 견적 질문 바꾸기(에어컨 종류 · 대수, 새집증후군 컬비) + 견적 목록 요약 줄(함께 · 사진 · 요청사항 · 자세히).
 * 격리 e2e 서버에서만. 시험 행: 성함 '시험4i…' + 휴대폰 010-0000-0001. 끝나면 지운다. 메일 · 시트 · 알림은 이 서버에서 꺼져 있다.
 *
 * 1. 에어컨청소(PC 1440): 종류 · 대수 질문 → 하나도 안 고르면 [다음] 막힘 · 기타는 이름이 있어야 · 선택한 내용 글자 · 제출 → DB aircon_units
 * 2. 새집증후군(휴대폰 390): 컬비청소도 함께(예) → 평수 → 제출 → DB extra_services ['컬비청소']
 * 3. 휴대폰 390 에서 종류 · 대수 화면이 넘치지 않고 누르는 곳이 40px 이상
 * 4. 관리자 목록(390 · 1440): 함께 칩 · 사진 N장 · 요청사항 30자 · 자세히 › (없으면 안 보임), 넘침 0, 누르는 곳 40px 이상
 * 5. 관리자 상세: 에어컨 종류 · 대수 줄, 컬비 예 줄, 함께 알아보는 견적 줄. 예전 견적(종류 칸 없음)도 깨지지 않음
 * 실행: BASE_URL=http://localhost:3200 SITE_CONTENT_NS=e2e node --env-file=.env.local tests/e2e/quote-4i.mjs
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { adminClient, assertWriteTarget, E2E_PHONE, newTestQuoteCount, testQuoteIds } from "./lib/isolation.mjs";

const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
await assertWriteTarget(BASE);
const PW = process.env.ADMIN_PASSWORD;
const sb = adminClient();
const KEEP = await testQuoteIds(sb);
const stamp = Date.now().toString().slice(-5);
const P = "시험4i";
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
const browser = await chromium.launch();
const errors = [];
async function open(width) {
  const ctx = await browser.newContext({
    viewport: { width, height: width < 600 ? 844 : 900 },
    ...(width < 600 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
    reducedMotion: "reduce",
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${width} ${String(e).slice(0, 160)}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${width} console ${m.text().slice(0, 160)}`));
  return { ctx, page };
}
const q = (page) => page.locator("#quote");
const ask = (page, text) => q(page).locator("h3").filter({ hasText: text }).waitFor({ timeout: 15000 });
const pick = (page, name) => q(page).getByRole("radio", { name, exact: false }).first().click();
const nextBtn = (page) => q(page).getByRole("button", { name: "다음" });
async function tail(page, name) {
  await q(page).getByRole("button", { name: "서울", exact: true }).click();
  await q(page).getByRole("button", { name: "중구", exact: true }).click();
  await page.getByPlaceholder("아파트 이름, 동 · 호수").fill("시험아파트 101동 101호");
  await nextBtn(page).click();
  await ask(page, "원하시는 날짜");
  await page.getByPlaceholder("예: 12월 8일").fill("날짜 미정");
  await nextBtn(page).click();
  await ask(page, "성함과 휴대폰 번호");
  await page.getByPlaceholder("성함").fill(name);
  await page.getByPlaceholder("010-0000-0000").fill(E2E_PHONE);
  await page.getByRole("checkbox", { name: /개인정보 수집/ }).check();
  await nextBtn(page).click();
  await ask(page, "특이사항");
  await page.getByPlaceholder(/./).last().fill("").catch(() => {});
  await q(page).getByRole("button", { name: "견적 요청하기" }).click();
  await ask(page, "접수되었습니다");
}
async function saved(name) {
  for (let i = 0; i < 20; i++) {
    const { data } = await sb.from("quote_requests").select("id, service, area, extra_services, aircon_units").eq("phone", E2E_PHONE).eq("customer_name", name);
    if (data?.length) return data[0];
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`저장된 행 없음: ${name}`);
}
async function login(page) {
  await page.goto(`${BASE}/admin/login`);
  await page.locator("#password").fill(PW);
  await page.getByRole("button").first().click();
  await page.waitForURL((u) => !u.pathname.startsWith("/admin/login"), { timeout: 15000 });
}
const names = { air: `${P}에어컨${stamp}`, kirby: `${P}컬비${stamp}`, rich: `${P}함께${stamp}`, plain: `${P}단순${stamp}`, old: `${P}예전${stamp}` };
const ids = {};
const LONG = "현관 비밀번호는 없고 오전 아홉시 이후에 방문해 주세요 그리고 주차는 지하 이층에 가능합니다";

try {
  await check("1. 에어컨청소(PC 1440): 종류 · 대수 질문과 제출", async () => {
    const { ctx, page } = await open(1440);
    await page.goto(`${BASE}/?r=i1#quote`, { waitUntil: "load" });
    await ask(page, "어떤 서비스가 필요하세요?");
    await pick(page, "에어컨청소");
    await ask(page, "에어컨 종류와 대수");
    assert.equal(await nextBtn(page).isDisabled(), true, "아무것도 안 고르면 [다음] 막힘");
    const box = (n) => q(page).getByRole("checkbox", { name: n, exact: true });
    await box("시스템에어컨 4웨이").click();
    assert.equal(await nextBtn(page).isDisabled(), false);
    const cnt = (n) => q(page).locator(`[data-aircon-type='${n}'] [data-aircon-count]`);
    await q(page).getByRole("button", { name: "시스템에어컨 4웨이 대수 늘리기" }).click();
    await q(page).getByRole("button", { name: "시스템에어컨 4웨이 대수 늘리기" }).click();
    assert.equal(await cnt("시스템에어컨 4웨이").inputValue(), "3");
    await box("벽걸이에어컨").click();
    await cnt("벽걸이에어컨").fill("2");
    await box("기타에어컨").click();
    assert.equal(await nextBtn(page).isDisabled(), true, "기타는 이름이 있어야");
    await q(page).locator("[data-aircon-other]").fill("창문형");
    assert.equal(await nextBtn(page).isDisabled(), false);
    const aside = page.getByRole("complementary", { name: "선택한 내용" });
    const text = (await aside.innerText()).replace(/\s+/g, " ");
    assert.ok(text.includes("시스템에어컨 4웨이 3 · 벽걸이에어컨 2 · 기타에어컨(창문형) 1"), text);
    await nextBtn(page).click();
    await ask(page, "작업할 주소");
    await tail(page, names.air);
    const row = await saved(names.air);
    ids.air = row.id;
    assert.deepEqual(row.aircon_units, [
      { type: "시스템에어컨 4웨이", count: 3 },
      { type: "벽걸이에어컨", count: 2 },
      { type: "기타에어컨", count: 1, other: "창문형" },
    ]);
    assert.equal(row.area, null);
    await ctx.close();
    return "선택한 내용 '시스템에어컨 4웨이 3 · 벽걸이에어컨 2 · 기타에어컨(창문형) 1' · DB 3종류";
  });

  await check("2. 새집증후군(휴대폰 390): 컬비청소도 함께(예) → 평수 → 제출", async () => {
    const { ctx, page } = await open(390);
    await page.goto(`${BASE}/?r=i2#quote`, { waitUntil: "load" });
    await ask(page, "어떤 서비스가 필요하세요?");
    await pick(page, "새집증후군");
    await ask(page, "컬비청소도 함께 알아보시나요");
    await pick(page, "예");
    await ask(page, "공급 평수");
    await page.getByPlaceholder("예: 34평").fill("30평");
    await nextBtn(page).click();
    await ask(page, "작업할 주소");
    await tail(page, names.kirby);
    const row = await saved(names.kirby);
    ids.kirby = row.id;
    assert.deepEqual(row.extra_services, ["컬비청소"]);
    assert.equal(row.aircon_units, null);
    await ctx.close();
    return "DB extra_services ['컬비청소']";
  });

  await check("3. 휴대폰 390: 종류 · 대수 화면이 넘치지 않고 누르는 곳 40px 이상", async () => {
    const { ctx, page } = await open(390);
    await page.goto(`${BASE}/?r=i3#quote`, { waitUntil: "load" });
    await ask(page, "어떤 서비스가 필요하세요?");
    await pick(page, "에어컨청소");
    await ask(page, "에어컨 종류와 대수");
    for (const n of ["시스템에어컨 1웨이", "기타에어컨"]) await q(page).getByRole("checkbox", { name: n, exact: true }).click();
    const m = await page.evaluate(() => {
      const small = [...document.querySelectorAll("#quote [data-aircon-type] button, #quote [data-aircon-type] input")]
        .map((e) => e.getBoundingClientRect())
        .filter((r) => r.width > 0 && (r.height < 40 || (r.width < 40 && r.height < 40)))
        .length;
      return { over: document.documentElement.scrollWidth - window.innerWidth, small };
    });
    assert.ok(m.over <= 0, `가로 넘침 ${m.over}px`);
    assert.equal(m.small, 0, `40px 보다 작은 누르는 곳 ${m.small}개`);
    const mode = await q(page).locator("[data-aircon-count]").first().getAttribute("inputmode");
    assert.equal(mode, "numeric");
    await ctx.close();
    return "넘침 0 · 작은 곳 0 · 숫자 자판(inputmode=numeric)";
  });

  // 목록 · 상세 시험용 줄(서버 키로 직접 넣는다. 격리 서버의 접수와 같은 모양)
  const base = { sido: "서울", sigungu: "중구", address_detail: "시험 주소", preferred_date: "날짜 미정", phone: E2E_PHONE, consent_at: new Date().toISOString(), visible_on_board: false, status: "pending" };
  const ins = await sb.from("quote_requests").insert([
    { ...base, customer_name: names.rich, service: "clean", clean_type: "이사청소", building_type: "아파트", rooms: 3, bathrooms: 2, balconies: 1, structure: "해당 사항 없음", area: "34평", extra_services: ["컬비청소", "에어컨청소", "줄눈"], image_paths: ["e2e/none-1.jpg", "e2e/none-2.jpg"], message: LONG },
    { ...base, customer_name: names.plain, service: "grout", extra_services: [], image_paths: [], message: null },
    { ...base, customer_name: names.old, service: "aircon", extra_services: [], image_paths: [], message: null, aircon_units: null },
  ]).select("id, customer_name");
  assert.ok(!ins.error, ins.error?.message);
  for (const r of ins.data) ids[Object.keys(names).find((k) => names[k] === r.customer_name)] = r.id;

  for (const width of [390, 1440]) {
    await check(`4. 관리자 목록(${width}): 칩 · 사진 · 요청사항 30자 · 자세히`, async () => {
      const { ctx, page } = await open(width);
      await login(page);
      await page.goto(`${BASE}/admin/requests`, { waitUntil: "load" });
      const row = (id) => page.locator(`${width < 600 ? "li" : "tr"}[data-request-row='${id}']`);
      const rich = row(ids.rich);
      await rich.waitFor();
      assert.equal((await rich.locator("[data-chip=together]").innerText()).trim(), "함께: 컬비청소 · 에어컨청소 · 줄눈");
      assert.equal((await rich.locator("[data-chip=photos]").innerText()).trim(), "사진 2장");
      const prev = (await rich.locator("[data-preview]").innerText()).trim();
      assert.equal(prev, Array.from(LONG).slice(0, 30).join("") + "…");
      const plain = row(ids.plain);
      assert.equal(await plain.locator("[data-request-summary]").count(), 0, "없으면 안 보임");
      const air = row(ids.air);
      assert.ok((await air.innerText()).includes("시스템에어컨 4웨이 3 · 벽걸이에어컨 2 · 기타에어컨(창문형) 1"));
      const sizes = await page.evaluate(() => [...document.querySelectorAll("[data-detail-link]")].filter((e) => e.getBoundingClientRect().width > 0).map((e) => Math.round(e.getBoundingClientRect().height)));
      assert.ok(sizes.length >= 3 && sizes.every((h) => h >= 40), `자세히 높이 ${sizes}`);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(over <= 0, `가로 넘침 ${over}px`);
      await rich.locator("[data-detail-link]").click();
      await page.waitForURL(new RegExp(`/admin/requests/${ids.rich}`));
      await ctx.close();
      return `칩 · 사진 2장 · 30자 · 자세히 ${sizes.length}개(최소 ${Math.min(...sizes)}px) · 넘침 0`;
    });
  }

  await check("5. 관리자 상세: 새 줄과 예전 견적", async () => {
    const { ctx, page } = await open(1440);
    await login(page);
    const keysOf = async (id) => {
      await page.goto(`${BASE}/admin/requests/${id}`, { waitUntil: "load" });
      const dts = page.locator("div:has(> h2:text-is('답한 내용')) > dl");
      await dts.first().waitFor({ timeout: 10000 });
      return (await dts.first().innerText()).replace(/\n+/g, " | ");
    };
    const air = await keysOf(ids.air);
    assert.ok(air.includes("2. 에어컨 종류 · 대수") && air.includes("시스템에어컨 4웨이 3 · 벽걸이에어컨 2 · 기타에어컨(창문형) 1"), air);
    const kirby = await keysOf(ids.kirby);
    assert.ok(/2\. 컬비청소도 함께 \| 예/.test(kirby), kirby);
    const rich = await keysOf(ids.rich);
    assert.ok(/8\. 함께 알아보는 견적 \| 컬비청소, 에어컨청소, 줄눈/.test(rich), rich);
    const old = await keysOf(ids.old);
    assert.ok(!old.includes("에어컨 종류"), "예전 견적에는 종류 줄이 없다");
    assert.ok(old.includes("1. 서비스"), old);
    await ctx.close();
    return "에어컨 줄 · 컬비 예 · 함께 줄 · 예전 견적 정상";
  });

  await check("콘솔 오류 0", async () => {
    assert.deepEqual(errors, []);
    return "0";
  });
} finally {
  const data = ((await sb.from("quote_requests").select("id").eq("phone", E2E_PHONE).like("customer_name", `${P}%`)).data ?? []).filter((r) => !KEEP.has(r.id));
  if (data.length) await sb.from("quote_requests").delete().in("id", data.map((r) => r.id));
  const count = await newTestQuoteCount(sb, KEEP);
  rows.push(`| 시험 행 정리 | ${count === 0 ? "통과" : "실패"} | 지운 행 ${data.length} · 남은 시험 행 ${count} |`);
  if (count !== 0) failed = true;
  await browser.close();
}
console.log(`\n견적 질문 · 목록 요약(${BASE})\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
process.exit(failed ? 1 : 0);
