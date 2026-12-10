/**
 * Phase 4i 4단계 — 바뀐 화면만 다시 찍는다(대표님 안내서 사진 01 · 03 · 04 + 바뀐 견적 질문 화면). 격리 서버에서만.
 * 실시간 목록 쪽 사진과 그 시험 줄은 만들지도 찍지도 않는다. 사진 번호를 SHOTS 로 고른다(기본 01,03,04,09).
 *   01 대시보드 · 03 견적 목록(함께 칩 · 사진 · 요청사항 · 자세히) · 04 견적 상세(에어컨 종류 · 대수)
 *   09 바뀐 견적 질문 화면(docs/reports/phase-4i/) — 에어컨 종류 · 대수, 새집증후군 컬비
 * 시험 줄만 보인다: 시험 견적 2건(010-0000-0001 · 성함 '시험고객')을 만들고, 찍은 뒤 지운다. 같은 DB 의 실제 줄은 화면에서 빼낸 뒤 찍는다.
 * 운영 단계로 빌드한 격리 서버에서 찍는다(미리보기 띠가 보이면 멈춘다). 격리 서버는 알림 · 시트 · 메일 · 메타 픽셀을 보내지 않는다.
 * 실행: NEXT_PUBLIC_SITE_STAGE=production NEXT_PUBLIC_SITE_URL=https://wannabhomecare.com npx next build
 *       SHOTS=01,03,04,09 node --env-file=.env.local tests/e2e/run-isolated.mjs --only=handover-shots-4i
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import sharp from "sharp";
import { adminClient, assertWriteTarget, E2E_PHONE, newTestQuoteCount, testQuoteIds } from "./lib/isolation.mjs";
import { login, open } from "./lib/repeat.mjs";

const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
await assertWriteTarget(BASE);
const PW = process.env.ADMIN_PASSWORD;
if (!PW) {
  console.error("ADMIN_PASSWORD 가 없어 멈춤");
  process.exit(2);
}
const OUT = process.env.OUT || "docs/handover/img";
const Q_OUT = "docs/reports/phase-4i";
mkdirSync(OUT, { recursive: true });
mkdirSync(Q_OUT, { recursive: true });
const WANT = new Set((process.env.SHOTS || "01,03,04,09").split(",").map((s) => s.trim()).filter(Boolean));
for (const n of WANT) if (!["01", "03", "04", "09"].includes(n)) throw new Error(`이 스크립트가 찍지 않는 사진 번호: ${n}`);
const want = (n) => WANT.has(n);
const sb = adminClient();
const KEEP = await testQuoteIds(sb);
const startedAt = new Date().toISOString();
const NAME = "시험고객";
const XFF = { "x-forwarded-for": "198.51.100.44" };
const UA = "Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const rows = [];
let failed = false;
const shots = [];

const browser = await chromium.launch();
let quoteId = null;
let richId = null;
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, reducedMotion: "reduce", userAgent: UA, extraHTTPHeaders: XFF });
  await ctx.route("**/api/visit", (r) => r.fulfill({ status: 204, body: "" }));
  const page = await ctx.newPage();
  const webp = async (png, file) => sharp(png).resize({ width: 780, withoutEnlargement: true }).webp({ quality: 72 }).toFile(file);

  // 1. 에어컨청소 시험 견적(손님 화면에서 보내기): 벽걸이에어컨 2 · 스탠드에어컨 1
  await page.goto(`${BASE}/?ho=${Date.now()}#quote`, { waitUntil: "load" });
  const q = page.locator("#quote");
  const ask = (t) => q.locator("h3").filter({ hasText: t }).waitFor({ timeout: 15000 });
  await ask("어떤 서비스가 필요하세요?");
  await q.getByRole("radio", { name: "에어컨청소", exact: false }).first().click();
  await ask("에어컨 종류와 대수");
  await q.getByRole("checkbox", { name: "벽걸이에어컨", exact: true }).click();
  await q.locator("[data-aircon-type='벽걸이에어컨'] [data-aircon-count]").fill("2");
  await q.getByRole("checkbox", { name: "스탠드에어컨", exact: true }).click();
  if (want("09")) {
    await q.scrollIntoViewIfNeeded();
    await webp(await q.screenshot(), path.join(Q_OUT, "quote-aircon-390.webp"));
    shots.push(`${Q_OUT}/quote-aircon-390.webp`);
  }
  await q.getByRole("button", { name: "다음" }).click();
  await ask("작업할 주소");
  await q.getByRole("button", { name: "서울", exact: true }).click();
  await q.getByRole("button", { name: "중구", exact: true }).click();
  await page.getByPlaceholder("아파트 이름, 동 · 호수").fill("시험아파트 101동 101호");
  await q.getByRole("button", { name: "다음" }).click();
  await ask("원하시는 날짜");
  await page.getByPlaceholder("예: 12월 8일").fill("다음 주 평일");
  await q.getByRole("button", { name: "다음" }).click();
  await ask("성함과 휴대폰 번호");
  await page.getByPlaceholder("성함").fill(NAME);
  await page.getByPlaceholder("010-0000-0000").fill(E2E_PHONE);
  await page.getByRole("checkbox", { name: /개인정보 수집/ }).check();
  await q.getByRole("button", { name: "다음" }).click();
  await ask("특이사항");
  await q.getByRole("button", { name: "견적 요청하기" }).click();
  await ask("접수되었습니다");
  for (let i = 0; i < 40 && !quoteId; i++) {
    const { data } = await sb.from("quote_requests").select("id").eq("phone", E2E_PHONE).eq("customer_name", NAME).gte("created_at", startedAt).maybeSingle();
    quoteId = data?.id ?? null;
    if (!quoteId) await page.waitForTimeout(250);
  }
  assert.ok(quoteId, "시험 견적이 저장되지 않음");

  // 2. 함께 알아보는 견적 · 사진 · 요청사항이 있는 시험 견적(서버 키로 직접 넣는다. 사진 경로는 시험 값)
  const { data: rich, error: richErr } = await sb
    .from("quote_requests")
    .insert({
      service: "clean", clean_type: "이사청소", building_type: "아파트", rooms: 3, bathrooms: 2, balconies: 1, structure: "해당 사항 없음", area: "34평",
      extra_services: ["컬비청소", "줄눈"], image_paths: ["e2e/none-1.jpg", "e2e/none-2.jpg"], message: "현관 비밀번호는 없고 오전 열 시 이후에 방문해 주세요",
      sido: "서울", sigungu: "중구", address_detail: "시험아파트 202동 202호", preferred_date: "다음 주 평일", customer_name: NAME, phone: E2E_PHONE,
      consent_at: new Date().toISOString(), visible_on_board: false,
    })
    .select("id")
    .single();
  assert.ifError(richErr);
  richId = rich.id;

  // 3. 새집증후군: 컬비청소도 함께 알아보시나요?
  if (want("09")) {
    await page.goto(`${BASE}/?ho2=${Date.now()}#quote`, { waitUntil: "load" });
    const q2 = page.locator("#quote");
    await q2.locator("h3").filter({ hasText: "어떤 서비스가 필요하세요?" }).waitFor({ timeout: 15000 });
    await q2.getByRole("radio", { name: "새집증후군", exact: false }).first().click();
    await q2.locator("h3").filter({ hasText: "컬비청소도 함께" }).waitFor({ timeout: 15000 });
    await q2.getByRole("radio", { name: "예", exact: true }).click();
    await q2.locator("h3").filter({ hasText: "공급 평수" }).waitFor({ timeout: 15000 });
    await q2.getByRole("button", { name: "이전" }).click();
    await q2.locator("h3").filter({ hasText: "컬비청소도 함께" }).waitFor({ timeout: 15000 });
    await q2.scrollIntoViewIfNeeded();
    await webp(await q2.screenshot(), path.join(Q_OUT, "quote-newhome-kirby-390.webp"));
    shots.push(`${Q_OUT}/quote-newhome-kirby-390.webp`);
  }

  await login(page, BASE, PW);
  const mine = [quoteId, richId];

  /** 시험 줄이 아닌 견적 줄을 화면에서 빼낸다(같은 DB 의 실제 줄) */
  async function onlyTestRows() {
    return page.evaluate((keep) => {
      let n = 0;
      const drop = (el) => {
        if (el && el.isConnected) {
          el.remove();
          n++;
        }
      };
      for (const el of document.querySelectorAll("[data-request-row]")) if (!keep.includes(el.getAttribute("data-request-row"))) drop(el);
      for (const a of document.querySelectorAll('a[href*="/admin/requests/"]')) {
        const id = new URL(a.href).pathname.split("/")[3];
        if (id && !keep.includes(id)) drop(a.closest("li, tr") ?? a);
      }
      return n;
    }, mine);
  }
  async function shot(name, url) {
    await open(page, `${BASE}${url}`);
    await page.waitForTimeout(500);
    const removed = await onlyTestRows();
    assert.equal(await page.locator("[data-preview-banner]").count(), 0, "미리보기 단계 빌드입니다 — 운영 단계로 빌드한 뒤 찍어 주세요(맨 위 실행 방법)");
    await page.addStyleTag({
      content: ["[data-admin-ui] > header { position: static !important; }", "[data-instagram-banner] { display: none !important; }"].join("\n"),
    });
    await page.waitForTimeout(100);
    await webp(await page.screenshot(), path.join(OUT, `${name}.webp`));
    shots.push(`${OUT}/${name}.webp(뺀 실제 줄 ${removed})`);
  }

  if (want("01")) await shot("01-dashboard", "/admin");
  if (want("03")) await shot("03-requests", "/admin/requests");
  if (want("04")) await shot("04-request-detail", `/admin/requests/${quoteId}`);
  await ctx.close();
  rows.push(`| 캡처 ${shots.length}장(390 · 시험 줄만) | 통과 | ${shots.join(" · ")} |`);
} catch (e) {
  failed = true;
  rows.push(`| 캡처 | 실패 | ${String(e?.message ?? e).split("\n")[0].slice(0, 300)} |`);
} finally {
  await browser.close();
  const q = ((await sb.from("quote_requests").select("id").eq("phone", E2E_PHONE).eq("customer_name", NAME)).data ?? []).filter((r) => !KEEP.has(r.id));
  if (q.length) await sb.from("quote_requests").delete().in("id", q.map((r) => r.id));
  const leftQuotes = await newTestQuoteCount(sb, KEEP);
  if (leftQuotes !== 0) failed = true;
  rows.push(`| 정리: 시험 견적 | ${leftQuotes === 0 ? "통과" : "실패"} | 지운 견적 ${q.length} · 남은 시험 견적 ${leftQuotes} |`);
  console.log(`\n사용 안내 캡처 4i(${BASE})\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
  process.exit(failed ? 1 : 0);
}
