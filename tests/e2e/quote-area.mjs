/**
 * Phase 4d — 에어컨청소 · 줄눈 · 탄성코트는 평수를 묻지 않는다(대표님 2026-12-05).
 * 값을 쓰는 시험이다 — 격리된 로컬 e2e 서버에서만 돈다(npm run test:e2e). 시험 접수는 공개 목록에 보이지 않게 저장된다.
 *
 * 1. 에어컨청소(PC): 서비스 → 주소(평수 화면 없음) → 날짜 → 연락처 → 요청사항 → 제출. 진행 표시 5단계,
 *    '선택한 내용'에 평수 줄 없음, 보낸 값에 평수 없음 → DB 평수 null
 * 2. 청소 길에서 평수를 적은 뒤 [이전]으로 돌아가 에어컨청소로 바꾸면(휴대폰) 평수 답이 지워지고, 제출해도 null
 * 3. 줄눈 · 탄성코트: 같은 길(요청사항 화면까지. 제출하지 않음)
 * 4. 청소(집 · 상가) · 새집증후군: 평수 화면이 그대로 나오고 단계 수도 그대로
 * 5. 카테고리 화면의 견적 단추로 미리 골라진 채 열 때: 에어컨청소 · 줄눈 · 탄성코트 → [다음] → 주소, 새집증후군 → 평수, 컬비청소 → 청소 + 컬비청소
 * 6. 관리자: 목록 '서비스' 칸 · 대시보드 '먼저 연락할 견적' · 상세 '답한 내용'(평수 줄만 없음) · 답장 문구({평수} 자리 정리. 'e2e:reply_templates' 에만 쓴다)
 * 7. (Phase 2h) PC 옆 안내: 에어컨청소 → '이어서 날짜, 연락처를 차례로 여쭤봅니다.', 청소 → '… 연락처를 …'. 괄호 조사 없음(제출하지 않음)
 *
 * 실행: BASE_URL=http://localhost:3200 SITE_CONTENT_NS=e2e node --env-file=.env.local tests/e2e/quote-area.mjs
 * 시험 행 표시: 성함 '시험평수…' + 휴대폰 010-0000-0001(격리 서버에서 실제 접수처럼 다루는 번호 — 관리자 목록 · 대시보드에 보인다. Phase 4h). 끝나면 지운다.
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { adminClient, assertWriteTarget, E2E_PHONE, newTestQuoteCount, nsKey, testQuoteIds } from "./lib/isolation.mjs";

const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
await assertWriteTarget(BASE);
const PW = process.env.ADMIN_PASSWORD;
const sb = adminClient();
// 시험 전부터 있던 시험 번호 줄(사람이 넣은 시험 접수)은 세지도 지우지도 않는다(Phase 4h)
const KEEP = await testQuoteIds(sb);
const stamp = Date.now().toString().slice(-5);
const NAME_PREFIX = "시험평수";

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
  // 견적 제출(Server Action)이 보낸 본문
  const actions = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && r.headers()["next-action"]) actions.push(r.postData() ?? "");
  });
  return { ctx, page, actions };
}

const q = (page) => page.locator("#quote");
const ask = (page, text) => q(page).locator("h3").filter({ hasText: text }).waitFor({ timeout: 10000 });
const pick = (page, name) => q(page).getByRole("radio", { name, exact: false }).first().click();
const next = (page) => q(page).getByRole("button", { name: "다음" }).click();
const prev = (page) => q(page).getByRole("button", { name: "이전" }).click();
const title = async (page) => (await q(page).locator("h3").first().innerText()).trim();

/** 진행 표시: 'N단계 · 이름' + progressbar 의 단계 수 */
async function progress(page) {
  const bar = q(page).getByRole("progressbar", { name: "진행" });
  return {
    now: Number(await bar.getAttribute("aria-valuenow")),
    max: Number(await bar.getAttribute("aria-valuemax")),
    text: (await q(page).locator(".text-\\[13px\\]").first().innerText()).replace(/\s+/g, " ").trim(),
  };
}

async function draftArea(page) {
  return page.evaluate(() => JSON.parse(sessionStorage.getItem("wb-quote-draft") || "null")?.answers?.area);
}

/** 에어컨청소(Phase 4i): 종류 · 대수 질문에서 벽걸이에어컨 1대를 고르고 다음으로 */
async function airconStep(page) {
  await ask(page, "에어컨 종류와 대수");
  await q(page).getByRole("checkbox", { name: "벽걸이에어컨", exact: true }).click();
  await next(page);
}

/** 주소 → 날짜 → 연락처 → 요청사항. 지나간 질문 제목을 돌려준다 */
async function tail(page, name, { submit }) {
  const seen = [await title(page)];
  await q(page).getByRole("button", { name: "서울", exact: true }).click();
  await q(page).getByRole("button", { name: "중구", exact: true }).click();
  await page.getByPlaceholder("아파트 이름, 동 · 호수").fill("시험아파트 101동 101호");
  await next(page);
  await ask(page, "원하시는 날짜");
  seen.push(await title(page));
  await page.getByPlaceholder("예: 12월 8일").fill("날짜 미정");
  await next(page);
  await ask(page, "성함과 휴대폰 번호");
  seen.push(await title(page));
  await page.getByPlaceholder("성함").fill(name);
  await page.getByPlaceholder("010-0000-0000").fill(E2E_PHONE);
  await page.getByRole("checkbox", { name: /개인정보 수집/ }).check();
  await next(page);
  await ask(page, "특이사항");
  seen.push(await title(page));
  if (submit) {
    await q(page).getByRole("button", { name: "견적 요청하기" }).click();
    await ask(page, "접수되었습니다");
  }
  return seen;
}

async function savedRow(name) {
  for (let i = 0; i < 20; i++) {
    const { data } = await sb.from("quote_requests").select("id, service, clean_type, area, extra_services, visible_on_board").eq("phone", E2E_PHONE).eq("customer_name", name);
    if (data?.length) return data[0];
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`저장된 행 없음: ${name}`);
}

/** 보낸 본문(payload JSON)에 평수가 없는지 */
function payloadOf(actions) {
  const body = actions.find((b) => b.includes('"service"'));
  assert.ok(body, "제출 본문을 찾지 못했습니다");
  const m = body.match(/\{"[^\n]*"service"[^\n]*\}/);
  assert.ok(m, "payload JSON 없음");
  return JSON.parse(m[0]);
}

const names = { aircon: `${NAME_PREFIX}에어컨${stamp}`, switched: `${NAME_PREFIX}전환${stamp}` };
const ids = {};

try {
  await check("1. 에어컨청소(PC 1440): 서비스 → 주소 → 날짜 → 연락처 → 요청사항 → 제출, DB 평수 null", async () => {
    const { ctx, page, actions } = await open(1440);
    await page.goto(`${BASE}/?r=a1#quote`, { waitUntil: "load" });
    await ask(page, "어떤 서비스가 필요하세요?");
    assert.equal((await progress(page)).max, 6, "고르기 전 첫 화면은 그대로 6단계");
    await pick(page, "에어컨청소");
    await airconStep(page);
    await ask(page, "작업할 주소");
    const p = await progress(page);
    assert.deepEqual([p.now, p.max], [3, 6]);
    assert.ok(p.text.startsWith("3단계") && p.text.endsWith("주소"), p.text);
    const aside = page.getByRole("complementary", { name: "선택한 내용" });
    assert.ok(!(await aside.innerText()).includes("평수"), "선택한 내용에 평수가 없어야 한다");
    const seen = await tail(page, names.aircon, { submit: true });
    assert.deepEqual(seen.map((t) => t.split(" ")[0]), ["작업할", "원하시는", "견적과", "참고할"]);
    const payload = payloadOf(actions);
    assert.equal(payload.service, "aircon");
    assert.deepEqual(payload.airconUnits, [{ type: "벽걸이에어컨", count: 1 }]);
    assert.equal("area" in payload, false, "보낸 값에 평수가 없어야 한다");
    const row = await savedRow(names.aircon);
    ids.aircon = row.id;
    assert.equal(row.service, "aircon");
    assert.equal(row.area, null);
    assert.equal(row.visible_on_board, false);
    await ctx.close();
    return `질문 ${seen.length + 1}개(평수 없음) · 진행 '${p.text}' / ${p.max}단계 · 보낸 값에 area 없음 · DB area=null`;
  });

  await check("2. 청소 길에서 평수(34평)를 적고 [이전]으로 돌아가 에어컨청소로 바꾸면(휴대폰 390) 평수가 지워진다", async () => {
    const { ctx, page, actions } = await open(390);
    await page.goto(`${BASE}/?r=a2#quote`, { waitUntil: "load" });
    await ask(page, "어떤 서비스가 필요하세요?");
    await pick(page, "청소");
    await ask(page, "청소의 형태");
    await pick(page, "이사청소");
    await ask(page, "건물의 형태");
    await pick(page, "아파트");
    await ask(page, "방 · 화장실 · 베란다");
    await page.getByRole("radiogroup", { name: "방" }).getByRole("radio", { name: "3" }).click();
    await page.getByRole("radiogroup", { name: "화장실" }).getByRole("radio", { name: "2" }).click();
    await page.getByRole("radiogroup", { name: "베란다" }).getByRole("radio", { name: "2" }).click();
    await next(page);
    await ask(page, "구조의 형태");
    await pick(page, "해당 사항 없음");
    await ask(page, "함께 알아보시는 견적");
    await next(page);
    await ask(page, "공급 평수");
    assert.equal((await progress(page)).max, 11, "청소(집) 단계 수 그대로");
    await page.getByPlaceholder("예: 34평").fill("34평");
    await page.waitForFunction(() => JSON.parse(sessionStorage.getItem("wb-quote-draft") || "null")?.answers?.area === "34평");
    for (let i = 0; i < 6; i++) await prev(page);
    await ask(page, "어떤 서비스가 필요하세요?");
    await pick(page, "에어컨청소");
    await airconStep(page);
    await ask(page, "작업할 주소");
    await page.waitForFunction(() => JSON.parse(sessionStorage.getItem("wb-quote-draft") || "null")?.answers?.service === "aircon");
    assert.equal(await draftArea(page), undefined, "바꾼 뒤 평수 답이 남아 있다");
    await tail(page, names.switched, { submit: true });
    const payload = payloadOf(actions);
    assert.equal("area" in payload, false);
    const row = await savedRow(names.switched);
    ids.switched = row.id;
    assert.equal(row.area, null);
    assert.equal(row.clean_type, null);
    await ctx.close();
    return "바꾼 뒤 초안의 평수 없음 · 보낸 값에 area 없음 · DB area=null · 청소 형태도 null";
  });

  await check("3. 줄눈 · 탄성코트(390): 서비스 → 주소 → 날짜 → 연락처 → 요청사항(제출하지 않음)", async () => {
    const out = [];
    for (const svc of ["줄눈", "탄성코트"]) {
      const { ctx, page } = await open(390);
      await page.goto(`${BASE}/?r=a3#quote`, { waitUntil: "load" });
      await ask(page, "어떤 서비스가 필요하세요?");
      await pick(page, svc);
      await ask(page, "작업할 주소");
      const p = await progress(page);
      assert.deepEqual([p.now, p.max], [2, 5], svc);
      const seen = await tail(page, `${NAME_PREFIX}길${stamp}`, { submit: false });
      assert.equal(seen.length, 4);
      out.push(`${svc} ${p.max}단계`);
      await ctx.close();
    }
    return out.join(" · ");
  });

  await check("4. 청소(집 · 상가) · 새집증후군은 평수 화면이 그대로", async () => {
    const out = [];
    {
      const { ctx, page } = await open(390);
      await page.goto(`${BASE}/?r=a4#quote`, { waitUntil: "load" });
      await pick(page, "새집증후군");
      await ask(page, "컬비청소도 함께 알아보시나요");
      await pick(page, "아니오");
      await ask(page, "공급 평수");
      const p = await progress(page);
      assert.deepEqual([p.now, p.max], [3, 7]);
      out.push(`새집증후군 '${p.text}' / ${p.max}단계`);
      await ctx.close();
    }
    {
      const { ctx, page } = await open(390);
      await page.goto(`${BASE}/?r=a5#quote`, { waitUntil: "load" });
      await pick(page, "청소");
      await pick(page, "상가청소");
      await ask(page, "업종을 선택해 주세요");
      await pick(page, "사무실 / 오피스");
      await ask(page, "함께 알아보시는 견적");
      await next(page);
      await ask(page, "공급 평수");
      const p = await progress(page);
      assert.deepEqual([p.now, p.max], [5, 9]);
      out.push(`상가청소 '${p.text}' / ${p.max}단계`);
      await ctx.close();
    }
    out.push("청소(집) 7단계 평수 · 11단계(2번에서 확인)");
    return out.join(" · ");
  });

  await check("5. 카테고리 화면의 견적 단추로 미리 골라진 채 열기", async () => {
    const out = [];
    const { ctx, page } = await open(1280);
    for (const [slug, label, nextTitle] of [
      ["aircon", "에어컨청소", "에어컨 종류와 대수"],
      ["grout", "줄눈", "작업할 주소"],
      ["coating", "탄성코트", "작업할 주소"],
      ["newhome", "새집증후군", "컬비청소도 함께"],
      ["kirby", "청소", "청소의 형태"],
    ]) {
      await page.goto(`${BASE}/${slug}`, { waitUntil: "load" });
      await page.evaluate(() => sessionStorage.clear());
      await page.locator("section[aria-label='견적 문의']").getByRole("link", { name: /30초 무료 견적 문의/ }).click();
      await page.waitForURL(/\/#quote$/);
      const checked = q(page).locator("[role=radiogroup][aria-label='서비스'] [role=radio][aria-checked=true]");
      await checked.first().waitFor({ timeout: 10000 });
      assert.equal((await checked.first().innerText()).split("\n")[0].trim(), label, slug);
      const max = (await progress(page)).max;
      await next(page);
      await ask(page, nextTitle);
      if (slug === "kirby") {
        const extras = await page.evaluate(() => JSON.parse(sessionStorage.getItem("wb-quote-draft") || "null")?.answers?.extras ?? []);
        assert.deepEqual(extras, ["컬비청소"]);
      }
      out.push(`/${slug} → ${label}(${max}단계) → ${nextTitle.split(" ").at(-1)}`);
    }
    await ctx.close();
    return out.join(" · ");
  });

  await check("6. 관리자: 목록 · 대시보드 · 상세 '답한 내용' · 답장 문구", async () => {
    assert.ok(ids.aircon && ids.switched, "1 · 2번 시험 행이 필요합니다");
    // 답장 문구: 격리 키에만 {평수} 가 든 문구를 둔다
    const body = "안녕하세요, {성함}님. {평수} {서비스} 견적 문의를 확인했습니다({평수}). {지역} · {평수} · {날짜}";
    const { error } = await sb.from("site_content").upsert({ key: nsKey("reply_templates"), value: { templates: [{ id: "area-test", name: "평수 시험", body }] } }, { onConflict: "key" });
    assert.ok(!error, error?.message);
    const { ctx, page } = await open(1440);
    await page.goto(`${BASE}/admin/login`);
    await page.locator("#password").fill(PW);
    await page.getByRole("button").first().click();
    await page.waitForURL((u) => !u.pathname.startsWith("/admin/login"), { timeout: 15000 });

    await page.goto(`${BASE}/admin/requests`, { waitUntil: "load" });
    const cell = (await page.locator(`tr[data-request-row='${ids.aircon}'] td:nth-child(5)`).innerText()).trim();
    const card = (await page.locator(`li[data-request-row='${ids.aircon}'] p.text-sm`).first().textContent()).trim();
    assert.equal(cell, "에어컨청소 · 벽걸이에어컨 1");
    assert.equal(card, "에어컨청소 · 벽걸이에어컨 1");

    await page.goto(`${BASE}/admin`, { waitUntil: "load" });
    const dash = page.locator(`[data-first-contact] [data-request-row='${ids.aircon}']`);
    let dashNote = "먼저 연락할 5줄 밖";
    if (await dash.count()) {
      const t = (await dash.innerText()).replace(/\s+/g, " ");
      assert.ok(t.includes("서울 중구 · 에어컨청소") && !/에어컨청소 ·/.test(t), t);
      dashNote = "'서울 중구 · 에어컨청소'";
    }

    await page.goto(`${BASE}/admin/requests/${ids.aircon}`, { waitUntil: "load" });
    const dts = page.locator("div:has(> h2:text-is('답한 내용')) > dl dt");
    await dts.first().waitFor({ timeout: 10000 }).catch(() => {});
    const keys = (await dts.allInnerTexts()).map((s) => s.trim());
    const head = keys.length ? "" : ` · 화면 ${(await page.locator("main").innerText()).replace(/\s+/g, " ").slice(0, 160)}`;
    assert.deepEqual(keys, ["1. 서비스", "2. 에어컨 종류 · 대수", "10. 주소", "11. 원하는 날짜", "12. 성함", "12. 휴대폰", "13. 요청사항"], `답한 내용 ${JSON.stringify(keys)}${head}`);
    const preview = (await page.locator("[data-sms-preview]").textContent()).trim();
    const want = `안녕하세요, ${names.aircon}님. 에어컨청소 견적 문의를 확인했습니다. 서울 중구 · 날짜 미정`;
    assert.equal(preview, want);
    await ctx.close();
    return `목록 '${cell}' · 대시보드 ${dashNote} · 답한 내용 ${keys.length}줄(9번만 없음) · 문구 '${preview.slice(0, 40)}…'`;
  });

  await check("7. PC 옆 안내(Phase 2h): 에어컨청소 · 청소 — 괄호 조사 없이 받침에 맞는 '를'(제출하지 않음)", async () => {
    const out = [];
    const noteOf = (page) => page.getByRole("complementary", { name: "선택한 내용" }).locator("p", { hasText: "이어서" });
    const read = async (page) => (await noteOf(page).innerText()).replace(/\s+/g, " ").trim();
    {
      const { ctx, page } = await open(1440);
      await page.goto(`${BASE}/?r=a7#quote`, { waitUntil: "load" });
      await ask(page, "어떤 서비스가 필요하세요?");
      assert.equal(await noteOf(page).count(), 0, "고르기 전에는 옆 안내가 없다");
      await pick(page, "에어컨청소");
      await ask(page, "에어컨 종류와 대수");
      assert.equal(await read(page), "이어서 주소, 날짜, 연락처를 차례로 여쭤봅니다.");
      out.push(`에어컨청소 '${await read(page)}'`);
      await ctx.close();
    }
    {
      const { ctx, page } = await open(1440);
      await page.goto(`${BASE}/?r=a8#quote`, { waitUntil: "load" });
      await ask(page, "어떤 서비스가 필요하세요?");
      await pick(page, "청소");
      await ask(page, "청소의 형태");
      assert.equal(await read(page), "이어서 평수, 주소, 날짜, 연락처를 차례로 여쭤봅니다.");
      out.push(`청소 '${await read(page)}'`);
      await pick(page, "이사청소");
      await ask(page, "건물의 형태");
      assert.equal(await read(page), "이어서 방 · 화장실 · 베란다, 구조, 함께 알아보는 견적, 평수, 주소, 날짜, 연락처를 차례로 여쭤봅니다.");
      out.push(`이사청소 다음 '${(await read(page)).slice(0, 24)}…연락처를 …'`);
      assert.ok(!/을\(를\)|를\(을\)|이\(가\)/.test(await page.locator("#quote").innerText()), "견적 구역에 괄호 조사");
      await ctx.close();
    }
    return out.join(" · ");
  });

  await check("콘솔 오류 0", async () => {
    assert.deepEqual(errors, []);
    return "0";
  });
} finally {
  await sb.from("site_content").delete().eq("key", nsKey("reply_templates"));
  const data = ((await sb.from("quote_requests").select("id").eq("phone", E2E_PHONE).like("customer_name", `${NAME_PREFIX}%`)).data ?? []).filter((r) => !KEEP.has(r.id));
  if (data.length) await sb.from("quote_requests").delete().in("id", data.map((r) => r.id));
  const count = await newTestQuoteCount(sb, KEEP);
  rows.push(`| 시험 행 정리 | ${count === 0 ? "통과" : "실패"} | 지운 행 ${data?.length ?? 0} · 남은 시험 행 ${count} · 'e2e:reply_templates' 지움 |`);
  if (count !== 0) failed = true;
  await browser.close();
}
console.log(`\n평수 없는 견적(${BASE})\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
process.exit(failed ? 1 : 0);
