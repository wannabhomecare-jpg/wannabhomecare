/**
 * Phase 5 · 인스타그램 — 격리 서버 시험(가짜 메타 서버를 이 시험 안에서 띄운다. 진짜 메타에는 아무것도 보내지 않는다).
 *
 *  가. 관리자 [인스타그램 연결하기] → 가짜 로그인 → 돌아옴 → 9개 가져오기 → 메인에 구역(390 · 1440)
 *  - 칸: 우리 저장소 사진(200) · instagram.com 게시물 링크(새 창) · 방문자 화면이 인스타그램 · 페이스북으로 보내는 요청 0
 *  - 키보드로 칸을 지나갈 수 있다 · axe 심각 · 중대 0
 *  - 새 게시물 1개 + [지금 새로 가져오기] → 맨 앞이 바뀌고 아홉 번째가 빠진다(줄 · 파일 삭제) · 1분 안에 또 누르면 안내
 *  - 토큰 만료 응답 → '다시 연결 필요' · 대시보드 안내 · 구역은 그대로
 *  - 취소로 돌아온 화면 · 다른 계정 화면 · 다시 쓴 state · 위조 state · 쿠키 없이 돌아와도 연결
 *  - [연결 끊기] → 줄 0 · 파일 0 · 메인은 연결 전 모습(구역 머리 + '인스타그램에서 최신 작업 보기' 한 칸, Phase 4e)
 *  나. 토큰 옮기기 스크립트(scripts/instagram-seed.mjs) → 같은 결과 · 다른 계정 토큰은 저장하지 않음
 *  - 코드가 부른 메타 주소는 로그인 · 코드 교환 · 계정 확인 · 게시물 목록 · 토큰 상태 · 사진뿐
 *
 * 값을 쓰는 시험이다 — 격리 서버(SITE_CONTENT_NS=e2e)에서만 돈다. 시험 줄(is_test=true)과 e2e/instagram/ 사진만 만들고, 끝나면 지운다.
 * 캡처: docs/reports/phase-5/instagram-section-{1440,390}.webp · admin-instagram-{before,connected,reconnect}-390.webp
 */
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";
import sharp from "sharp";
import { adminClient, assertWriteTarget, dropTestInstagram, freshPages } from "./lib/isolation.mjs";
import { ALLOWED_PATHS, FAKE_PORT, OWNER, post, postId, runSeed, SEED_TOKEN, startFakeMeta } from "./lib/fake-meta.mjs";
import { hydrated, login } from "./lib/repeat.mjs";

const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
await assertWriteTarget(BASE);
const PW = process.env.ADMIN_PASSWORD;
if (!PW || !process.env.META_APP_ID || !process.env.META_APP_SECRET || !process.env.META_LOGIN_CONFIG_ID || !process.env.CRON_SECRET) {
  console.error("ADMIN_PASSWORD · META_APP_ID · META_APP_SECRET · META_LOGIN_CONFIG_ID · CRON_SECRET 가 필요합니다(값은 출력하지 않음)");
  process.exit(2);
}
const SHOTS = process.env.E2E_IG_SHOTS ?? "docs/reports/phase-5";
mkdirSync(SHOTS, { recursive: true });

const sb = adminClient();
const rows = [];
let failed = false;
async function check(name, fn) {
  try {
    rows.push(`| ${name} | 통과 | ${(await fn()) ?? ""} |`);
  } catch (e) {
    failed = true;
    rows.push(`| ${name} | 실패 | ${String(e?.message ?? e).replace(/\s+/g, " ").slice(0, 300)} |`);
    console.error(e);
  }
}
const assert = (ok, msg) => {
  if (!ok) throw new Error(msg);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms, what) {
  const t0 = Date.now();
  let last;
  while (Date.now() - t0 < ms) {
    last = await fn().catch((e) => `오류 ${e.message}`);
    if (last === true) return Date.now() - t0;
    await sleep(500);
  }
  throw new Error(`${what}: ${ms / 1000}초 안에 안 됨(${last})`);
}

const db = {
  conn: async () => (await sb.from("instagram_connection").select("*").eq("is_test", true).maybeSingle()).data,
  posts: async () => (await sb.from("instagram_posts").select("*").eq("is_test", true).order("position")).data ?? [],
  files: async () => ((await sb.storage.from("site-media").list("e2e/instagram", { limit: 1000 })).data ?? []).filter((f) => f.id).map((f) => `e2e/instagram/${f.name}`),
  realFiles: async () => ((await sb.storage.from("site-media").list("instagram", { limit: 1000 })).data ?? []).filter((f) => f.id).length,
};

const errors = [];
/** 일부러 4xx 로 답하는 안내 화면(다른 계정 403)을 여는 동안만, 브라우저가 남기는 그 상태 코드 줄을 오류로 세지 않는다 */
let allowStatus = null;
function watch(page, where) {
  page.on("pageerror", (e) => errors.push(`${where} pageerror ${String(e).slice(0, 160)}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (allowStatus && m.text().includes(`status of ${allowStatus}`)) return;
    errors.push(`${where} console ${m.text().slice(0, 160)}`);
  });
}
const META_HOST = /(^|\.)(instagram\.com|facebook\.com|facebook\.net|fbcdn\.net|cdninstagram\.com)$/i;

/** 메인 화면: 구역 상태가 원하는 것이 될 때까지 다시 연다(ISR 이라 쓰고 난 첫 요청은 예전 화면일 수 있다) */
async function mainState(page) {
  await page.goto(`${BASE}/?t=${Date.now()}`, { waitUntil: "load" });
  const g = page.locator("[data-instagram-grid]");
  const grid = (await g.count()) ? await g.getAttribute("data-instagram-grid") : null;
  if (grid) return `grid:${grid}`;
  const sec = await page.locator("#instagram").count();
  if (!sec) return "hidden";
  const text = await page.locator("#instagram").innerText();
  if (text.includes("게시물 1")) return "placeholder";
  // 연결 전(Phase 4e): 머리 + 안내 한 칸만, 게시물 칸 · 사진 없음
  const tile = await page.locator("[data-instagram-follow-tile]").count();
  const posts = await page.locator("#instagram [data-instagram-post], #instagram li").count();
  return tile === 1 && posts === 0 && text.includes("인스타그램에서 작업 소식을 확인하세요") ? "guide" : "other";
}
async function waitMain(page, want, ms = 45000) {
  let last = "";
  await until(async () => (last = await mainState(page)) === want || last, ms, `메인 구역 '${want}'`);
  return last;
}
/** 화면 밖 사진(lazy)도 불러온 뒤 찍는다 */
async function allImages(page, scope = "main") {
  await page.evaluate(() => document.querySelectorAll('img[loading="lazy"]').forEach((i) => (i.loading = "eager")));
  await page.waitForFunction((sel) => [...document.querySelectorAll(`${sel} img`)].every((i) => i.complete && i.naturalWidth > 0), scope, { timeout: 20000 });
}
/** 연결 뒤 첫 가져오기(응답 뒤에 돈다)가 끝날 때까지 */
async function fetched(ms = 30000, since = null) {
  return until(async () => {
    const c = await db.conn();
    return Boolean(c && c.synced_at && (!since || c.connected_at !== since)) || `synced_at ${c?.synced_at ?? "없음"}`;
  }, ms, "첫 가져오기 끝");
}
async function shot(page, file, locator) {
  const buf = locator ? await locator.screenshot() : await page.screenshot({ fullPage: true });
  await sharp(buf).webp({ quality: 80 }).toFile(`${SHOTS}/${file}`);
}

const fake = await startFakeMeta({ port: FAKE_PORT, appId: process.env.META_APP_ID, appSecret: process.env.META_APP_SECRET });
const browser = await chromium.launch();
try {
  await dropTestInstagram(sb);
  // DB 에서 바로 지운 뒤에는 메인이 예전 화면(캐시)일 수 있다 — 다음 시험이 기다리지 않게 다시 그린다(Phase 4g)
  await freshPages(BASE, ["/"]).catch(() => {});
  const realFilesBefore = await db.realFiles();
  const admin = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, reducedMotion: "reduce" });
  const ap = await admin.newPage();
  watch(ap, "관리자");
  ap.on("dialog", (d) => d.accept());
  await login(ap, BASE, PW);

  const openAdmin = async () => {
    await ap.goto(`${BASE}/admin/instagram`, { waitUntil: "load" });
    await hydrated(ap, "main a, main button");
    return ap.locator("[data-instagram-state]").getAttribute("data-instagram-state");
  };
  /** [인스타그램 연결하기]. 이미 '연결됨'이면 단추가 없으니 같은 주소(/api/instagram/connect)를 바로 연다 */
  const connectByButton = async () => {
    await openAdmin();
    const button = ap.locator("[data-instagram-connect]");
    if (await button.count()) await button.click();
    else await ap.goto(`${BASE}/api/instagram/connect`);
    await ap.locator("[data-instagram-notice]").waitFor({ timeout: 20000 });
    return ap.locator("[data-instagram-notice]").getAttribute("data-instagram-notice");
  };

  await check("시작: 시험 줄 0 · 관리자 '연결 전'(안내 두 줄 · 연결 단추 · 연결 링크 단추) · 메인은 머리 + 안내 한 칸", async () => {
    const st = await openAdmin();
    assert(st === "disconnected", `상태 ${st}`);
    const guide = await ap.locator("[data-instagram-guide] li").allInnerTexts();
    assert(guide.length === 2 && guide[0].includes("테스터 초대") && guide[1].includes("카카오톡"), `안내 ${guide.join(" / ")}`);
    assert((await ap.locator("[data-instagram-connect]").innerText()).includes("인스타그램 연결하기"), "연결 단추");
    assert((await ap.locator("[data-instagram-link-create]").innerText()).includes("연결 링크 만들기"), "연결 링크 단추");
    await shot(ap, "admin-instagram-before-390.webp");
    const m = await waitMain(await admin.newPage(), "guide", 20000);
    return `연결 전 · 메인 ${m}`;
  });

  // ---------- 가: 관리자 [인스타그램 연결하기] ----------
  await check("가: [인스타그램 연결하기] → 가짜 로그인 → '연결됐습니다' · 로그인 주소 인자 · 코드 교환 인자", async () => {
    const notice = await connectByButton();
    assert(notice === "connected", `안내 ${notice}`);
    assert((await ap.locator("h1").innerText()) === "연결됐습니다", "제목");
    assert((await ap.locator("[data-instagram-notice] a").getAttribute("href")) === "/admin/instagram", "관리자로 가는 단추");
    const d = fake.st.dialogs.at(-1);
    assert(d.client_id === process.env.META_APP_ID, "client_id 가 META_APP_ID 와 다름");
    assert(d.config_id === process.env.META_LOGIN_CONFIG_ID, "config_id 가 META_LOGIN_CONFIG_ID 와 다름");
    assert(d.redirect_uri === `${BASE}/api/instagram/callback`, `redirect_uri ${d.redirect_uri}`);
    assert(d.response_type === "code" && d.override_default_response_type === "true", "response_type · override");
    assert(/^[\w-]{22}\.\d{10}\.[\w-]{43}$/.test(d.state), "state 모양");
    const ex = fake.st.exchanges.at(-1);
    assert(ex.ok && ex.params.join(",") === "client_id,client_secret,code,redirect_uri", `교환 ${ex.params.join(",")} ${ex.ok}`);
    return "client_id · config_id · redirect_uri · response_type=code · override_default_response_type=true · state(서명) / 교환 client_id · client_secret · code · redirect_uri";
  });

  await check("가: 첫 가져오기(응답 뒤) → 시험 줄 9개 · 사진 9장 · 토큰 칸은 암호문", async () => {
    const ms = await fetched();
    assert((await db.posts()).length === 9, `게시물 ${(await db.posts()).length}개`);
    const c = await db.conn();
    assert(c && c.username === OWNER.username && c.connected_via === "owner" && c.status === "connected", "연결 줄");
    assert(c.token_ciphertext.startsWith("v1.") && !c.token_ciphertext.includes("tok-"), "암호문");
    const posts = await db.posts();
    assert(!posts.some((p) => p.id.endsWith("0000004")), "media_url 이 빠진 사진은 건너뜀");
    assert(posts.every((p) => p.image_path === `e2e/instagram/${p.id}.webp`), "사진 경로");
    const files = await db.files();
    assert(files.length === 9, `사진 ${files.length}장`);
    return `${(ms / 1000).toFixed(1)}초 · 영상 ${posts.filter((p) => p.media_type === "VIDEO").length} · 여러 장 ${posts.filter((p) => p.media_type === "CAROUSEL_ALBUM").length} · 사진 9장(640px 정사각 WebP)`;
  });

  await check("가: 옮긴 사진은 가운데 정사각형 640px WebP", async () => {
    const { data } = await sb.storage.from("site-media").download((await db.posts())[0].image_path);
    const meta = await sharp(Buffer.from(await data.arrayBuffer())).metadata();
    assert(meta.format === "webp" && meta.width === 640 && meta.height === 640 && !meta.exif, `${meta.format} ${meta.width}×${meta.height}`);
    return "webp 640×640 · 사진 정보 없음";
  });

  // ---------- 메인 구역 ----------
  for (const width of [1440, 390]) {
    await check(`메인(${width}): 구역 9칸 · 우리 저장소 사진 200 · 게시물 링크 새 창 · 인스타그램 · 페이스북 요청 0`, async () => {
      const mobile = width < 600;
      const ctx = await browser.newContext({ viewport: { width, height: mobile ? 844 : 900 }, ...(mobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), reducedMotion: "reduce" });
      const page = await ctx.newPage();
      watch(page, `메인 ${width}`);
      await waitMain(page, "grid:9");
      const outside = [];
      page.on("request", (r) => {
        try {
          if (META_HOST.test(new URL(r.url()).hostname)) outside.push(new URL(r.url()).hostname);
        } catch {}
      });
      await page.goto(`${BASE}/?t=${Date.now()}`, { waitUntil: "load" });
      await page.locator("#instagram").scrollIntoViewIfNeeded();
      await allImages(page, "#instagram");
      const tiles = await page.locator("[data-instagram-post]").evaluateAll((as) =>
        as.map((a) => ({ href: a.getAttribute("href"), target: a.getAttribute("target"), rel: a.getAttribute("rel"), src: a.querySelector("img")?.currentSrc, alt: a.querySelector("img")?.alt, name: a.textContent })),
      );
      assert(tiles.length === 9, `칸 ${tiles.length}`);
      for (const t of tiles) {
        assert(/^https:\/\/www\.instagram\.com\/p\/E2E\d+\/$/.test(t.href), `링크 ${t.href}`);
        assert(t.target === "_blank" && t.rel === "noopener noreferrer", "새 창 · rel");
        assert((t.name ?? "").includes("(새 창)"), "이름에 '새 창'");
        const inner = new URL(t.src).searchParams.get("url") ?? t.src;
        assert(inner.startsWith(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/site-media/e2e/instagram/`), `사진 주소 ${inner.slice(0, 80)}`);
        const r = await page.request.get(t.src);
        assert(r.status() === 200 && (r.headers()["content-type"] ?? "").startsWith("image/"), `사진 ${r.status()}`);
        const raw = await page.request.get(inner);
        assert(raw.status() === 200 && raw.headers()["content-type"] === "image/webp", `저장소 사진 ${raw.status()}`);
      }
      // 캡션 없는 게시물: '@wannab.homecare 인스타그램 게시물'(Phase 4h). 대체 텍스트에 해시태그 · 이모지 없음
      assert(tiles.some((t) => t.alt === "@wannab.homecare 인스타그램 게시물"), "캡션 없는 게시물의 대체 텍스트");
      assert(tiles.every((t) => t.alt && !/[#\p{Extended_Pictographic}]/u.test(t.alt) && [...t.alt].length <= 60), `대체 텍스트 모양 ${JSON.stringify(tiles.map((t) => t.alt))}`);
      assert(tiles.some((t) => t.alt.startsWith("시험 게시물")), "캡션 대체 텍스트");
      const badges = await page.locator("[data-instagram-post] span[aria-hidden]").count();
      assert(badges >= 2, `영상 · 여러 장 표시 ${badges}`);
      assert(!(await page.locator("#instagram").innerText()).includes("게시물 1\n"), "자리표시가 보임");
      assert(outside.length === 0, `인스타그램 · 페이스북 요청 ${outside.length}건: ${[...new Set(outside)].join(", ")}`);
      await shot(page, `instagram-section-${width}.webp`, page.locator("#instagram"));
      await ctx.close();
      return `9칸 · 사진 200 · 표시 ${badges}개 · 바깥 요청 0`;
    });
  }

  await check("메인: 키보드로 '팔로우' 다음 9칸을 차례로 지나간다 · axe 심각 · 중대 0(390 · 1440)", async () => {
    const out = [];
    for (const width of [390, 1440]) {
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
      const page = await ctx.newPage();
      await page.goto(`${BASE}/?t=${Date.now()}`, { waitUntil: "load" });
      await page.locator('#instagram a[aria-label="인스타그램 팔로우 (새 창)"]').focus();
      for (let i = 0; i < 9; i++) {
        await page.keyboard.press("Tab");
        const ok = await page.evaluate(() => document.activeElement?.hasAttribute("data-instagram-post") ?? false);
        assert(ok, `${width}: Tab ${i + 1}번째가 칸이 아님`);
      }
      const r = await new AxeBuilder({ page }).include("#instagram").analyze();
      const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      assert(bad.length === 0, `${width} axe ${bad.map((v) => v.id).join(",")}`);
      const all = await new AxeBuilder({ page }).analyze();
      const allBad = all.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      assert(allBad.length === 0, `${width} 화면 전체 axe ${allBad.map((v) => v.id).join(",")}`);
      out.push(`${width} Tab 9 · axe 0`);
      await ctx.close();
    }
    return out.join(" / ");
  });

  await check("관리자 '연결됨': 계정 · 마지막으로 가져온 때 · 미리보기 9 · 단추 2개", async () => {
    const st = await openAdmin();
    assert(st === "connected", `상태 ${st}`);
    assert((await ap.locator("[data-instagram-username]").innerText()) === "@wannab.homecare", "계정");
    assert(/^\d{4}\.\d{2}\.\d{2} \d{2}:\d{2}$/.test(await ap.locator("[data-instagram-synced]").innerText()), "가져온 때");
    assert((await ap.locator("[data-instagram-preview] li").count()) === 9, "미리보기");
    assert((await ap.locator("[data-instagram-refresh]").isEnabled()) && (await ap.locator("[data-instagram-disconnect]").isEnabled()), "단추");
    await allImages(ap);
    await shot(ap, "admin-instagram-connected-390.webp");
    return "연결됨 · @wannab.homecare · 9개";
  });

  // ---------- 새 게시물 + [지금 새로 가져오기] ----------
  await check("새 게시물 1개 + [지금 새로 가져오기] → 맨 앞이 바뀌고 아홉 번째 줄 · 사진이 지워진다 · 1분 안에 또 누르면 안내", async () => {
    const before = await db.posts();
    const ninth = before[8];
    fake.st.posts.unshift(post(fake.base, 100, "IMAGE", 0));
    await openAdmin();
    const btn = ap.locator("[data-instagram-refresh]");
    const t0 = Date.now();
    await btn.click();
    await until(async () => (await ap.locator("[data-instagram-message]").innerText()).includes("가져왔습니다. 게시물 9개."), 20000, "가져왔습니다 안내");
    await until(async () => btn.isEnabled(), 5000, "단추가 다시 눌림");
    const ms = Date.now() - t0;
    const after = await db.posts();
    assert(after[0].id === postId(100), `맨 앞 ${after[0].id}`);
    assert(after.length === 9 && !after.some((p) => p.id === ninth.id), "아홉 번째가 빠짐");
    assert(!(await db.files()).includes(ninth.image_path) && (await db.files()).length === 9, "아홉 번째 사진이 지워짐");
    const page = await admin.newPage();
    await until(async () => {
      await page.goto(`${BASE}/?t=${Date.now()}`, { waitUntil: "load" });
      return (await page.locator("[data-instagram-post]").first().getAttribute("href")) === "https://www.instagram.com/p/E2E100/";
    }, 45000, "메인 맨 앞 칸이 새 게시물");
    await page.close();
    await btn.click();
    await until(async () => (await ap.locator("[data-instagram-message]").innerText()).includes("1분 뒤에 다시"), 10000, "1분 안내");
    await until(async () => btn.isEnabled(), 5000, "단추가 다시 눌림(2)");
    return `${(ms / 1000).toFixed(1)}초 · 맨 앞 E2E100 · 빠진 것 ${ninth.id.slice(-3)} 줄 · 사진 삭제 · 두 번째는 '1분 뒤' 안내`;
  });

  // ---------- 토큰 만료 ----------
  await check("토큰 만료(190/463) → '다시 연결 필요' · 대시보드 안내 · 메인 구역은 그대로 · 동기 주소는 CRON_SECRET 없이 401", async () => {
    const no = await fetch(`${BASE}/api/instagram/sync`, { method: "POST" });
    const wrong = await fetch(`${BASE}/api/instagram/sync`, { method: "POST", headers: { authorization: "Bearer wrong" } });
    assert(no.status === 401 && wrong.status === 401, `비밀값 없이 ${no.status} · 틀린 값 ${wrong.status}`);
    fake.st.expired = true;
    const r = await fetch(`${BASE}/api/instagram/sync`, { method: "POST", headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
    const body = await r.json();
    assert(body.ok === false && body.why === "reconnect" && body.error === "token:190/463", JSON.stringify(body));
    const c = await db.conn();
    assert(c.status === "needs_reconnect" && c.last_error === "token:190/463", `상태 ${c.status}`);
    assert((await db.posts()).length === 9 && (await db.files()).length === 9, "게시물 · 사진 그대로");
    const st = await openAdmin();
    assert(st === "reconnect", `관리자 ${st}`);
    assert(await ap.locator("[data-instagram-reconnect]").isVisible(), "다시 연결 안내");
    assert(await ap.locator("[data-instagram-connect]").isVisible(), "연결 단추");
    assert((await ap.locator("[data-instagram-guide] li").count()) === 1, "다시 연결 안내는 브라우저 한 줄");
    assert((await ap.locator("[data-instagram-error]").innerText()).includes("접근 권한이 끝났습니다(메타 코드 190/463)"), "오류 안내");
    await allImages(ap);
    await shot(ap, "admin-instagram-reconnect-390.webp");
    // Phase 4h: 모든 관리자 화면 맨 위의 빨간 띠(대시보드 · 견적 목록) — [인스타그램 설정으로]
    for (const p of ["/admin", "/admin/requests"]) {
      await ap.goto(`${BASE}${p}`, { waitUntil: "load" });
      const b = ap.locator("[data-instagram-banner]");
      assert((await b.getAttribute("data-instagram-banner")) === "disconnected", `${p} 빨간 띠`);
      assert((await b.innerText()).includes("인스타그램 연결이 끊겼습니다. 연결 링크를 만들어 대표님께 보내 주세요."), `${p} 띠 글`);
      assert((await b.getByRole("link", { name: "인스타그램 설정으로" }).getAttribute("href")) === "/admin/instagram", `${p} 단추`);
    }
    const page = await admin.newPage();
    const m = await mainState(page);
    await page.close();
    assert(m === "grid:9", `메인 ${m}`);
    return "401 · 401 · reconnect · 게시물 9 · 관리자 빨간 띠(대시보드 · 견적 목록) · 메인 9칸";
  });

  await check("다시 연결(가) → 'connected' 로 돌아온다", async () => {
    fake.st.expired = false;
    const since = (await db.conn()).connected_at;
    const n = await connectByButton();
    assert(n === "connected", `안내 ${n}`);
    await fetched(30000, since);
    const c = await db.conn();
    assert(c.status === "connected" && c.last_error === null, `상태 ${c.status} ${c.last_error}`);
    // Phase 4h: 다시 연결되면 관리자 빨간 띠가 사라진다(만료를 모르면 띠 없음)
    await ap.goto(`${BASE}/admin/requests`, { waitUntil: "load" });
    assert((await ap.locator("[data-instagram-banner]").count()) === 0, "다시 연결 뒤 빨간 띠가 남음");
    return "connected · 가져오기 끝 · 관리자 빨간 띠 사라짐";
  });

  await check("Phase 4h: 토큰이 7일 안에 끝나면 모든 관리자 화면에 '곧 끊깁니다' 띠 → 8일 남으면 띠 없음", async () => {
    // 시험 연결 줄(is_test)의 끝나는 날만 잠깐 바꾸고 되돌린다
    const was = (await db.conn()).token_expires_at;
    const setExpiry = async (days) => {
      const { error } = await sb.from("instagram_connection").update({ token_expires_at: days === null ? null : new Date(Date.now() + days * 86400e3).toISOString() }).eq("is_test", true);
      assert(!error, error?.message);
    };
    try {
      await setExpiry(3);
      for (const p of ["/admin", "/admin/live-board", "/admin/instagram"]) {
        await ap.goto(`${BASE}${p}`, { waitUntil: "load" });
        const b = ap.locator("[data-instagram-banner]");
        assert((await b.getAttribute("data-instagram-banner")) === "expiring", `${p} 띠 ${await b.getAttribute("data-instagram-banner")}`);
        const t = (await b.innerText()).replace(/\s+/g, " ").trim();
        assert(t.includes("인스타그램 연결이 곧 끊깁니다. 연결 링크를 만들어 대표님께 보내 주세요."), `${p} '${t}'`);
        // 인스타그램 화면에서는 [인스타그램 설정으로] 단추를 숨긴다(이미 그 화면)
        assert((await b.getByRole("link", { name: "인스타그램 설정으로" }).count()) === (p === "/admin/instagram" ? 0 : 1), `${p} 단추`);
      }
      await setExpiry(8);
      await ap.goto(`${BASE}/admin`, { waitUntil: "load" });
      assert((await ap.locator("[data-instagram-banner]").count()) === 0, "8일 남았는데 띠");
    } finally {
      await sb.from("instagram_connection").update({ token_expires_at: was }).eq("is_test", true);
    }
    return "3일 남음 → 대시보드 · 실시간 현황판 · 인스타그램 화면에 '곧 끊깁니다' 띠(인스타그램 화면은 단추 없음) · 8일 남음 → 띠 없음 · 끝나는 날 되돌림";
  });

  // ---------- 취소 · 다른 계정 · state ----------
  await check("취소로 돌아옴 → 안내 한 줄 · 연결 줄 그대로", async () => {
    const before = await db.conn();
    fake.st.dialog = "cancel";
    let n;
    try {
      n = await connectByButton();
    } finally {
      fake.st.dialog = "ok";
    }
    assert(n === "cancelled", `안내 ${n}`);
    const text = await ap.locator("[data-instagram-notice]").innerText();
    assert(text.includes("연결을 취소했습니다") && text.includes("인스타그램 연결하기"), "안내 글");
    assert((await db.conn()).connected_at === before.connected_at, "연결 줄이 바뀜");
    return "'연결을 취소했습니다' · 다시 하는 방법 한 줄";
  });

  await check("다른 계정으로 로그인 → '다른 계정입니다' · 저장하지 않음", async () => {
    const before = await db.conn();
    fake.st.account = "other";
    allowStatus = 403;
    let n;
    try {
      n = await connectByButton();
    } finally {
      fake.st.account = "owner";
      allowStatus = null;
    }
    assert(n === "other_account", `안내 ${n}`);
    assert((await ap.locator("h1").innerText()) === "다른 계정입니다", "제목");
    const c = await db.conn();
    assert(c.username === "wannab.homecare" && c.connected_at === before.connected_at && c.token_ciphertext === before.token_ciphertext, "연결 줄이 바뀜");
    return "다른 계정 · 연결 줄 그대로";
  });

  await check("state: 다시 쓰면 · 위조하면 거부 · 인자가 없으면 '설정용 주소' 한 줄(noindex) · 기록은 다시 쓴 것만(Phase 4g)", async () => {
    const badStates = async () => (await sb.from("instagram_connect_events").select("id", { count: "exact", head: true }).eq("is_test", true).eq("stage", "bad_state")).count ?? -1;
    const b0 = await badStates();
    const replay = await fetch(fake.st.redirects.at(-1));
    assert(replay.status === 400 && (await replay.text()).includes("연결 정보가 맞지 않습니다"), `다시 쓰기 ${replay.status}`);
    const b1 = await badStates();
    assert(b1 === b0 + 1, `다시 쓴 state 기록 ${b0} → ${b1}`);
    const forged = await fetch(`${BASE}/api/instagram/callback?state=${"A".repeat(22)}.${Math.floor(Date.now() / 1000) + 600}.${"B".repeat(43)}&code=x`);
    assert(forged.status === 400, `위조 ${forged.status}`);
    assert((await badStates()) === b1, "위조 state 가 기록됨");
    const bare = await fetch(`${BASE}/api/instagram/callback`);
    const html = await bare.text();
    assert(bare.status === 200 && html.includes("인스타그램 연결 설정용 주소입니다.") && (bare.headers.get("x-robots-tag") ?? "").includes("noindex"), "설정용 주소");
    const codeOnly = await fetch(`${BASE}/api/instagram/callback?code=abc`);
    assert((await codeOnly.text()).includes("인스타그램 연결 설정용 주소입니다."), "code 만 있을 때");
    const c = await db.conn();
    assert(c.status === "connected", "연결 줄");
    return "다시 쓰기 400(기록 1) · 위조 400(기록 0) · 인자 없음 200(noindex) · code 만 200";
  });

  await check("쿠키 없이 돌아와도 연결된다(아이폰 홈 화면 앱처럼 다른 창) · 로그인 없이 [연결하기]는 401", async () => {
    const before = await db.conn();
    const r = await ap.request.get(`${BASE}/api/instagram/connect`, { maxRedirects: 0 });
    assert(r.status() === 303, `연결하기 ${r.status()}`);
    const loc = r.headers()["location"];
    assert(loc.startsWith(`${fake.base}/dialog/oauth?`), "로그인 주소");
    const bare = await browser.newContext();
    const p2 = await bare.newPage();
    await p2.goto(loc, { waitUntil: "load" });
    const n = await p2.locator("[data-instagram-notice]").getAttribute("data-instagram-notice");
    assert(n === "connected", `쿠키 없는 창 ${n}`);
    assert((await bare.cookies()).length === 0, "쿠키가 생김");
    const anon = await p2.request.get(`${BASE}/api/instagram/connect`, { maxRedirects: 0 });
    assert(anon.status() === 401, `로그인 없이 ${anon.status()}`);
    await bare.close();
    await fetched(30000, before.connected_at);
    return "쿠키 0 인 창에서 연결됨 · 로그인 없이 401";
  });

  // ---------- 연결 끊기 ----------
  await check("[연결 끊기] → 연결 줄 0 · 게시물 줄 0 · 사진 0 · 메인은 머리 + 안내 한 칸으로", async () => {
    await fetched();
    await openAdmin();
    const btn = ap.locator("[data-instagram-disconnect]");
    await btn.click();
    await until(async () => (await ap.locator("[data-instagram-message]").innerText()).includes("연결을 끊었습니다"), 20000, "끊었습니다 안내");
    assert((await ap.locator("[data-instagram-state]").getAttribute("data-instagram-state")) === "disconnected", "관리자 상태");
    assert(!(await db.conn()) && (await db.posts()).length === 0 && (await db.files()).length === 0, "줄 · 사진이 남음");
    const page = await admin.newPage();
    const m = await waitMain(page, "guide");
    await page.close();
    return `줄 0 · 사진 0 · 메인 ${m}`;
  });

  // ---------- 나: 토큰 옮기기 ----------
  // 따로 도는 프로세스로 부른다(이 프로세스가 가짜 메타 서버를 맡고 있어 기다리는 동안 막히면 안 된다)
  const seed = (token) => runSeed({ SITE_CONTENT_NS: "e2e", INSTAGRAM_FAKE_META: fake.base, INSTAGRAM_SEED_TOKEN: token, BASE_URL: BASE });
  await check("나: 토큰 옮기기 스크립트 → 계정 이름 · 게시물 수만 출력 · 메인 구역 9칸", async () => {
    const r = await seed(SEED_TOKEN.owner);
    const out = `${r.stdout}${r.stderr}`;
    assert(r.status === 0, `종료 ${r.status}: ${out.slice(0, 200)}`);
    assert(out.includes("계정 @wannab.homecare") && out.includes("게시물 9개"), out.slice(0, 200));
    assert(!out.includes(SEED_TOKEN.owner) && !out.includes("v1."), "토큰 · 암호문이 출력됨");
    const c = await db.conn();
    assert(c.connected_via === "seed" && c.token_ciphertext.startsWith("v1.") && !c.token_ciphertext.includes("seed-owner"), "연결 줄");
    const page = await admin.newPage();
    await waitMain(page, "grid:9");
    await page.close();
    return out.trim().split("\n").join(" / ");
  });

  await check("나: 다른 계정의 토큰 → 저장하지 않고 멈춤", async () => {
    const before = await db.conn();
    const r = await seed(SEED_TOKEN.other);
    const out = `${r.stdout}${r.stderr}`;
    assert(r.status === 1 && out.includes("다른 계정입니다"), `종료 ${r.status}: ${out.slice(0, 160)}`);
    assert(!out.includes(SEED_TOKEN.other), "토큰이 출력됨");
    const c = await db.conn();
    assert(c.token_ciphertext === before.token_ciphertext && c.username === "wannab.homecare", "연결 줄이 바뀜");
    return out.trim();
  });

  await check("코드가 부른 메타 주소는 로그인 · 코드 교환 · 계정 확인 · 게시물 목록 · 토큰 상태 · 사진뿐", async () => {
    const paths = [...new Set(fake.st.calls.map((c) => c.path))];
    const extra = paths.filter((p) => !ALLOWED_PATHS.has(p));
    assert(extra.length === 0 && fake.st.unexpected.length === 0, `그 밖 ${[...extra, ...fake.st.unexpected].join(", ")}`);
    return paths.join(" · ");
  });

  await check("실제 instagram/ 사진 수 그대로 · 콘솔 오류 0", async () => {
    assert((await db.realFiles()) === realFilesBefore, "실제 사진 수가 바뀜");
    assert(errors.length === 0, `${errors.length}건: ${errors.slice(0, 3).join(" / ")}`);
    return `실제 사진 ${realFilesBefore}장 · 콘솔 0`;
  });
  await admin.close();
} catch (e) {
  failed = true;
  rows.push(`| 시험 실행 | 실패 | ${String(e?.message ?? e).slice(0, 300)} |`);
  console.error(e);
} finally {
  await browser.close();
  await fake.close();
  const gone = await dropTestInstagram(sb);
  // DB 에서 바로 지운 뒤에는 메인이 예전 화면(캐시)일 수 있다 — 다음 시험이 기다리지 않게 다시 그린다(Phase 4g)
  await freshPages(BASE, ["/"]).catch(() => {});
  const left = {
    conn: (await sb.from("instagram_connection").select("is_test", { count: "exact", head: true }).eq("is_test", true)).count,
    posts: (await sb.from("instagram_posts").select("is_test", { count: "exact", head: true }).eq("is_test", true)).count,
    states: (await sb.from("instagram_oauth_states").select("is_test", { count: "exact", head: true }).eq("is_test", true)).count,
    files: (await db.files()).length,
  };
  const zero = Object.values(left).every((v) => v === 0);
  rows.push(`| 시험 줄 · 사진 정리 | ${zero ? "통과" : "실패"} | 지움 ${gone.rows}줄 · ${gone.files}장 → 남은 연결 ${left.conn} · 게시물 ${left.posts} · 표시 ${left.states} · 사진 ${left.files} |`);
  if (!zero) failed = true;
  console.log(`\n인스타그램(${BASE})\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
  process.exit(failed ? 1 : 0);
}
