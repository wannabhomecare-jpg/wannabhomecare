/**
 * Phase 7b · 하루 한 번 Cron(GET /api/cron/sync) — 격리 서버 시험(가짜 메타 서버를 이 시험 안에서 띄운다. 진짜 메타에는 아무것도 보내지 않는다).
 *
 *  - CRON_SECRET 없이 · 틀린 값이면 401
 *  - 연결(토큰 옮기기 스크립트 → 가짜 메타) → 새 게시물 1개 → Cron 한 번
 *    → 응답 200(60초 안) · 세 단계 결과(아침 요약 · 시트 · 인스타그램) · 'e2e:cron_runs' 기록 1줄
 *    → checked_at · synced_at 이 Cron 시각으로 바뀜 · 새 게시물이 맨 앞 · 메인에 그 게시물 주소
 *  - 토큰 만료 → Cron → 인스타그램 'reconnect:token:190/463' · 다른 두 단계도 기록 · last_error · 기록 2줄
 *  - 관리자 › 인스타그램 '마지막 자동 가져오기' 한 줄(성공 · 실패)
 *  - 메타 호출은 허용된 주소뿐 · 기록에 비밀값 없음
 *
 * 격리 서버는 시트 · 메일 · 휴대폰 알림을 보내지 않는다(SYNC_DISABLED · SITE_CONTENT_NS=e2e). 아침 요약은 'isolated', 시트는 'processed:0'.
 * 값을 쓰는 시험이다 — 격리 서버에서만 돈다. 시험 줄(is_test=true) · e2e/instagram/ 사진 · 'e2e:cron_runs' 만 만들고, 끝나면 지운다.
 * 캡처: docs/reports/phase-7b/admin-instagram-auto-{ok,reconnect}-390.webp
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import sharp from "sharp";
import { adminClient, assertWriteTarget, dropTestInstagram, freshPages } from "./lib/isolation.mjs";
import { ALLOWED_PATHS, FAKE_PORT, post, postId, runSeed, SEED_TOKEN, startFakeMeta } from "./lib/fake-meta.mjs";
import { hydrated, login } from "./lib/repeat.mjs";

const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
await assertWriteTarget(BASE);
const PW = process.env.ADMIN_PASSWORD;
const SECRET = process.env.CRON_SECRET;
if (!PW || !SECRET || !process.env.META_APP_ID || !process.env.META_APP_SECRET || !process.env.META_LOGIN_CONFIG_ID) {
  console.error("ADMIN_PASSWORD · CRON_SECRET · META_APP_ID · META_APP_SECRET · META_LOGIN_CONFIG_ID 가 필요합니다(값은 출력하지 않음)");
  process.exit(2);
}
const SHOTS = process.env.E2E_CRON_SHOTS ?? "docs/reports/phase-7b";
mkdirSync(SHOTS, { recursive: true });
const RUNS_KEY = "e2e:cron_runs";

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
  conn: async () => (await sb.from("instagram_connection").select("status, checked_at, synced_at, last_error").eq("is_test", true).maybeSingle()).data,
  posts: async () => (await sb.from("instagram_posts").select("id, position").eq("is_test", true).order("position")).data ?? [],
  runs: async () => (await sb.from("site_content").select("value").eq("key", RUNS_KEY).maybeSingle()).data?.value?.runs ?? [],
};
const cron = (auth) => fetch(`${BASE}/api/cron/sync`, auth === undefined ? {} : { headers: { authorization: auth } });
async function shot(page, file, locator) {
  const buf = locator ? await locator.screenshot() : await page.screenshot({ fullPage: true });
  await sharp(buf).webp({ quality: 80 }).toFile(`${SHOTS}/${file}`);
}

const fake = await startFakeMeta({ port: FAKE_PORT, appId: process.env.META_APP_ID, appSecret: process.env.META_APP_SECRET });
const browser = await chromium.launch();
try {
  await dropTestInstagram(sb);
  await sb.from("site_content").delete().eq("key", RUNS_KEY);
  const admin = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, reducedMotion: "reduce" });
  const ap = await admin.newPage();
  await login(ap, BASE, PW);
  const autoLine = async () => {
    await ap.goto(`${BASE}/admin/instagram`, { waitUntil: "load" });
    await hydrated(ap, "main a, main button");
    const dd = ap.locator("[data-instagram-auto]");
    return { result: await dd.getAttribute("data-instagram-auto"), text: (await dd.innerText()).trim(), dd };
  };

  await check("Cron: CRON_SECRET 없이 · 틀린 값이면 401(아무 단계도 돌지 않음)", async () => {
    const [a, b] = await Promise.all([cron(), cron("Bearer wrong")]);
    assert(a.status === 401 && b.status === 401, `${a.status} · ${b.status}`);
    assert((await db.runs()).length === 0, "기록이 생김");
    return "401 · 401 · 기록 0";
  });

  let seededAt = null;
  await check("연결(토큰 옮기기 스크립트 → 가짜 메타) · 첫 가져오기 9개 · 관리자 '마지막 자동 가져오기'는 아직 없음", async () => {
    const r = await runSeed({ SITE_CONTENT_NS: "e2e", INSTAGRAM_FAKE_META: fake.base, INSTAGRAM_SEED_TOKEN: SEED_TOKEN.owner, BASE_URL: BASE });
    assert(r.status === 0, `스크립트 ${r.status}: ${r.stderr.slice(0, 200)}`);
    await until(async () => Boolean((await db.conn())?.synced_at) || "synced_at 없음", 30000, "첫 가져오기");
    const c = await db.conn();
    seededAt = c.synced_at;
    assert(c.checked_at === null, "첫 가져오기는 토큰 상태 확인을 하지 않는다");
    assert((await db.posts()).length === 9, "게시물 9");
    const line = await autoLine();
    assert(line.result === "none" && line.text.includes("아직 기록이 없습니다"), JSON.stringify({ r: line.result, t: line.text }));
    return `synced_at 있음 · checked_at 없음 · 게시물 9 · '${line.text}'`;
  });

  await check("Cron 한 번 → 200 · 세 단계 결과 · 기록 1줄 · checked_at · synced_at 이 Cron 시각 · 새 게시물 맨 앞", async () => {
    fake.st.posts = [post(fake.base, 200, "IMAGE", 0), ...fake.st.posts];
    fake.st.calls.length = 0;
    const t0 = Date.now();
    const res = await cron(`Bearer ${SECRET}`);
    const took = Date.now() - t0;
    const body = await res.json();
    assert(res.status === 200 && body.ok === true, `${res.status} ${JSON.stringify(body)}`);
    assert(took < 60000, `${took}ms`);
    assert(body.recorded === true, "기록 못 함");
    const s = body.steps;
    assert(s.digest?.ok === true && s.digest.result === "isolated", `아침 요약 ${JSON.stringify(s.digest)}`);
    assert(s.sheets?.ok === true && s.sheets.result === "processed:0", `시트 ${JSON.stringify(s.sheets)}`);
    assert(s.instagram?.ok === true && s.instagram.result === "ok:9", `인스타그램 ${JSON.stringify(s.instagram)}`);
    const runs = await db.runs();
    assert(runs.length === 1 && runs[0].at === body.at, `기록 ${runs.length}줄`);
    assert(["digest", "sheets", "instagram"].every((k) => typeof runs[0].steps[k]?.result === "string" && typeof runs[0].steps[k]?.ms === "number"), "단계 셋");
    const text = JSON.stringify(runs);
    for (const v of [SECRET, SEED_TOKEN.owner, process.env.META_APP_SECRET, process.env.SUPABASE_SERVICE_ROLE_KEY]) assert(!text.includes(v), "기록에 비밀값");
    assert(!/@|https?:/.test(text), "기록에 주소 · 메일 모양");
    const c = await db.conn();
    const at = Date.parse(body.at);
    assert(c.checked_at && Date.parse(c.checked_at) >= at, `checked_at ${c.checked_at}`);
    assert(c.synced_at && c.synced_at !== seededAt && Date.parse(c.synced_at) >= at, `synced_at ${c.synced_at}`);
    assert(c.status === "connected" && c.last_error === null, `상태 ${c.status} · ${c.last_error}`);
    const posts = await db.posts();
    assert(posts[0]?.id === postId(200) && posts.length === 9, `맨 앞 ${posts[0]?.id}`);
    const paths = new Set(fake.st.calls.map((x) => x.path));
    assert(paths.has("/graph/v27.0/debug_token") && paths.has("/graph/v27.0/<id>/media"), [...paths].join(" "));
    return `${(took / 1000).toFixed(1)}초 · ${Object.entries(s).map(([k, v]) => `${k} ${v.result}`).join(" · ")} · 맨 앞 E2E200`;
  });

  await check("메인: Cron 이 새로 그린 화면에 새 게시물 주소가 보인다", async () => {
    const want = "https://www.instagram.com/p/E2E200/";
    const ms = await until(async () => (await (await fetch(`${BASE}/?t=${Date.now()}`)).text()).includes(want) || "아직 예전 화면", 45000, "새 게시물 주소");
    return `${(ms / 1000).toFixed(1)}초 안에 보임`;
  });

  await check("관리자 '마지막 자동 가져오기': 시각 · 성공(게시물 9개)", async () => {
    const line = await autoLine();
    assert(line.result === "ok:9" && line.text.includes("성공(게시물 9개)"), JSON.stringify({ r: line.result, t: line.text }));
    await shot(ap, "admin-instagram-auto-ok-390.webp", ap.locator("[data-instagram-state]").locator("xpath=ancestor::section[1]"));
    return line.text;
  });

  await check("토큰 만료 → Cron: 인스타그램 'reconnect' · 다른 두 단계도 기록 · last_error · 관리자 한 줄 '연결을 다시'", async () => {
    fake.st.expired = true;
    const res = await cron(`Bearer ${SECRET}`);
    const body = await res.json();
    assert(res.status === 200 && body.recorded === true, `${res.status}`);
    assert(body.steps.instagram.ok === false && body.steps.instagram.result === "reconnect:token:190", `인스타그램 ${JSON.stringify(body.steps.instagram)}`);
    assert(body.steps.digest.result === "isolated" && body.steps.sheets.result === "processed:0", "다른 단계");
    const runs = await db.runs();
    assert(runs.length === 2 && runs[0].steps.instagram.result === "reconnect:token:190", `기록 ${runs.length}줄`);
    const c = await db.conn();
    assert(c.status === "needs_reconnect" && c.last_error === "token:190", `상태 ${c.status} · ${c.last_error}`);
    assert((await db.posts()).length === 9, "게시물은 그대로");
    const line = await autoLine();
    assert(line.text.includes("실패 · 연결을 다시 해 주세요"), line.text);
    await shot(ap, "admin-instagram-auto-reconnect-390.webp", ap.locator("[data-instagram-state]").locator("xpath=ancestor::section[1]"));
    return `${body.steps.instagram.result} · '${line.text}'`;
  });

  await check("메타 호출은 허용된 주소뿐 · 모르는 주소 0", async () => {
    const paths = [...new Set(fake.st.calls.map((c) => c.path))];
    const bad = paths.filter((p) => !ALLOWED_PATHS.has(p));
    assert(bad.length === 0 && fake.st.unexpected.length === 0, `${bad.join(" ")} ${fake.st.unexpected.join(" ")}`);
    return paths.join(" · ");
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
  await sb.from("site_content").delete().eq("key", RUNS_KEY);
  await freshPages(BASE, ["/"]).catch(() => {});
  const left = {
    conn: (await sb.from("instagram_connection").select("is_test", { count: "exact", head: true }).eq("is_test", true)).count,
    posts: (await sb.from("instagram_posts").select("is_test", { count: "exact", head: true }).eq("is_test", true)).count,
    runs: (await sb.from("site_content").select("key", { count: "exact", head: true }).eq("key", RUNS_KEY)).count,
  };
  const zero = Object.values(left).every((v) => v === 0);
  rows.push(`| 시험 줄 · 기록 정리 | ${zero ? "통과" : "실패"} | 지움 ${gone.rows}줄 · ${gone.files}장 → 남은 연결 ${left.conn} · 게시물 ${left.posts} · 기록 ${left.runs} |`);
  if (!zero) failed = true;
  console.log(`\nCron(${BASE})\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
  process.exit(failed ? 1 : 0);
}
