/**
 * 방문 통계(7-6) — 로컬에서만 돌린다. 숫자를 올렸다가, 끝나면 시험 전 값으로 정확히 되돌린다.
 * 두 번 돌린다(빌드가 다르다):
 *  - MODE=stage: 평소(미리보기 단계) 빌드 서버에 붙어 '단계가 production 이 아니면 안 센다'만 본다
 *  - 기본: 단계 production · 사이트 주소 = 그 로컬 주소로 빌드한 서버(세는 서버)에 붙어 나머지를 본다
 * 확인
 *  - 일반 UA 로 처음 열면 view · visit +1, 같은 탭 다른 화면은 view 만 +1, 전화 · 카톡 · 견적 버튼 각 +1
 *  - 세지 않는 5가지: 단계 · Origin · 봇/자동화 UA · 관리자 쿠키 · 같은 IP 1분 60번 초과 (+ 본문이 틀림)
 *  - 답은 늘 204 · 본문 없음 · 쿠키 없음, /admin 아래에서는 보내지 않음
 *  - 대시보드 '방문 통계' 카드 숫자 = DB 숫자, 390 에서 2칸
 *  - 화면별 data-track 자리 표(보내지 않는 자동화 브라우저로 센다)
 * 실행: MODE=stage BASE_URL=http://localhost:3100 node --env-file=.env.local tests/e2e/visit-stats.mjs
 *       NEXT_PUBLIC_SITE_STAGE=production NEXT_PUBLIC_SITE_URL=http://localhost:3101 npx next build && npx next start -p 3101
 *       BASE_URL=http://localhost:3101 node --env-file=.env.local tests/e2e/visit-stats.mjs [캡처폴더]
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import sharp from "sharp";
import { refuseReason } from "./lib/isolation.mjs";

// 오픈(2026-12-04) 뒤에는 돌리지 않는다: 이 시험은 오늘 날짜의 실제 숫자를 올렸다가 되돌리므로,
// 그사이 실제 대시보드가 읽는 값이 바뀐다. 같은 확인은 격리 서버의 tests/e2e/source-stats.mjs 가
// 시험 날짜(2000-01-01)에만 숫자를 올려서 한다(Phase 4c 3단계, npm run test:e2e).
console.error("방문 통계 시험(2g 7-6)은 오픈 뒤 쓰지 않습니다 — 실제 숫자를 바꿉니다. npm run test:e2e 의 source-stats 를 쓰세요.");
process.exit(2);

const BASE = (process.env.BASE_URL || "http://localhost:3101").replace(/\/$/, "");
// 숫자를 올렸다가 되돌리는 시험(값을 씀) — 실제 주소 · 프리뷰 주소에서는 돌리지 않는다
{
  const why = refuseReason(BASE);
  if (why) {
    console.error(why);
    process.exit(2);
  }
}
const STAGE_ONLY = process.env.MODE === "stage";
const PW = process.env.ADMIN_PASSWORD;
const SHOTS = process.argv[2];
const supa = process.env.NEXT_PUBLIC_SUPABASE_URL;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
const CHROME_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const IPHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const BOT_UAS = [
  "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  "Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)",
  "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 Chrome-Lighthouse",
  `${CHROME_UA} Playwright/1.50`,
  "curl/8.5.0",
];
const DAY = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const rows = [];
const notes = [];
let failed = false;
async function check(name, fn) {
  try {
    rows.push(`| ${name} | 통과 | ${(await fn()) ?? ""} |`);
  } catch (e) {
    failed = true;
    rows.push(
      `| ${name} | 실패 | ${String(e.message || e)
        .replace(/\s+/g, " ")
        .slice(0, 400)} |`,
    );
  }
}

// ---------- 숫자(서버 키로 읽고, 되돌릴 때만 고친다) ----------
const H = { apikey: service, authorization: `Bearer ${service}` };
async function today() {
  const r = await fetch(`${supa}/rest/v1/page_stats?select=path,kind,count&day=eq.${DAY}`, {
    headers: H,
  });
  if (!r.ok) throw new Error(`page_stats 읽기 실패 ${r.status}`);
  return new Map((await r.json()).map((x) => [`${x.path}|${x.kind}`, x.count]));
}
let before = new Map();
const inc = new Map(); // 시험으로 올린 수
const add = (path, kind, n = 1) =>
  inc.set(`${path}|${kind}`, (inc.get(`${path}|${kind}`) ?? 0) + n);
const want = (k) => (before.get(k) ?? 0) + (inc.get(k) ?? 0);
function diff(now) {
  const keys = new Set([...before.keys(), ...inc.keys(), ...now.keys()]);
  return [...keys]
    .filter((k) => (now.get(k) ?? 0) !== want(k))
    .map((k) => `${k} = ${now.get(k) ?? 0} (기대 ${want(k)})`);
}
/** 기대값이 될 때까지 기다리고, quiet 동안 늦게 바뀌는 숫자가 없는지도 본다 */
async function settle({ timeout = 20000, quiet = 2500 } = {}) {
  const end = Date.now() + timeout;
  let now = await today();
  while (diff(now).length && Date.now() < end) {
    await sleep(300);
    now = await today();
  }
  if (diff(now).length) throw new Error(diff(now).join(", "));
  await sleep(quiet);
  now = await today();
  if (diff(now).length) throw new Error(`늦게 바뀜: ${diff(now).join(", ")}`);
  return now;
}
const show = (now, ...keys) =>
  keys.map((k) => `${k} ${before.get(k) ?? 0}→${now.get(k) ?? 0}`).join(" · ");

// ---------- 직접 보내기 ----------
async function post(
  base,
  { origin = base, ua = CHROME_UA, cookie, xff, body = { p: "/", k: "view" }, raw } = {},
) {
  const headers = { "content-type": "text/plain" };
  if (origin) headers.origin = origin;
  if (ua) headers["user-agent"] = ua;
  if (cookie) headers.cookie = cookie;
  if (xff) headers["x-forwarded-for"] = xff;
  const r = await fetch(`${base}/api/visit`, {
    method: "POST",
    headers,
    body: raw ?? JSON.stringify(body),
  });
  const text = await r.text();
  assert.equal(r.status, 204, `답이 204 가 아님: ${r.status}`);
  assert.equal(text, "", "본문이 있음");
  assert.equal(r.headers.get("set-cookie"), null, "쿠키를 만듦");
}

// ---------- 브라우저 ----------
let browser;
/** webdriver=false: 자동화 표시를 지운 '일반 방문자' 브라우저(보낸다). true: 자동화 브라우저 그대로(보내지 않아야 한다) */
async function visitor({
  ua = CHROME_UA,
  viewport = { width: 1280, height: 900 },
  webdriver = false,
  storageState,
} = {}) {
  const ctx = await browser.newContext({
    ...(ua ? { userAgent: ua } : {}),
    viewport,
    storageState,
  });
  if (!webdriver)
    await ctx.addInitScript(() =>
      Object.defineProperty(Navigator.prototype, "webdriver", {
        get: () => false,
        configurable: true,
      }),
    );
  // 전화 · 카톡 링크는 실제로 열지 않는다(누른 수만 센다). window 캡처에서 기본 동작만 막고, 문서의 클릭 듣기는 그대로 둔다
  await ctx.addInitScript(() =>
    window.addEventListener(
      "click",
      (e) => {
        const a =
          e.target instanceof Element
            ? e.target.closest("a[data-track='tel'], a[data-track='kakao']")
            : null;
        if (a) e.preventDefault();
      },
      true,
    ),
  );
  // 보낸 본문 기록(시험용): sendBeacon 의 본문은 네트워크 기록에 안 남아 감싸서 적는다
  const beacons = [];
  await ctx.exposeFunction("__wbBeacon", (t) => beacons.push(t));
  await ctx.addInitScript(() => {
    const orig = navigator.sendBeacon?.bind(navigator);
    if (!orig) return;
    navigator.sendBeacon = (url, data) => {
      if (String(url).includes("/api/visit") && data instanceof Blob) data.text().then((t) => window.__wbBeacon?.(t));
      return orig(url, data);
    };
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const sent = [];
  page.on("response", async (res) => {
    if (new URL(res.url()).pathname !== "/api/visit") return;
    const h = await res.allHeaders();
    sent.push({
      body: res.request().postData(),
      status: res.status(),
      setCookie: h["set-cookie"] ?? null,
    });
  });
  return { ctx, page, errors, sent, beacons };
}
async function waitSent(v, n, timeout = 10000) {
  const end = Date.now() + timeout;
  while (v.sent.length < n && Date.now() < end) await sleep(100);
  assert.ok(v.sent.length >= n, `보낸 수 ${v.sent.length} (기대 ${n} 이상)`);
  for (const s of v.sent) {
    assert.equal(s.status, 204, `답 ${s.status}`);
    assert.equal(s.setCookie, null, "쿠키를 만듦");
  }
}
const bodies = (v) =>
  v.beacons.map((t) => {
    const b = JSON.parse(t);
    return `${b.p}:${b.k}`;
  });
async function adminLogin(page, base = BASE) {
  await page.goto(`${base}/admin/login`, { waitUntil: "networkidle" });
  await page.locator("#password").fill(PW);
  await page.getByRole("button").first().click();
  await page.waitForURL((u) => !u.pathname.startsWith("/admin/login"), { timeout: 15000 });
}

const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
if (!local.test(BASE)) {
  console.error("이 시험은 로컬 서버에서만 돌린다(실제 주소의 방문 숫자를 건드리지 않게).");
  process.exit(1);
}
if (!PW || !service || !supa) {
  console.error("ADMIN_PASSWORD · 서버 키 · Supabase 주소가 없어 멈춤");
  process.exit(1);
}
const stageOf = async (base) =>
  (await (await fetch(`${base}/version.json?t=${Date.now()}`)).json()).stage;
const stage = await stageOf(BASE);
if (STAGE_ONLY ? stage === "production" : stage !== "production") {
  console.error(
    STAGE_ONLY
      ? `${BASE} 가 production 단계 — 평소 빌드 서버여야 한다`
      : `${BASE} 의 단계가 production 이 아님 — NEXT_PUBLIC_SITE_STAGE=production NEXT_PUBLIC_SITE_URL=${BASE} 로 빌드한 서버여야 한다`,
  );
  process.exit(1);
}

before = await today();
notes.push(
  `날짜 ${DAY} · 시험 전 오늘 줄 ${before.size}개: ${[...before].map(([k, n]) => `${k}=${n}`).join(", ") || "없음"}`,
);
browser = await chromium.launch();
const opened = [];

try {
  if (STAGE_ONLY) {
    await check(
      "세지 않음 ① 단계가 production 이 아님(평소 빌드 서버: 일반 UA 브라우저 + 직접 요청)",
      async () => {
        await post(BASE, { origin: BASE });
        await post(BASE, {
          origin: process.env.NEXT_PUBLIC_SITE_URL,
          body: { p: "/clean", k: "visit" },
        });
        const v = await visitor();
        opened.push(v);
        await v.page.goto(`${BASE}/aircon`, { waitUntil: "load" });
        await waitSent(v, 2);
        await v.page.locator('header a[href="/grout"]').first().click();
        await v.page.waitForURL((u) => u.pathname === "/grout");
        await waitSent(v, 3);
        const now = await settle({ quiet: 3000 });
        return `단계 ${stage} 서버로 보냄: 직접 2번 + 브라우저 ${v.sent.length}번(${bodies(v).join(", ")}, 모두 204) → 숫자 그대로(${show(now, "/aircon|view", "/aircon|visit", "/grout|view")})`;
      },
    );
  }
  if (!STAGE_ONLY) {
    await check(
      "일반 UA(컴퓨터)로 처음 연 화면 → view · visit 각 +1, 브라우저에 남는 것은 sessionStorage 표시 하나",
      async () => {
        const v = await visitor();
        opened.push(v);
        await v.page.goto(`${BASE}/clean`, { waitUntil: "load" });
        add("/clean", "view");
        add("/clean", "visit");
        const now = await settle();
        await waitSent(v, 2);
        const store = await v.page.evaluate(() => ({
          s: { ...sessionStorage },
          l: Object.keys(localStorage),
          c: document.cookie,
          w: navigator.webdriver,
        }));
        assert.equal(store.s["wb-visit"], "1");
        const cookies = await v.ctx.cookies();
        assert.equal(cookies.length, 0, `쿠키: ${cookies.map((c) => c.name).join(",")}`);
        assert.equal(store.c, "");
        return `${show(now, "/clean|view", "/clean|visit")} · 보낸 것 ${bodies(v).join(", ")} · sessionStorage ${JSON.stringify(store.s)} · 쿠키 0 · localStorage ${store.l.length}개`;
      },
    );

    await check("같은 탭 다른 화면(메뉴로 이동 · 새로 열기 · 없는 주소) → view 만 +1", async () => {
      const v = opened[0];
      await v.page.locator('header a[href="/aircon"]').first().click();
      await v.page.waitForURL((u) => u.pathname === "/aircon");
      add("/aircon", "view");
      await settle();
      await v.page.goto(`${BASE}/grout?utm_source=test#faq`, { waitUntil: "load" });
      add("/grout", "view");
      await waitSent(v, 4);
      await v.page.goto(`${BASE}/no-such-page`, { waitUntil: "load" });
      add("(기타)", "view");
      await waitSent(v, 5);
      const now = await settle();
      // 없는 주소(404)를 일부러 열어 생긴 'Failed to load resource: 404' 한 건은 지우고, 그 밖의 오류만 본다
    const expected404 = v.errors.filter((e) => /status of 404/.test(e)).length;
    assert.ok(expected404 <= 1, `404 오류 ${expected404}건`);
    assert.deepEqual(
      v.errors.filter((e) => !/status of 404/.test(e)),
      [],
    );
    v.errors.length = 0;
    assert.equal(now.get("/aircon|visit") ?? 0, before.get("/aircon|visit") ?? 0);
      assert.equal(now.get("/grout|visit") ?? 0, before.get("/grout|visit") ?? 0);
      return `${show(now, "/aircon|view", "/grout|view", "(기타)|view", "/aircon|visit", "/grout|visit")} · 쿼리 · # 버림`;
    });

    await check(
      "컴퓨터: 견적 띠의 전화 · 카톡 · 견적 버튼 → 각 +1(누른 화면 주소로), 견적은 메인으로 이동해 view +1",
      async () => {
        const v = opened[0];
        await v.page.goto(`${BASE}/grout`, { waitUntil: "load" });
        add("/grout", "view");
        await waitSent(v, 6);
        const strip = v.page.locator('section[aria-label="견적 문의"]');
        await strip.getByRole("link", { name: /바로연결/ }).click();
        add("/grout", "tel");
        await strip.getByRole("link", { name: /카톡상담/ }).click();
        add("/grout", "kakao");
        await strip.getByRole("link", { name: /30초 무료 견적 문의/ }).click();
        await v.page.waitForURL((u) => u.pathname === "/");
        add("/grout", "quote");
        add("/", "view");
        const now = await settle();
        assert.deepEqual(v.errors, []);
        return show(now, "/grout|tel", "/grout|kakao", "/grout|quote", "/|view");
      },
    );

    await check(
      "휴대폰(390) 새 탭 → view · visit +1, 아래 고정 바 전화 · 카톡 · 견적 각 +1",
      async () => {
        const m = await visitor({ ua: IPHONE_UA, viewport: { width: 390, height: 844 } });
        opened.push(m);
        await m.page.goto(`${BASE}/kirby`, { waitUntil: "load" });
        add("/kirby", "view");
        add("/kirby", "visit");
        await settle();
        const bar = m.page.getByRole("region", { name: "빠른 상담" });
        await bar.getByRole("link", { name: /바로연결/ }).click();
        add("/kirby", "tel");
        await bar.getByRole("link", { name: /카톡상담/ }).click();
        add("/kirby", "kakao");
        await bar.getByRole("link", { name: /견적문의/ }).click();
        await m.page.waitForURL((u) => u.pathname === "/");
        add("/kirby", "quote");
        add("/", "view");
        const now = await settle();
        const sw = await m.page.evaluate(() => document.documentElement.scrollWidth);
        assert.ok(sw <= 390, `가로 넘침 ${sw}`);
        assert.deepEqual(m.errors, []);
        return show(
          now,
          "/kirby|view",
          "/kirby|visit",
          "/kirby|tel",
          "/kirby|kakao",
          "/kirby|quote",
          "/|view",
        );
      },
    );

    await check(
      "관리자 화면(/admin)에서는 보내지 않고, 관리자로 로그인한 기기는 공개 화면에서도 세지 않는다",
      async () => {
        const a = await visitor();
        opened.push(a);
        await adminLogin(a.page);
        await a.page.goto(`${BASE}/admin`, { waitUntil: "networkidle" });
        await a.page.goto(`${BASE}/admin/category-media`, { waitUntil: "networkidle" });
        await sleep(3500);
        assert.equal(a.sent.length, 0, `관리자 화면에서 보냄: ${bodies(a).join(",")}`);
        await a.page.goto(`${BASE}/newhome`, { waitUntil: "load" });
        await waitSent(a, 1);
        await post(BASE, { cookie: "wb_admin_session=anything" });
        const now = await settle();
        return `/admin 에서 보낸 수 0 · 로그인한 채 /newhome: 보냄 ${a.sent.length}번(${bodies(a).join(", ")}) → ${show(now, "/newhome|view", "/newhome|visit")} · 쿠키만 붙인 직접 요청도 안 셈`;
      },
    );

    await check(
      "세지 않음 ② Origin 이 사이트 주소와 다름(*.vercel.app · 실제 도메인 · 다른 사이트 · 없음)",
      async () => {
        for (const origin of [
          "https://wannabhomecare.vercel.app",
          "https://wannabhomecare.com",
          "https://evil.example",
          null,
        ])
          await post(BASE, { origin });
        const now = await settle({ quiet: 3000 });
        return `4가지 모두 204 · ${show(now, "/|view")}`;
      },
    );

    await check(
      "세지 않음 ③ 봇 · 자동화 UA(직접 7종 + HeadlessChrome 브라우저), 자동화 표시가 있는 브라우저는 아예 보내지 않음",
      async () => {
        for (const ua of BOT_UAS) await post(BASE, { ua });
        const h = await visitor({ ua: null });
        opened.push(h);
        const ua = await h.page.evaluate(() => navigator.userAgent);
        assert.match(ua, /HeadlessChrome/);
        await h.page.goto(`${BASE}/coating`, { waitUntil: "load" });
        await waitSent(h, 2);
        const w = await visitor({ webdriver: true });
        opened.push(w);
        await w.page.goto(`${BASE}/coating`, { waitUntil: "load" });
        assert.equal(await w.page.evaluate(() => navigator.webdriver), true);
        await sleep(4000);
        assert.equal(w.sent.length, 0, "자동화 브라우저가 보냄");
        const now = await settle({ quiet: 3000 });
        return `봇 UA 7종 204 · HeadlessChrome 브라우저 보냄 ${h.sent.length}번(서버가 안 셈) · webdriver 브라우저 보낸 수 0 → ${show(now, "/coating|view", "/coating|visit")}`;
      },
    );

    await check(
      "세지 않음 ④ 관리자 쿠키(위 항목에서 확인) · 본문이 틀림(300바이트 초과 · 모르는 종류 · JSON 아님)",
      async () => {
        await post(BASE, { raw: JSON.stringify({ p: "/" + "a".repeat(300), k: "view" }) });
        await post(BASE, { body: { p: "/", k: "submit" } });
        await post(BASE, { raw: "hello" });
        const now = await settle({ quiet: 3000 });
        return `3가지 모두 204 · ${show(now, "/|view")}`;
      },
    );

    await check("세지 않음 ⑤ 같은 IP 1분 60번 초과 → 65번 보내면 60만 셈", async () => {
      for (let i = 0; i < 65; i++)
        await post(BASE, { xff: "198.51.100.23", body: { p: "/privacy", k: "view" } });
      add("/privacy", "view", 60);
      const now = await settle({ timeout: 40000 });
      return `65번 모두 204 → ${show(now, "/privacy|view")}`;
    });

    await check(
      "대시보드 '방문 통계' 카드: 숫자 = DB, 기간 바꾸기, 390 에서 2칸 · 가로 넘침 없음",
      async () => {
        const now = await today();
        const sum = (kind) =>
          [...now].filter(([k]) => k.endsWith(`|${kind}`)).reduce((s, [, n]) => s + n, 0);
        const out = [];
        for (const [w, h] of [
          [1440, 1000],
          [390, 844],
        ]) {
          const a = await visitor({ viewport: { width: w, height: h } });
          opened.push(a);
          await adminLogin(a.page);
          await a.page.goto(`${BASE}/admin?range=today`, { waitUntil: "networkidle" });
          const card = a.page.locator("[data-visit-stats]");
          await card.waitFor();
          const num = async (label) =>
            Number(
              (await card.locator(`[data-visit-number="${label}"] dd`).innerText()).replace(
                /,/g,
                "",
              ),
            );
          assert.equal(await num("방문"), sum("visit"));
          assert.equal(await num("화면 조회"), sum("view"));
          assert.equal(await num("전화 버튼"), sum("tel"));
          assert.equal(await num("카톡 버튼"), sum("kakao"));
          assert.equal(await num("견적 버튼"), sum("quote"));
          const cols = await card
            .locator("dl")
            .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
          const sw = await a.page.evaluate(() => document.documentElement.scrollWidth);
          assert.ok(sw <= w, `가로 넘침 ${sw}`);
          if (w === 390) assert.equal(cols, 2, `390 에서 ${cols}칸`);
          if (SHOTS) await shotEl(a.page, "[data-visit-stats]", `step7-stats-card-test-${w}`);
          if (w === 1440) {
            await card.getByRole("link", { name: "최근 30일" }).click();
            await a.page.waitForURL((u) => u.searchParams.get("range") === "30d");
            await a.page
              .locator('[data-visit-stats] a[aria-current="page"]', { hasText: "최근 30일" })
              .waitFor();
          }
          assert.equal(a.sent.length, 0, "관리자 화면에서 보냄");
          assert.deepEqual(
            a.errors.filter((e) => !/Failed to load resource/.test(e)),
            [],
          );
          out.push(`${w}: ${cols}칸`);
        }
        return `오늘 방문 ${sum("visit")} · 조회 ${sum("view")} · 전화 ${sum("tel")} · 카톡 ${sum("kakao")} · 견적 버튼 ${sum("quote")} = 카드 숫자 · ${out.join(" · ")}`;
      },
    );

    await check("화면별 data-track 자리(자동화 브라우저 — 보내지 않음)", async () => {
      const pages = [
        "/",
        "/clean",
        "/aircon",
        "/kirby",
        "/grout",
        "/coating",
        "/newhome",
        "/privacy",
        "/no-such-page",
      ];
      const table = [];
      for (const [w, h] of [
        [390, 844],
        [1440, 1000],
      ]) {
        const v = await visitor({ webdriver: true, viewport: { width: w, height: h } });
        opened.push(v);
        for (const p of pages) {
          await v.page.goto(`${BASE}${p}`, { waitUntil: "load" });
          let menu = [];
          if (w === 390) {
            await v.page.getByRole("button", { name: "메뉴 열기" }).click();
            menu = await v.page
              .locator('[role="dialog"][aria-label="메뉴"] [data-track]')
              .evaluateAll((els) => els.map((e) => e.getAttribute("data-track")));
            await v.page.getByRole("button", { name: "메뉴 닫기" }).click();
          }
          const found = await v.page.locator("[data-track]").evaluateAll((els) =>
            els.map((e) => {
              const where = e.closest('[aria-label="빠른 상담"]')
                ? "아래 고정 바"
                : e.closest('aside[aria-label="빠른 이동"]')
                  ? "떠 있는 버튼"
                  : e.closest("header")
                    ? "헤더"
                    : e.closest("footer")
                      ? "푸터"
                      : e.closest('section[aria-label="견적 문의"]')
                        ? "위 견적 띠"
                        : e.closest("#quote-cta")
                          ? "아래 견적 띠"
                          : e.closest('section[aria-label="첫 화면"]')
                            ? "첫 화면"
                            : e.closest("#quote")
                              ? "30초 무료 견적"
                              : "본문";
              const r = e.getBoundingClientRect();
              const shown =
                r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden";
              return `${where}:${e.getAttribute("data-track")}${shown ? "" : "(숨김)"}`;
            }),
          );
          const all = [...found, ...menu.map((k) => `모바일 메뉴:${k}`)];
          const grouped = {};
          for (const x of all) {
            const [where, kind] = x.split(":");
            (grouped[where] ??= []).push(kind);
          }
          table.push({
            p,
            w,
            cell: Object.entries(grouped)
              .map(([k, v]) => `${k} ${v.join("·")}`)
              .join(" / "),
          });
        }
        assert.equal(v.sent.length, 0, "자동화 브라우저가 보냄");
      }
      const lines = pages.map(
        (p) =>
          `| ${p} | ${table.find((t) => t.p === p && t.w === 390).cell} | ${table.find((t) => t.p === p && t.w === 1440).cell} |`,
      );
      notes.push(
        `### 화면별 data-track 자리\n| 화면 | 390 | 1440 |\n| --- | --- | --- |\n${lines.join("\n")}`,
      );
      return `${pages.length}개 화면 × 2 너비 (표는 아래)`;
    });
  }
} finally {
  // ---------- 되돌리기: 시험 전 값으로(시험 중 실제 방문이 섞였으면 시험으로 올린 만큼만 뺀다) ----------
  await check("끝: 시험으로 올린 숫자를 시험 전 값으로 되돌림", async () => {
    await sleep(1500);
    const now = await today();
    const done = [];
    for (const [k, n] of inc) {
      const i = k.lastIndexOf("|");
      const path = k.slice(0, i);
      const kind = k.slice(i + 1);
      const cur = now.get(k) ?? 0;
      const pre = before.get(k);
      const target = cur === (pre ?? 0) + n ? (pre ?? 0) : Math.max(0, cur - n);
      if (cur !== (pre ?? 0) + n)
        notes.push(`${k}: 지금 ${cur} ≠ 시험 전 ${pre ?? 0} + 시험 ${n} → 시험분만 빼서 ${target}`);
      const q = `day=eq.${DAY}&path=eq.${encodeURIComponent(path)}&kind=eq.${kind}`;
      const r =
        pre === undefined && target === 0
          ? await fetch(`${supa}/rest/v1/page_stats?${q}`, { method: "DELETE", headers: H })
          : await fetch(`${supa}/rest/v1/page_stats?${q}`, {
              method: "PATCH",
              headers: { ...H, "content-type": "application/json" },
              body: JSON.stringify({ count: target }),
            });
      assert.ok(r.ok, `${k} 되돌리기 실패 ${r.status}`);
      done.push(`${k} ${cur}→${pre === undefined && target === 0 ? "줄 지움" : target}`);
    }
    const after = await today();
    assert.deepEqual([...after].sort(), [...before].sort(), "시험 전과 다름");
    notes.push(`되돌림: ${done.join(", ")}`);
    return `${inc.size}개 줄 되돌림 · 지금 오늘 줄 ${after.size}개 = 시험 전 ${before.size}개`;
  });
  if (SHOTS && !STAGE_ONLY) {
    await check("되돌린 뒤 대시보드 카드(캡처)", async () => {
      const a = await visitor({ viewport: { width: 1440, height: 1000 } });
      opened.push(a);
      await adminLogin(a.page);
      await a.page.goto(`${BASE}/admin?range=today`, { waitUntil: "networkidle" });
      await a.page.locator("[data-visit-stats]").waitFor();
      const empty = await a.page.locator("[data-visit-empty]").count();
      await shotEl(a.page, "[data-visit-stats]", `step7-stats-card-after-restore-1440`);
      return empty
        ? "빈 상태 문구 보임(아직 집계된 방문이 없습니다. 오늘부터 셉니다.)"
        : "숫자 보임(시험 전부터 있던 숫자)";
    });
  }
  for (const v of opened) await v.ctx.close().catch(() => {});
  await browser.close();
}

/** 전체 화면을 찍어 요소 자리만 잘라 낸다(390 에서 요소 캡처가 잘리는 문제를 피한다) */
async function shotEl(page, sel, name) {
  mkdirSync(SHOTS, { recursive: true });
  await page.locator(sel).scrollIntoViewIfNeeded();
  await sleep(400);
  const box = await page.locator(sel).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height };
  });
  // 위에 붙는 머리글이 요소를 덮지 않게 맨 위로 올린 뒤 전체를 찍는다(좌표는 문서 기준이라 그대로)
  await page.evaluate(() => scrollTo(0, 0));
  await sleep(400);
  const png = await page.screenshot({ fullPage: true });
  const img = sharp(png);
  const meta = await img.metadata();
  const left = Math.max(0, Math.floor(box.x));
  const top = Math.max(0, Math.floor(box.y));
  await img
    .extract({
      left,
      top,
      width: Math.min(meta.width - left, Math.ceil(box.w)),
      height: Math.min(meta.height - top, Math.ceil(box.h)),
    })
    .webp({ quality: 72 })
    .toFile(`${SHOTS}/${name}.webp`);
}

console.log("| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n" + rows.join("\n"));
console.log("\n" + notes.join("\n\n"));
process.exit(failed ? 1 : 0);
