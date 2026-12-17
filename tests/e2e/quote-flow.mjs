/**
 * 30초 무료 견적 — 세 가지 길(집 청소 · 상가청소 · 줄눈(평수 없음))을 화면으로 끝까지 제출하고
 * 관리자 목록·상세·상태 변경을 확인하고, 시험 접수가 공개 목록에 보이지 않는지(가린 이름 · 시/구는 DB 에서) 본 뒤
 * 시험 행과 사진을 지운다.
 *
 * 값을 쓰는 시험이다 — 격리된 로컬 e2e 서버(SITE_CONTENT_NS=e2e · SYNC_DISABLED=1)에서만 돈다(npm run test:e2e).
 * 그 서버는 시험 접수를 공개 목록에 보이지 않게(visible_on_board=false) 저장하고, 시트·메일을 보내지 않는다.
 * 실행: BASE_URL=http://localhost:3200 SITE_CONTENT_NS=e2e node --env-file=.env.local tests/e2e/quote-flow.mjs [캡처폴더]
 * 시험 행 표시: 성함 '시험…' + 휴대폰 010-0000-0000
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { assertWriteTarget, E2E_PHONE, newTestQuoteCount, testQuoteIds } from "./lib/isolation.mjs";

const BASE = process.env.BASE_URL || "http://localhost:3000";
await assertWriteTarget(BASE);
const SHOTS = process.argv[2];
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
// 관리자 목록 · 격리 목록에 보이는 시험 번호(Phase 4h — 010-0000-0000 은 시험 접수라 목록에서 빠진다)
const TEST_PHONE = E2E_PHONE;
// 시험 전부터 있던 시험 번호 줄(사람이 넣은 시험 접수)은 세지도 지우지도 않는다(Phase 4h)
const KEEP = await testQuoteIds(admin);
// 이번 시험이 넣는 줄의 이름 끝(정리할 때 이것으로 고른다)
const stamp = Date.now().toString().slice(-4);
const results = [];
let shotNo = 0;

async function shot(page, name) {
  if (!SHOTS) return;
  shotNo += 1;
  const box = await page.locator("#quote").boundingBox();
  await page.screenshot({ path: `${SHOTS}/quote-${String(shotNo).padStart(2, "0")}-${name}.png`, clip: box ?? undefined });
}

async function pick(page, name) {
  await page.locator("#quote").getByRole("radio", { name, exact: false }).first().click();
}
async function next(page) {
  await page.locator("#quote").getByRole("button", { name: "다음" }).click();
}
async function expectQuestion(page, text) {
  await page.locator("#quote h3").filter({ hasText: text }).waitFor({ timeout: 5000 });
}

let doneKakao = "";
async function commonTail(page, name, capture, photos = [], withArea = true) {
  // 에어컨청소 · 줄눈 · 탄성코트는 평수를 묻지 않는다(2026-12-05): 서비스 다음이 바로 주소
  if (withArea) {
    await expectQuestion(page, "공급 평수");
    if (capture) await shot(page, "09-area");
    await page.getByPlaceholder("예: 34평").fill("34평");
    await next(page);
  }
  await expectQuestion(page, "작업할 주소");
  await page.locator("#quote").getByRole("button", { name: "서울", exact: true }).click();
  await page.locator("#quote").getByRole("button", { name: "중구", exact: true }).click();
  await page.getByPlaceholder("아파트 이름, 동 · 호수").fill("시험아파트 101동 101호");
  if (capture) await shot(page, "10-address");
  await next(page);
  await expectQuestion(page, "원하시는 날짜");
  await page.getByPlaceholder("예: 12월 8일").fill("날짜 미정");
  if (capture) await shot(page, "11-date");
  await next(page);
  await expectQuestion(page, "성함과 휴대폰 번호");
  await page.getByPlaceholder("성함").fill(name);
  await page.getByPlaceholder("010-0000-0000").fill(TEST_PHONE);
  await page.getByRole("checkbox", { name: /개인정보 수집/ }).check();
  if (capture) await shot(page, "12-contact");
  await next(page);
  await expectQuestion(page, "특이사항");
  await page.getByPlaceholder("예: 반려동물이 있어요").fill("시험 접수입니다");
  if (photos.length) await page.locator('#quote input[type="file"]').setInputFiles(photos);
  if (capture) await shot(page, "13-message");
  await page.locator("#quote").getByRole("button", { name: "견적 요청하기" }).click();
  await page.locator("#quote h3").filter({ hasText: "접수되었습니다" }).waitFor({ timeout: 20000 });
  if (capture) await shot(page, "14-done");
  // 견적 완료 화면의 카카오 버튼(카카오 버튼 5곳 중 하나)
  const kakaoEnv = process.env.NEXT_PUBLIC_KAKAO_CHANNEL_URL;
  if (kakaoEnv) {
    const a = page.locator('#quote a[href*="pf.kakao.com"]').first();
    assert.equal(await a.getAttribute("href"), `${kakaoEnv.replace(/\/$/, "")}/chat`);
    assert.equal(await a.getAttribute("target"), "_blank");
    assert.doesNotMatch((await a.getAttribute("aria-label")) ?? "", /아직 연결 전/);
    doneKakao = (await a.getAttribute("href")) ?? "";
  }
}

async function run() {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const page = await ctx.newPage();

  // 1) 집 청소
  await page.goto(`${BASE}/#quote`, { waitUntil: "networkidle" });
  await expectQuestion(page, "어떤 서비스가 필요하세요?");
  await shot(page, "01-service");
  await pick(page, "청소");
  await expectQuestion(page, "청소의 형태");
  await shot(page, "02-clean-type");
  await pick(page, "이사청소");
  await expectQuestion(page, "건물의 형태");
  await shot(page, "03-building");
  // [이전]으로 돌아가도 고른 내용이 남아 있다
  await page.locator("#quote").getByRole("button", { name: "이전" }).click();
  await expectQuestion(page, "청소의 형태");
  assert.equal(await page.locator("#quote").getByRole("radio", { name: /이사청소/ }).getAttribute("aria-checked"), "true");
  results.push(["[이전]으로 돌아가도 고른 내용 유지", "통과"]);
  await next(page);
  await pick(page, "아파트");
  await expectQuestion(page, "방 · 화장실 · 베란다");
  await page.getByRole("radiogroup", { name: "방" }).getByRole("radio", { name: "3" }).click();
  await page.getByRole("radiogroup", { name: "화장실" }).getByRole("radio", { name: "2" }).click();
  await page.getByRole("radiogroup", { name: "베란다" }).getByRole("radio", { name: "2" }).click();
  await shot(page, "04-rooms");
  await next(page);
  await expectQuestion(page, "구조의 형태");
  await shot(page, "07-structure");
  await pick(page, "해당 사항 없음");
  await expectQuestion(page, "함께 알아보시는 견적");
  await page.locator("#quote").getByRole("checkbox", { name: "컬비청소" }).click();
  await shot(page, "08-extras");
  await next(page);
  await commonTail(page, `시험집${stamp}`, true);
  results.push(["집 청소 길 제출", "통과"]);

  // 2) 상가청소 — 3-1번 뒤 4–7번 없이 8번
  await page.evaluate(() => sessionStorage.clear());
  await page.goto(`${BASE}/?r=2#quote`, { waitUntil: "networkidle" });
  await pick(page, "청소");
  await pick(page, "상가청소");
  await expectQuestion(page, "업종을 선택해 주세요");
  await shot(page, "03-1-business");
  await pick(page, "사무실 / 오피스");
  await expectQuestion(page, "함께 알아보시는 견적");
  await next(page);
  await commonTail(page, `시험상가${stamp}`, false);
  results.push(["상가청소 길 제출(3-1 → 8)", "통과"]);

  // 3) 줄눈 — 2–9번 없이 10번(평수를 묻지 않는다, 2026-12-05)
  await page.evaluate(() => sessionStorage.clear());
  await page.goto(`${BASE}/?r=3#quote`, { waitUntil: "networkidle" });
  await pick(page, "줄눈");
  await expectQuestion(page, "작업할 주소");
  // 큰 사진 3장(각 4000×3000, 잡음) — 브라우저에서 줄여 합계 4MB 이하로 보내야 한다
  const photos = [];
  for (let i = 0; i < 3; i++) {
    const raw = Buffer.alloc(800 * 600 * 3);
    for (let k = 0; k < raw.length; k++) raw[k] = (k * 7919 + i * 131) % 251;
    const buffer = await sharp(raw, { raw: { width: 800, height: 600, channels: 3 } }).resize(4000, 3000, { kernel: "nearest" }).jpeg({ quality: 95 }).toBuffer();
    photos.push({ name: `site-${i + 1}.jpg`, mimeType: "image/jpeg", buffer });
  }
  await commonTail(page, `시험줄눈${stamp}`, false, photos, false);
  results.push(["줄눈 길 제출(1 → 10, 평수 없음)", "통과"]);

  // DB: 항목별로 저장됐는지
  const { data: rows } = await admin
    .from("quote_requests")
    .select("*")
    .eq("phone", TEST_PHONE)
    .like("customer_name", `시험%${stamp}`)
    .order("created_at");
  assert.equal(rows.length, 3, "시험 행 3건");
  const [house, shop, grout] = rows;
  assert.equal(house.clean_type, "이사청소");
  assert.equal(house.building_type, "아파트");
  assert.deepEqual([house.rooms, house.bathrooms, house.balconies, house.structure], [3, 2, 2, "해당 사항 없음"]);
  assert.deepEqual(house.extra_services, ["컬비청소"]);
  assert.equal(shop.clean_type, "상가청소");
  assert.equal(shop.business_type, "사무실 / 오피스");
  assert.equal(shop.rooms, null);
  assert.equal(grout.service, "grout");
  assert.equal(grout.clean_type, null);
  assert.equal(grout.area, null, "줄눈은 평수를 묻지 않아 비워 둔다");
  assert.equal(grout.image_paths.length, 3, "사진 3장 저장");
  results.push([`사진 3장 첨부(큰 원본 → 브라우저에서 줄여 제출, 비공개 저장)`, "통과"]);
  assert.equal(house.sido + " " + house.sigungu, "서울 중구");
  assert.equal(house.area, "34평");
  results.push(["DB 에 항목별 저장(3건)", "통과"]);

  // 관리자: 로그인 → 목록 → 상세 → 상태 변경
  const ap = await ctx.newPage();
  await ap.setViewportSize({ width: 1440, height: 900 });
  await ap.goto(`${BASE}/admin/login`);
  await ap.locator('input[type="password"]').fill(process.env.ADMIN_PASSWORD);
  await ap.getByRole("button", { name: /로그인/ }).click();
  await ap.waitForURL(/\/admin$/);
  await ap.locator("[data-sync-card]").getByText("알림 · 시트").waitFor();
  if (SHOTS) await ap.screenshot({ path: `${SHOTS}/admin-dashboard.png` });
  await ap.goto(`${BASE}/admin/requests`);
  await ap.getByRole("link", { name: house.customer_name }).first().waitFor();
  // 시트·메일이 꺼져 있어도 접수는 성공하고, 목록에는 '설정 전'으로 보인다
  assert.ok((await ap.locator('[data-sync-badge="시트:unconfigured"]').count()) >= 3, "시트 설정 전 표시");
  assert.ok((await ap.locator('[data-sync-badge="메일:unconfigured"]').count()) >= 3, "메일 설정 전 표시");
  const { data: syncRows } = await admin.from("quote_requests").select("sheet_synced_at, notified_at, sync_attempts").in("id", [house.id, shop.id, grout.id]);
  assert.ok(syncRows.every((r) => !r.sheet_synced_at && !r.notified_at && r.sync_attempts === 0), "시트·메일을 보내지 않음");
  results.push(["시트·메일 꺼짐: 접수 성공, 목록에 '설정 전'", "통과"]);
  await ap.goto(`${BASE}/admin/requests/${house.id}`);
  await ap.getByText("이사청소").first().waitFor();
  await ap.getByText("컬비청소").first().waitFor();
  if (SHOTS) await ap.screenshot({ path: `${SHOTS}/admin-request-detail.png`, fullPage: true });
  // 상세의 첫 선택 상자는 이제 답장 문구라, 상태 상자를 이름으로 고른다(Phase 4c 2단계)
  await ap.getByRole("combobox", { name: "진행 상태" }).selectOption("quote");
  await ap.waitForTimeout(1500);
  const { data: after } = await admin.from("quote_requests").select("status").eq("id", house.id).single();
  assert.equal(after.status, "quote");
  results.push(["관리자 로그인·목록·상세·상태 변경", "통과"]);

  // 공개 목록: 격리 서버의 시험 접수는 보이지 않는다(visible_on_board=false). 가린 이름 · 시/구는 DB 에서 확인
  const ids = [house.id, shop.id, grout.id];
  const { data: saved } = await admin.from("quote_requests").select("id, masked_name, sido, sigungu, visible_on_board").in("id", ids);
  const houseRow = saved.find((r) => r.id === house.id);
  assert.equal(houseRow.masked_name, "시○○");
  assert.equal(`${houseRow.sido} ${houseRow.sigungu}`, "서울 중구");
  assert.ok(saved.length === 3 && saved.every((r) => r.visible_on_board === false), "시험 접수는 공개 목록에 보이지 않게 저장");
  const { data: onView } = await admin.from("quote_request_board").select("id").in("id", ids);
  assert.equal(onView.length, 0, "공개 목록 뷰에 시험 접수 없음");
  // 격리 서버의 /api/board 는 실제 접수 대신 시험 접수만 보여 준다(Phase 4e) — 실제 공개 목록(뷰)에는 위에서 0건을 확인했다.
  // 여기서는 시험 접수도 가린 이름 · 시/구 · 6개 열로만 나가는지 본다
  // Phase 7c: /api/board 는 { rows, total } — 줄(가린 이름 · 시/구 · 6개 열)과 숫자 하나만
  const api = await (await fetch(`${BASE}/api/board`, { cache: "no-store" })).json();
  assert.deepEqual(Object.keys(api).sort(), ["rows", "total"]);
  assert.ok(Number.isInteger(api.total), `숫자 ${api.total}`);
  const board = api.rows;
  for (const b of board) assert.deepEqual(Object.keys(b).sort(), ["created_at", "id", "masked_name", "region", "service_label", "status"]);
  const mine = board.filter((b) => ids.includes(b.id));
  assert.ok(mine.every((b) => b.masked_name === "시○○" && !/시험/.test(JSON.stringify(b)) && !JSON.stringify(b).includes(TEST_PHONE)), "격리 목록에 이름 · 연락처가 그대로 나감");
  results.push([`공개 목록: 실제 공개 뷰에 시험 접수 0건(visible_on_board=false) · 가린 이름 '${houseRow.masked_name}' · '${houseRow.sido} ${houseRow.sigungu}'(DB) · 격리 목록 ${board.length}건(시험 ${mine.length}건)의 열은 6개뿐 · 이름 · 연락처 0`, "통과"]);

  await browser.close();
}

async function cleanup() {
  // 이번 시험이 넣은 줄만(이름 끝의 stamp · 시험 전부터 있던 줄 제외). 사람이 넣은 시험 접수(이름이 '시험'으로 시작할 수 있다)는 지우지 않는다
  const data = ((await admin.from("quote_requests").select("id, image_paths").eq("phone", TEST_PHONE).like("customer_name", `시험%${stamp}`)).data ?? []).filter((r) => !KEEP.has(r.id));
  const paths = (data ?? []).flatMap((r) => r.image_paths);
  if (paths.length) await admin.storage.from("request-images").remove(paths);
  if (data?.length) await admin.from("quote_requests").delete().in("id", data.map((r) => r.id));
  const count = await newTestQuoteCount(admin, KEEP);
  results.push(["시험 행 정리", `지운 행 ${data?.length ?? 0}건, 남은 시험 행 ${count}건`]);
  results.push(["견적 완료 화면 카카오 버튼", doneKakao || "카카오 값 없음 — 생략"]);
}

try {
  await run();
} finally {
  await cleanup();
  for (const [k, v] of results) console.log(`| ${k} | ${v} |`);
}
