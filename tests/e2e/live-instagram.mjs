/**
 * Phase 5 인스타그램 — 실제 주소 읽기 전용 확인. 값을 쓰지 않는다(메타 · 인스타그램에 로그인하지 않고, 버튼을 누르지 않는다).
 *  - 메인의 인스타그램 구역이 DB 상태와 맞다: 연결 줄이 없거나 게시물이 3개보다 적으면 구역 머리(프로필 · @wannab.homecare · 팔로우)와
 *    '인스타그램에서 최신 작업 보기' 한 칸만(Phase 4e · 게시물 칸 · 사진 · 자리표시 없음),
 *    있으면 3 · 6 · 9칸 · 사진은 우리 저장소(site-media/instagram/) · 링크는 instagram.com 새 창 ·
 *    방문자 브라우저가 인스타그램 · 페이스북으로 보내는 요청 0 (DB 는 서버 키로 읽기만 한다)
 *  - POST /api/instagram/sync: CRON_SECRET 없이 401
 *  - /api/instagram/callback: 인자 없이 '설정용 주소' 한 줄(noindex) · 틀린 state 는 400 이고 아무것도 저장하지 않는다(연결 시도 기록도 늘지 않는다, Phase 4g)
 *  - /api/instagram/connect: 로그인 없이 401
 *  - LIVE_IG_CONNECT=1 이고 ADMIN_PASSWORD 가 있으면: 관리자 › 인스타그램 화면 상태, 로그인 뒤 [연결하기] 주소가
 *    메타 로그인 화면(client_id · config_id · redirect_uri · response_type · state)으로 가는지(따라가지 않는다).
 *    이 확인은 15분짜리 일회용 연결 표시 한 줄을 만든다(쓰지 않으면 그대로 만료) — 그래서 평소 실행에서는 끈다.
 * 연결돼 있으면 docs/reports/phase-5/instagram-live-{1440,390}.webp 를 찍는다(LIVE_IG_SHOTS=0 이면 안 찍음).
 * 실행: BASE_URL=https://wannabhomecare.com node --env-file=.env.local tests/e2e/live-instagram.mjs
 */
import { mkdirSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright";
import sharp from "sharp";

const BASE = (process.env.BASE_URL || "https://wannabhomecare.com").replace(/\/$/, "");
const SHOTS = process.env.LIVE_IG_SHOTS === "0" ? null : "docs/reports/phase-5";
const rows = [];
let failed = false;
async function check(name, fn) {
  try {
    rows.push(`| ${name} | 통과 | ${(await fn()) ?? ""} |`);
  } catch (e) {
    failed = true;
    rows.push(`| ${name} | 실패 | ${String(e?.message ?? e).replace(/\s+/g, " ").slice(0, 300)} |`);
  }
}
const assert = (ok, msg) => {
  if (!ok) throw new Error(msg);
};
const META_HOST = /(^|\.)(instagram\.com|facebook\.com|facebook\.net|fbcdn\.net|cdninstagram\.com)$/i;
const bust = (p) => `${BASE}${p}${p.includes("?") ? "&" : "?"}t=${Date.now()}`;

/**
 * DB 의 실제 상태(읽기만): 연결 줄 · 자동 게시물 수 · 직접 올린 게시물 수(Phase 4g) → 메인에 보여야 할 칸 수와 출처.
 * 연결돼 있고 자동 게시물이 3개 이상이면 자동, 아니면 직접 올린 게시물이 3개 이상이면 그것, 아니면 안내 한 칸.
 */
async function expected() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  const sb = createClient(url, key, { auth: { persistSession: false } });
  const conn = (await sb.from("instagram_connection").select("status, username").eq("is_test", false).maybeSingle()).data;
  const { count } = await sb.from("instagram_posts").select("id", { count: "exact", head: true }).eq("is_test", false);
  const manualValue = (await sb.from("site_content").select("value").eq("key", "instagram_manual").maybeSingle()).data?.value;
  const manual = Array.isArray(manualValue) ? manualValue.length : 0;
  const vis = (k) => Math.min(9, Math.floor(k / 3) * 3);
  const auto = conn ? vis(count ?? 0) : 0;
  const tiles = auto || vis(manual);
  return { connected: Boolean(conn), status: conn?.status ?? null, posts: count ?? 0, manual, tiles, source: auto ? "auto" : tiles ? "manual" : null };
}

const want = await expected();
const browser = await chromium.launch();
try {
  for (const width of [390, 1440]) {
    await check(`메인(${width}): 인스타그램 구역이 DB 상태와 맞다 · 인스타그램 · 페이스북 요청 0`, async () => {
      const mobile = width < 600;
      const ctx = await browser.newContext({ viewport: { width, height: mobile ? 844 : 900 }, ...(mobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), reducedMotion: "reduce" });
      const page = await ctx.newPage();
      const outside = [];
      const consoleErrors = [];
      page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text().slice(0, 120)));
      page.on("pageerror", (e) => consoleErrors.push(String(e).slice(0, 120)));
      page.on("request", (r) => {
        try {
          if (META_HOST.test(new URL(r.url()).hostname)) outside.push(new URL(r.url()).hostname);
        } catch {}
      });
      await page.goto(bust("/"), { waitUntil: "load" });
      const has = await page.locator("#instagram").count();
      let note;
      if (!want || want.tiles === 0) {
        assert(has === 1, "연결 전 구역(머리 + 안내 한 칸)이 없음");
        assert(!(await page.content()).includes("게시물 1<"), "자리표시가 보임");
        const sec = page.locator("#instagram");
        assert((await sec.locator("h2").innerText()).trim() === "@wannab.homecare", "계정 이름");
        assert((await sec.locator("[data-instagram-sub]").innerText()).trim() === "인스타그램에서 작업 소식을 확인하세요", "설명 줄");
        assert(!(await sec.innerText()).includes("최신 게시물 9개"), "연결 전인데 '최신 게시물 9개'");
        const tile = sec.locator("[data-instagram-follow-tile]");
        assert((await tile.count()) === 1, "안내 칸");
        assert((await tile.innerText()).includes("인스타그램에서 최신 작업 보기"), "안내 칸 문구");
        assert((await tile.getAttribute("href")) === "https://www.instagram.com/wannab.homecare" && (await tile.getAttribute("target")) === "_blank", "안내 칸 링크");
        assert((await sec.locator("[data-instagram-post], li").count()) === 0, "게시물 칸이 보임");
        assert((await sec.locator("img").count()) === 1, `사진 ${await sec.locator("img").count()}장(프로필 로고 1개만)`);
        if (SHOTS) {
          mkdirSync("docs/reports/phase-4e", { recursive: true });
          await sharp(await sec.screenshot()).webp({ quality: 80 }).toFile(`docs/reports/phase-4e/instagram-guide-live-${width}.webp`);
        }
        note = `머리 + 안내 한 칸(연결 ${want ? (want.connected ? `됨 · 게시물 ${want.posts}개` : "전") : "DB 못 읽음"})`;
      } else {
        assert(has === 1, "연결됐는데 구역이 없음");
        await page.locator("#instagram").scrollIntoViewIfNeeded();
        await page.evaluate(() => document.querySelectorAll('#instagram img[loading="lazy"]').forEach((i) => (i.loading = "eager")));
        await page.waitForFunction(() => [...document.querySelectorAll("#instagram img")].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 30000 });
        const tiles = await page.locator("[data-instagram-post]").evaluateAll((as) =>
          as.map((a) => ({ href: a.getAttribute("href"), target: a.getAttribute("target"), rel: a.getAttribute("rel"), src: a.querySelector("img")?.currentSrc, name: a.textContent })),
        );
        assert(tiles.length === want.tiles, `칸 ${tiles.length} · DB 로는 ${want.tiles}`);
        const source = await page.locator("#instagram [data-instagram-grid]").getAttribute("data-instagram-source");
        assert(source === want.source, `출처 ${source} · DB 로는 ${want.source}`);
        for (const t of tiles) {
          assert(/^https:\/\/www\.instagram\.com\//.test(t.href) && t.target === "_blank" && t.rel === "noopener noreferrer", `링크 ${t.href}`);
          assert((t.name ?? "").includes("(새 창)"), "이름에 '새 창'");
          const inner = new URL(t.src).searchParams.get("url") ?? t.src;
          const folder = want.source === "auto" ? "instagram" : "instagram-manual";
          assert(inner.includes(`/storage/v1/object/public/site-media/${folder}/`), `사진 주소 ${new URL(inner).pathname.slice(0, 60)}`);
          const r = await page.request.get(t.src);
          assert(r.status() === 200 && (r.headers()["content-type"] ?? "").startsWith("image/"), `사진 ${r.status()}`);
        }
        if (SHOTS) {
          mkdirSync(SHOTS, { recursive: true });
          await sharp(await page.locator("#instagram").screenshot()).webp({ quality: 80 }).toFile(`${SHOTS}/instagram-live-${width}.webp`);
        }
        if (process.env.OUT_4G) {
          mkdirSync(process.env.OUT_4G, { recursive: true });
          await sharp(await page.locator("#instagram").screenshot()).webp({ quality: 80 }).toFile(`${process.env.OUT_4G}/instagram-${width}.webp`);
        }
        // 칸을 누르면 그 게시물이 새 창으로 열린다(새 창의 인스타그램 화면은 불러오지 않고 막는다 — 주소만 본다)
        const before = outside.length;
        await ctx.route(/instagram\.com/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<title>blocked</title>" }));
        const [popup] = await Promise.all([ctx.waitForEvent("page"), page.locator("[data-instagram-post]").first().click()]);
        await popup.waitForURL(/instagram\.com/, { timeout: 10000 }).catch(() => {});
        const popupUrl = popup.url();
        await popup.close();
        outside.length = before; // 누른 뒤 새 창의 요청은 방문자가 누른 것(막아 두었다)
        assert(popupUrl === tiles[0].href, `새 창 주소 ${popupUrl.slice(0, 60)} · 칸 ${tiles[0].href}`);
        assert(consoleErrors.length === 0, `콘솔 오류 ${consoleErrors.join(" / ")}`);
        note = `${tiles.length}칸(${want.source}) · 사진 200 · 링크 instagram.com · 누르면 새 창 그 게시물 · 콘솔 오류 0 · 상태 ${want.status}`;
      }
      assert(outside.length === 0, `인스타그램 · 페이스북 요청 ${outside.length}건`);
      await ctx.close();
      return `${note} · 바깥 요청 0`;
    });
  }

  await check("POST /api/instagram/sync: CRON_SECRET 없이 401 · 틀린 값 401", async () => {
    const a = await fetch(bust("/api/instagram/sync"), { method: "POST" });
    const b = await fetch(bust("/api/instagram/sync"), { method: "POST", headers: { authorization: "Bearer wrong" } });
    assert(a.status === 401 && b.status === 401, `${a.status} · ${b.status}`);
    return "401 · 401";
  });

  await check("/api/instagram/callback: 인자 없이 안내 한 줄(noindex) · 틀린 state 400 · 저장 없음 · 연결 시도 기록 그대로", async () => {
    const before = await expected();
    const events = async () => {
      if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
      const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
      return (await sb.from("instagram_connect_events").select("id", { count: "exact", head: true }).eq("is_test", false)).count;
    };
    const e0 = await events();
    const bare = await fetch(bust("/api/instagram/callback"));
    const html = await bare.text();
    assert(bare.status === 200 && html.includes("인스타그램 연결 설정용 주소입니다.") && (bare.headers.get("x-robots-tag") ?? "").includes("noindex"), `인자 없음 ${bare.status}`);
    const exp = Math.floor(Date.now() / 1000) + 600;
    const wrong = await fetch(`${BASE}/api/instagram/callback?state=${"A".repeat(22)}.${exp}.${"B".repeat(43)}&code=not-a-real-code`);
    assert(wrong.status === 400 && (await wrong.text()).includes("연결 정보가 맞지 않습니다"), `틀린 state ${wrong.status}`);
    const after = await expected();
    assert(JSON.stringify(before) === JSON.stringify(after), "상태가 바뀜");
    const e1 = await events();
    assert(e0 === e1, `연결 시도 기록이 늘어남 ${e0} → ${e1}`);
    return `200 noindex · 400 · 연결 · 게시물 그대로 · 기록 ${e0 ?? "못 읽음"} → ${e1 ?? "못 읽음"}`;
  });

  await check("/api/instagram/connect: 로그인 없이 401(메타로 보내지 않음)", async () => {
    const r = await fetch(bust("/api/instagram/connect"), { redirect: "manual" });
    assert(r.status === 401 && !r.headers.get("location"), `${r.status}`);
    return "401";
  });

  if (process.env.LIVE_IG_CONNECT === "1" && process.env.ADMIN_PASSWORD) {
    await check("관리자 › 인스타그램 화면 · 로그인 뒤 [연결하기] 주소(따라가지 않음)", async () => {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const page = await ctx.newPage();
      await page.goto(`${BASE}/admin/login`);
      await page.locator("#password").fill(process.env.ADMIN_PASSWORD);
      await page.getByRole("button").first().click();
      await page.waitForURL((u) => !u.pathname.startsWith("/admin/login"), { timeout: 20000 });
      await page.goto(`${BASE}/admin/instagram`, { waitUntil: "load" });
      const state = await page.locator("[data-instagram-state]").getAttribute("data-instagram-state");
      const label = (await page.locator("[data-instagram-state]").innerText()).trim();
      const r = await page.request.get(`${BASE}/api/instagram/connect`, { maxRedirects: 0 });
      assert(r.status() === 303, `연결하기 ${r.status()}`);
      const loc = new URL(r.headers()["location"]);
      assert(loc.origin + loc.pathname === "https://www.facebook.com/dialog/oauth", `가는 곳 ${loc.origin}${loc.pathname}`);
      const q = loc.searchParams;
      assert(q.get("client_id") === process.env.META_APP_ID, "client_id 가 META_APP_ID 와 다름");
      assert(q.get("config_id") === process.env.META_LOGIN_CONFIG_ID, "config_id 가 META_LOGIN_CONFIG_ID 와 다름");
      assert(q.get("redirect_uri") === "https://wannabhomecare.com/api/instagram/callback", `redirect_uri ${q.get("redirect_uri")}`);
      assert(q.get("response_type") === "code" && q.get("override_default_response_type") === "true", "response_type · override");
      assert(/^[\w-]{22}\.\d{10}\.[\w-]{43}$/.test(q.get("state") ?? ""), "state 모양");
      assert(!q.has("client_secret") && !loc.href.includes(process.env.META_APP_SECRET ?? "\u0000"), "앱 시크릿이 주소에 있음");
      await ctx.close();
      return `관리자 '${label}'(${state}) · 303 → www.facebook.com/dialog/oauth · client_id · config_id 가 .env.local 과 같음 · redirect_uri · response_type=code · state 모양`;
    });
  }
} finally {
  await browser.close();
  console.log(`\n인스타그램 실제 주소 읽기 확인(${BASE})\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
  process.exit(failed ? 1 : 0);
}
