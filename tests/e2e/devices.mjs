/**
 * 기기 자동 점검(Phase 6): PC 크롬(chromium 1440) · 아이폰 13 흉내(webkit) · 픽셀 7 흉내(chromium).
 * 화면: 메인 · 카테고리 6 · 개인정보처리방침 · 관리자 로그인.
 * - 가로 스크롤 0, 콘솔 에러 0, axe 심각·중대 0, 캡처(WebP)
 * - 청소 영상 재생(기기마다), 카톡상담·전화 링크 주소
 * - 견적 접수 시험 1건(아이폰 흉내): 접수 확인 뒤 DB 행·사진을 지운다(시트·메일은 이 배포에 설정이 없으면 보내지 않음)
 *   대상이 오픈 단계(/version.json stage production)면 제출하지 않는다 — 실제 손님 목록(60초 캐시)에 시험 행이 보이지 않게.
 *   그때는 동의 안내가 보이는지와 요청사항 단계까지만 본다.
 *
 * 실행: BASE_URL=https://wannabhomecare.vercel.app node --env-file=.env.local tests/e2e/devices.mjs [캡처폴더]
 * 시험 행 표시: 성함 '시험기기…' + 휴대폰 010-0000-0000
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium, devices, webkit } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { isIsolatedServer, newTestQuoteCount, refuseReason, testQuoteIds } from "./lib/isolation.mjs";

const BASE = process.env.BASE_URL || "http://localhost:3000";
const SHOTS = process.argv[2];
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const TEST_PHONE = "010-0000-0000";
const STAGE = await fetch(`${BASE}/version.json?t=${Date.now()}`)
  .then((r) => r.json())
  .then((j) => j.stage ?? "unknown")
  .catch(() => "unknown");
// 견적 제출(값을 씀)은 격리된 로컬 e2e 서버(SITE_CONTENT_NS=e2e)에서만. 실제 주소 · 프리뷰 · 그 밖의 서버에서는 제출 직전까지만
const SUBMIT = STAGE !== "production" && !refuseReason(BASE) && (await isIsolatedServer(BASE));
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
// 시험 전부터 있던 시험 번호 줄(사람이 넣은 시험 접수)은 세지도 지우지도 않는다(Phase 4h)
const KEEP = await testQuoteIds(admin);
const PAGES = [
  "/",
  "/clean",
  "/aircon",
  "/kirby",
  "/grout",
  "/coating",
  "/newhome",
  "/privacy",
  "/admin/login",
];
const DEVICES = [
  {
    key: "pc-chrome",
    label: "PC 크롬",
    type: chromium,
    opts: { viewport: { width: 1440, height: 900 } },
  },
  {
    key: "iphone13-webkit",
    label: "아이폰 13(webkit)",
    type: webkit,
    opts: { ...devices["iPhone 13"] },
  },
  {
    key: "pixel7-chromium",
    label: "픽셀 7(chromium)",
    type: chromium,
    opts: { ...devices["Pixel 7"] },
  },
];

const rows = [];
let failed = false;
async function check(name, fn) {
  try {
    rows.push(`| ${name} | 통과 | ${(await fn()) ?? ""} |`);
  } catch (e) {
    failed = true;
    rows.push(
      `| ${name} | 실패 | ${String(e.message || e)
        .replace(/\s+/g, " ")
        .slice(0, 300)} |`,
    );
  }
}
async function shot(page, name) {
  if (!SHOTS) return;
  const png = await page.screenshot({ fullPage: false });
  await sharp(png)
    .resize({ width: 720, withoutEnlargement: true })
    .webp({ quality: 70 })
    .toFile(`${SHOTS}/${name}.webp`);
}

const expectTel = process.env.NEXT_PUBLIC_PHONE
  ? `tel:${process.env.NEXT_PUBLIC_PHONE.replace(/\D/g, "")}`
  : null;
const expectKakao = process.env.NEXT_PUBLIC_KAKAO_CHANNEL_URL
  ? `${process.env.NEXT_PUBLIC_KAKAO_CHANNEL_URL.replace(/\/$/, "")}/chat`
  : null;

for (const d of DEVICES) {
  const browser = await d.type.launch();
  const ctx = await browser.newContext({ ...d.opts, reducedMotion: "reduce" });
  const errors = [];
  const overflow = [];
  const axe = [];
  for (const path of PAGES) {
    const page = await ctx.newPage();
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(`${path}: ${m.text().slice(0, 120)}`);
    });
    page.on("pageerror", (e) => errors.push(`${path}: ${String(e).slice(0, 120)}`));
    await page.goto(BASE + path, { waitUntil: "load" });
    await page.waitForTimeout(1500);
    const ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (ov > 1) overflow.push(`${path} +${ov}px`);
    const r = await new AxeBuilder({ page }).analyze();
    for (const v of r.violations) {
      if (v.impact === "serious" || v.impact === "critical")
        axe.push(`${path} ${v.id}(${v.nodes.length})`);
    }
    await shot(page, `${d.key}${path === "/" ? "-home" : path.replaceAll("/", "-")}`);
    await page.close();
  }
  await check(`${d.label}: 가로 스크롤 0 (${PAGES.length}개 화면)`, () => {
    assert.deepEqual(overflow, []);
    return "0";
  });
  await check(`${d.label}: axe 심각·중대 0`, () => {
    assert.deepEqual(axe, []);
    return "0";
  });

  await check(`${d.label}: 청소 영상 재생`, async () => {
    const page = await ctx.newPage();
    await page.goto(`${BASE}/clean`, { waitUntil: "load" });
    await page.getByRole("button", { name: "작업 영상 보기" }).click();
    const dlg = page.getByRole("dialog", { name: "실제 작업 영상" });
    await dlg.waitFor();
    const info = await dlg.locator("video").evaluate(async (v) => {
      for (let i = 0; i < 40 && v.currentTime === 0; i++)
        await new Promise((r) => setTimeout(r, 250));
      return { t: v.currentTime, err: v.error?.code ?? null, src: v.currentSrc };
    });
    await page.close();
    assert.equal(info.err, null, `영상 오류 ${info.err}`);
    assert.ok(info.t > 0, `재생되지 않음(${info.src})`);
    return `재생 ${info.t.toFixed(1)}초`;
  });

  await check(`${d.label}: 전화 · 카톡상담 링크`, async () => {
    const page = await ctx.newPage();
    await page.goto(`${BASE}/`, { waitUntil: "load" });
    const tels = await page
      .locator('a[href^="tel:"]')
      .evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute("href")))]);
    const kakao = await page
      .locator('a[href*="pf.kakao.com"]')
      .evaluateAll((as) => [
        ...new Set(as.map((a) => `${a.getAttribute("href")} ${a.getAttribute("target")}`)),
      ]);
    const visibleTel = await page.locator('a[href^="tel:"]:visible').count();
    const visibleKakao = await page.locator('a[href*="pf.kakao.com"]:visible').count();
    await page.close();
    if (expectTel) assert.deepEqual(tels, [expectTel]);
    if (expectKakao) assert.deepEqual(kakao, [`${expectKakao} _blank`]);
    assert.ok(
      visibleTel > 0 && visibleKakao > 0,
      `보이는 링크 전화 ${visibleTel} · 카톡 ${visibleKakao}`,
    );
    return `${tels.join(",")} · ${kakao.join(",")} (보임 ${visibleTel}·${visibleKakao})`;
  });

  if (d.key === "iphone13-webkit") {
    const title = SUBMIT
      ? `${d.label}: 견적 접수(줄눈 길) → 접수 확인 → 시험 행 지움`
      : `${d.label}: 견적 흐름(줄눈 길) → 동의 안내 → 요청사항 단계(오픈 단계라 제출 안 함)`;
    await check(title, async () => {
      const page = await ctx.newPage();
      const q = page.locator("#quote");
      const ask = (t) => q.locator("h3").filter({ hasText: t }).waitFor({ timeout: 10000 });
      const nextBtn = () => q.getByRole("button", { name: "다음" }).click();
      await page.goto(`${BASE}/#quote`, { waitUntil: "load" });
      await ask("어떤 서비스가 필요하세요?");
      await q.getByRole("radio", { name: "줄눈" }).first().click();
      // 줄눈은 평수를 묻지 않는다(2026-12-05): 서비스 다음이 바로 주소
      await ask("작업할 주소");
      await q.getByRole("button", { name: "서울", exact: true }).click();
      await q.getByRole("button", { name: "중구", exact: true }).click();
      await page.getByPlaceholder("아파트 이름, 동 · 호수").fill("시험아파트 101동 101호");
      await nextBtn();
      await ask("원하시는 날짜");
      await page.getByPlaceholder("예: 12월 8일").fill("날짜 미정");
      await nextBtn();
      await ask("성함과 휴대폰 번호");
      const info = q.locator("[data-consent-info]");
      await info.waitFor();
      assert.ok(await info.isVisible(), "동의 안내가 보이지 않음");
      await page.getByPlaceholder("성함").fill(`시험기기${Date.now().toString().slice(-4)}`);
      await page.getByPlaceholder("010-0000-0000").fill(TEST_PHONE);
      await page.getByRole("checkbox", { name: /개인정보 수집/ }).check();
      if (!SUBMIT) {
        await info.scrollIntoViewIfNeeded();
        await shot(page, `${d.key}-quote-contact`);
      }
      await nextBtn();
      await ask("특이사항");
      if (!SUBMIT) {
        await page.close();
        return "동의 안내 보임 · 요청사항 단계까지(제출 안 함)";
      }
      await q.getByRole("button", { name: "견적 요청하기" }).click();
      await q.locator("h3").filter({ hasText: "접수되었습니다" }).waitFor({ timeout: 20000 });
      await shot(page, `${d.key}-quote-done`);
      await page.close();
      return "접수 화면 확인";
    });
  }
  await check(`${d.label}: 콘솔 에러 0`, () => {
    assert.deepEqual(errors, []);
    return "0";
  });
  await browser.close();
}

// 시험 행·사진 지우기(시트는 이 배포에 설정이 없으면 쓰지 않는다)
const { data } = await admin
  .from("quote_requests")
  .select("id, image_paths, sheet_synced_at, notified_at")
  .eq("phone", TEST_PHONE)
  .like("customer_name", "시험기기%");
const mine = (data ?? []).filter((r) => !KEEP.has(r.id));
const paths = mine.flatMap((r) => r.image_paths);
if (paths.length) await admin.storage.from("request-images").remove(paths);
if (mine.length)
  await admin
    .from("quote_requests")
    .delete()
    .in(
      "id",
      mine.map((r) => r.id),
    );
const count = await newTestQuoteCount(admin, KEEP);
const synced = mine.filter((r) => r.sheet_synced_at || r.notified_at).length;
rows.push(
  `| 시험 행 정리 | ${count === 0 ? "통과" : "실패"} | 지운 행 ${mine.length} · 사진 ${paths.length} · 남은 시험 행 ${count} · 시트/메일로 간 것 ${synced} |`,
);
if (count !== 0) failed = true;

console.log("| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n" + rows.join("\n"));
process.exit(failed ? 1 : 0);
