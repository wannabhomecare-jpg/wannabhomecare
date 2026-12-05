/**
 * 작업 사례(Phase 4c 5단계) — 값을 쓰는 시험. 격리된 로컬 e2e 서버에서만 돈다(npm run test:e2e).
 * 격리 서버는 시험 표시 줄(is_test=true)만 만들고 읽는다. 실제 배포는 is_test=false 만 읽으므로 실제 주소에 보이지 않는다.
 * 사진은 코드로 만든 단색 그림이다(고객 사진이 아니다).
 *
 * 확인
 *  - 0건: /cases 404 · 푸터 링크 · 카테고리 구역 · 사이트맵에 흔적 없음
 *  - 13장을 고르면 12장만 받음
 *  - 사진 2장(하나는 2400px JPEG + 기기 정보) → 긴 변 1600 이하 WebP · 사진 정보 없음 · 순서 바꾸기 · 전/후
 *  - 제목 미리 채우기 · 작업한 달 기본값(이번 달)
 *  - 체크 없이 공개 안 됨(화면 · 서버 둘 다), 임시 저장은 공개 화면에 안 보임
 *  - 공개 → /cases · 글 · 카테고리 구역 · 푸터 링크 · 사이트맵에 보임(다른 서비스 카테고리 · 메인 · 헤더는 그대로)
 *  - 글: 전 · 후 표시 · 크게 보기 · 견적 버튼(서비스 미리 선택) · 빵부스러기 · OG · canonical · 후기/평점 구조화 데이터 없음
 *  - 방문 통계: 글을 열면 '/cases' 한 줄로 센다
 *  - 시험 중간에 실제 주소의 /cases 가 404(읽기만)
 *  - 서비스별 고르기(다른 서비스 사례 하나를 더 넣어서)
 *  - 고치기(제목 · 순서) → 반영, 비공개 → 모두 사라지고 404, 지우기 → 줄 0 · 저장소 사진 0
 *  - /cases · 글 390 · 768 · 1440 캡처, 콘솔 오류 0, axe serious · critical 0
 * 실행: BASE_URL=http://localhost:3200 SITE_CONTENT_NS=e2e node --env-file=.env.local tests/e2e/admin-cases.mjs
 *   E2E_SHOTS=<폴더> 캡처
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import sharp from "sharp";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { adminClient, assertWriteTarget, caseState, dropTestCases, TEST_STATS_DAY } from "./lib/isolation.mjs";

const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
await assertWriteTarget(BASE);
const PW = process.env.ADMIN_PASSWORD;
if (!PW) {
  console.error("ADMIN_PASSWORD 가 없어 멈춤");
  process.exit(2);
}
const LIVE = "https://wannabhomecare.com";
const SHOTS = process.env.E2E_SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const sb = adminClient();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const kstMonth = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 7);
const monthText = (m) => `${Number(m.slice(0, 4))}년 ${Number(m.slice(5))}월`;
const CHROME_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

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

// ---------- 시험 사진(코드로 만든 단색 그림) ----------
const solid = (width, height, [r, g, b]) => sharp({ create: { width, height, channels: 3, background: { r, g, b } } });
const BEFORE_JPG = await solid(2400, 1800, [176, 190, 205])
  .jpeg({ quality: 80 })
  .withExif({ IFD0: { Make: "E2E", Model: "TestCamera", Copyright: "e2e test image" } })
  .toBuffer();
const AFTER_PNG = await solid(1200, 900, [214, 228, 240]).png().toBuffer();
const PHOTOS = [
  { name: "e2e-before.jpg", mimeType: "image/jpeg", buffer: BEFORE_JPG },
  { name: "e2e-after.png", mimeType: "image/png", buffer: AFTER_PNG },
];
const THIRTEEN = await Promise.all(
  Array.from({ length: 13 }, async (_, i) => ({
    name: `e2e-${i + 1}.png`,
    mimeType: "image/png",
    buffer: await solid(160, 120, [120 + i * 8, 160, 200 - i * 6]).png().toBuffer(),
  })),
);

// ---------- 공개 화면(서버 HTML) ----------
async function get(path) {
  const r = await fetch(`${BASE}${path}`, { redirect: "manual", cache: "no-store" });
  return { status: r.status, html: await r.text() };
}
/** 저장 직후 첫 요청은 예전 화면이 나갈 수 있어, 조건이 맞을 때까지 다시 연다 */
async function waitFor(fn, desc, timeout = 45000) {
  const end = Date.now() + timeout;
  let last = "";
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch (e) {
      last = String(e?.message ?? e);
    }
    await sleep(700);
  }
  throw new Error(`${desc} — 시간 초과${last ? ` (${last.slice(0, 120)})` : ""}`);
}
const footerOf = (html) => html.match(/<footer[\s\S]*?<\/footer>/)?.[0] ?? "";
const headerOf = (html) => html.match(/<header[\s\S]*?<\/header>/)?.[0] ?? "";
const PUBLIC = ["/", "/clean", "/aircon", "/grout", "/privacy", "/terms"];

/** 0건 상태: 어디에도 흔적이 없다 */
async function expectNoTrace(no) {
  const list = await waitFor(async () => {
    const r = await get("/cases");
    return r.status === 404 ? r : null;
  }, "/cases 404");
  assert.ok(!/<link rel="canonical"[^>]*\/cases"/.test(list.html) && list.html.includes("찾을 수 없음 (404)"), "404 화면에 목록의 제목 · canonical");
  if (no) await waitFor(async () => (await get(`/cases/${no}`)).status === 404, `/cases/${no} 404`);
  for (const p of PUBLIC) {
    await waitFor(async () => {
      const r = await get(p);
      return r.status === 200 && !r.html.includes('href="/cases') && !r.html.includes("data-recent-cases") && !r.html.includes("data-case-card");
    }, `${p} 에 작업 사례 흔적 없음`);
  }
  await waitFor(async () => {
    const r = await get("/sitemap.xml");
    return r.status === 200 && !r.html.includes("/cases");
  }, "사이트맵에 작업 사례 없음");
  const nf = await get(`/no-such-page-${Date.now()}`);
  assert.equal(nf.status, 404);
  assert.ok(!nf.html.includes('href="/cases'), "404 화면에 작업 사례 링크");
  return `/cases 404${no ? ` · /cases/${no} 404` : ""} · ${PUBLIC.join(" ")} 링크 · 구역 · 카드 0 · 사이트맵 0 · 404 화면 링크 0`;
}

// ---------- 브라우저 ----------
const browser = await chromium.launch();
async function open(width, { mobile = width < 600, admin = false, ua } = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height: mobile ? 844 : 900 },
    ...(mobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
    ...(ua ? { userAgent: ua } : {}),
    reducedMotion: "reduce",
  });
  if (ua) await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false, configurable: true }));
  const page = await ctx.newPage();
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
/** 아래까지 내려 늦게 불러오는 사진을 모두 불러온 뒤 맨 위로 */
async function loadAll(page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 500) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 20000 });
}
async function status(page, text) {
  await page.locator("[data-case-status]").filter({ hasText: text }).waitFor({ timeout: 30000 });
}
async function dbCase(id) {
  const { data, error } = await sb.from("cases").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}
async function folderFiles(id) {
  const { data, error } = await sb.storage.from("site-media").list(`cases/${id}`, { limit: 100 });
  if (error) throw new Error(error.message);
  return (data ?? []).filter((f) => f.id !== null).map((f) => `cases/${id}/${f.name}`);
}
async function pageStat(path, kind) {
  const { data } = await sb.from("page_stats").select("count").eq("day", TEST_STATS_DAY).eq("path", path).eq("kind", kind).maybeSingle();
  return data?.count ?? 0;
}

const T0 = Date.now();
const MONTH = kstMonth();
let caseId = null;
let caseNo = null;
let extra = null; // 서비스별 고르기 확인용으로 잠시 넣는 다른 서비스 사례
let title = "";
let serviceName = "";
let realBefore = null;
try {
  const st = await caseState(sb);
  assert.equal(st.testRows, 0, "시작 전 시험 사례가 남아 있음");
  realBefore = { rows: st.realRows, files: st.realFiles };

  await check("0건: /cases 404 · 푸터 · 카테고리 · 사이트맵 · 404 화면에 흔적 없음", () => expectNoTrace(null));

  const ad = await open(390, { admin: true });
  const page = ad.page;

  await check("관리자 목록(빈 상태) · 메뉴 '사이트 설정 › 작업 사례'", async () => {
    await page.goto(`${BASE}/admin/cases`);
    await page.locator("[data-case-empty]").waitFor();
    const nav = await page.locator('a[href="/admin/cases"]').count();
    assert.ok(nav >= 1, "관리자 메뉴에 작업 사례 없음");
    await axe(page, "관리자 목록 390");
    return `빈 목록 안내 · 메뉴 링크 ${nav}개`;
  });

  await check("사진 13장을 고르면 12장만 받고 안내(저장 안 함)", async () => {
    await page.locator("[data-case-new]").click();
    await page.waitForURL(/\/admin\/cases\/new$/);
    await page.locator("[data-case-editor]").waitFor();
    await page.locator("[data-case-photo-input]").setInputFiles(THIRTEEN);
    await status(page, "12장만 넣었습니다");
    assert.equal(await page.locator("[data-case-photo]").count(), 12);
    assert.equal(await page.locator("[data-case-photo-input]").isDisabled(), true, "12장이면 더 고를 수 없어야 함");
    assert.equal((await caseState(sb)).testRows, 0, "고르기만 했는데 줄이 생김");
    return "12장 · 더 고르기 막힘 · DB 줄 0";
  });

  await check("새 사례: 사진 2장 · 전/후 · 순서 바꾸기 · 제목 미리 채우기 · 이번 달 기본값", async () => {
    await page.goto(`${BASE}/admin/cases/new`);
    await page.locator("[data-case-editor]").waitFor();
    assert.equal(await page.locator("[data-case-month]").inputValue(), MONTH, "작업한 달 기본값");
    await page.locator("[data-case-photo-input]").setInputFiles(PHOTOS);
    await page.locator("[data-case-photo]").nth(1).waitFor({ timeout: 20000 });
    await page.locator('[data-case-photo="0"] [data-kind="before"]').click();
    await page.locator('[data-case-photo="1"] [data-kind="after"]').click();
    const kindOf = (i) => page.locator(`[data-case-photo="${i}"] [aria-checked="true"]`).getAttribute("data-kind");
    await page.getByRole("button", { name: "사진 2 앞으로" }).click();
    assert.deepEqual([await kindOf(0), await kindOf(1)], ["after", "before"], "앞으로 옮기기");
    await page.getByRole("button", { name: "사진 2 앞으로" }).click();
    assert.deepEqual([await kindOf(0), await kindOf(1)], ["before", "after"], "다시 옮기기");
    await page.locator("[data-case-service]").selectOption("clean");
    serviceName = (await page.locator('[data-case-service] option[value="clean"]').textContent()).trim();
    const region = page.locator("[data-case-region]");
    await region.getByRole("button", { name: "서울", exact: true }).click();
    await region.getByRole("button", { name: "강남구", exact: true }).click();
    await page.locator("[data-case-area]").fill("32");
    await page.locator("[data-case-building]").selectOption("아파트");
    title = await page.locator("[data-case-title]").inputValue();
    assert.equal(title, `강남구 32평 ${serviceName}`, "제목 미리 채우기");
    await page.locator("[data-case-body]").fill("시험 설명 첫 줄입니다.\n시험 설명 둘째 줄입니다.");
    assert.equal(await page.locator("[data-case-body]").getAttribute("placeholder"), "어떤 상태였고 무엇을 했는지 두세 줄이면 충분합니다.");
    return `제목 '${title}' · 달 ${MONTH} · 전/후 · 순서 바꾸기 두 번`;
  });

  await check("체크 없이(또는 하나만) 공개하기 → 안 됨, 줄도 안 생김", async () => {
    await page.locator("[data-case-publish]").click();
    await status(page, "공개하려면 아래 두 가지를 확인해 주세요.");
    await page.locator('[data-case-consent="0"]').check();
    await page.locator("[data-case-publish]").click();
    await status(page, "공개하려면 아래 두 가지를 확인해 주세요.");
    assert.equal((await caseState(sb)).testRows, 0);
    await page.locator('[data-case-consent="0"]').uncheck();
    return "체크 0개 · 1개 모두 거절 · DB 줄 0";
  });

  await check("임시 저장 → 줄(비공개) · 사진 2장(WebP · 긴 변 1600 이하 · 사진 정보 없음) · 공개 화면에 안 보임", async () => {
    await page.locator("[data-case-draft]").click();
    await page.waitForURL(/\/admin\/cases\/[0-9a-f-]{36}\?saved=draft$/, { timeout: 60000 });
    caseId = new URL(page.url()).pathname.split("/").pop();
    await status(page, "임시 저장했습니다.");
    const row = await dbCase(caseId);
    caseNo = row.no;
    assert.equal(row.is_test, true, "격리 서버는 시험 표시 줄만 만든다");
    assert.equal(row.published, false);
    assert.equal(row.title, title);
    assert.equal(row.work_month, MONTH);
    assert.equal(row.area_label, "32평");
    assert.equal(row.building, "아파트");
    assert.equal(row.body, "시험 설명 첫 줄입니다.\n시험 설명 둘째 줄입니다.");
    assert.deepEqual(row.photos.map((p) => p.kind), ["before", "after"]);
    assert.deepEqual(row.photos.map((p) => p.alt), [`${title} 작업 전 사진 1`, `${title} 작업 후 사진 2`]);
    const files = await folderFiles(caseId);
    assert.equal(files.length, 2, `저장소 사진 ${files.length}장`);
    const sizes = [];
    for (const p of row.photos) {
      assert.ok(files.includes(p.path), `목록에 없는 사진 ${p.path}`);
      const { data, error } = await sb.storage.from("site-media").download(p.path);
      if (error) throw new Error(error.message);
      const meta = await sharp(Buffer.from(await data.arrayBuffer())).metadata();
      assert.equal(meta.format, "webp");
      assert.ok(Math.max(meta.width, meta.height) <= 1600, `긴 변 ${Math.max(meta.width, meta.height)}`);
      assert.deepEqual([meta.width, meta.height], [p.width, p.height], "DB 의 크기와 파일이 다름");
      assert.ok(!meta.exif && !meta.xmp && !meta.iptc, "사진 정보(EXIF · XMP · IPTC)가 남아 있음");
      sizes.push(`${meta.width}×${meta.height}`);
    }
    assert.deepEqual(sizes, ["1600×1200", "1200×900"], "2400px 는 1600 으로 줄고 1200px 는 그대로");
    await expectNoTrace(caseNo);
    return `no ${caseNo} · is_test · 비공개 · 사진 ${sizes.join(" · ")} WebP · EXIF 없음 · 공개 화면 흔적 0`;
  });

  await check("서버도 확인: 체크 값을 false 로 바꿔 보내면 공개 안 됨", async () => {
    let tampered = false;
    const handler = async (route) => {
      const req = route.request();
      const body = req.postData() ?? "";
      if (req.method() === "POST" && req.headers()["next-action"] && body.includes('"consents":[true,true]')) {
        tampered = true;
        return route.continue({ postData: body.replace('"consents":[true,true]', '"consents":[false,false]') });
      }
      return route.continue();
    };
    await page.route("**/admin/cases/**", handler);
    await page.locator('[data-case-consent="0"]').check();
    await page.locator('[data-case-consent="1"]').check();
    await page.locator("[data-case-publish]").click();
    await status(page, "공개하려면 아래 두 가지를 확인해 주세요.");
    await page.unroute("**/admin/cases/**", handler);
    assert.ok(tampered, "Server Action 요청을 찾지 못함(본문 모양이 바뀌었는지 확인)");
    assert.equal((await dbCase(caseId)).published, false, "서버가 체크 없이 공개함");
    return "요청 본문의 consents 를 [false,false] 로 → 서버가 거절 · 줄은 비공개 그대로";
  });

  await check("공개하기 → 공개 · 공개 시각", async () => {
    await page.locator("[data-case-publish]").click();
    await status(page, "공개했습니다.");
    await page.locator('[data-case-editor][data-case-published="1"]').waitFor();
    const row = await dbCase(caseId);
    assert.equal(row.published, true);
    assert.ok(row.published_at);
    return `published_at ${row.published_at}`;
  });

  await check("시험 중 실제 주소: /cases 404 · 사이트맵에 없음(읽기만)", async () => {
    const r = await fetch(`${LIVE}/cases?t=${Date.now()}`, { redirect: "manual" });
    assert.equal(r.status, 404, `실제 주소 /cases ${r.status}`);
    const sm = await (await fetch(`${LIVE}/sitemap.xml?t=${Date.now()}`)).text();
    assert.ok(!sm.includes("/cases"), "실제 사이트맵에 /cases");
    return `${LIVE}/cases 404 · 사이트맵 /cases 0`;
  });

  await check("공개 화면(HTML): /cases · 글 · 카테고리 구역 · 푸터 링크 · 사이트맵, 메인 · 헤더 · 다른 서비스는 그대로", async () => {
    const list = await waitFor(async () => {
      const r = await get("/cases");
      return r.status === 200 && r.html.includes(`data-case-card="${caseNo}"`) ? r : null;
    }, "/cases 에 카드");
    assert.ok(list.html.includes("워너비홈케어가 직접 작업한 현장입니다. 모두 실제 작업 사진입니다."));
    assert.ok(list.html.includes(`서울 강남구 · ${monthText(MONTH)}`), "카드의 지역 · 달");
    const post = await waitFor(async () => {
      const r = await get(`/cases/${caseNo}`);
      return r.status === 200 ? r : null;
    }, `/cases/${caseNo} 200`);
    assert.ok(post.html.includes(title));
    assert.ok(post.html.includes(`서울 강남구 · ${monthText(MONTH)} · ${serviceName}`), "글의 지역 · 달 · 서비스");
    assert.ok(post.html.includes("작업 전") && post.html.includes("작업 후"), "전 · 후 표시");
    assert.ok(post.html.includes(`alt="${title} 작업 전 사진 1"`), "대체 텍스트");
    assert.ok(post.html.includes("시험 설명 둘째 줄입니다."));
    const og = post.html.match(/<meta property="og:image" content="([^"]+)"/)?.[1] ?? "";
    assert.ok(og.includes(`/cases/${caseId}/`), `og:image ${og}`);
    const canonical = post.html.match(/<link rel="canonical" href="([^"]+)"/)?.[1] ?? "";
    assert.ok(canonical.endsWith(`/cases/${caseNo}`), `canonical ${canonical}`);
    const ld = [...post.html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    const crumb = ld.find((x) => x["@type"] === "BreadcrumbList");
    assert.ok(crumb, "빵부스러기 구조화 데이터");
    assert.deepEqual(crumb.itemListElement.map((x) => x.position), [1, 2, 3]);
    assert.ok(crumb.itemListElement[2].item.endsWith(`/cases/${caseNo}`));
    for (const html of [list.html, post.html]) {
      assert.ok(!/"@type":\s*"(Review|AggregateRating)"|aggregateRating|reviewRating/.test(html), "후기 · 평점 구조화 데이터");
    }
    const listLd = [...list.html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    assert.ok(listLd.some((x) => x["@type"] === "BreadcrumbList"), "목록 빵부스러기");
    const clean = await waitFor(async () => {
      const r = await get("/clean");
      return r.html.includes("data-recent-cases") ? r : null;
    }, "/clean 최근 작업 사례 구역");
    assert.ok(clean.html.includes(`href="/cases/${caseNo}"`) && clean.html.includes('href="/cases?service=clean"'), "카드 · 더 보기 링크");
    const ba = clean.html.indexOf('id="before-after"');
    const rc = clean.html.indexOf('id="cases"');
    if (ba >= 0) assert.ok(ba < rc, "전 · 후 사진 구역 바로 아래");
    for (const p of ["/", "/clean", "/privacy", "/terms", "/cases", `/cases/${caseNo}`]) {
      const r = await waitFor(async () => {
        const x = await get(p);
        return footerOf(x.html).includes('href="/cases"') ? x : null;
      }, `${p} 푸터 링크`);
      assert.ok(!headerOf(r.html).includes("/cases"), `${p} 헤더 메뉴가 바뀜`);
    }
    for (const p of ["/grout", "/aircon"]) assert.ok(!(await get(p)).html.includes("data-recent-cases"), `${p} 에 구역`);
    const home = await get("/");
    assert.ok(!home.html.includes("data-recent-cases") && !home.html.includes("data-case-card"), "메인에 사례 구역");
    const sm = await waitFor(async () => {
      const r = await get("/sitemap.xml");
      return r.html.includes(`/cases/${caseNo}</loc>`) ? r : null;
    }, "사이트맵에 글");
    assert.ok(sm.html.includes("/cases</loc>"), "사이트맵에 목록");
    const nf = await get(`/no-such-page-${Date.now()}`);
    assert.ok(!nf.html.includes('href="/cases'), "404 화면은 배포 때 그린 화면이라 링크를 넣지 않는다");
    return `카드 · 글(전/후 · 대체 텍스트 · og:image · canonical · 빵부스러기 3단) · /clean 구역(전·후 사진 아래) · 푸터 6곳 · 사이트맵 2줄 · 메인 · 헤더 · /grout · /aircon 그대로 · 후기/평점 구조화 데이터 0`;
  });

  await check("글 화면: 크게 보기 · 견적 버튼이 그 서비스를 미리 선택", async () => {
    const v = await open(1440);
    await v.page.goto(`${BASE}/cases/${caseNo}`, { waitUntil: "load" });
    await v.page.locator("[data-case-photos] button").first().click();
    const dlg = v.page.locator("dialog[open]");
    await dlg.waitFor();
    assert.equal((await dlg.locator("[data-lightbox-tag]").textContent())?.trim(), "작업 전");
    await v.page.keyboard.press("Escape");
    await v.page.locator("dialog[open]").waitFor({ state: "detached", timeout: 5000 }).catch(async () => {
      assert.equal(await v.page.locator("dialog[open]").count(), 0, "크게 보기가 닫히지 않음");
    });
    await v.page.getByRole("link", { name: `${serviceName} 30초 무료 견적` }).click();
    await v.page.waitForURL((u) => u.pathname === "/" && u.hash === "#quote", { timeout: 15000 });
    const on = v.page.locator('#quote [role="radio"][aria-checked="true"]').first();
    await on.waitFor({ timeout: 15000 });
    assert.ok((await on.textContent()).includes(serviceName), `견적에서 고른 서비스: ${await on.textContent()}`);
    await v.ctx.close();
    return `크게 보기 '작업 전' 표시 · Esc 닫힘 · 견적 /#quote 에서 '${serviceName}' 선택됨`;
  });

  await check("방문 통계: 글을 열면 '/cases' 한 줄로 셈(시험 날짜)", async () => {
    const before = await pageStat("/cases", "view");
    const v = await open(1280, { ua: CHROME_UA });
    await v.page.goto(`${BASE}/cases/${caseNo}`, { waitUntil: "load" });
    await waitFor(async () => (await pageStat("/cases", "view")) >= before + 1, "page_stats /cases 조회 +1", 20000);
    const { data } = await sb.from("page_stats").select("path").eq("day", TEST_STATS_DAY).like("path", "/cases/%");
    assert.equal(data?.length ?? 0, 0, "글 주소가 따로 저장됨");
    await v.ctx.close();
    return `page_stats '/cases' 조회 ${before} → ${before + 1} 이상 · '/cases/<번호>' 줄 0`;
  });

  await check("서비스별 고르기(다른 서비스 사례 하나를 잠시 더 넣어서)", async () => {
    const id = randomUUID();
    const path = `cases/${id}/${randomUUID()}.webp`;
    const buf = await solid(1600, 1200, [205, 220, 210]).webp({ quality: 80 }).toBuffer();
    const up = await sb.storage.from("site-media").upload(path, buf, { contentType: "image/webp" });
    if (up.error) throw new Error(up.error.message);
    const ins = await sb
      .from("cases")
      .insert({
        id,
        is_test: true,
        published: true,
        published_at: new Date(Date.now() - 86400e3).toISOString(),
        service: "grout",
        sido: "경기",
        sigungu: "수원시",
        title: "수원시 시험 줄눈",
        work_month: MONTH,
        photos: [{ path, width: 1600, height: 1200, alt: "수원시 시험 줄눈 작업 사진 1", kind: null }],
      })
      .select("no")
      .single();
    if (ins.error) throw new Error(ins.error.message);
    extra = { id, no: ins.data.no };
    // 관리자 저장을 거치지 않았으니 격리 서버의 화면 캐시를 비운다
    await fetch(`${BASE}/api/e2e`, { method: "POST" });
    await waitFor(async () => (await get("/cases")).html.includes(`data-case-card="${extra.no}"`), "/cases 에 두 번째 카드");
    const v = await open(1440);
    await v.page.goto(`${BASE}/cases`, { waitUntil: "load" });
    const group = v.page.locator("[data-case-filter]");
    await group.waitFor();
    assert.equal(await v.page.locator("[data-case-card]").count(), 2);
    await group.getByRole("button", { name: "줄눈" }).click();
    assert.equal(await group.getByRole("button", { name: "줄눈" }).getAttribute("aria-pressed"), "true");
    assert.deepEqual(await v.page.locator("[data-case-card]").evaluateAll((xs) => xs.map((x) => x.getAttribute("data-case-card"))), [String(extra.no)]);
    await v.page.goto(`${BASE}/cases?service=clean`, { waitUntil: "load" });
    await v.page.locator(`[data-case-filter] button[aria-pressed="true"]`).filter({ hasText: serviceName }).waitFor();
    assert.deepEqual(await v.page.locator("[data-case-card]").evaluateAll((xs) => xs.map((x) => x.getAttribute("data-case-card"))), [String(caseNo)]);
    await v.ctx.close();
    return `전체 2 → 줄눈 1 · ?service=clean 이면 '${serviceName}' 먼저 골라짐`;
  });

  await check("캡처 · axe: /cases · 글 390 · 768 · 1440, /clean 구역 390, 관리자 편집 390", async () => {
    const done = [];
    for (const w of [390, 768, 1440]) {
      const v = await open(w);
      for (const [path, name] of [
        ["/cases", "cases"],
        [`/cases/${caseNo}`, "case"],
      ]) {
        await v.page.goto(`${BASE}${path}`, { waitUntil: "load" });
        await loadAll(v.page);
        if (SHOTS) await v.page.screenshot({ path: `${SHOTS}/${name}-${w}.png`, fullPage: true });
        await axe(v.page, `${path} ${w}`);
        done.push(`${name}-${w}`);
      }
      if (w === 390) {
        await v.page.goto(`${BASE}/clean`, { waitUntil: "load" });
        const sec = v.page.locator("[data-recent-cases]");
        await sec.scrollIntoViewIfNeeded();
        await v.page.waitForFunction(() => [...document.querySelectorAll("[data-recent-cases] img")].every((i) => i.complete), null, { timeout: 20000 });
        if (SHOTS) await sec.screenshot({ path: `${SHOTS}/clean-recent-cases-390.png` });
        await axe(v.page, "/clean 390");
        done.push("clean-recent-cases-390");
      }
      await v.ctx.close();
    }
    await page.reload();
    await page.locator("[data-case-editor]").waitFor();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/admin-case-editor-390.png`, fullPage: true });
    await axe(page, "관리자 편집 390");
    await page.goto(`${BASE}/admin/cases`);
    await page.locator(`[data-case-row="${caseNo}"][data-case-row-state="published"]`).waitFor();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/admin-cases-390.png`, fullPage: true });
    await axe(page, "관리자 목록 390(사례 있음)");
    done.push("admin-case-editor-390", "admin-cases-390");
    return done.join(" · ");
  });

  await check("다른 서비스 사례를 빼면 고르기도 사라짐", async () => {
    await sb.storage.from("site-media").remove(await folderFiles(extra.id));
    await sb.from("cases").delete().eq("id", extra.id);
    const gone = extra;
    extra = null;
    await fetch(`${BASE}/api/e2e`, { method: "POST" });
    await waitFor(async () => {
      const r = await get("/cases");
      return r.status === 200 && !r.html.includes(`data-case-card="${gone.no}"`) && !r.html.includes("data-case-filter");
    }, "/cases 에서 두 번째 카드 · 고르기 사라짐");
    await waitFor(async () => (await get(`/cases/${gone.no}`)).status === 404, `/cases/${gone.no} 404`);
    return `카드 1개 · 고르기 없음 · /cases/${gone.no} 404`;
  });

  await check("고치기: 제목 · 순서(후 사진을 대표로) → 공개 화면에 반영", async () => {
    await page.goto(`${BASE}/admin/cases/${caseId}`);
    await page.locator("[data-case-editor]").waitFor();
    title = "강남구 32평 시험 사례 고침";
    await page.locator("[data-case-title]").fill(title);
    await page.getByRole("button", { name: "사진 2 앞으로" }).click();
    await page.locator('[data-case-consent="0"]').check();
    await page.locator('[data-case-consent="1"]').check();
    await page.locator("[data-case-publish]").click();
    await status(page, "저장했습니다.");
    const row = await dbCase(caseId);
    assert.equal(row.title, title);
    assert.deepEqual(row.photos.map((p) => p.kind), ["after", "before"]);
    assert.equal(row.published, true);
    const post = await waitFor(async () => {
      const r = await get(`/cases/${caseNo}`);
      return r.html.includes(title) ? r : null;
    }, "글에 새 제목");
    const og = post.html.match(/<meta property="og:image" content="([^"]+)"/)?.[1] ?? "";
    assert.ok(og.includes(row.photos[0].path.split("/").pop()), "대표 사진(og:image)이 바뀌지 않음");
    await waitFor(async () => (await get("/cases")).html.includes(title), "목록에 새 제목");
    return `제목 '${title}' · 대표 사진 = 후 사진 · og:image 따라 바뀜`;
  });

  await check("비공개로 돌리기 → 모두 사라지고 404", async () => {
    await page.locator("[data-case-draft]").click();
    await status(page, "비공개로 돌렸습니다.");
    assert.equal((await dbCase(caseId)).published, false);
    return expectNoTrace(caseNo);
  });

  await check("지우기 → 줄 0 · 저장소 사진 0", async () => {
    page.removeAllListeners("dialog");
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "이 작업 사례 지우기" }).click();
    await page.waitForURL(/\/admin\/cases\?deleted=1$/, { timeout: 30000 });
    await page.locator("[data-case-empty]").waitFor();
    assert.equal(await dbCase(caseId), null, "줄이 남음");
    assert.equal((await folderFiles(caseId)).length, 0, "사진이 남음");
    const st = await caseState(sb);
    assert.equal(st.testRows, 0);
    assert.equal(st.testFiles + st.strayFiles, 0, `cases/ 아래 시험 사진 ${st.testFiles + st.strayFiles}장`);
    await expectNoTrace(caseNo);
    caseId = null;
    return "관리자 목록 빈 상태 · '지웠습니다.' · 줄 0 · cases/ 시험 사진 0 · 공개 화면 흔적 0";
  });
  await ad.ctx.close();

  await check("콘솔 오류 0 · axe serious · critical 0", async () => {
    assert.ok(errors.length === 0, `콘솔 오류 ${errors.length}: ${errors.join(" / ")}`);
    assert.ok(axeIssues.length === 0, `axe ${axeIssues.length}: ${axeIssues.join(" / ")}`);
    return "공개 화면 390 · 768 · 1440 · /clean 390 · 관리자 390";
  });
} catch (e) {
  failed = true;
  rows.push(`| 실행 | 실패 | ${String(e?.message ?? e).split("\n")[0].slice(0, 300)} |`);
} finally {
  await browser.close();
  // 남은 시험 줄 · 사진 정리(실제 줄은 건드리지 않는다)
  const gone = await dropTestCases(sb).catch(() => ({ rows: -1, files: -1 }));
  const st = await caseState(sb);
  const ok = st.testRows === 0 && st.testFiles === 0 && st.strayFiles === 0 && (!realBefore || (st.realRows === realBefore.rows && st.realFiles === realBefore.files));
  rows.push(
    `| 끝: 시험 사례 0 · 시험 사진 0 · 실제 사례 그대로 | ${ok ? "통과" : "실패"} | 정리 ${gone.rows}줄 · ${gone.files}장 · 시험 줄 ${st.testRows} · 시험 사진 ${st.testFiles} · 주인 없는 사진 ${st.strayFiles} · 실제 줄 ${realBefore?.rows} → ${st.realRows} · 실제 사진 ${realBefore?.files} → ${st.realFiles} · ${Math.round((Date.now() - T0) / 1000)}초 |`,
  );
  if (!ok) failed = true;
  console.log(`\n작업 사례(${BASE})\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
  process.exit(failed ? 1 : 0);
}
