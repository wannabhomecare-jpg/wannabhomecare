/**
 * Phase 4e · 인스타그램 연결 링크 — 격리 서버 시험(가짜 메타 서버를 이 시험 안에서 띄운다. 진짜 메타에는 아무것도 보내지 않는다).
 *
 *  1. 관리자 '연결 전' → [연결 링크 만들기] → 문장(그대로) + 줄바꿈 + 링크 · [복사] · DB 에는 해시만 · 48시간
 *  2. 다시 만들기(확인 창) → 전 링크는 '링크가 끝났습니다.'(410) · 새 링크는 열림
 *  3. 카카오톡 안(UA KAKAOTALK) → 바깥 브라우저 주소(kakaotalk://web/openExternal) 시도 · 보이는 안내 · 연결 단추 없음
 *  4. 보통 브라우저(쿠키 0) → [인스타그램 연결하기] → 메타 취소 → 링크 그대로 · 다른 계정 → 저장 안 함 · 링크 그대로
 *  5. 성공 → '연결됐습니다' · 관리자 단추 없음 · 링크 '씀' · 다시 열면 끝 · POST 도 끝(표시를 새로 만들지 않음) → 메인 9칸
 *  6. 연결됨 → 관리자에 [연결 링크 만들기] 없음 · 다시 연결 필요 → 다시 보임
 *  7. 틀린 링크 · 모르는 링크 → 410 안내(404 화면 아님) · 링크 화면 · 결과 화면은 noindex · no-store · 픽셀 · 방문 통계 요청 0
 *  8. 연결 시도 기록(Phase 4g) — 카카오톡 열기 · 브라우저 열기 · 메타로 보냄 · 취소 · 다른 계정 · 연결됨 · 쓴 링크 열기가 한 줄씩 ·
 *     오류 종류 말고는 값이 없음 · 모르는 링크는 남기지 않음 · 관리자에 '마지막 연결 시도: M/D HH:mm · 연결됐습니다'
 *
 * 값을 쓰는 시험이다 — 격리 서버(SITE_CONTENT_NS=e2e)에서만 돈다. 시험 줄(is_test=true)만 만들고, 끝나면 지운다.
 * 링크 값은 출력하지 않는다(캡처에서도 가린다). 캡처: docs/reports/phase-4e/link-{admin,ready,kakao,expired,connected}-390.webp
 */
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import sharp from "sharp";
import { adminClient, assertWriteTarget, dropTestInstagram, freshPages } from "./lib/isolation.mjs";
import { FAKE_PORT, startFakeMeta } from "./lib/fake-meta.mjs";
import { hydrated, login } from "./lib/repeat.mjs";

const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
await assertWriteTarget(BASE);
const PW = process.env.ADMIN_PASSWORD;
if (!PW || !process.env.META_APP_ID || !process.env.META_APP_SECRET || !process.env.META_LOGIN_CONFIG_ID) {
  console.error("ADMIN_PASSWORD · META_APP_ID · META_APP_SECRET · META_LOGIN_CONFIG_ID 가 필요합니다(값은 출력하지 않음)");
  process.exit(2);
}
const SHOTS = process.env.E2E_LINK_SHOTS ?? "docs/reports/phase-4e";
mkdirSync(SHOTS, { recursive: true });

const KAKAO =
  "대표님, 아래 링크를 눌러 메타 로그인 후 '허용'을 눌러 주시면 홈페이지에 인스타그램이 연결됩니다. 카카오톡 안에서 열리면 사파리나 크롬으로 열어 주세요.";
const LINK_RE = new RegExp(`^${BASE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/instagram/connect/([A-Za-z0-9_-]{43})$`);
const KAKAO_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.9.5";
const sha = (t) => createHash("sha256").update(t, "utf8").digest("hex");
/** 링크 값은 시험 출력에도 남기지 않는다 */
const mask = (s) => s.replace(/(instagram\/connect\/|instagram%2Fconnect%2F)[A-Za-z0-9_-]{43}/g, "$1<링크>");

const sb = adminClient();
const rows = [];
let failed = false;
async function check(name, fn) {
  try {
    rows.push(`| ${name} | 통과 | ${(await fn()) ?? ""} |`);
  } catch (e) {
    failed = true;
    rows.push(`| ${name} | 실패 | ${mask(String(e?.message ?? e)).replace(/\s+/g, " ").slice(0, 300)} |`);
    console.error(mask(String(e?.stack ?? e)).slice(0, 600));
  }
}
const assert = (ok, msg) => {
  if (!ok) throw new Error(msg);
};

const db = {
  links: async () => (await sb.from("instagram_connect_links").select("*").eq("is_test", true).order("created_at")).data ?? [],
  states: async () => (await sb.from("instagram_oauth_states").select("value, link_hash, used_at").eq("is_test", true)).data ?? [],
  conn: async () => (await sb.from("instagram_connection").select("status, username").eq("is_test", true).maybeSingle()).data,
  events: async () => (await sb.from("instagram_connect_events").select("*").eq("is_test", true).order("created_at")).data ?? [],
};

const errors = [];
const tracked = []; // 링크 · 결과 화면에서 나간 픽셀 · 방문 통계 요청
function watch(page, where, allow = []) {
  page.on("pageerror", (e) => errors.push(`${where} pageerror ${String(e).slice(0, 160)}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const t = m.text();
    if (allow.some((a) => t.includes(a))) return;
    errors.push(`${where} console ${mask(t).slice(0, 160)}`);
  });
  page.on("request", (r) => {
    const u = r.url();
    if (/facebook\.(com|net)|\/api\/visit/.test(u)) tracked.push(`${where} ${new URL(u).hostname}${new URL(u).pathname}`);
  });
}
async function shot(page, file, mask = []) {
  const buf = await page.screenshot({ fullPage: true, mask });
  await sharp(buf).webp({ quality: 80 }).toFile(`${SHOTS}/${file}`);
}
const mobile = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, reducedMotion: "reduce" };

const fake = await startFakeMeta({ port: FAKE_PORT, appId: process.env.META_APP_ID, appSecret: process.env.META_APP_SECRET });
const browser = await chromium.launch();
let linkA = null;
let linkB = null;
try {
  await dropTestInstagram(sb);
  // DB 에서 바로 지운 뒤에는 메인이 예전 화면(캐시)일 수 있다 — 다음 시험이 기다리지 않게 다시 그린다(Phase 4g)
  await freshPages(BASE, ["/"]).catch(() => {});
  const admin = await browser.newContext({ ...mobile, permissions: ["clipboard-read", "clipboard-write"] });
  const ap = await admin.newPage();
  watch(ap, "관리자");
  ap.on("dialog", (d) => d.accept());
  await login(ap, BASE, PW);
  const openAdmin = async () => {
    await ap.goto(`${BASE}/admin/instagram`, { waitUntil: "load" });
    await hydrated(ap, "main a, main button");
    return ap.locator("[data-instagram-state]").getAttribute("data-instagram-state");
  };
  const makeLink = async () => {
    await ap.locator("[data-instagram-link-create]").click();
    await ap.locator("[data-instagram-link-text]").waitFor({ timeout: 15000 });
    await ap.waitForFunction(() => !document.querySelector("[data-instagram-link-create]")?.hasAttribute("disabled"));
    return ap.locator("[data-instagram-link-text]").inputValue();
  };

  await check("1. 연결 전 → [연결 링크 만들기] → 문장 그대로 + 줄바꿈 + 링크 · [복사] · DB 에는 해시만 · 48시간", async () => {
    assert((await openAdmin()) === "disconnected", "관리자 상태");
    const text = await makeLink();
    const [head, url, ...rest] = text.split("\n");
    assert(head === KAKAO && rest.length === 0, "문장이 받은 것과 다름");
    const m = LINK_RE.exec(url ?? "");
    assert(m, "링크 모양");
    linkA = m[1];
    await ap.locator("[data-instagram-link-copy]").click();
    await ap.getByText("문장과 링크를 복사했습니다.").waitFor({ timeout: 5000 });
    const clip = await ap.evaluate(() => navigator.clipboard.readText());
    assert(clip === text, "복사한 값이 칸과 다름");
    const links = await db.links();
    assert(links.length === 1 && links[0].token_hash === sha(linkA) && !links[0].used_at, `링크 줄 ${links.length}`);
    assert(!JSON.stringify(links).includes(linkA), "DB 에 링크 값이 있음");
    const hours = (new Date(links[0].expires_at) - new Date(links[0].created_at)) / 3600e3;
    assert(Math.abs(hours - 48) < 0.01, `유효 ${hours.toFixed(2)}시간`);
    await shot(ap, "link-admin-390.webp", [ap.locator("[data-instagram-link-text]")]);
    return `문장 1줄 + 링크 1줄 · 복사 같음 · 해시 64자 · ${hours.toFixed(0)}시간 · 쓰지 않음`;
  });

  await check("2. 다시 만들기(확인 창) → 전 링크 '링크가 끝났습니다.'(410) · 새 링크 200", async () => {
    const text = await makeLink();
    linkB = LINK_RE.exec(text.split("\n")[1] ?? "")?.[1];
    assert(linkB && linkB !== linkA, "새 링크");
    const a = await fetch(`${BASE}/instagram/connect/${linkA}`);
    const aHtml = await a.text();
    assert(a.status === 410 && aHtml.includes("링크가 끝났습니다.") && aHtml.includes("팀장님께 새 링크를 받아 주세요."), `전 링크 ${a.status}`);
    const b = await fetch(`${BASE}/instagram/connect/${linkB}`);
    assert(b.status === 200 && (await b.text()).includes("인스타그램 연결하기"), `새 링크 ${b.status}`);
    const links = await db.links();
    const open = links.filter((l) => !l.used_at && new Date(l.expires_at) > new Date());
    assert(links.length === 2 && open.length === 1 && open[0].token_hash === sha(linkB), `열린 링크 ${open.length}`);
    return "전 링크 410 · 새 링크 200 · 열린 링크 1개";
  });

  await check("3. 카카오톡 안 → 바깥 브라우저 주소 시도 · 공유 단추 · ⋮ 안내 · 연결 단추 없음 · 아무것도 쓰지 않음", async () => {
    const ctx = await browser.newContext({ ...mobile, userAgent: KAKAO_UA });
    const page = await ctx.newPage();
    watch(page, "카카오톡", ["kakaotalk", "scheme does not have a registered handler", "Failed to launch"]);
    const statesBefore = (await db.states()).length;
    // 화면이 곧바로 kakaotalk:// 로 넘기려 해서 자동화 브라우저는 그 이동을 끝내지 못한다 — 응답이 오면 화면 요소를 기다린다
    const res = await page.goto(`${BASE}/instagram/connect/${linkB}`, { waitUntil: "commit" });
    assert(res.status() === 200, `상태 ${res.status()}`);
    await page.locator("[data-instagram-link-guide]").waitFor({ timeout: 15000 });
    assert((await page.locator("main").getAttribute("data-instagram-link")) === "kakao", "카카오톡 화면");
    const href = await page.locator("[data-instagram-link-external]").getAttribute("href");
    assert(href === `kakaotalk://web/openExternal?url=${encodeURIComponent(`${BASE}/instagram/connect/${linkB}`)}`, "바깥 브라우저 주소");
    const guide = (await page.locator("[data-instagram-link-guide]").innerText()).replace(/\s+/g, " ");
    assert(guide.includes("아이폰") && guide.includes("공유 단추") && guide.includes("Safari") && guide.includes("안드로이드") && guide.includes("⋮"), guide);
    assert((await page.locator("[data-instagram-link-go]").count()) === 0, "카카오톡 안인데 연결 단추");
    const src = await res.text();
    assert(src.includes('location.href="kakaotalk://web/openExternal?url="+encodeURIComponent(u)'), "바로 여는 스크립트");
    assert((await db.states()).length === statesBefore, "연결 표시가 생김");
    await shot(page, "link-kakao-390.webp");
    await ctx.close();
    return `안내 '${guide.slice(0, 80)}…' · 연결 표시 0 · 링크 그대로`;
  });

  // 다른 계정(403) · 끝난 링크(410)는 일부러 그 상태 코드로 답한다 — 브라우저가 남기는 그 줄만 오류로 세지 않는다
  const linkPage = async (where) => {
    const ctx = await browser.newContext(mobile);
    const page = await ctx.newPage();
    watch(page, where, ["status of 403", "status of 410"]);
    const res = await page.goto(`${BASE}/instagram/connect/${linkB}`, { waitUntil: "load" });
    return { ctx, page, res };
  };

  await check("4. 보통 브라우저(쿠키 0) → 큰 단추 · noindex · no-store · 메타 취소 → '취소' 안내 · 관리자 단추 없음 · 링크 그대로", async () => {
    fake.reset();
    fake.st.dialog = "cancel";
    const { ctx, page, res } = await linkPage("링크 취소");
    assert(res.status() === 200, `상태 ${res.status()}`);
    const h = res.headers();
    assert(/noindex/.test(h["x-robots-tag"] ?? "") && /no-store/.test(h["cache-control"] ?? "") && h["referrer-policy"] === "no-referrer", "머리 값");
    assert((await page.locator("[data-instagram-link-go]").innerText()).trim() === "인스타그램 연결하기", "단추");
    await shot(page, "link-ready-390.webp");
    await page.locator("[data-instagram-link-go]").click();
    await page.locator("[data-instagram-notice]").waitFor({ timeout: 20000 });
    assert((await page.locator("[data-instagram-notice]").getAttribute("data-instagram-notice")) === "cancelled", "취소 화면");
    assert((await page.locator("main").innerText()).includes("카카오톡으로 받은 링크를 다시 열어 주세요"), "링크 안내");
    assert((await page.locator('a[href="/admin/instagram"]').count()) === 0, "관리자 단추가 보임");
    const d = fake.st.dialogs.at(-1);
    assert(d.client_id === process.env.META_APP_ID && d.config_id === process.env.META_LOGIN_CONFIG_ID && d.redirect_uri === `${BASE}/api/instagram/callback`, "로그인 주소 인자");
    assert(/^[\w-]{22}\.\d{10}\.[\w-]{43}$/.test(d.state), "state 모양");
    const st = (await db.states()).filter((s) => s.link_hash === sha(linkB));
    assert(st.length === 1 && st[0].used_at, `링크에서 만든 표시 ${st.length}`);
    const link = (await db.links()).find((l) => l.token_hash === sha(linkB));
    assert(link && !link.used_at, "취소했는데 링크가 '씀'");
    assert(!(await db.conn()), "연결 줄이 생김");
    await ctx.close();
    return "단추 '인스타그램 연결하기' · client_id · config_id · redirect_uri · state · 표시 1(링크 해시) · 링크 그대로";
  });

  await check("4. 다른 계정으로 로그인 → '다른 계정입니다'(403) · 저장 안 함 · 링크 그대로", async () => {
    fake.reset();
    fake.st.account = "other";
    const { ctx, page } = await linkPage("링크 다른 계정");
    await page.locator("[data-instagram-link-go]").click();
    await page.locator("[data-instagram-notice]").waitFor({ timeout: 20000 });
    assert((await page.locator("[data-instagram-notice]").getAttribute("data-instagram-notice")) === "other_account", "다른 계정 화면");
    assert((await page.locator("main").innerText()).includes("받은 링크를 다시 열어 주세요"), "링크 안내");
    assert(!(await db.conn()), "다른 계정이 저장됨");
    assert(!(await db.links()).find((l) => l.token_hash === sha(linkB)).used_at, "링크가 '씀'");
    await ctx.close();
    return "저장 0 · 링크 그대로";
  }).finally(() => fake.reset());

  await check("5. 성공 → '연결됐습니다' · 닫아도 된다는 안내 · 관리자 단추 없음 · 링크 '씀' · 다시 열면 끝 · POST 도 끝", async () => {
    fake.reset();
    const { ctx, page } = await linkPage("링크 성공");
    await page.locator("[data-instagram-link-go]").click();
    await page.locator("[data-instagram-notice]").waitFor({ timeout: 20000 });
    assert((await page.locator("[data-instagram-notice]").getAttribute("data-instagram-notice")) === "connected", "연결 화면");
    assert((await page.locator("h1").innerText()) === "연결됐습니다", "제목");
    assert((await page.locator("main").innerText()).includes("이제 이 창을 닫으셔도 됩니다."), "안내");
    assert((await page.locator('a[href="/admin/instagram"]').count()) === 0, "관리자 단추가 보임");
    await shot(page, "link-connected-390.webp");
    const c = await db.conn();
    assert(c && c.username === "wannab.homecare" && c.status === "connected", "연결 줄");
    const link = (await db.links()).find((l) => l.token_hash === sha(linkB));
    assert(link?.used_at, "링크가 '씀'이 아님");
    const again = await page.goto(`${BASE}/instagram/connect/${linkB}`, { waitUntil: "load" });
    assert(again.status() === 410 && (await page.locator("h1").innerText()) === "링크가 끝났습니다.", `다시 열기 ${again.status()}`);
    await shot(page, "link-expired-390.webp");
    const before = (await db.states()).length;
    const post = await fetch(`${BASE}/instagram/connect/${linkB}`, { method: "POST", redirect: "manual" });
    assert(post.status === 410 && (await db.states()).length === before, `POST ${post.status}`);
    await ctx.close();
    return "연결 줄 wannab.homecare · 링크 '씀' · 다시 열기 410 · POST 410 · 표시 늘지 않음";
  });

  await check("5-1. 링크로 연결한 뒤 메인 인스타그램 구역이 9칸이 된다(연결 직후 가져오기 · 안내 한 칸 없어짐)", async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    const page = await ctx.newPage();
    watch(page, "메인");
    // 가져오기는 연결 직후 뒤에서 돈다. 데이터가 바뀐 뒤 첫 요청은 예전 화면일 수 있어 몇 번 다시 연다
    let tiles = 0;
    let guide = 1;
    for (let i = 0; i < 20 && (tiles !== 9 || guide !== 0); i++) {
      await page.goto(`${BASE}/?ig=${Date.now()}`, { waitUntil: "load" });
      tiles = await page.locator("#instagram [data-instagram-post]").count();
      guide = await page.locator("#instagram [data-instagram-follow-tile]").count();
      if (tiles !== 9 || guide !== 0) await page.waitForTimeout(2000);
    }
    assert(tiles === 9, `게시물 칸 ${tiles}`);
    assert(guide === 0, "안내 한 칸이 남음");
    await ctx.close();
    return "메인 9칸 · 안내 한 칸 0";
  });

  await check("6. 연결됨 → [연결 링크 만들기] 없음 · 다시 연결 필요 → 다시 보임", async () => {
    assert((await openAdmin()) === "connected", "관리자 상태");
    assert((await ap.locator("[data-instagram-link-create]").count()) === 0, "연결됨인데 링크 단추");
    const { error } = await sb.from("instagram_connection").update({ status: "needs_reconnect" }).eq("is_test", true);
    assert(!error, "상태 바꾸기");
    assert((await openAdmin()) === "reconnect", "다시 연결 필요");
    assert((await ap.locator("[data-instagram-link-create]").count()) === 1, "다시 연결 필요인데 링크 단추 없음");
    return "연결됨 0개 · 다시 연결 필요 1개";
  });

  await check("7. 틀린 링크 · 모르는 링크 → 410 안내(404 아님) · POST 도 410 · 표시 늘지 않음 · 기록 늘지 않음", async () => {
    const before = (await db.states()).length;
    const eventsBefore = (await db.events()).length;
    const out = [];
    for (const t of ["abc", "x".repeat(43), "A".repeat(42) + "!"]) {
      const r = await fetch(`${BASE}/instagram/connect/${t}`);
      const html = await r.text();
      assert(r.status === 410 && html.includes("링크가 끝났습니다.") && /noindex/.test(r.headers.get("x-robots-tag") ?? ""), `${t.slice(0, 5)}… ${r.status}`);
      const p = await fetch(`${BASE}/instagram/connect/${t}`, { method: "POST", redirect: "manual" });
      assert(p.status === 410, `POST ${p.status}`);
      out.push(r.status);
    }
    assert((await db.states()).length === before, "표시가 생김");
    assert((await db.events()).length === eventsBefore, "모르는 링크가 기록됨");
    return `GET ${out.join("/")} · POST 410 · 기록 그대로`;
  });

  await check("8. 연결 시도 기록(Phase 4g) — 단계마다 한 줄 · 오류 종류 말고는 값 없음 · 관리자에 '마지막 연결 시도'", async () => {
    const ev = await db.events();
    const seq = ev.map((e) => `${e.stage}${e.detail ? `:${e.detail}` : ""}`);
    for (const need of ["link_open:kakao", "link_open:browser", "start", "cancelled", "other_account", "connected", "link_closed:used"]) {
      assert(seq.includes(need), `${need} 없음(${seq.join(", ")})`);
    }
    assert(ev.filter((e) => e.stage !== "bad_state").every((e) => e.via === "link"), "시작한 곳");
    const cols = new Set(ev.flatMap((e) => Object.keys(e)));
    assert([...cols].sort().join(",") === "created_at,detail,id,is_test,stage,via", `열 ${[...cols].join(",")}`);
    assert(ev.every((e) => e.detail === null || /^[a-z_]{1,20}(:[0-9]{1,6}(\/[0-9]{1,8})?)?$/.test(e.detail)), "오류 종류 꼴");
    const all = JSON.stringify(ev);
    assert(!all.includes(linkA) && !all.includes(linkB) && !all.includes(sha(linkB)), "링크 값 · 해시가 기록됨");
    await openAdmin();
    const line = (await ap.locator("[data-instagram-attempt]").innerText()).replace(/\s+/g, " ").trim();
    assert(/^마지막 연결 시도: \d{1,2}\/\d{1,2} \d{2}:\d{2} · 연결됐습니다$/.test(line), line);
    assert((await ap.locator("[data-instagram-attempt]").getAttribute("data-instagram-attempt")) === "connected", "단계 표시");
    // 최근 기록(접어 둠)은 새것부터 8줄
    await ap.locator("[data-instagram-attempts] summary").click();
    const items = await ap.locator("[data-instagram-attempt-list] li").allInnerTexts();
    assert(items.length === Math.min(8, ev.length), `최근 기록 ${items.length}줄`);
    assert(items[0].includes("이미 쓴 연결 링크를 열었습니다") && items.some((t) => t.includes("연결됐습니다")), items.slice(0, 3).join(" / "));
    // Phase 4g 캡처는 이번 리포트 폴더에(관리자 화면 · 링크 값 없음)
    await sharp(await ap.screenshot({ fullPage: true })).webp({ quality: 80 }).toFile(`${process.env.E2E_4G_SHOTS ?? "docs/reports/phase-4g"}/admin-attempts-390.webp`);
    return `${ev.length}줄(${seq.join(" → ")}) · 관리자 '${line}'`;
  });

  await check("링크 · 결과 화면에서 픽셀 · 방문 통계 요청 0 · 콘솔 오류 0 · 메타 가짜 서버가 모르는 주소 0", async () => {
    assert(tracked.length === 0, tracked.join(", "));
    assert(errors.length === 0, errors.join(" / "));
    assert(fake.st.unexpected.length === 0, fake.st.unexpected.join(", "));
    return "0 · 0 · 0";
  });
  await admin.close();
} finally {
  await browser.close();
  await fake.close();
  const gone = await dropTestInstagram(sb).catch(() => ({ rows: -1, files: -1 }));
  // DB 에서 바로 지운 뒤에는 메인이 예전 화면(캐시)일 수 있다 — 다음 시험이 기다리지 않게 다시 그린다(Phase 4g)
  await freshPages(BASE, ["/"]).catch(() => {});
  rows.push(`| 정리: 시험 줄 지움 | ${gone.rows >= 0 ? "통과" : "실패"} | ${gone.rows}줄 · 사진 ${gone.files}장 |`);
}
console.log(`\n인스타그램 연결 링크 · 격리 서버(${BASE})\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
process.exit(failed ? 1 : 0);
