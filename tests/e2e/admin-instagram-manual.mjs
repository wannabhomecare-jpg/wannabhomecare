/**
 * Phase 4g · 인스타그램 게시물 직접 올리기 — 격리 서버 시험.
 *
 *  1. 관리자 › 인스타그램: 안내 문장 그대로 · 0 / 9 · 메인은 구역 머리 + 안내 한 칸
 *  2. 주소 확인: 틀린 주소는 저장되지 않고 안내 문장 · 공유 꼬리(?igsh=)는 떼고 저장
 *  3. 9개 넣기(가로 · 세로 · PNG · 사진 정보가 붙은 JPG) → 9 / 9 · 넣기 막힘 · 저장된 사진은 1:1 WebP · 사진 정보 없음
 *     → 메인 9칸(390 · 1440) · 칸 링크 = 넣은 주소 차례대로 · 새 창 · 방문자 화면이 인스타그램 · 페이스북으로 보내는 요청 0
 *  4. 같은 주소 두 번 → '이미 넣은 게시물이에요.'
 *  5. 순서: 2번 앞으로 · 1번 뒤로를 연달아 4번 → 매번 5초 안에 단추가 풀린다(useSaving) · 관리자 · 메인 순서가 같다
 *  6. 지우기: 하나 지움 → 8개 · 그 사진 파일 지워짐 · 메인 6칸
 *  7. 자동 우선: 가짜 메타로 연결(토큰 옮기기 스크립트) + 자동 9개 → 메인은 자동 게시물 · 관리자 안내 '자동'
 *     → [연결 끊기] → 메인은 다시 직접 올린 게시물
 *  8. 2개만 남기면 메인은 안내 한 칸(게시물 칸 0)
 *
 * 값을 쓰는 시험이다 — 격리 서버(SITE_CONTENT_NS=e2e)에서만 돈다. 'e2e:instagram_manual' · e2e/instagram-manual/ · 시험 줄만 쓰고, 끝나면 지운다.
 * 캡처: docs/reports/phase-4g/admin-manual-390.webp · manual-main-{390,1440}.webp
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import sharp from "sharp";
import { adminClient, assertWriteTarget, dropTestInstagram, freshPages } from "./lib/isolation.mjs";
import { FAKE_PORT, runSeed, SEED_TOKEN, startFakeMeta } from "./lib/fake-meta.mjs";
import { hydrated, LIMIT_MS, login } from "./lib/repeat.mjs";

const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
await assertWriteTarget(BASE);
const PW = process.env.ADMIN_PASSWORD;
if (!PW || !process.env.META_APP_ID || !process.env.META_APP_SECRET || !process.env.META_LOGIN_CONFIG_ID) {
  console.error("ADMIN_PASSWORD · META_APP_ID · META_APP_SECRET · META_LOGIN_CONFIG_ID 가 필요합니다(값은 출력하지 않음)");
  process.exit(2);
}
const SHOTS = process.env.E2E_4G_SHOTS ?? "docs/reports/phase-4g";
mkdirSync(SHOTS, { recursive: true });
const GUIDE = "@wannab.homecare 에 올라간 게시물 사진과 그 게시물 주소만 넣어 주세요.";
const KEY = "e2e:instagram_manual";
const FOLDER = "e2e/instagram-manual";

const sb = adminClient();
const rows = [];
let failed = false;
async function check(name, fn) {
  try {
    rows.push(`| ${name} | 통과 | ${(await fn()) ?? ""} |`);
  } catch (e) {
    failed = true;
    rows.push(`| ${name} | 실패 | ${String(e?.message ?? e).replace(/\s+/g, " ").slice(0, 300)} |`);
    console.error(String(e?.stack ?? e).slice(0, 600));
  }
}
const assert = (ok, msg) => {
  if (!ok) throw new Error(msg);
};
const files = async () => ((await sb.storage.from("site-media").list(FOLDER, { limit: 1000 })).data ?? []).filter((f) => f.id).map((f) => `${FOLDER}/${f.name}`);
const stored = async () => (await sb.from("site_content").select("value").eq("key", KEY).maybeSingle()).data?.value ?? [];
const code = (n) => `E2E${String(n).padStart(2, "0")}mAnual`;
const urlOf = (n) => `https://www.instagram.com/${n % 3 === 0 ? "reel" : "p"}/${code(n)}/`;

/** 시험 사진: 크기 · 비율 · 형식을 섞는다. 4번은 사진 정보(EXIF)가 붙은 JPG */
async function picture(n) {
  const sizes = [
    [1200, 800],
    [800, 1200],
    [1080, 1080],
    [1600, 900],
  ];
  const [w, h] = sizes[n % sizes.length];
  const img = sharp({ create: { width: w, height: h, channels: 3, background: { r: (n * 37) % 255, g: (n * 71) % 255, b: (n * 113) % 255 } } });
  if (n % 4 === 0) return { name: `e2e-${n}.jpg`, mimeType: "image/jpeg", buffer: await img.jpeg().withExif({ IFD0: { Make: "E2E-CAMERA", Copyright: "e2e" } }).toBuffer() };
  if (n % 4 === 1) return { name: `e2e-${n}.png`, mimeType: "image/png", buffer: await img.png().toBuffer() };
  return { name: `e2e-${n}.jpg`, mimeType: "image/jpeg", buffer: await img.jpeg().toBuffer() };
}

const outside = [];
const errors = [];
// 7번에서 [연결 끊기]를 누르면 자동 사진 파일을 바로 지운다(설계대로). 그 순간 화면에 남아 있던 자동 사진 · 예전 캐시 화면이
// 그 사진을 부르면 400 이 난다 — 이것만 따로 세고(예상된 것), 다른 400 · 콘솔 오류는 그대로 실패로 본다
let disconnectAt = Infinity;
const goneAuto = [];
const console400After = [];
const AUTO_RE = /^site-media\/e2e\/instagram\//;
function watch(page, where) {
  page.on("request", (r) => {
    if (/instagram\.com|cdninstagram|fbcdn|facebook\.(com|net)/.test(new URL(r.url()).hostname)) outside.push(`${where} ${new URL(r.url()).hostname}`);
  });
  page.on("pageerror", (e) => errors.push(`${where} ${String(e).slice(0, 160)}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const text = m.text();
    if (Date.now() >= disconnectAt && /^Failed to load resource: the server responded with a status of 400/.test(text)) console400After.push(`${where} console ${text.slice(0, 160)}`);
    else errors.push(`${where} console ${text.slice(0, 160)}`);
  });
  // 400 같은 응답은 콘솔 글에 주소가 없다 — 어느 사진인지 함께 적는다(저장소 안의 경로만)
  page.on("response", (r) => {
    if (r.status() < 400) return;
    const u = new URL(r.url());
    const inner = u.searchParams.get("url");
    const path = (inner ? new URL(inner, u.origin).pathname : u.pathname).replace(/^.*\/site-media\//, "site-media/");
    if (r.status() === 400 && Date.now() >= disconnectAt && AUTO_RE.test(path)) goneAuto.push(`${where} ${path}`);
    else errors.push(`${where} ${r.status()} ${path.slice(0, 120)}`);
  });
}

/** 메인 구역을 기다린다(데이터가 바뀐 뒤 첫 요청은 예전 화면일 수 있어 다시 연다) */
async function readMain(page, want) {
  let last = null;
  for (let i = 0; i < 20; i++) {
    await page.goto(`${BASE}/?ig=${Date.now()}`, { waitUntil: "load" });
    const sec = page.locator("#instagram");
    last = {
      source: (await sec.locator("[data-instagram-grid]").getAttribute("data-instagram-source").catch(() => null)) ?? null,
      hrefs: await sec.locator("[data-instagram-post]").evaluateAll((as) => as.map((a) => a.getAttribute("href"))),
      targets: await sec.locator("[data-instagram-post]").evaluateAll((as) => as.map((a) => `${a.target}|${a.rel}`)),
      follow: await sec.locator("[data-instagram-follow-tile]").count(),
      sub: (await sec.locator("[data-instagram-sub]").innerText()).trim(),
    };
    if (want(last)) return last;
    await page.waitForTimeout(1500);
  }
  throw new Error(`메인 구역이 기다린 모습이 아님: ${JSON.stringify(last).slice(0, 240)}`);
}

const fake = await startFakeMeta({ port: FAKE_PORT, appId: process.env.META_APP_ID, appSecret: process.env.META_APP_SECRET });
const browser = await chromium.launch();
try {
  await dropTestInstagram(sb);
  // 격리 서버 시작 때 실제 키를 복사해 둔 값은 실제 사진을 가리킬 수 있다 — 이 시험은 빈 목록에서 시작한다(격리 서버는 실제 사진을 지우지 못한다)
  await sb.from("site_content").upsert({ key: KEY, value: [] }, { onConflict: "key" });
  // DB 에서 바로 바꾼 뒤라 메인을 다시 그린다(앞 시험이 남긴 캐시 화면을 기다리지 않게)
  await freshPages(BASE, ["/"]);

  const admin = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, reducedMotion: "reduce" });
  const ap = await admin.newPage();
  watch(ap, "관리자");
  ap.on("dialog", (d) => d.accept());
  await login(ap, BASE, PW);
  const openAdmin = async () => {
    await ap.goto(`${BASE}/admin/instagram`, { waitUntil: "load" });
    await hydrated(ap, "main a, main button");
  };
  const count = async () => Number(await ap.locator("[data-manual-count]").getAttribute("data-manual-count"));
  const ids = async () => ap.locator("[data-manual-item]").evaluateAll((li) => li.map((x) => x.getAttribute("data-manual-item")));
  const message = async () => (await ap.locator("[data-manual-message]").innerText()).trim();
  /** 넣기: 사진 · 주소 · 대체 텍스트 → [넣기] → 단추가 풀릴 때까지 */
  const add = async (pic, url, alt = "") => {
    await ap.locator("[data-manual-file]").setInputFiles(pic);
    await ap.locator("[data-manual-url]").fill(url);
    await ap.locator("[data-manual-alt]").fill(alt);
    await ap.locator("[data-manual-add]").click();
    // 주소가 틀리면 브라우저에서 바로 안내한다. 맞으면 '저장하는 중…' 이 풀릴 때까지 기다린다
    await ap.waitForTimeout(300);
    await ap.waitForFunction(() => document.querySelector("[data-manual-add]")?.textContent?.trim() !== "저장하는 중…", null, { timeout: 20000 });
    return message();
  };
  const page390 = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const page1440 = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  watch(page390, "메인390");
  watch(page1440, "메인1440");

  await check("1. 관리자: 안내 문장 그대로 · 0 / 9 · 메인은 구역 머리 + 안내 한 칸", async () => {
    await openAdmin();
    assert((await ap.locator("[data-manual-guide]").innerText()).trim() === GUIDE, "안내 문장");
    assert((await count()) === 0, "개수");
    assert((await ap.locator("[data-manual-status]").getAttribute("data-manual-status")) === "few", "상태");
    const m = await readMain(page390, (x) => x.follow === 1);
    assert(m.hrefs.length === 0, `게시물 칸 ${m.hrefs.length}`);
    return `'${GUIDE}' · 0 / 9 · 메인 안내 한 칸`;
  });

  await check("2. 주소 확인: 틀린 주소는 저장 안 함 · 안내 · 공유 꼬리는 떼고 저장", async () => {
    const pic = await picture(1);
    const bad = [
      "https://instagram.com/p/E2E00bad/",
      "http://www.instagram.com/p/E2E00bad/",
      "https://www.instagram.com/wannab.homecare/",
      "https://evil.example/p/E2E00bad/",
      "https://www.instagram.com/stories/wannab.homecare/1/",
    ];
    for (const u of bad) {
      const m = await add(pic, u);
      assert(m.includes("인스타그램 게시물 주소"), `${u}: '${m}'`);
    }
    assert((await stored()).length === 0 && (await files()).length === 0, "저장됨");
    const m = await add(pic, `${urlOf(1)}?igsh=ZTI1MjVkZmVlMA==`, "시험 사진 1");
    assert(m === "넣었습니다.", m);
    const v = await stored();
    assert(v.length === 1 && v[0].href === urlOf(1), `저장된 주소 ${v[0]?.href}`);
    return `틀린 주소 ${bad.length}개 거부 · 저장 '${v[0].href}'`;
  });

  await check("3. 9개 넣기 → 9 / 9 · 넣기 막힘 · 1:1 WebP · 사진 정보 없음 · 메인 9칸(390 · 1440) · 링크 차례 · 새 창", async () => {
    for (let n = 2; n <= 9; n++) {
      const m = await add(await picture(n), urlOf(n), n === 4 ? "욕실 줄눈 시험 사진" : "");
      assert(m === "넣었습니다.", `${n}: ${m}`);
    }
    assert((await count()) === 9, `개수 ${await count()}`);
    assert(await ap.locator("[data-manual-add]").isDisabled(), "9개인데 넣기 단추가 켜져 있음");
    const fl = await files();
    assert(fl.length === 9, `사진 ${fl.length}`);
    const v = await stored();
    const four = v.find((p) => p.href === urlOf(4));
    const { data } = await sb.storage.from("site-media").download(four.path);
    const meta = await sharp(Buffer.from(await data.arrayBuffer())).metadata();
    assert(meta.format === "webp" && meta.width === meta.height && meta.width <= 1080, `${meta.format} ${meta.width}x${meta.height}`);
    assert(!meta.exif && !meta.xmp && !meta.iptc, "사진 정보가 남음");
    await ap.screenshot({ fullPage: true }).then((b) => sharp(b).webp({ quality: 80 }).toFile(`${SHOTS}/admin-manual-390.webp`));
    const want = v.map((p) => p.href);
    const out = [];
    for (const [page, w] of [
      [page390, 390],
      [page1440, 1440],
    ]) {
      const m = await readMain(page, (x) => x.hrefs.length === 9);
      assert(m.source === "manual", `출처 ${m.source}`);
      assert(JSON.stringify(m.hrefs) === JSON.stringify(want), "링크 차례");
      assert(m.targets.every((t) => t.startsWith("_blank|") && t.includes("noopener")), "새 창");
      assert(m.follow === 0, "안내 한 칸이 남음");
      assert(m.sub === "인스타그램 게시물 9개", `설명 줄 '${m.sub}'`);
      const alt = await page.locator("#instagram [data-instagram-post] img").nth(3).getAttribute("alt");
      assert(alt === "욕실 줄눈 시험 사진", `대체 텍스트 ${alt}`);
      await page.locator("#instagram").scrollIntoViewIfNeeded();
      await page.waitForFunction(() => [...document.querySelectorAll("#instagram img")].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 15000 });
      await page.locator("#instagram").screenshot().then((b) => sharp(b).webp({ quality: 80 }).toFile(`${SHOTS}/manual-main-${w}.webp`));
      out.push(`${w}: 9칸`);
    }
    // 칸을 누르면 그 게시물이 새 창으로(인스타그램 화면은 불러오지 않고 빈 화면으로 답한다 — 주소만 본다)
    const ctx = page1440.context();
    await ctx.route(/instagram\.com/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<title>blocked</title>" }));
    const [popup] = await Promise.all([ctx.waitForEvent("page"), page1440.locator("#instagram [data-instagram-post]").first().click()]);
    await popup.waitForURL(/instagram\.com/, { timeout: 10000 }).catch(() => {});
    const popupUrl = popup.url();
    await popup.close();
    await ctx.unroute(/instagram\.com/);
    outside.length = 0; // 누른 뒤 새 창이 인스타그램으로 가는 요청은 방문자가 누른 것(막아 두었다)
    assert(popupUrl.startsWith(want[0]), `새 창 주소 ${popupUrl}`);
    return `${out.join(" · ")} · 사진 ${meta.width}px 정사각형 WebP · 사진 정보 0 · 누르면 새 창 ${want[0]}`;
  });

  await check("4. 같은 주소 두 번 → '이미 넣은 게시물이에요.'(9개라 먼저 하나 지우고)", async () => {
    // 9개면 넣기가 막혀 있다 — 마지막 것을 지우고 같은 주소를 두 번 넣어 본다
    const last = (await ids()).at(-1);
    await ap.locator(`[data-manual-item="${last}"] [data-manual-delete]`).click();
    await ap.waitForFunction(() => document.querySelector("[data-manual-count]")?.getAttribute("data-manual-count") === "8", null, { timeout: 15000 });
    const m = await add(await picture(10), urlOf(1));
    assert(m === "이미 넣은 게시물이에요.", m);
    const m2 = await add(await picture(9), urlOf(9));
    assert(m2 === "넣었습니다.", m2);
    assert((await count()) === 9 && (await files()).length === 9, "개수 · 사진");
    return "중복 거부 · 지운 뒤 다시 9개";
  });

  await check("5. 순서 바꾸기 4번 연달아 → 매번 5초 안에 단추 풀림(useSaving) · 관리자 · 메인 순서 같음", async () => {
    const times = [];
    for (let i = 0; i < 4; i++) {
      const before = await ids();
      const t0 = Date.now();
      await ap.locator(`[data-manual-item="${before[1]}"] [data-manual-up]`).click();
      await ap.waitForFunction((first) => document.querySelector("[data-manual-item]")?.getAttribute("data-manual-item") === first, before[1], { timeout: LIMIT_MS });
      await ap.waitForFunction(() => !document.querySelector("[data-manual-add]")?.textContent?.includes("저장하는 중"), null, { timeout: LIMIT_MS });
      times.push(Date.now() - t0);
    }
    const order = await ids();
    const v = await stored();
    assert(JSON.stringify(v.map((p) => p.id)) === JSON.stringify(order), "저장 순서");
    await openAdmin();
    assert(JSON.stringify(await ids()) === JSON.stringify(order), "다시 열어도 같은 순서");
    const m = await readMain(page390, (x) => x.hrefs.length === 9 && x.hrefs[0] === v[0].href && x.hrefs[1] === v[1].href);
    assert(JSON.stringify(m.hrefs) === JSON.stringify(v.map((p) => p.href)), "메인 순서");
    return `풀린 시간 ${times.map((t) => `${(t / 1000).toFixed(1)}초`).join(" · ")} · 메인 순서 같음`;
  });

  await check("6. 지우기 → 8개 · 그 사진 파일 지워짐 · 메인 6칸", async () => {
    const v = await stored();
    const target = v[2];
    await ap.locator(`[data-manual-item="${target.id}"] [data-manual-delete]`).click();
    await ap.waitForFunction(() => document.querySelector("[data-manual-count]")?.getAttribute("data-manual-count") === "8", null, { timeout: 15000 });
    const fl = await files();
    assert(fl.length === 8 && !fl.includes(target.path), `사진 ${fl.length}`);
    const m = await readMain(page1440, (x) => x.hrefs.length === 6);
    assert(m.source === "manual" && !m.hrefs.includes(target.href), "메인");
    return "8개 · 사진 8장 · 메인 6칸";
  });

  await check("7. 자동 우선: 가짜 메타 연결 + 자동 9개 → 메인은 자동 · 관리자 '자동' → [연결 끊기] → 다시 직접 올린 게시물", async () => {
    const r = await runSeed({ SITE_CONTENT_NS: "e2e", INSTAGRAM_FAKE_META: fake.base, INSTAGRAM_SEED_TOKEN: SEED_TOKEN.owner, BASE_URL: BASE });
    assert(r.status === 0, `토큰 옮기기 종료 ${r.status}`);
    const auto = await readMain(page1440, (x) => x.source === "auto" && x.hrefs.length === 9);
    const manualHrefs = (await stored()).map((p) => p.href);
    assert(!auto.hrefs.some((h) => manualHrefs.includes(h)), "자동 칸에 직접 올린 게시물이 섞임");
    assert(auto.sub === "인스타그램 최신 게시물 9개 · 자동 업데이트", `설명 줄 '${auto.sub}'`);
    await openAdmin();
    assert((await ap.locator("[data-manual-status]").getAttribute("data-manual-status")) === "auto", "관리자 안내");
    assert((await count()) === 8, "직접 올린 목록은 그대로");
    disconnectAt = Date.now();
    await ap.locator("[data-instagram-disconnect]").click();
    await ap.waitForFunction(() => document.querySelector("[data-instagram-state]")?.getAttribute("data-instagram-state") === "disconnected", null, { timeout: 20000 });
    // 끊은 뒤 메인을 새로 그리게 하고 본다(예전 캐시 화면이 지운 자동 사진을 부르지 않게)
    await freshPages(BASE, ["/"]);
    const back = await readMain(page1440, (x) => x.source === "manual" && x.hrefs.length === 6);
    assert(back.follow === 0, "안내 한 칸");
    return "연결 중: 자동 9칸 · 직접 목록 8개 그대로 → 끊은 뒤: 직접 6칸";
  });

  await check("8. 2개만 남기면 메인은 안내 한 칸(게시물 칸 0)", async () => {
    await openAdmin();
    while ((await count()) > 2) {
      const n = await count();
      await ap.locator("[data-manual-delete]").first().click();
      await ap.waitForFunction((want) => document.querySelector("[data-manual-count]")?.getAttribute("data-manual-count") === String(want), n - 1, { timeout: 15000 });
    }
    assert((await files()).length === 2, "사진 2장");
    const m = await readMain(page390, (x) => x.follow === 1 && x.hrefs.length === 0);
    assert(m.sub === "인스타그램에서 작업 소식을 확인하세요", m.sub);
    return "직접 2개 → 메인 안내 한 칸";
  });

  await check("방문자 화면이 인스타그램 · 페이스북으로 보낸 요청 0 · 콘솔 오류 0 · 메타 가짜 서버가 모르는 주소 0", async () => {
    assert(outside.length === 0, outside.slice(0, 5).join(", "));
    // 끊은 뒤의 콘솔 400 은 지운 자동 사진 응답 수만큼만 예상된 것으로 본다. 넘는 것은 오류
    const extra = console400After.slice(goneAuto.length);
    assert(errors.length === 0 && extra.length === 0, [...errors, ...extra].slice(0, 3).join(" / "));
    assert(fake.st.unexpected.length === 0, fake.st.unexpected.join(", "));
    return `0 · 0 · 0${goneAuto.length ? ` · [연결 끊기]로 지운 자동 사진을 부른 요청 ${goneAuto.length}(예상된 것)` : ""}`;
  });
  await admin.close();
} finally {
  await browser.close();
  await fake.close();
  await sb.from("site_content").upsert({ key: KEY, value: [] }, { onConflict: "key" });
  const gone = await dropTestInstagram(sb).catch(() => ({ rows: -1, files: -1 }));
  await freshPages(BASE, ["/"]).catch(() => {});
  const left = await files().catch(() => ["?"]);
  rows.push(`| 정리: 'e2e:instagram_manual' 비움 · 시험 줄 · 사진 지움 | ${gone.rows >= 0 && left.length === 0 ? "통과" : "실패"} | ${gone.rows}줄 · 사진 ${gone.files}장 · 남은 직접 사진 ${left.length} |`);
  if (left.length) failed = true;
}
console.log(`\n인스타그램 게시물 직접 올리기 · 격리 서버(${BASE})\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
process.exit(failed ? 1 : 0);
