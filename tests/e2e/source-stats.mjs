/**
 * 어디서 오셨나(Phase 4c 3단계) — 값을 쓰는 시험. 격리된 로컬 e2e 서버에서만 돈다(npm run test:e2e).
 *
 * 격리 서버(SITE_CONTENT_NS=e2e)는 방문 · 들어온 곳 숫자를 시험 날짜(2000-01-01)에만 올린다.
 * 실제 대시보드는 최근 30일만 읽으므로 실제 주소의 숫자는 건드리지 않는다. 시작 · 끝에 그 날짜 줄을 지우고 0줄인지 본다.
 * (2g 7-6 과 같은 방식: 자동화 표시를 지운 '일반 방문자' 브라우저로 열고, DB 숫자를 보고, 끝나면 시험 숫자를 되돌린다)
 *
 * 확인
 *  - 첫 화면에서 정한 묶음 이름만 sessionStorage 에 두고(쿠키 없음), 보내는 본문은 { p, k, s } 뿐이다
 *    (주소의 값 · 들어오기 전 주소 · 검색어 · 광고 값은 보내지 않는다)
 *  - 방문 · 전화 · 카톡 · 견적 버튼이 그 묶음으로 +1, 다른 화면으로 가도 묶음은 그대로
 *  - 견적 질문은 넘어갈 때 방문당 한 번(이전 → 다음 해도 1), 접수 뒤 서버가 '견적 접수' +1, 요청 행에는 들어온 곳이 없다
 *  - 네이버 검색 · 구글 광고 · 카카오톡 앱 · 직접 · 목록 밖 값('그 밖'), 세지 않는 경우(봇 · 관리자 쿠키 · 접수 위조)
 *  - 대시보드 '어디서 오셨나' = DB, '견적 문의 어디까지 가나' 20 미만 문구 · 20 이상 막대(질문 순서), '정확히 세는 주소' 6개 · 복사
 *  - canonical 에 ?utm_source= 가 붙지 않는다
 *
 * 실행: BASE_URL=http://localhost:3200 SITE_CONTENT_NS=e2e node --env-file=.env.local tests/e2e/source-stats.mjs
 *   E2E_SHOTS=<폴더>  대시보드 세 칸을 390 · 1440 으로 찍는다(시험 날짜 숫자만 보인다)
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { adminClient, assertWriteTarget, dropTestDayStats, E2E_PHONE, TEST_STATS_DAY, testDayStatCount, testQuoteIds } from "./lib/isolation.mjs";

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

const CHROME_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const IPHONE_KAKAO_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.8.5";
const GOOGLEBOT_UA = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
/** 이 글자들은 주소 · 들어오기 전 주소에만 넣는다. 서버로 가는 값 어디에도 있으면 안 된다 */
const SECRET = "wbsecret";
const BUCKETS = new Set([
  "naver_search", "naver_ad", "naver_place", "naver_blog", "naver_other", "google", "google_ad", "daum",
  "instagram", "kakao", "youtube", "daangn", "facebook", "flyer", "direct", "other",
]);
const TRACKING = [
  ["인스타그램 프로필", "instagram"],
  ["네이버 플레이스", "naver_place"],
  ["네이버 블로그", "naver_blog"],
  ["당근", "daangn"],
  ["카카오톡 채널", "kakao_channel"],
  ["문자/전단용", "flyer"],
];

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

// ---------- DB(시험 날짜만 읽는다) ----------
async function stats() {
  const [src, page] = await Promise.all([
    sb.from("source_stats").select("source, kind, count").eq("day", TEST_STATS_DAY),
    sb.from("page_stats").select("path, kind, count").eq("day", TEST_STATS_DAY),
  ]);
  if (src.error || page.error) throw new Error(`숫자 읽기 실패: ${(src.error ?? page.error).message}`);
  return {
    src: new Map(src.data.map((r) => [`${r.source}|${r.kind}`, r.count])),
    page: new Map(page.data.map((r) => [`${r.path}|${r.kind}`, r.count])),
  };
}
/** 'src:instagram|a:service' → ['src', 'instagram|a:service'](종류 이름에도 ':' 가 있어 첫 ':' 에서만 자른다) */
const splitKey = (k) => [k.slice(0, k.indexOf(":")), k.slice(k.indexOf(":") + 1)];
/** DB 숫자가 기대값이 될 때까지 기다린다(숫자는 응답 뒤에 올린다) */
async function waitStats(expect, timeout = 15000) {
  const end = Date.now() + timeout;
  let s;
  const got = (k) => {
    const [table, key] = splitKey(k);
    return s[table].get(key) ?? 0;
  };
  for (;;) {
    s = await stats();
    const bad = Object.entries(expect).filter(([k, v]) => got(k) !== v);
    if (!bad.length) return s;
    if (Date.now() > end) throw new Error(`숫자가 다름: ${bad.map(([k, v]) => `${k} ${got(k)}(기대 ${v})`).join(", ")}`);
    await sleep(300);
  }
}

// ---------- 브라우저 ----------
const browser = await chromium.launch();
const consoleErrors = [];
/** 자동화 표시를 지운 '일반 방문자' 브라우저. 보낸 본문(sendBeacon)과 Server Action 요청 본문을 적어 둔다 */
async function visitor({ ua = CHROME_UA, viewport = { width: 1280, height: 900 }, label = "방문자" } = {}) {
  const ctx = await browser.newContext({ userAgent: ua, viewport, reducedMotion: "reduce" });
  await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false, configurable: true }));
  // 전화 · 카톡은 실제로 열지 않는다(누른 수만 센다). window 캡처에서 기본 동작만 막고, 문서의 클릭 듣기는 그대로 둔다
  await ctx.addInitScript(() =>
    window.addEventListener(
      "click",
      (e) => {
        const a = e.target instanceof Element ? e.target.closest("a[data-track='tel'], a[data-track='kakao']") : null;
        if (a) e.preventDefault();
      },
      true,
    ),
  );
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
  // Server Action 요청의 FormData(이름 · 글자 값)를 적어 둔다 — 네트워크 기록에는 multipart 본문이 안 남는다
  const actions = [];
  await ctx.exposeFunction("__wbAction", (t) => actions.push(JSON.parse(t)));
  await ctx.addInitScript(() => {
    const orig = window.fetch;
    window.fetch = function (input, init) {
      try {
        const h = init?.headers;
        const keys = h instanceof Headers ? [...h.keys()] : Object.keys(h ?? {});
        if (keys.some((k) => k.toLowerCase() === "next-action") && init.body instanceof FormData) {
          const entries = [];
          for (const [k, v] of init.body.entries()) entries.push([k, typeof v === "string" ? v : "[파일]"]);
          window.__wbAction?.(JSON.stringify(entries));
        }
      } catch {
        // 기록만 못 한다
      }
      return orig.apply(this, arguments);
    };
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => consoleErrors.push(`${label} ${String(e).slice(0, 160)}`));
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(`${label} console ${m.text().slice(0, 160)}`));
  const responses = [];
  // 답: 204 · 쿠키 없음(본문은 sendBeacon 의 답이라 읽지 않는다 — 204 는 본문이 없다)
  page.on("response", async (res) => {
    if (new URL(res.url()).pathname !== "/api/visit") return;
    const h = await res.allHeaders();
    responses.push({ status: res.status(), setCookie: h["set-cookie"] ?? null });
  });
  if (process.env.E2E_DEBUG) {
    const t0 = Date.now();
    page.on("request", (r) => r.url().includes("/api/visit") && console.log(label, Date.now() - t0, "요청"));
    page.on("requestfinished", (r) => r.url().includes("/api/visit") && console.log(label, Date.now() - t0, "끝"));
    page.on("requestfailed", (r) => r.url().includes("/api/visit") && console.log(label, Date.now() - t0, "실패", r.failure()?.errorText));
    ctx.on("console", (m) => console.log(label, "콘솔", m.text().slice(0, 120)));
  }
  return { ctx, page, beacons, responses, actions };
}
const parsed = (v) => v.beacons.map((t) => JSON.parse(t));
async function waitBeacons(v, pred, desc, timeout = 10000) {
  const end = Date.now() + timeout;
  while (!pred(parsed(v)) && Date.now() < end) await sleep(100);
  assert.ok(pred(parsed(v)), `${desc} — 보낸 것: ${parsed(v).map((b) => `${b.k}/${b.s}`).join(", ") || "없음"}`);
}
/** 보낸 본문은 { p, k, s } 셋뿐, s 는 묶음 이름, p 는 경로만, 숨긴 글자 없음 */
function assertBodies(v, source) {
  assert.ok(v.beacons.length > 0, "보낸 본문이 없음");
  for (const t of v.beacons) {
    assert.ok(!t.includes(SECRET), `본문에 주소의 값이 들어감: ${t}`);
    assert.ok(Buffer.byteLength(t) <= 300, "300바이트 넘음");
    const b = JSON.parse(t);
    assert.deepEqual(Object.keys(b).sort(), ["k", "p", "s"], `본문 이름: ${Object.keys(b).join(",")}`);
    assert.ok(BUCKETS.has(b.s), `묶음 이름이 아님: ${b.s}`);
    if (source) assert.equal(b.s, source);
    assert.match(b.p, /^\/[a-z]*$/, `경로에 다른 값: ${b.p}`);
  }
  for (const r of v.responses) {
    assert.equal(r.status, 204, `답 ${r.status}`);
    assert.equal(r.setCookie, null, "쿠키를 만듦");
  }
}
async function noCookies(v) {
  const c = await v.ctx.cookies();
  assert.equal(c.length, 0, `쿠키 ${c.map((x) => x.name).join(",")}`);
}
async function adminLogin(page) {
  await page.goto(`${BASE}/admin/login`);
  await page.locator("#password").fill(PW);
  await page.getByRole("button").first().click();
  await page.waitForURL((u) => !u.pathname.startsWith("/admin/login"), { timeout: 15000 });
}
const pick = (page, name) => page.locator("#quote").getByRole("radio", { name, exact: false }).first().click();
const next = (page) => page.locator("#quote").getByRole("button", { name: "다음" }).click();
const prev = (page) => page.locator("#quote").getByRole("button", { name: "이전" }).click();
const question = (page, text) => page.locator("#quote h3").filter({ hasText: text }).waitFor({ timeout: 8000 });

const stamp = Date.now().toString().slice(-5);
const testName = `시험출처${stamp}`;
// 시험 전부터 있던 시험 번호 줄(사람이 넣은 시험 접수)은 세지도 지우지도 않는다(Phase 4h)
const KEEP = await testQuoteIds(sb);
async function dropTestQuotes() {
  const data = ((await sb.from("quote_requests").select("id, image_paths").eq("phone", E2E_PHONE).like("customer_name", "시험출처%")).data ?? []).filter((r) => !KEEP.has(r.id));
  const paths = (data ?? []).flatMap((r) => r.image_paths ?? []);
  if (paths.length) await sb.storage.from("request-images").remove(paths);
  if (data?.length) await sb.from("quote_requests").delete().in("id", data.map((r) => r.id));
}

try {
  const was = await testDayStatCount(sb);
  const dropped = await dropTestDayStats(sb);
  await check("시작: 시험 날짜 숫자 비우기", async () => `${TEST_STATS_DAY} · 있던 줄 ${Object.values(was).reduce((a, b) => a + b, 0)} → 지움 ${dropped}`);

  // 1) 인스타그램(utm_source) — 다른 주소 값(캠페인 · 광고 키워드)은 보내지 않는다
  const v1 = await visitor({ label: "인스타그램" });
  await check("첫 화면에서 묶음 이름 하나만 정해 둔다(utm_source=instagram, 쿠키 없음)", async () => {
    await v1.page.goto(`${BASE}/?utm_source=instagram&utm_medium=social&utm_campaign=${SECRET}-camp&n_keyword=${SECRET}-kw`, { waitUntil: "networkidle" });
    await waitBeacons(v1, (b) => b.some((x) => x.k === "visit") && b.some((x) => x.k === "view"), "view · visit");
    assert.equal(await v1.page.evaluate(() => sessionStorage.getItem("wb-src")), "instagram");
    const store = await v1.page.evaluate(() => JSON.stringify({ ...sessionStorage }));
    assert.ok(!store.includes(SECRET), "sessionStorage 에 주소의 값이 남음");
    await noCookies(v1);
    await waitStats({ "src:instagram|visit": 1, "page:/|visit": 1, "page:/|view": 1 });
    return `sessionStorage wb-src=instagram · 쿠키 0 · source_stats instagram 방문 1 · page_stats / 방문 1 · 조회 1`;
  });
  await check("다른 화면으로 가도 묶음 그대로, 방문은 한 번", async () => {
    await v1.page.goto(`${BASE}/clean`, { waitUntil: "networkidle" });
    await waitStats({ "page:/clean|view": 1, "src:instagram|visit": 1 });
    assert.equal(await v1.page.evaluate(() => sessionStorage.getItem("wb-src")), "instagram");
    return "/clean 조회 1 · instagram 방문 1 그대로";
  });
  await check("전화 · 카톡 · 견적 버튼이 그 묶음으로 +1", async () => {
    await v1.page.locator("[data-track='tel']:visible").first().click();
    await v1.page.locator("[data-track='kakao']:visible").first().click();
    await waitStats({ "src:instagram|tel": 1, "src:instagram|kakao": 1, "page:/clean|tel": 1, "page:/clean|kakao": 1 });
    await v1.page.locator("[data-track='quote']:visible").first().click();
    await waitStats({ "src:instagram|quote": 1 });
    return "instagram 전화 1 · 카톡 1 · 견적 버튼 1";
  });

  // 2) 견적: 질문을 넘어갈 때 방문당 한 번, 접수 뒤 서버가 +1, 요청 행에는 들어온 곳 없음
  await check("견적 질문 '답함'은 방문당 한 번(이전 → 다음 해도 1)", async () => {
    const page = v1.page;
    await page.waitForURL((u) => u.pathname === "/", { timeout: 10000 });
    await question(page, "어떤 서비스가 필요하세요?");
    // 평수를 묻는 길(새집증후군)로 '이전 → 다음'을 본다. 줄눈 · 에어컨청소 · 탄성코트는 평수를 묻지 않는다(2026-12-05)
    await pick(page, "새집증후군");
    await question(page, "컬비청소도 함께 알아보시나요");
    await pick(page, "아니오");
    await question(page, "공급 평수");
    await page.getByPlaceholder("예: 34평").fill("34평");
    await next(page);
    await question(page, "작업할 주소");
    await prev(page);
    await question(page, "공급 평수");
    await next(page);
    await question(page, "작업할 주소");
    await page.locator("#quote").getByRole("button", { name: "서울", exact: true }).click();
    await page.locator("#quote").getByRole("button", { name: "중구", exact: true }).click();
    await page.getByPlaceholder("아파트 이름, 동 · 호수").fill("시험아파트 101동 101호");
    await next(page);
    await question(page, "원하시는 날짜");
    await page.getByPlaceholder("예: 12월 8일").fill("날짜 미정");
    await next(page);
    await question(page, "성함과 휴대폰 번호");
    await page.getByPlaceholder("성함").fill(testName);
    await page.getByPlaceholder("010-0000-0000").fill(E2E_PHONE);
    await page.getByRole("checkbox", { name: /개인정보 수집/ }).check();
    await next(page);
    await question(page, "특이사항");
    await page.getByPlaceholder("예: 반려동물이 있어요").fill("시험 접수입니다");
    await page.locator("#quote").getByRole("button", { name: "견적 요청하기" }).click();
    await page.locator("#quote h3").filter({ hasText: "접수되었습니다" }).waitFor({ timeout: 20000 });
    const steps = ["service", "kirby", "area", "address", "date", "contact", "message"];
    await waitStats(Object.fromEntries([...steps.map((s) => [`src:instagram|a:${s}`, 1]), ["src:instagram|submit", 1]]));
    const s = await stats();
    const extra = [...s.src.keys()].filter((k) => k.includes("|a:") && !steps.some((x) => k.endsWith(`a:${x}`)));
    assert.deepEqual(extra, [], "넘어가지 않은 질문이 셈");
    return `새집증후군 길 질문 ${steps.length}개 각 1(공급 평수는 이전 → 다음 해도 1) · 견적 접수 1`;
  });
  await check("접수 요청에는 묶음 이름 하나만(src), 요청 행에는 들어온 곳 없음", async () => {
    // Server Action 은 FormData 이름 앞에 번호를 붙여 보낸다(예: _1_src)
    const sent = v1.actions.find((entries) => entries.some(([k]) => /^(?:_?\d+_)?payload$/.test(k)));
    assert.ok(sent, `접수 요청을 못 봄(Server Action ${v1.actions.length}번: ${v1.actions.map((a) => a.map(([k]) => k).join("/")).join(" · ")})`);
    const src = sent.filter(([k]) => /^(?:_?\d+_)?src$/.test(k));
    assert.deepEqual(src.map(([, v]) => v), ["instagram"]);
    assert.ok(!JSON.stringify(sent).includes(SECRET), "접수 요청에 주소의 값이 들어감");
    const names = sent.map(([k]) => k.replace(/^_?\d+_/, "")).filter((k) => !/^\d+$/.test(k));
    const { data, error } = await sb.from("quote_requests").select("*").eq("phone", E2E_PHONE).eq("customer_name", testName);
    assert.equal(error, null);
    assert.equal(data.length, 1, `시험 접수 ${data.length}건`);
    const row = data[0];
    // 이름 조각으로 본다(preferred_date 의 'referr' 같은 우연은 빼고)
    const cols = Object.keys(row).filter((k) => k.split("_").some((w) => /^(source|src|utm|referrer|referer|channel|campaign|inflow)$/i.test(w)));
    assert.deepEqual(cols, [], `들어온 곳 열이 있음: ${cols.join(",")}`);
    assert.ok(!/instagram|wbsecret/i.test(JSON.stringify(row)), "요청 행에 들어온 곳 값이 있음");
    assert.equal(row.visible_on_board, false, "격리 서버 시험 접수는 공개 목록에 안 보임");
    assertBodies(v1, "instagram");
    return `접수 요청 이름 ${[...new Set(names)].join(" · ")} — 들어온 곳은 src=instagram 하나 · 요청 행 열 ${Object.keys(row).length}개 중 들어온 곳 0 · 보낸 본문 ${v1.beacons.length}개 모두 {p,k,s}`;
  });
  await dropTestQuotes();

  // 3) 다른 들어온 곳
  const v2 = await visitor({ label: "네이버 검색" });
  await check("네이버 검색에서 옴(들어오기 전 주소는 보내지 않음)", async () => {
    await v2.page.goto(`${BASE}/`, { referer: `https://m.search.naver.com/search.naver?query=${SECRET}`, waitUntil: "networkidle" });
    await waitBeacons(v2, (b) => b.some((x) => x.k === "visit"), "visit");
    assertBodies(v2, "naver_search");
    await noCookies(v2);
    await waitStats({ "src:naver_search|visit": 1 });
    return "naver_search 방문 1";
  });
  const v3 = await visitor({ label: "구글 광고" });
  await check("구글 광고 표시(gclid)", async () => {
    await v3.page.goto(`${BASE}/?gclid=${SECRET}-gclid`, { waitUntil: "networkidle" });
    await waitBeacons(v3, (b) => b.some((x) => x.k === "visit"), "visit");
    assertBodies(v3, "google_ad");
    await waitStats({ "src:google_ad|visit": 1 });
    return "google_ad 방문 1";
  });
  const v4 = await visitor({ ua: IPHONE_KAKAO_UA, viewport: { width: 390, height: 844 }, label: "카카오톡 앱" });
  await check("카카오톡 앱 안 브라우저(들어오기 전 주소 없음)", async () => {
    await v4.page.goto(`${BASE}/grout`, { waitUntil: "networkidle" });
    await waitBeacons(v4, (b) => b.some((x) => x.k === "visit"), "visit");
    assertBodies(v4, "kakao");
    await waitStats({ "src:kakao|visit": 1 });
    return "kakao 방문 1";
  });
  const v5 = await visitor({ label: "직접" });
  await check("직접 들어옴 · 목록 밖 값은 '그 밖' · 접수 위조는 세지 않음", async () => {
    await v5.page.goto(`${BASE}/`, { waitUntil: "networkidle" });
    await waitBeacons(v5, (b) => b.some((x) => x.k === "visit"), "visit");
    assertBodies(v5, "direct");
    await waitStats({ "src:direct|visit": 1 });
    const post = (body) =>
      v5.page.evaluate((b) => fetch("/api/visit", { method: "POST", body: b, headers: { "content-type": "text/plain" } }).then((r) => r.status), JSON.stringify(body));
    assert.equal(await post({ p: "/", k: "submit", s: "direct" }), 204);
    assert.equal(await post({ p: "/", k: "a:nothing", s: "direct" }), 204);
    assert.equal(await post({ p: "/", k: "tel", s: `https://evil.example/?q=${SECRET}` }), 204);
    await waitStats({ "src:other|tel": 1, "src:direct|visit": 1 });
    await sleep(1500);
    const s = await stats();
    assert.equal(s.src.get("direct|submit") ?? 0, 0, "submit 을 /api/visit 로 올림");
    assert.equal([...s.src.keys()].filter((k) => k.includes("nothing")).length, 0);
    return "direct 방문 1 · 목록 밖 s → other 전화 1 · /api/visit 의 submit · 모르는 질문은 안 셈";
  });
  await check("세지 않는 경우: 봇 UA · 관리자 쿠키", async () => {
    const before = await stats();
    const bot = await visitor({ ua: GOOGLEBOT_UA, label: "봇" });
    await bot.page.goto(`${BASE}/`, { waitUntil: "networkidle" });
    await waitBeacons(bot, (b) => b.some((x) => x.k === "visit"), "봇 브라우저도 보내기는 함");
    const adm = await visitor({ label: "관리자" });
    await adminLogin(adm.page);
    await adm.page.goto(`${BASE}/?utm_source=daangn`, { waitUntil: "networkidle" });
    await waitBeacons(adm, (b) => b.some((x) => x.k === "visit"), "관리자 브라우저도 보내기는 함");
    await sleep(2500);
    const after = await stats();
    for (const k of ["direct|visit", "daangn|visit"]) assert.equal(after.src.get(k) ?? 0, before.src.get(k) ?? 0, `${k} 가 셈`);
    assert.equal(after.page.get("/|visit"), before.page.get("/|visit"), "page_stats 방문이 셈");
    await bot.ctx.close();
    await adm.ctx.close();
    return `봇 보냄 ${bot.responses.length}번 · 관리자 보냄 ${adm.responses.length}번 → 숫자 그대로`;
  });

  // 4) canonical
  await check("canonical 에 ?utm_source= 가 붙지 않음", async () => {
    const out = [];
    for (const path of ["/?utm_source=instagram&utm_campaign=x", "/clean?utm_source=naver_blog", "/grout?gclid=x"]) {
      const html = await (await fetch(`${BASE}${path}`)).text();
      const href = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
      assert.ok(href, `${path} canonical 없음`);
      assert.ok(!href.includes("?") && !/utm|gclid/.test(href), `${path} canonical ${href}`);
      out.push(new URL(href).pathname);
    }
    return `canonical 경로 ${out.join(" · ")}(쿼리 없음)`;
  });

  // 5) 대시보드
  const expectLines = [
    ["instagram", [1, 1, 1, 1, 1]],
    ["naver_search", [1, 0, 0, 0, 0]],
    ["google_ad", [1, 0, 0, 0, 0]],
    ["kakao", [1, 0, 0, 0, 0]],
    ["direct", [1, 0, 0, 0, 0]],
    ["other", [0, 1, 0, 0, 0]],
  ];
  const adminView = async (width) => {
    const ctx = await browser.newContext({
      viewport: { width, height: width < 600 ? 844 : 900 },
      ...(width < 600 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
      reducedMotion: "reduce",
    });
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => consoleErrors.push(`대시보드 ${width} ${String(e).slice(0, 160)}`));
    page.on("console", (m) => m.type() === "error" && consoleErrors.push(`대시보드 ${width} console ${m.text().slice(0, 160)}`));
    await adminLogin(page);
    return { ctx, page };
  };
  const a1440 = await adminView(1440);
  const openDash = async (page) => {
    await page.goto(`${BASE}/admin?range=today`);
    await page.locator("main [data-dash='recent']").waitFor({ timeout: 20000 });
  };
  await check("대시보드 '어디서 오셨나' = DB(방문 많은 순, 0 인 줄 숨김)", async () => {
    await openDash(a1440.page);
    const order = await a1440.page.locator("main [data-dash]").evaluateAll((els) => els.map((e) => e.getAttribute("data-dash")));
    const at = (k) => order.indexOf(k);
    assert.ok(at("visits") >= 0 && at("visits") < at("sources") && at("sources") < at("funnel") && at("funnel") < at("links") && at("links") < at("recent"), `순서 ${order.join(" → ")}`);
    const got = await a1440.page.locator("main [data-source-row]").evaluateAll((trs) =>
      trs.map((tr) => [tr.getAttribute("data-source-row"), [...tr.querySelectorAll("td")].map((td) => Number(td.textContent.replace(/,/g, "")))]),
    );
    assert.deepEqual(got, expectLines);
    const heads = await a1440.page.locator("main [data-source-stats] thead th").allTextContents();
    assert.deepEqual(heads.map((t) => t.trim()), ["들어온 곳", "방문", "전화", "카톡", "견적 버튼", "견적 접수"]);
    const names = await a1440.page.locator("main [data-source-row] th").allTextContents();
    return `${names.join(" · ")} · 순서 ${order.join(" → ")}`;
  });
  await check("'견적 문의 어디까지 가나': 첫 질문 20 미만이면 '아직 숫자가 적습니다.'", async () => {
    const few = a1440.page.locator("main [data-funnel-few]");
    assert.match(await few.textContent(), /^아직 숫자가 적습니다\./);
    assert.equal(await a1440.page.locator("main [data-funnel-step]").count(), 0);
    return (await few.textContent()).trim();
  });
  await check("'정확히 세는 주소' 6개 · 안내 문장 · 복사", async () => {
    const box = a1440.page.locator("main [data-tracking-links]");
    assert.ok(
      (await box.textContent()).includes(
        "인스타그램 · 당근 · 카카오톡 앱에서 들어오면 어디서 왔는지 알 수 없을 때가 많습니다. 프로필에 이 주소를 넣어 두면 정확히 셉니다.",
      ),
    );
    const items = box.locator("[data-tracking-link]");
    assert.equal(await items.count(), 6);
    for (let i = 0; i < TRACKING.length; i++) {
      const [label, utm] = TRACKING[i];
      const li = items.nth(i);
      assert.equal(await li.getAttribute("data-tracking-link"), utm);
      assert.ok((await li.textContent()).startsWith(label), `${utm} 이름`);
      const url = `https://wannabhomecare.com/?utm_source=${utm}`;
      assert.equal((await li.locator("code").textContent()).trim(), url);
      await li.getByRole("button", { name: `${label} 주소 복사` }).click();
      await li.getByRole("button", { name: `${label} 주소 복사` }).filter({ hasText: "복사함" }).waitFor({ timeout: 3000 });
      assert.equal(await a1440.page.evaluate(() => navigator.clipboard.readText()), url);
    }
    return TRACKING.map(([, u]) => u).join(" · ");
  });
  // 20 이상: 시험 날짜에 '문자 · 전단' 숫자를 넣어 막대를 본다(시험 날짜 줄이라 끝나면 지운다)
  const seed = { "a:service": 24, "a:area": 20, "a:address": 18, "a:date": 15, "a:contact": 12, "a:message": 10, submit: 7 };
  await check("'견적 문의 어디까지 가나': 20 이상이면 질문 순서대로 막대, 마지막에 접수", async () => {
    const { error } = await sb
      .from("source_stats")
      .upsert(Object.entries(seed).map(([kind, count]) => ({ day: TEST_STATS_DAY, source: "flyer", kind, count })), { onConflict: "day,source,kind" });
    assert.equal(error, null);
    await openDash(a1440.page);
    const steps = await a1440.page.locator("main [data-funnel-step]").evaluateAll((els) =>
      els.map((e) => [e.getAttribute("data-funnel-step"), Number(e.lastElementChild.textContent.replace(/,/g, ""))]),
    );
    assert.deepEqual(steps, [
      ["service", 25],
      ["kirby", 1],
      ["area", 21],
      ["address", 19],
      ["date", 16],
      ["contact", 13],
      ["message", 11],
      ["submit", 8],
    ]);
    assert.equal(await a1440.page.locator("main [data-funnel-few]").count(), 0);
    // '문자 · 전단' 줄: 방문 0 이어도 접수가 있으면 보인다
    const flyer = await a1440.page.locator("main [data-source-row='flyer'] td").allTextContents();
    assert.deepEqual(flyer.map(Number), [0, 0, 0, 0, 7]);
    return steps.map(([k, n]) => `${k} ${n}`).join(" → ");
  });
  await check("대시보드 세 칸 axe(serious · critical 0)", async () => {
    const r = await new AxeBuilder({ page: a1440.page }).include("main [data-source-stats]").include("main [data-funnel]").include("main [data-tracking-links]").analyze();
    const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    assert.deepEqual(bad.map((v) => `${v.id}(${v.nodes.length})`), []);
    return `위반 ${r.violations.length}개(serious · critical 0)`;
  });
  if (SHOTS) {
    for (const k of ["sources", "funnel", "links"]) await a1440.page.locator(`main [data-dash='${k}']`).screenshot({ path: `${SHOTS}/${k}-1440.png` });
  }
  const a390 = await adminView(390);
  await check("390: 표가 가로로 넘치지 않음 · 막대 · 주소 줄바꿈", async () => {
    await openDash(a390.page);
    const over = await a390.page.evaluate(() =>
      ["[data-source-stats]", "[data-funnel]", "[data-tracking-links]"].map((sel) => {
        const el = document.querySelector(`main ${sel}`);
        const wide = [...el.querySelectorAll("*")].filter((c) => c.scrollWidth > c.clientWidth + 1 && getComputedStyle(c).overflowX !== "visible");
        return [sel, el.getBoundingClientRect().right <= window.innerWidth + 0.5, wide.length];
      }),
    );
    for (const [sel, fits, scrollers] of over) {
      assert.ok(fits, `${sel} 이 화면 밖으로`);
      assert.equal(scrollers, 0, `${sel} 안에 가로 스크롤`);
    }
    assert.equal(await a390.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "페이지 가로 넘침");
    if (SHOTS) for (const k of ["sources", "funnel", "links"]) await a390.page.locator(`main [data-dash='${k}']`).screenshot({ path: `${SHOTS}/${k}-390.png` });
    return "세 칸 모두 화면 안 · 가로 스크롤 0";
  });
  await check("콘솔 오류 0", async () => {
    assert.deepEqual(consoleErrors, []);
    return "방문자 7개 · 대시보드 390 · 1440";
  });
  for (const v of [v1, v2, v3, v4, v5, a1440, a390]) await v.ctx.close();
} catch (e) {
  failed = true;
  rows.push(`| 실행 | 실패 | ${String(e?.message ?? e).split("\n")[0].slice(0, 300)} |`);
} finally {
  await browser.close();
  await dropTestQuotes().catch(() => {});
  const n = await dropTestDayStats(sb).catch(() => -1);
  const left = await testDayStatCount(sb);
  const q = { count: ((await sb.from("quote_requests").select("id").eq("phone", E2E_PHONE).like("customer_name", "시험출처%")).data ?? []).filter((r) => !KEEP.has(r.id)).length };
  const ok = Object.values(left).every((v) => v === 0) && (q.count ?? 0) === 0;
  rows.push(`| 끝: 시험 숫자 되돌림 · 시험 접수 지움 | ${ok ? "통과" : "실패"} | 시험 날짜 줄 지움 ${n} · 남음 ${Object.entries(left).map(([t, v]) => `${t} ${v}`).join(" · ")} · 시험 접수 ${q.count ?? "?"} |`);
  if (!ok) failed = true;
  console.log(`\n어디서 오셨나(${BASE})\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
  process.exit(failed ? 1 : 0);
}
