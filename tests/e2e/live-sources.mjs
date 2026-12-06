/**
 * 실제 주소에서 '어디서 오셨나'가 보내는 값 확인 — 읽기만 한다(Phase 4c 3단계).
 *
 * - /api/visit 로 가는 요청은 브라우저 안에서 모두 가로채 204 로 답한다. 서버에 닿지 않으므로 실제 숫자는 그대로다.
 *   (sendBeacon 은 false 를 돌려주게 바꿔, 화면 코드가 fetch(keepalive)로 같은 본문을 보내게 한다 → 네트워크 기록에서 본문을 읽는다)
 * - 본문은 { p, k, s } 셋뿐, s 는 묶음 이름, p 는 경로만, 주소의 값 · 들어오기 전 주소는 없다. 쿠키 0, 콘솔 오류 0
 * - 견적 첫 질문만 골라 '답함' 본문을 본다(접수하지 않는다)
 * - canonical 에 ?utm_source= 가 붙지 않는다
 *
 * 실행: node tests/e2e/live-sources.mjs  (BASE_URL 기본 https://wannabhomecare.com)
 * 가로채기가 새지 않는지는 격리 서버에서 먼저 본다: BASE_URL=http://localhost:3200 SITE_CONTENT_NS=e2e node --env-file=.env.local tests/e2e/live-sources.mjs
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";

const BASE = (process.env.BASE_URL || "https://wannabhomecare.com").replace(/\/$/, "");
const CHROME_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const IPHONE_KAKAO_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.8.5";
const SECRET = "wbcheck";
const BUCKETS = new Set([
  "naver_search", "naver_ad", "naver_place", "naver_blog", "naver_other", "google", "google_ad", "daum",
  "instagram", "kakao", "youtube", "daangn", "facebook", "flyer", "direct", "other",
]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
const seen = []; // 네트워크에 나간 /api/visit 요청(모두 가로챔)
const routed = []; // 가로채 204 로 답한 요청의 본문

async function visitor({ ua = CHROME_UA, viewport = { width: 1280, height: 900 }, label }) {
  const ctx = await browser.newContext({ userAgent: ua, viewport, reducedMotion: "reduce" });
  // 서버에 닿지 않게: 이 주소로 가는 요청은 모두 여기서 끝낸다(먼저 걸어 둔다)
  await ctx.route(/\/api\/visit(\?|$)/, (route) => {
    routed.push({ label, url: route.request().url(), method: route.request().method(), body: route.request().postData() ?? "" });
    return route.fulfill({ status: 204, body: "" });
  });
  await ctx.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false, configurable: true });
    // sendBeacon 은 가로채기에 본문이 안 보여, 보내지 않고 false 를 돌려준다 → 화면 코드가 fetch(keepalive)로 보낸다
    navigator.sendBeacon = () => false;
    // 전화 · 카톡 링크는 열지 않는다(누른 수를 보내는지만 본다)
    window.addEventListener(
      "click",
      (e) => {
        const a = e.target instanceof Element ? e.target.closest("a[data-track='tel'], a[data-track='kakao']") : null;
        if (a) e.preventDefault();
      },
      true,
    );
  });
  const page = await ctx.newPage();
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/visit") seen.push(label);
  });
  page.on("pageerror", (e) => errors.push(`${label} ${String(e).slice(0, 160)}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${label} console ${m.text().slice(0, 160)}`));
  return { ctx, page, label };
}
const bodiesOf = (label) => routed.filter((r) => r.label === label).map((r) => JSON.parse(r.body));
async function waitBodies(label, pred, desc, timeout = 12000) {
  const end = Date.now() + timeout;
  while (!pred(bodiesOf(label)) && Date.now() < end) await sleep(100);
  assert.ok(pred(bodiesOf(label)), `${desc} — 받은 것: ${bodiesOf(label).map((b) => `${b.k}/${b.s}`).join(", ") || "없음"}`);
}
function assertClean(label, source) {
  const list = routed.filter((r) => r.label === label);
  assert.ok(list.length > 0, "보낸 요청이 없음");
  for (const r of list) {
    assert.equal(r.method, "POST");
    assert.equal(new URL(r.url).search, "", `요청 주소에 쿼리: ${r.url}`);
    assert.ok(!r.body.includes(SECRET) && !/utm|gclid|query=|referr/i.test(r.body), `본문에 주소의 값: ${r.body}`);
    assert.ok(Buffer.byteLength(r.body) <= 300);
    const b = JSON.parse(r.body);
    assert.deepEqual(Object.keys(b).sort(), ["k", "p", "s"], `본문 이름 ${Object.keys(b).join(",")}`);
    assert.ok(BUCKETS.has(b.s), `묶음 이름이 아님: ${b.s}`);
    assert.equal(b.s, source);
    assert.match(b.p, /^\/[a-z]*$/, `경로에 다른 값: ${b.p}`);
  }
  return list.length;
}

try {
  const v1 = await visitor({ label: "인스타그램" });
  await check("utm_source=instagram: 본문은 {p,k,s} · s=instagram · 다른 주소 값 없음", async () => {
    await v1.page.goto(`${BASE}/?utm_source=instagram&utm_medium=social&utm_campaign=${SECRET}`, { waitUntil: "load" });
    await waitBodies("인스타그램", (b) => b.some((x) => x.k === "visit") && b.some((x) => x.k === "view"), "view · visit");
    assert.equal(await v1.page.evaluate(() => sessionStorage.getItem("wb-src")), "instagram");
    const cookies = await v1.ctx.cookies(BASE);
    assert.equal(cookies.length, 0, `쿠키 ${cookies.map((c) => c.name).join(",")}`);
    return `본문 ${assertClean("인스타그램", "instagram")}개 · sessionStorage wb-src=instagram · 쿠키 0`;
  });
  await check("전화 버튼 · 견적 첫 질문 '답함'(접수하지 않음)", async () => {
    await v1.page.locator("[data-track='tel']:visible").first().click();
    await waitBodies("인스타그램", (b) => b.some((x) => x.k === "tel"), "tel");
    await v1.page.locator("#quote").scrollIntoViewIfNeeded();
    await v1.page.locator("#quote").getByRole("radio", { name: "줄눈" }).first().click();
    // 줄눈은 평수를 묻지 않는다(2026-12-05): 다음 질문은 주소
    await v1.page.locator("#quote h3").filter({ hasText: "작업할 주소" }).waitFor({ timeout: 8000 });
    await waitBodies("인스타그램", (b) => b.some((x) => x.k === "a:service"), "a:service");
    const kinds = bodiesOf("인스타그램").map((b) => b.k);
    return `보낸 종류 ${kinds.join(" · ")} · 본문 ${assertClean("인스타그램", "instagram")}개 모두 {p,k,s}`;
  });
  const v2 = await visitor({ label: "네이버 검색" });
  await check("네이버 검색에서 옴: s=naver_search · 검색어 없음", async () => {
    await v2.page.goto(`${BASE}/`, { referer: `https://m.search.naver.com/search.naver?query=${SECRET}`, waitUntil: "load" });
    await waitBodies("네이버 검색", (b) => b.some((x) => x.k === "visit"), "visit");
    return `본문 ${assertClean("네이버 검색", "naver_search")}개`;
  });
  const v3 = await visitor({ ua: IPHONE_KAKAO_UA, viewport: { width: 390, height: 844 }, label: "카카오톡 앱" });
  await check("카카오톡 앱 안 브라우저: s=kakao", async () => {
    await v3.page.goto(`${BASE}/clean`, { waitUntil: "load" });
    await waitBodies("카카오톡 앱", (b) => b.some((x) => x.k === "visit"), "visit");
    return `본문 ${assertClean("카카오톡 앱", "kakao")}개`;
  });
  await check("canonical 에 ?utm_source= 가 붙지 않음", async () => {
    const out = [];
    for (const path of ["/?utm_source=instagram&utm_campaign=x", "/clean?utm_source=naver_blog", "/grout?gclid=x"]) {
      const html = await (await fetch(`${BASE}${path}`)).text();
      const href = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
      assert.ok(href, `${path} canonical 없음`);
      assert.ok(!href.includes("?") && !/utm|gclid/.test(href), `${path} canonical ${href}`);
      out.push(href);
    }
    return out.join(" · ");
  });
  await check("/api/visit 요청은 모두 가로챔(서버에 닿은 요청 0) · 콘솔 오류 0", async () => {
    await sleep(1500);
    assert.equal(seen.length, routed.length, `나간 요청 ${seen.length} · 가로챈 요청 ${routed.length}`);
    assert.deepEqual(errors, []);
    return `나간 요청 ${seen.length} = 가로챈 요청 ${routed.length} · 콘솔 오류 0`;
  });
  for (const v of [v1, v2, v3]) await v.ctx.close();
} finally {
  await browser.close();
}
console.log(`실제 주소 ${BASE} — 어디서 오셨나(읽기만, /api/visit 은 가로챔)\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
process.exit(failed ? 1 : 0);
