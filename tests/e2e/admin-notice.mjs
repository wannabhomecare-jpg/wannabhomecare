/**
 * 안내 띠 · 채널 주소(Phase 4c 4단계) — 값을 쓰는 시험. 격리된 로컬 e2e 서버에서만 돈다(npm run test:e2e).
 * 'e2e:notice_bar' · 'e2e:channels' 키만 쓴다. 실제 키 notice_bar · channels 는 만들지도 바꾸지도 않는다(러너도 확인).
 *
 * 확인
 *  - 비어 있으면 공개 화면에 띠 · 채널 링크 · 스크립트가 없다
 *  - 띠 켬 → 메인 · 카테고리 맨 위(미리보기 띠 아래 · 헤더 위)에 보이고 /admin 에는 없다, 누르면 견적으로
 *  - 390 에서 40자가 두 줄 이내 · 잘리지 않음, 메인 모바일 CLS 증가 0.02 이하
 *  - 닫기(×) → 이번 방문 동안 안 보임(다른 화면도), 새 방문은 다시 보임
 *  - 확인하기 어려운 표현 → 되묻고, '문구 고치기'면 저장 안 함, '그래도 저장'이면 저장
 *  - 브라우저 시계를 끝나는 날 다음 날 0시 뒤로(시간 주입): 캐시된 화면이어도 그리기 전에 숨김
 *  - 끝나는 날을 어제로 → 사라짐 → 끔
 *  - 채널: 다른 호스트는 거부, 4개 넣음 → 푸터(인스타그램 옆) · sameAs → 지움 → 그대로
 *  - 390 · 768 · 1440 캡처, 콘솔 오류 0, axe serious · critical 0
 * 실행: BASE_URL=http://localhost:3200 SITE_CONTENT_NS=e2e node --env-file=.env.local tests/e2e/admin-notice.mjs
 *   E2E_SHOTS=<폴더> 캡처
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { adminClient, assertWriteTarget, nsKey } from "./lib/isolation.mjs";

const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
await assertWriteTarget(BASE);
const PW = process.env.ADMIN_PASSWORD;
if (!PW) {
  console.error("ADMIN_PASSWORD 가 없어 멈춤");
  process.exit(2);
}
const SHOTS = process.env.E2E_SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const sb = adminClient();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const KEYS = ["notice_bar", "channels"];
const kstDay = (offset = 0) => new Date(Date.now() + 9 * 3600e3 + offset * 86400e3).toISOString().slice(0, 10);
const TEXT = "시험 안내 띠 · 12월 예약을 받고 있습니다";
const TEXT40 = "시험 안내 띠 · 12월 이사청소와 입주청소 예약을 지금 받고 있습니다.";
const CHANNELS = {
  "네이버 플레이스": "https://map.naver.com/p/entry/place/1234567890",
  "네이버 블로그": "https://blog.naver.com/wannab_e2e",
  유튜브: "https://www.youtube.com/@wannab_e2e",
  당근: "https://www.daangn.com/kr/business-profiles/wannab-e2e",
};

const rows = [];
let failed = false;
async function check(name, fn) {
  try {
    rows.push(`| ${name} | 통과 | ${(await fn()) ?? ""} |`);
  } catch (e) {
    failed = true;
    rows.push(`| ${name} | 실패 | ${String(e?.message ?? e).replace(/\s*\n\s*/g, " ⏎ ").replace(/\|/g, "\\|").slice(0, 600)} |`);
  }
}
const errors = [];
const axeIssues = [];
async function axe(page, label) {
  const r = await new AxeBuilder({ page }).analyze();
  for (const v of r.violations) {
    if (v.impact === "serious" || v.impact === "critical") axeIssues.push(`${label} ${v.id}(${v.nodes.length}) ${v.nodes[0]?.target?.join(" ")}`);
  }
}

/** 공개 화면 HTML 이 조건을 만족할 때까지 기다린다(저장 직후 첫 요청은 예전 화면이 나갈 수 있다) */
async function waitHtml(path, pred, desc, timeout = 30000) {
  const end = Date.now() + timeout;
  let html = "";
  while (Date.now() < end) {
    html = await (await fetch(`${BASE}${path}`)).text();
    if (pred(html)) return html;
    await sleep(700);
  }
  throw new Error(`${path}: ${desc} — 시간 초과`);
}
const hasBar = (html) => html.includes("data-notice-bar");
async function realKeys() {
  const { data } = await sb.from("site_content").select("key").in("key", KEYS);
  return (data ?? []).map((r) => r.key);
}
async function nsValue(key) {
  const { data } = await sb.from("site_content").select("value").eq("key", nsKey(key)).maybeSingle();
  return data?.value ?? null;
}

const browser = await chromium.launch();
async function open(width, { mobile = width < 600, admin = false, clock } = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height: mobile ? 844 : 900 },
    ...(mobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
    reducedMotion: "reduce",
  });
  const page = await ctx.newPage();
  if (clock) await page.clock.install({ time: clock });
  page.on("pageerror", (e) => errors.push(`${width} ${String(e).slice(0, 160)}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${width} console ${m.text().slice(0, 160)}`));
  page.on("dialog", (d) => d.dismiss());
  if (admin) {
    await page.goto(`${BASE}/admin/login`);
    await page.locator("#password").fill(PW);
    await page.getByRole("button").first().click();
    await page.waitForURL((u) => !u.pathname.startsWith("/admin/login"), { timeout: 15000 });
  }
  return { ctx, page };
}
async function editor(width = 1440) {
  const a = await open(width, { admin: true });
  await a.page.goto(`${BASE}/admin/notice`);
  await a.page.locator("[data-notice-editor]").waitFor();
  return a;
}
async function saveNotice(page, { on, text, link, start, end }, expect = "저장했습니다") {
  const sw = page.getByRole("switch", { name: "안내 띠 보이기" });
  if (on === true) await sw.check();
  if (on === false) await sw.uncheck();
  if (text !== undefined) await page.locator("[data-notice-input]").fill(text);
  if (link !== undefined) await page.locator("[data-notice-link]").selectOption(link);
  if (start !== undefined) await page.locator("[data-notice-start]").fill(start);
  if (end !== undefined) await page.locator("[data-notice-end]").fill(end);
  const ed = page.locator("[data-notice-editor]");
  const before = await ed.getAttribute("data-notice-updated");
  await page.locator("[data-notice-save]").click();
  if (!expect) return;
  // 저장이 끝난 것은 저장 시각이 바뀐 것으로 본다(지난 저장의 안내 문장으로 보지 않는다)
  await page.waitForFunction(
    ([b]) => document.querySelector("[data-notice-editor]")?.getAttribute("data-notice-updated") !== b,
    [before],
    { timeout: 15000 },
  );
  await ed.locator("[role=status]").filter({ hasText: expect }).waitFor({ timeout: 5000 });
}
/** 채널 저장: 성공하면 저장 횟수가 늘어난 것까지 기다린다 */
async function saveChannelsUi(page, expectOk) {
  const ed = page.locator("[data-channels-editor]");
  const before = await ed.getAttribute("data-channels-saves");
  await page.locator("[data-channels-save]").click();
  if (expectOk) {
    await page.waitForFunction(
      ([b]) => document.querySelector("[data-channels-editor]")?.getAttribute("data-channels-saves") !== b,
      [before],
      { timeout: 15000 },
    );
    await ed.locator("[role=status]").filter({ hasText: "저장했습니다" }).waitFor({ timeout: 5000 });
  } else {
    await ed.locator("[role=status]").filter({ hasText: "고칠 칸이 있습니다" }).waitFor({ timeout: 15000 });
  }
}
/** 메인 모바일(390) 화면 밀림(CLS) — 불러온 뒤 3초까지, 세 번 평균 */
async function cls() {
  const vals = [];
  for (let i = 0; i < 3; i++) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    await ctx.addInitScript(() => {
      window.__cls = 0;
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/`, { waitUntil: "load" });
    await page.waitForTimeout(3000);
    vals.push(await page.evaluate(() => window.__cls));
    await ctx.close();
  }
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}
async function shotTop(page, name) {
  if (!SHOTS) return;
  const vw = page.viewportSize();
  await page.screenshot({ path: `${SHOTS}/${name}.png`, clip: { x: 0, y: 0, width: vw.width, height: Math.min(vw.height, 360) } });
}

const T0 = Date.now();
let clsOff = 0;
let footerBefore = "";
let sameAsBefore = [];
try {
  await sb.from("site_content").delete().in("key", KEYS.map(nsKey));
  assert.deepEqual(await realKeys(), [], "시작 전 실제 키가 있음");

  await check("비어 있으면: 공개 화면에 띠 · 띠 스크립트 · 채널 링크 없음", async () => {
    for (const p of ["/", "/clean", "/privacy"]) {
      const html = await waitHtml(p, (h) => !hasBar(h) && !h.includes("data-channel="), "빈 상태");
      assert.ok(!html.includes("wb-notice-closed"), `${p} 띠 스크립트`);
    }
    const v = await open(1440);
    await v.page.goto(`${BASE}/`, { waitUntil: "load" });
    footerBefore = await v.page.locator("footer").innerText();
    sameAsBefore = await v.page.evaluate(() =>
      [...document.querySelectorAll('script[type="application/ld+json"]')].flatMap((s) => JSON.parse(s.textContent).sameAs ?? []),
    );
    await v.ctx.close();
    clsOff = await cls();
    return `/ · /clean · /privacy 띠 0 · 채널 링크 0 · 메인 sameAs ${sameAsBefore.length}개 · 띠 끈 CLS ${clsOff.toFixed(4)}`;
  });

  const ad = await editor(1440);
  await check("관리자 화면: 기본 문구 없음 · 상태 '아직 저장한 띠가 없습니다'", async () => {
    assert.equal(await ad.page.locator("[data-notice-input]").inputValue(), "");
    assert.equal(await ad.page.getByRole("switch", { name: "안내 띠 보이기" }).isChecked(), false);
    assert.match(await ad.page.locator("[data-notice-state]").innerText(), /아직 저장한 띠가 없습니다/);
    for (const label of Object.keys(CHANNELS)) assert.equal(await ad.page.getByLabel(label, { exact: true }).inputValue(), "");
    assert.ok((await ad.page.getByRole("link", { name: "안내 띠 · 채널" }).count()) >= 1, "메뉴");
    await axe(ad.page, "관리자 안내 띠 1440");
    return "문구 · 날짜 · 채널 4칸 모두 비어 있음 · 메뉴 사이트 설정 › 안내 띠 · 채널";
  });

  await check("띠 켬 → 메인 · 카테고리 맨 위(미리보기 띠 아래 · 헤더 위), /admin 에는 없음, 누르면 견적", async () => {
    await saveNotice(ad.page, { on: true, text: TEXT, link: "quote", start: kstDay(0), end: "" });
    assert.match(await ad.page.locator("[data-notice-state]").innerText(), /지금 공개 화면에 보입니다/);
    const v = await nsValue("notice_bar");
    assert.equal(v?.text, TEXT);
    assert.deepEqual(await realKeys(), [], "실제 키가 생김");
    for (const p of ["/", "/clean"]) await waitHtml(p, (h) => hasBar(h) && h.includes(TEXT), "띠 보임");
    const out = [];
    for (const width of [390, 768, 1440]) {
      const w = await open(width);
      for (const p of ["/", "/clean"]) {
        await w.page.goto(`${BASE}${p}`, { waitUntil: "load" });
        const bar = w.page.locator("[data-notice-bar]");
        await bar.waitFor();
        assert.equal((await bar.innerText()).trim(), TEXT);
        const a = bar.locator("a");
        assert.equal(await a.getAttribute("href"), "/#quote");
        assert.equal(await a.getAttribute("data-track"), "quote");
        const box = await bar.boundingBox();
        const header = await w.page.locator("header").first().boundingBox();
        const banner = await w.page.locator("[data-preview-banner]").boundingBox();
        assert.ok(box.y + box.height <= header.y + 0.5, `${width}${p} 띠가 헤더와 겹침`);
        if (banner) assert.ok(banner.y + banner.height <= box.y + 0.5, `${width}${p} 미리보기 띠와 겹침`);
        if (p === "/") {
          await shotTop(w.page, `notice-${width}`);
          await axe(w.page, `메인 띠 ${width}`);
        }
        out.push(`${width}${p} ${Math.round(box.height)}px`);
      }
      await w.ctx.close();
    }
    const adm = await open(1440, { admin: true });
    for (const p of ["/admin", "/admin/notice"]) {
      await adm.page.goto(`${BASE}${p}`);
      await adm.page.locator("main").first().waitFor();
      assert.equal(await adm.page.locator("[data-notice-bar]").count(), 0, `${p} 에 띠`);
    }
    await adm.ctx.close();
    return `띠 높이 ${out.join(" · ")} · /admin · /admin/notice 띠 0`;
  });

  await check("390: 40자가 두 줄 이내 · 잘리지 않음(띄어쓰기 없는 40자도)", async () => {
    const out = [];
    for (const text of [TEXT40, "가".repeat(40)]) {
      assert.equal([...text].length, 40);
      await saveNotice(ad.page, { text });
      await waitHtml("/", (h) => h.includes(text), "새 문구");
      const w = await open(390);
      await w.page.goto(`${BASE}/`, { waitUntil: "load" });
      await w.page.evaluate(() => document.fonts.ready);
      const m = await w.page.locator("[data-notice-text]").evaluate((p) => {
        const cs = getComputedStyle(p);
        const lh = parseFloat(cs.lineHeight);
        const inner = p.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
        return { lines: Math.round(inner / lh), sw: p.scrollWidth, cw: p.clientWidth, sh: p.scrollHeight, ch: p.clientHeight, bar: p.closest("[data-notice-bar]").getBoundingClientRect().height };
      });
      assert.ok(m.lines <= 2, `${m.lines}줄`);
      assert.ok(m.sw <= m.cw + 1 && m.sh <= m.ch + 1, `잘림 ${JSON.stringify(m)}`);
      out.push(`${text === TEXT40 ? "문장" : "붙은 글자"} ${m.lines}줄 · 띠 ${Math.round(m.bar)}px`);
      if (text === TEXT40) await shotTop(w.page, "notice-390-40chars");
      await w.ctx.close();
    }
    return out.join(" · ");
  });

  await check("메인 모바일 CLS: 띠를 켠 뒤 증가 0.02 이하", async () => {
    await saveNotice(ad.page, { text: TEXT });
    await waitHtml("/", (h) => h.includes(TEXT), "문구 되돌림");
    const on = await cls();
    assert.ok(on - clsOff <= 0.02, `끔 ${clsOff.toFixed(4)} → 켬 ${on.toFixed(4)}`);
    return `끔 ${clsOff.toFixed(4)} → 켬 ${on.toFixed(4)}(증가 ${(on - clsOff).toFixed(4)}, 세 번 평균)`;
  });

  await check("닫기(×): 이번 방문 동안 안 보임(다른 화면도) · 새 방문은 다시 보임", async () => {
    const w = await open(390);
    await w.page.goto(`${BASE}/`, { waitUntil: "load" });
    await w.page.getByRole("button", { name: "안내 닫기" }).click();
    assert.equal(await w.page.locator("[data-notice-bar]").isVisible(), false);
    assert.equal(await w.page.evaluate(() => document.activeElement?.closest("header") !== null), true, "초점이 헤더로");
    await w.page.goto(`${BASE}/clean`, { waitUntil: "load" });
    assert.equal(await w.page.locator("[data-notice-bar]").count(), 1, "띠는 그려지지만");
    assert.equal(await w.page.locator("[data-notice-bar]").isVisible(), false, "숨김");
    const store = await w.page.evaluate(() => ({ ...sessionStorage }));
    assert.deepEqual(Object.keys(store).filter((k) => k.startsWith("wb-notice")), ["wb-notice-closed"]);
    assert.equal((await w.ctx.cookies()).length, 0, "쿠키");
    await w.ctx.close();
    const n = await open(390);
    await n.page.goto(`${BASE}/clean`, { waitUntil: "load" });
    assert.equal(await n.page.locator("[data-notice-bar]").isVisible(), true);
    await n.ctx.close();
    return "닫은 뒤 /clean 에서도 숨김 · sessionStorage 'wb-notice-closed' 하나 · 쿠키 0 · 새 방문은 보임";
  });

  await check("확인하기 어려운 표현: 되묻기 → '문구 고치기'는 저장 안 함 → '그래도 저장'은 저장", async () => {
    const risky = "시험 · 최고의 홈케어";
    await saveNotice(ad.page, { text: risky }, null);
    const box = ad.page.locator("[data-notice-confirm]");
    await box.waitFor();
    assert.match(await box.innerText(), /확인하기 어려운 표현은 광고 규정에 걸릴 수 있습니다\. 그래도 쓰시겠어요\?/);
    assert.match(await box.innerText(), /찾은 표현: 최고/);
    assert.equal(await ad.page.getByRole("alertdialog").count(), 1);
    if (SHOTS) await ad.page.locator("[data-notice-editor]").screenshot({ path: `${SHOTS}/admin-notice-confirm-1440.png` });
    await ad.page.getByRole("button", { name: "문구 고치기" }).click();
    assert.equal(await box.count(), 0);
    assert.equal(await ad.page.evaluate(() => document.activeElement?.hasAttribute("data-notice-input")), true, "초점이 문구 칸으로");
    assert.equal((await nsValue("notice_bar"))?.text, TEXT, "저장되면 안 됨");
    await ad.page.locator("[data-notice-save]").click();
    await box.waitFor();
    const before = await ad.page.locator("[data-notice-editor]").getAttribute("data-notice-updated");
    await ad.page.getByRole("button", { name: "그래도 저장" }).click();
    await ad.page.waitForFunction(
      ([b]) => document.querySelector("[data-notice-editor]")?.getAttribute("data-notice-updated") !== b,
      [before],
      { timeout: 15000 },
    );
    assert.equal((await nsValue("notice_bar"))?.text, risky);
    await saveNotice(ad.page, { text: TEXT });
    return "되묻는 문장 그대로 · 찾은 표현 '최고' · 고치기 → 저장 안 됨 · 그래도 저장 → 저장";
  });

  await check("시간 주입: 브라우저 시계를 끝나는 날 다음 날 0시 뒤로 → 그리기 전에 숨김", async () => {
    const today = kstDay(0);
    await saveNotice(ad.page, { start: "", end: today });
    await waitHtml("/", (h) => hasBar(h) && h.includes(`${Date.parse(`${today}T00:00:00+09:00`) + 86400000}`), "끝나는 시각이 든 띠");
    const endMs = Date.parse(`${today}T00:00:00+09:00`) + 86400000;
    const before = await open(390, { clock: endMs - 60_000 });
    await before.page.goto(`${BASE}/`, { waitUntil: "load" });
    assert.equal(await before.page.locator("[data-notice-bar]").isVisible(), true, "끝나기 1분 전");
    await before.ctx.close();
    const after = await open(390, { clock: endMs + 1000 });
    await after.page.goto(`${BASE}/`, { waitUntil: "load" });
    assert.equal(await after.page.locator("[data-notice-bar]").count(), 1, "서버는 아직 띠를 그림(오늘 날짜)");
    assert.equal(await after.page.locator("[data-notice-bar]").isVisible(), false, "다음 날 0시 1초 뒤");
    await after.ctx.close();
    return `끝나는 날 ${today}: 23:59 에는 보임 · 다음 날 00:00:01 에는 같은 화면이어도 숨김`;
  });

  await check("끝나는 날을 어제로 → 공개 화면에서 사라짐 → 끔", async () => {
    await saveNotice(ad.page, { start: "", end: kstDay(-1) });
    assert.match(await ad.page.locator("[data-notice-state]").innerText(), /끝나는 날이 지나/);
    for (const p of ["/", "/clean"]) await waitHtml(p, (h) => !hasBar(h), "띠 사라짐");
    await saveNotice(ad.page, { on: false, end: "" });
    assert.match(await ad.page.locator("[data-notice-state]").innerText(), /꺼져 있습니다/);
    for (const p of ["/", "/clean"]) await waitHtml(p, (h) => !hasBar(h), "꺼짐");
    if (SHOTS) {
      await ad.page.screenshot({ path: `${SHOTS}/admin-notice-1440.png`, fullPage: true });
    }
    return "어제로 → / · /clean 띠 0 · 끔 → 띠 0";
  });

  await check("채널: 다른 서비스 주소는 거부(칸 아래 안내 · 저장 안 됨)", async () => {
    await ad.page.getByLabel("네이버 플레이스", { exact: true }).fill("https://example.com/x");
    await ad.page.getByLabel("유튜브", { exact: true }).fill("https://blog.naver.com/x");
    await saveChannelsUi(ad.page, false);
    assert.equal(await ad.page.getByLabel("네이버 플레이스", { exact: true }).getAttribute("aria-invalid"), "true");
    assert.match(await ad.page.locator("[data-channel-field='naverPlace']").innerText(), /네이버 플레이스 주소만 넣을 수 있습니다/);
    assert.match(await ad.page.locator("[data-channel-field='youtube']").innerText(), /유튜브 주소만 넣을 수 있습니다/);
    assert.equal(await nsValue("channels"), null, "저장되면 안 됨");
    return "네이버 플레이스 칸의 example.com · 유튜브 칸의 블로그 주소 거부";
  });

  await check("채널 4개 → 푸터(인스타그램 옆 같은 모양) · sameAs → 지우면 그대로", async () => {
    for (const [label, url] of Object.entries(CHANNELS)) await ad.page.getByLabel(label, { exact: true }).fill(url);
    await saveChannelsUi(ad.page, true);
    assert.deepEqual(Object.values(await nsValue("channels")).sort(), Object.values(CHANNELS).sort());
    assert.deepEqual(await realKeys(), [], "실제 키가 생김");
    await waitHtml("/", (h) => (h.match(/data-channel=/g) ?? []).length === 4, "푸터 채널 4개");
    await waitHtml("/clean", (h) => (h.match(/data-channel=/g) ?? []).length === 4, "카테고리 푸터 채널 4개");
    const out = [];
    for (const width of [390, 1440]) {
      const w = await open(width);
      await w.page.goto(`${BASE}/`, { waitUntil: "load" });
      const links = w.page.locator("footer a[data-channel]");
      assert.deepEqual(await links.allInnerTexts(), Object.keys(CHANNELS));
      const insta = w.page.locator("footer a[href*='instagram.com']");
      const instaClass = await insta.getAttribute("class");
      for (let i = 0; i < 4; i++) {
        const a = links.nth(i);
        assert.equal(await a.getAttribute("href"), Object.values(CHANNELS)[i]);
        assert.equal(await a.getAttribute("class"), instaClass, "인스타그램과 같은 모양");
        assert.equal(await a.getAttribute("target"), "_blank");
        assert.equal(await a.getAttribute("rel"), "noopener noreferrer");
      }
      // 인스타그램 바로 뒤에 온다
      const order = await w.page.locator("footer a").evaluateAll((as) => as.map((a) => a.getAttribute("data-channel") ?? (a.href.includes("instagram.com") ? "insta" : "")));
      const i = order.indexOf("insta");
      assert.deepEqual(order.slice(i, i + 5), ["insta", "naverPlace", "naverBlog", "youtube", "daangn"]);
      const text = await w.page.locator("footer").innerText();
      assert.ok(text.includes("일부 이미지는 AI로 제작한 연출 이미지입니다."));
      if (width === 1440) {
        const strip = (s) => s.replace(/\s+/g, "");
        let expectText = strip(footerBefore);
        assert.equal(strip(text).replace(/│네이버플레이스│네이버블로그│유튜브│당근/, ""), expectText, "푸터의 다른 곳이 바뀜");
        const sameAs = await w.page.evaluate(() =>
          [...document.querySelectorAll('script[type="application/ld+json"]')].flatMap((s) => JSON.parse(s.textContent).sameAs ?? []),
        );
        assert.deepEqual(sameAs, [...sameAsBefore, ...Object.values(CHANNELS)]);
        out.push(`sameAs ${sameAsBefore.length} → ${sameAs.length}`);
      }
      if (SHOTS) await w.page.locator("footer").screenshot({ path: `${SHOTS}/channels-footer-${width}.png` });
      await axe(w.page, `푸터 채널 ${width}`);
      await w.ctx.close();
    }
    if (SHOTS) {
      const m = await editor(390);
      await m.page.screenshot({ path: `${SHOTS}/admin-notice-390.png`, fullPage: true });
      await axe(m.page, "관리자 안내 띠 390");
      await m.ctx.close();
    }
    for (const label of Object.keys(CHANNELS)) await ad.page.getByLabel(label, { exact: true }).fill("");
    await saveChannelsUi(ad.page, true);
    await waitHtml("/", (h) => !h.includes("data-channel="), "채널 지움");
    const w = await open(1440);
    await w.page.goto(`${BASE}/`, { waitUntil: "load" });
    assert.equal(await w.page.locator("footer").innerText(), footerBefore, "지운 뒤 푸터가 처음과 같음");
    await w.ctx.close();
    return `푸터 4개(인스타그램 바로 뒤, 같은 class · 새 창) · AI 이미지 안내 그대로 · ${out.join("")} · 지운 뒤 푸터 글자 처음과 같음`;
  });

  await check("콘솔 오류 0 · axe serious · critical 0", async () => {
    assert.ok(errors.length === 0, `콘솔 오류 ${errors.length}: ${errors.join(" / ")}`);
    assert.ok(axeIssues.length === 0, `axe ${axeIssues.length}: ${axeIssues.join(" / ")}`);
    return "공개 화면 390 · 768 · 1440 · 관리자 390 · 1440";
  });
  await ad.ctx.close();
} catch (e) {
  failed = true;
  rows.push(`| 실행 | 실패 | ${String(e?.message ?? e).split("\n")[0].slice(0, 300)} |`);
} finally {
  await browser.close();
  await sb.from("site_content").delete().in("key", KEYS.map(nsKey));
  const real = await realKeys();
  const left = (await sb.from("site_content").select("key").in("key", KEYS.map(nsKey))).data?.length ?? -1;
  const ok = real.length === 0 && left === 0;
  rows.push(`| 끝: 실제 키 notice_bar · channels 없음 · 시험 키 지움 | ${ok ? "통과" : "실패"} | 실제 키 ${real.length}개 · 'e2e:' 키 ${left}개 · ${Math.round((Date.now() - T0) / 1000)}초 |`);
  if (!ok) failed = true;
  console.log(`\n안내 띠 · 채널(${BASE})\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
  process.exit(failed ? 1 : 0);
}
