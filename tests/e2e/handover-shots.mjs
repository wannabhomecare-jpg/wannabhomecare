/**
 * Phase 4h 7단계 — 대표님 사용 안내(docs/handover/owner-guide.md)의 휴대폰 화면 캡처. 격리 서버에서만 찍는다.
 * - 시험 줄만 보인다: 시험 견적 1건(010-0000-0001 · 성함 '시험고객') · 직접 넣기 시험 줄 2건(is_test)을 만들고, 찍은 뒤 지운다.
 * - 같은 DB 의 실제 견적 줄은 찍기 전에 화면에서 빼낸다(관리자 목록 · 대시보드 · 실시간 현황판의 줄). 남는 것은 시험 줄뿐이다.
 * - 실제 관리자와 같게 찍으려고 운영 단계로 빌드한 격리 서버에서 찍는다(미리보기 띠가 보이면 멈춘다).
 *   격리 서버는 운영 단계로 빌드해도 알림 · 시트 · 메일 · 메타 픽셀을 보내지 않는다(SITE_CONTENT_NS · SYNC_DISABLED).
 * - 격리 서버에는 인스타그램 연결이 없어 '연결이 끊겼습니다' 띠가 늘 보인다. 실제 관리자는 연결돼 있어(2026-12-07) 그 띠가 없으므로
 *   인스타그램 화면 캡처 말고는 그 띠를 가린다. 인스타그램 화면 캡처는 '끊겼을 때'의 모습이다(안내 문서에 그렇게 적는다).
 * 실행: NEXT_PUBLIC_SITE_STAGE=production NEXT_PUBLIC_SITE_URL=https://wannabhomecare.com npx next build
 *       node --env-file=.env.local tests/e2e/run-isolated.mjs --only=handover-shots
 *       (찍은 뒤 다른 e2e 를 돌리기 전에 기본값으로 다시 빌드한다 — npm run test:e2e 는 빌드부터 한다)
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
mkdirSync(OUT, { recursive: true });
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
const manualIds = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, reducedMotion: "reduce", userAgent: UA, extraHTTPHeaders: XFF });
  await ctx.route("**/api/visit", (r) => r.fulfill({ status: 204, body: "" }));
  // 머리 없는 Chromium 은 Notification.permission 을 늘 'denied' 로 돌려줘서 알림 설정 화면이 '꺼짐 · 회색 단추'로 찍힌다.
  // 처음 여는 휴대폰처럼 '아직 묻지 않음(default)'으로 찍는다. 단추를 누르지 않으므로 허용을 묻거나 기기를 등록하지 않는다
  await ctx.addInitScript(() => {
    try {
      Object.defineProperty(Notification, "permission", { get: () => "default" });
    } catch {}
  });
  const page = await ctx.newPage();

  // 1. 시험 견적 1건(손님 화면에서 보내기)
  await page.goto(`${BASE}/?ho=${Date.now()}#quote`, { waitUntil: "load" });
  const q = page.locator("#quote");
  const ask = (t) => q.locator("h3").filter({ hasText: t }).waitFor({ timeout: 15000 });
  await ask("어떤 서비스가 필요하세요?");
  await q.getByRole("radio", { name: "에어컨청소", exact: false }).first().click();
  await ask("에어컨 종류와 대수");
  await q.getByRole("checkbox", { name: "벽걸이에어컨", exact: true }).click();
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

  // 2. 직접 넣기 시험 줄 2건(시험 표시)
  const now = Date.now();
  const { data: manual, error } = await sb
    .from("board_manual_entries")
    .insert([
      { is_test: true, service: "aircon", sido: "서울", sigungu: "강동구", surname: "김", received_at: new Date(now - 2 * 3600e3).toISOString(), status: "quote", channel: "phone" },
      { is_test: true, service: "grout", sido: "경기", sigungu: "성남시", surname: "박", received_at: new Date(now - 26 * 3600e3).toISOString(), status: "done", channel: "kakao" },
    ])
    .select("id");
  assert.ifError(error);
  manualIds.push(...manual.map((m) => m.id));

  await login(page, BASE, PW);
  const mine = new Set([quoteId]);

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
    }, [...mine]);
  }
  async function shot(name, url, target, { keepInstagramBanner = false } = {}) {
    await open(page, `${BASE}${url}`);
    await page.waitForTimeout(500);
    const removed = await onlyTestRows();
    assert.equal(await page.locator("[data-preview-banner]").count(), 0, "미리보기 단계 빌드입니다 — 운영 단계로 빌드한 뒤 찍어 주세요(맨 위 실행 방법)");
    await page.addStyleTag({
      content: [
        // 긴 칸을 찍을 때 위에 붙은 머리말이 칸 가운데에 찍히지 않게
        "[data-admin-ui] > header { position: static !important; }",
        // 격리 서버에만 있는 '인스타그램 연결이 끊겼습니다' 띠(맨 위 설명)
        keepInstagramBanner ? "" : "[data-instagram-banner] { display: none !important; }",
      ].join("\n"),
    });
    await page.waitForTimeout(100);
    const el = target ? page.locator(target).first() : null;
    if (el) await el.scrollIntoViewIfNeeded();
    const png = el ? await el.screenshot() : await page.screenshot();
    const file = path.join(OUT, `${name}.webp`);
    await sharp(png).resize({ width: 780, withoutEnlargement: true }).webp({ quality: 72 }).toFile(file);
    shots.push(`${file}(뺀 실제 줄 ${removed})`);
  }

  await shot("01-dashboard", "/admin");
  await shot("02-alerts", "/admin/alerts");
  await shot("03-requests", "/admin/requests");
  await shot("04-request-detail", `/admin/requests/${quoteId}`);
  await shot("05-manual-entry", "/admin/live-board", "#manual");
  await shot("06-board-switch", "/admin/live-board");
  await shot("07-instagram", "/admin/instagram", null, { keepInstagramBanner: true });
  await shot("08-pixel", "/admin/pixel");
  await ctx.close();
  rows.push(`| 캡처 ${shots.length}장(390 · 시험 줄만) | 통과 | ${shots.join(" · ")} |`);
} catch (e) {
  failed = true;
  rows.push(`| 캡처 | 실패 | ${String(e?.message ?? e).split("\n")[0].slice(0, 300)} |`);
} finally {
  await browser.close();
  if (manualIds.length) await sb.from("board_manual_entries").delete().in("id", manualIds).eq("is_test", true);
  const q = ((await sb.from("quote_requests").select("id").eq("phone", E2E_PHONE).eq("customer_name", NAME)).data ?? []).filter((r) => !KEEP.has(r.id));
  if (q.length) await sb.from("quote_requests").delete().in("id", q.map((r) => r.id));
  const leftManual = (await sb.from("board_manual_entries").select("id", { count: "exact", head: true }).eq("is_test", true)).count;
  const leftQuotes = await newTestQuoteCount(sb, KEEP);
  const ok = leftManual === 0 && leftQuotes === 0;
  if (!ok) failed = true;
  rows.push(`| 정리: 시험 견적 · 직접 넣기 시험 줄 | ${ok ? "통과" : "실패"} | 지운 견적 ${q.length} · 지운 직접 넣기 ${manualIds.length} · 남은 시험 줄 ${leftManual} · 남은 시험 견적 ${leftQuotes} |`);
  console.log(`\n사용 안내 캡처(${BASE})\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
  process.exit(failed ? 1 : 0);
}
