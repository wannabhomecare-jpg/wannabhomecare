/**
 * Phase 4c 2단계 — 바로 답하기(답장 문구 · 빠른 연락 · 먼저 연락할 견적).
 *
 * 격리된 로컬 e2e 서버(SITE_CONTENT_NS=e2e)에서만 돈다(npm run test:e2e). 답장 문구는 'e2e:reply_templates' 에만 쓴다.
 * 시험 견적 한 줄(휴대폰 010-0000-0001 — 격리 서버에서 실제처럼 다루는 번호, 공개 목록에 안 보임)을 서버 키로 넣고, 끝나면(실패해도) 지운다.
 * (010-0000-0000 은 Phase 4h 부터 시험 번호라 관리자 목록 · 대시보드에서 빠진다.)
 * 순서: 문구 고치기 → 상세에서 그 문구가 문자 주소에 들어감 → [전화 걸기]가 첫 연락 시각을 한 번만 적음
 *       → [바꾸기]로 상담진행 → 대시보드 '먼저 연락할 견적'에서 빠짐
 * 전화 · 문자 앱은 열지 않는다(시험이 tel: · sms: 이동만 막는다. 화면의 클릭 처리는 그대로 돈다).
 *   E2E_SHOTS=<폴더>  답장 문구 · 시험 견적 상세 · 시험 견적만 보이게 한 목록을 390 · 1440 으로 찍는다
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";
import { adminClient, assertWriteTarget, newTestQuoteCount, nsKey, E2E_PHONE, testQuoteIds } from "./lib/isolation.mjs";

const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
await assertWriteTarget(BASE);
const PW = process.env.ADMIN_PASSWORD;
const SHOTS = process.env.E2E_SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const sb = adminClient();
// 시험 전부터 있던 시험 번호 줄(사람이 넣은 시험 접수)은 세지도 지우지도 않는다(Phase 4h)
const KEEP = await testQuoteIds(sb);

const UA = {
  android:
    "Mozilla/5.0 (Linux; Android 15; SM-S928N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  iphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
};

const rows = [];
let failed = false;
async function check(name, fn) {
  try {
    rows.push(`| ${name} | 통과 | ${(await fn()) ?? ""} |`);
  } catch (e) {
    failed = true;
    rows.push(`| ${name} | 실패 | ${String(e.message || e).replace(/\s+/g, " ").slice(0, 300)} |`);
  }
}

const browser = await chromium.launch();
const errors = [];
const axeIssues = [];

/** tel: · sms: 로 나가는 것만 막는다(화면의 onClick 은 그대로 돈다) */
const blockExternal = () => {
  window.__external = [];
  document.addEventListener(
    "click",
    (e) => {
      const a = e.target instanceof Element ? e.target.closest("a[href^='tel:'],a[href^='sms:']") : null;
      if (a) {
        e.preventDefault();
        window.__external.push(a.getAttribute("href"));
      }
    },
    true,
  );
};

async function open(width, ua) {
  const ctx = await browser.newContext({
    viewport: { width, height: width < 600 ? 844 : 900 },
    ...(ua ? { userAgent: ua } : {}),
    ...(width < 600 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
    reducedMotion: "reduce",
  });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
  await ctx.addInitScript(blockExternal);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${width} ${String(e).slice(0, 160)}`));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`${width} console ${m.text().slice(0, 160)}`);
  });
  page.on("dialog", (d) => d.accept());
  await page.goto(`${BASE}/admin/login`);
  await page.locator("#password").fill(PW);
  await page.getByRole("button").first().click();
  await page.waitForURL((u) => !u.pathname.startsWith("/admin/login"), { timeout: 15000 });
  return { ctx, page };
}

async function axe(page, label) {
  const r = await new AxeBuilder({ page }).analyze();
  for (const v of r.violations) {
    if (v.impact === "serious" || v.impact === "critical") axeIssues.push(`${label} ${v.id}(${v.nodes.length}) ${v.nodes[0]?.target?.join(" ")}`);
  }
}

/** 실제 문의가 캡처에 찍히지 않게: 시험 행이 아닌 목록 줄은 가린다 */
async function hideRealRows(page, testId) {
  await page.evaluate((id) => {
    for (const el of document.querySelectorAll("[data-request-row]")) {
      if (el.getAttribute("data-request-row") !== id) el.style.display = "none";
    }
  }, testId);
}

/** 시험 행의 접수 시각을 '지금부터 mins 분 전'으로 옮긴다 */
async function setAge(mins) {
  const at = new Date(Date.now() - mins * 60_000).toISOString();
  const { error } = await sb.from("quote_requests").update({ created_at: at }).eq("id", TEST_ID);
  if (error) throw new Error(`접수 시각을 옮기지 못했습니다: ${error.message}`);
  return at;
}

/** 시험 행의 한 칸이 조건을 만족할 때까지(최대 5초) */
async function waitRow(col, ok) {
  let v;
  for (let i = 0; i < 20; i++) {
    v = (await sb.from("quote_requests").select(col).eq("id", TEST_ID).single()).data?.[col];
    if (ok(v)) return v;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`${col} 이 기대와 다릅니다: ${v}`);
}

async function shot(page, name) {
  if (!SHOTS) return;
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

// 시험 견적 한 줄(25분 전 접수 → '접수 후 25분')
const created = new Date(Date.now() - 25 * 60_000).toISOString();
const { data: inserted, error: insErr } = await sb
  .from("quote_requests")
  .insert({
    service: "clean",
    clean_type: "입주청소",
    area: "34평",
    sido: "서울",
    sigungu: "중구",
    address_detail: "시험 주소",
    preferred_date: "12월 20일",
    customer_name: "시험행",
    phone: E2E_PHONE,
    message: "시험 요청 내용",
    consent_at: new Date().toISOString(),
    visible_on_board: false,
    created_at: created,
  })
  .select("id")
  .single();
if (insErr || !inserted) {
  console.error(`시험 견적을 넣지 못했습니다: ${insErr?.message}`);
  process.exit(1);
}
const TEST_ID = inserted.id;
const mark = `시험문구${Date.now().toString(36)}`;

try {
  const { ctx, page } = await open(1440);

  await check("답장 문구: 기본 문구 3개와 안내", async () => {
    await page.goto(`${BASE}/admin/replies`, { waitUntil: "load" });
    await page.locator("[data-default-note]").getByText("기본 문구입니다. 대표님 말투로 고쳐 쓰세요.").waitFor();
    assert.equal(await page.locator("[data-template]").count(), 3);
    const names = await page.locator("[data-template] input").evaluateAll((els) => els.map((e) => e.value));
    assert.deepEqual(names, ["첫 인사", "전화가 안 될 때", "작업 후 인사"]);
    const preview = await page.locator("[data-preview]").first().textContent();
    assert.ok(preview.includes("김예시님이 남겨 주신 입주청소 견적 문의"), preview);
    await page.getByText("할인 · 이벤트 안내처럼 광고가 되는 문자는 받는 분의 수신 동의가 있어야 합니다.", { exact: false }).waitFor();
    await shot(page, "replies-default-1440");
    await axe(page, "답장 문구 1440");
    return "3개 · 미리보기 '김예시' · 수신 동의 안내";
  });

  await check("답장 문구: 고치기 · 더하기 · 저장('e2e:reply_templates' 에만)", async () => {
    const body = page.locator("[data-template='first'] textarea");
    await body.fill(`{성함}님, ${mark} {서비스} {지역} {평수} {날짜} {모르는자리}`);
    await page.getByRole("button", { name: /문구 더하기/ }).click();
    const last = page.locator("[data-template]").last();
    await last.locator("input").fill("시험 추가");
    await last.locator("textarea").fill("추가 문구 {성함}");
    await page.getByRole("button", { name: "저장" }).click();
    await page.getByText("저장했습니다.", { exact: false }).waitFor();
    const v = (await sb.from("site_content").select("value").eq("key", nsKey("reply_templates")).maybeSingle()).data?.value;
    assert.equal(v?.templates?.length, 4);
    assert.ok(v.templates[0].body.includes(mark));
    const real = (await sb.from("site_content").select("key").eq("key", "reply_templates")).data ?? [];
    assert.equal(real.length, 0, "실제 키 'reply_templates' 가 생기면 안 된다");
    return "4개 저장 · 실제 키 없음";
  });

  await check("견적 목록(PC 표): '접수 후 25분' → 40분은 눈에 띄게 → 4시간은 더 눈에 띄게", async () => {
    const seen = [];
    for (const [mins, want, re] of [
      [null, "normal", /접수 후 2[5-9]분/],
      [40, "soon", /접수 후 4[0-4]분/],
      [4 * 60, "late", /접수 후 4시간/],
    ]) {
      if (mins) await setAge(mins);
      await page.goto(`${BASE}/admin/requests?status=pending`, { waitUntil: "load" });
      const row = page.locator(`[data-request-row='${TEST_ID}']`).first();
      await row.waitFor();
      const badge = row.locator("[data-elapsed]").first();
      const text = await badge.textContent();
      assert.ok(re.test(text), text);
      assert.equal(await badge.getAttribute("data-elapsed"), want);
      seen.push(`${text.trim()} ${want}`);
    }
    await hideRealRows(page, TEST_ID);
    await shot(page, "requests-test-row-1440");
    await setAge(25);
    return seen.join(" · ");
  });

  await check("상세: 고른 문구가 채워지고(PC 는 문구 복사) 미리보기에 시험 값", async () => {
    await page.goto(`${BASE}/admin/requests/${TEST_ID}`, { waitUntil: "load" });
    const preview = await page.locator("[data-sms-preview]").textContent();
    assert.ok(preview.startsWith(`시험행님, ${mark} 입주청소 서울 중구 34평 12월 20일 {모르는자리}`), preview);
    assert.equal(await page.locator("[data-sms-link]").count(), 0, "PC 는 문자 보내기 대신 문구 복사");
    await page.getByRole("button", { name: "문구 복사" }).click();
    await page.getByRole("button", { name: "복사했습니다" }).waitFor();
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    assert.equal(clip, preview);
    await page.locator("#reply-template").selectOption({ label: "시험 추가" });
    assert.equal(await page.locator("[data-sms-preview]").textContent(), "추가 문구 시험행");
    // [내용 복사]: 답한 내용을 여러 줄 글로
    await page.getByRole("button", { name: "내용 복사" }).click();
    await page.locator("[data-copy-answers]").getByText("복사했습니다").waitFor();
    const lines = (await page.evaluate(() => navigator.clipboard.readText())).split("\n");
    assert.ok(lines[0].startsWith("견적 문의 · 접수 "), lines[0]);
    for (const want of ["1. 서비스: 청소", "2. 청소 형태: 입주청소", "9. 공급 평수: 34평", "10. 주소: 서울 중구 시험 주소", "12. 성함: 시험행", "12. 휴대폰: 010-0000-0001", "13. 요청사항: 시험 요청 내용"])
      assert.ok(lines.includes(want), `'${want}' 줄이 없습니다`);
    return `문구 미리보기 = 클립보드 · 내용 복사 ${lines.length}줄`;
  });

  await check("상태 칸에서 견적접수 밖으로 바꾸면 첫 연락 시각을 적고, 되돌려도 지우지 않는다", async () => {
    await page.goto(`${BASE}/admin/requests/${TEST_ID}`, { waitUntil: "load" });
    const select = page.getByRole("combobox", { name: "진행 상태" });
    await select.selectOption("quote");
    const first = await waitRow("first_contact_at", (v) => !!v);
    await waitRow("status", (v) => v === "quote");
    await page.goto(`${BASE}/admin/requests/${TEST_ID}`, { waitUntil: "load" });
    await page.locator("[data-first-contact-at]").getByText("첫 연락", { exact: false }).waitFor();
    await page.getByRole("combobox", { name: "진행 상태" }).selectOption("pending");
    await waitRow("status", (v) => v === "pending");
    assert.equal(await waitRow("first_contact_at", (v) => !!v), first, "되돌려도 첫 연락 시각은 그대로");
    // 다음 확인을 위해 비운다(시험 행만)
    await sb.from("quote_requests").update({ first_contact_at: null }).eq("id", TEST_ID);
    return "상담진행 → 적힘 · 견적접수로 되돌려도 그대로";
  });

  await check("상태 칸: 한 화면에서 4번 연달아 바꿔도 저장할 때마다 바로 다시 쓸 수 있다", async () => {
    // 2026-12-05: 저장 함수가 보낸 새 화면이 적용되지 않으면 칸이 계속 꺼져 있던 문제(16번 중 7–8번)의 확인
    await page.goto(`${BASE}/admin/requests/${TEST_ID}`, { waitUntil: "load" });
    const select = page.getByRole("combobox", { name: "진행 상태" });
    for (const want of ["quote", "pending", "quote", "pending"]) {
      await select.selectOption(want);
      await waitRow("status", (v) => v === want);
      await page.waitForFunction(
        (w) => {
          const s = document.querySelector("select[aria-label='진행 상태']");
          return !!s && !s.disabled && s.value === w;
        },
        want,
        { timeout: 5000 },
      );
    }
    // 다음 확인을 위해 비운다(시험 행만)
    await sb.from("quote_requests").update({ first_contact_at: null }).eq("id", TEST_ID);
    return "견적접수 ↔ 상담진행 4번 · 저장마다 5초 안에 다시 쓸 수 있음";
  });

  await check("[전화 걸기]: 첫 연락 시각을 한 번만 적고 '바꾸기' 안내", async () => {
    await page.goto(`${BASE}/admin/requests/${TEST_ID}`, { waitUntil: "load" });
    const before = (await sb.from("quote_requests").select("first_contact_at").eq("id", TEST_ID).single()).data;
    assert.equal(before.first_contact_at, null);
    await page.getByRole("link", { name: "전화 걸기" }).click();
    await page.locator("[data-contact-nudge]").getByText("연락하셨으면 상태를 '상담진행'으로 바꿔 주세요.").waitFor();
    let first = null;
    for (let i = 0; i < 20 && !first; i++) {
      first = (await sb.from("quote_requests").select("first_contact_at").eq("id", TEST_ID).single()).data.first_contact_at;
      if (!first) await new Promise((r) => setTimeout(r, 250));
    }
    assert.ok(first, "첫 연락 시각이 적혀야 한다");
    await page.getByRole("link", { name: "전화 걸기" }).click();
    await new Promise((r) => setTimeout(r, 1500));
    const again = (await sb.from("quote_requests").select("first_contact_at").eq("id", TEST_ID).single()).data.first_contact_at;
    assert.equal(again, first, "두 번째 누름은 시각을 바꾸지 않는다");
    const ext = await page.evaluate(() => window.__external);
    assert.deepEqual(ext, ["tel:01000000001", "tel:01000000001"]);
    return "한 번만 적힘 · tel:01000000001";
  });

  await check("대시보드: '먼저 연락할 견적'에 시험 행(접수 후 · 전화 · 문구 복사)", async () => {
    // 연락 전 문의가 많아도 시험 행이 오래된 5건 안에 들게 한다(시험 행만 옮긴다)
    const { data: oldest } = await sb
      .from("quote_requests")
      .select("id, created_at")
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(5);
    if (!(oldest ?? []).some((r) => r.id === TEST_ID)) {
      const at = new Date(new Date(oldest[0].created_at).getTime() - 60_000).toISOString();
      await sb.from("quote_requests").update({ created_at: at }).eq("id", TEST_ID);
    }
    await page.goto(`${BASE}/admin`, { waitUntil: "load" });
    // 스트리밍: 내용이 숨은 자리에서 main 안으로 옮겨진 뒤에 읽는다
    await page.locator("main [data-dash='recent']").waitFor();
    const box = page.locator("main [data-first-contact]");
    await box.waitFor();
    const row = box.locator(`[data-request-row='${TEST_ID}']`);
    await row.waitFor();
    assert.ok((await row.textContent()).includes("접수 후"));
    assert.equal(await row.locator("[data-contact-buttons] a[href^='tel:']").count(), 1);
    // 구역 순서: (알림 띠) → 요약 → 먼저 연락할 견적 → 알림 · 시트 → 방문 통계 → 최근 견적
    const order = await page.evaluate(() =>
      [...document.querySelectorAll("main [data-dash]")].map((e) => e.getAttribute("data-dash")),
    );
    const want = ["summary", "first-contact", "sync", "visits", "recent"];
    assert.deepEqual(
      order.filter((x) => want.includes(x)),
      want,
    );
    await hideRealRows(page, TEST_ID);
    if (SHOTS) await box.screenshot({ path: `${SHOTS}/dashboard-first-contact-1440.png` });
    await axe(page, "대시보드 1440");
    return order.join(" → ");
  });

  await check("[바꾸기]: 상담진행이 되고 대시보드 목록에서 빠짐", async () => {
    await page.goto(`${BASE}/admin/requests/${TEST_ID}`, { waitUntil: "load" });
    await page.locator("[data-contact-nudge]").waitFor();
    await page.getByRole("button", { name: "바꾸기" }).click();
    await page.locator("[data-contact-nudge]").waitFor({ state: "detached" });
    await waitRow("status", (v) => v === "quote");
    // 위의 상태 칸도 바로 '상담진행'이고 다시 쓸 수 있다(화면 다시 그리기를 기다리지 않는다)
    await page.waitForFunction(
      () => {
        const s = document.querySelector("select[aria-label='진행 상태']");
        return !!s && !s.disabled && s.value === "quote";
      },
      null,
      { timeout: 5000 },
    );
    await page.goto(`${BASE}/admin`, { waitUntil: "load" });
    assert.equal(await page.locator(`[data-first-contact] [data-request-row='${TEST_ID}']`).count(), 0);
    return "상담진행(상태 칸도) · 목록에서 빠짐";
  });

  await check("관리자 메모: 적으면 저장되고 '저장됨'(저장 중에 멈추지 않음)", async () => {
    // 시험 행의 메모만 쓴다(공개 목록과 상관없는 칸). 공개 목록 노출 단추는 실제 주소의 공개 목록에 닿을 수 있어 누르지 않는다
    await page.goto(`${BASE}/admin/requests/${TEST_ID}`, { waitUntil: "load" });
    const memo = page.getByLabel("관리자 메모");
    await memo.fill("시험 메모 한 줄");
    await waitRow("admin_memo", (v) => v === "시험 메모 한 줄");
    await page.getByText("저장됨", { exact: true }).waitFor({ timeout: 5000 });
    assert.equal(await page.getByText("저장 중...", { exact: true }).count(), 0);
    return "DB 에 저장 · '저장됨'";
  });
  await ctx.close();

  for (const [width, ua, platform] of [
    [390, UA.android, "android"],
    [390, UA.iphone, "ios"],
  ]) {
    await check(`휴대폰(${platform}) 상세: 문자 주소 모양`, async () => {
      const { ctx: c, page: p } = await open(width, ua);
      await sb.from("quote_requests").update({ status: "pending", first_contact_at: null }).eq("id", TEST_ID);
      await p.goto(`${BASE}/admin/requests/${TEST_ID}`, { waitUntil: "load" });
      const href = await p.locator("[data-sms-link]").getAttribute("href");
      const sep = platform === "ios" ? "&body=" : "?body=";
      assert.ok(href.startsWith(`sms:01000000001${sep}`), href.slice(0, 40));
      const body = decodeURIComponent(href.split(sep)[1]);
      assert.ok(body.startsWith(`시험행님, ${mark}`), body.slice(0, 40));
      await p.locator("[data-sms-link]").click();
      await p.locator("[data-contact-nudge]").waitFor();
      await waitRow("first_contact_at", (v) => !!v);
      assert.deepEqual(await p.evaluate(() => window.__external.map((h) => h.split(/[?&]body=/)[0])), ["sms:01000000001"]);
      if (platform === "android") {
        await shot(p, "request-detail-test-390");
        await axe(p, "상세 390");
        // 390: 버튼 44px 이상 · 겹치지 않음
        const boxes = await p.locator("main a[href^='tel:'], main a[href^='sms:'], main button").evaluateAll((els) =>
          els
            .filter((e) => e.offsetParent && e.getAttribute("role") !== "switch")
            .map((e) => {
              const r = e.getBoundingClientRect();
              return { t: e.textContent.trim().slice(0, 12), x: r.x, y: r.y + window.scrollY, w: r.width, h: r.height };
            }),
        );
        const quick = boxes.filter((b) => ["전화 걸기", "문자 보내기", "내용 복사", "바꾸기"].includes(b.t));
        assert.equal(quick.length, 4, quick.map((b) => b.t).join(","));
        for (const b of quick) assert.ok(b.h >= 44, `${b.t} 높이 ${b.h}`);
        for (let i = 0; i < quick.length; i++)
          for (let j = i + 1; j < quick.length; j++) {
            const a = quick[i];
            const b = quick[j];
            assert.ok(!(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h), `${a.t} · ${b.t} 겹침`);
          }
        await p.goto(`${BASE}/admin/requests?status=pending`, { waitUntil: "load" });
        // 390 에서는 PC 표(<tr>)가 숨어 있다 — 보이는 카드(<li>)를 고른다
        const card = p.locator(`li[data-request-row='${TEST_ID}']`);
        await card.waitFor();
        const cb = await card.locator("[data-contact-buttons] a").evaluateAll((els) =>
          els.map((e) => {
            const r = e.getBoundingClientRect();
            return { t: e.textContent.trim(), h: r.height, href: e.getAttribute("href").slice(0, 25) };
          }),
        );
        assert.deepEqual(
          cb.map((x) => x.t),
          ["전화", "문자"],
        );
        for (const x of cb) assert.ok(x.h >= 44, `${x.t} 높이 ${x.h}`);
        await hideRealRows(p, TEST_ID);
        await shot(p, "requests-test-row-390");
        await axe(p, "목록 390");
        await p.goto(`${BASE}/admin`, { waitUntil: "load" });
        const dash = p.locator("[data-first-contact]");
        await dash.locator(`[data-request-row='${TEST_ID}']`).waitFor();
        const db = await dash.locator(`[data-request-row='${TEST_ID}'] [data-contact-buttons] a`).evaluateAll((els) =>
          els.map((e) => ({ t: e.textContent.trim(), h: e.getBoundingClientRect().height })),
        );
        assert.deepEqual(
          db.map((x) => x.t),
          ["전화", "문자"],
        );
        for (const x of db) assert.ok(x.h >= 44, `대시보드 ${x.t} 높이 ${x.h}`);
        await hideRealRows(p, TEST_ID);
        if (SHOTS) await dash.screenshot({ path: `${SHOTS}/dashboard-first-contact-390.png` });
        await axe(p, "대시보드 390");
      }
      await c.close();
      return `${sep} · 본문 '시험행님, …'`;
    });
  }

  await check("답장 문구: 기본 문구로 되돌리기", async () => {
    const { ctx: c, page: p } = await open(390, UA.android);
    await p.goto(`${BASE}/admin/replies`, { waitUntil: "load" });
    await shot(p, "replies-custom-390");
    await axe(p, "답장 문구 390");
    await p.getByRole("button", { name: "기본 문구로 되돌리기" }).click();
    await p.locator("[data-default-note]").waitFor();
    assert.equal(await p.locator("[data-template]").count(), 3);
    const v = (await sb.from("site_content").select("value").eq("key", nsKey("reply_templates")).maybeSingle()).data?.value;
    assert.deepEqual(v, { reset: true });
    await c.close();
    return "3개 · 'e2e:reply_templates' = { reset: true }";
  });

  await check("콘솔 오류 0", async () => {
    assert.equal(errors.length, 0, errors.slice(0, 3).join(" / "));
    return "0";
  });
  await check("axe serious · critical 0", async () => {
    assert.equal(axeIssues.length, 0, axeIssues.slice(0, 3).join(" / "));
    return "0";
  });
} finally {
  await browser.close();
  const { error } = await sb.from("quote_requests").delete().eq("id", TEST_ID);
  const left = await newTestQuoteCount(sb, KEEP);
  rows.push(`| 시험 견적 지우기 | ${!error && left === 0 ? "통과" : "실패"} | 남은 시험 행 ${left} |`);
  if (error || left !== 0) failed = true;
}

console.log("| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n" + rows.join("\n"));
process.exit(failed ? 1 : 0);
