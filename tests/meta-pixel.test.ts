/**
 * Phase 4e 메타 픽셀 — 단위 시험(바깥 통신 없음).
 * 설정 기본값 · ID 확인(숫자 15 – 16자리만) · 싣는 곳(단계 · 격리 서버 · 켬 · ID) · 브라우저 판단(자동화 · 봇 · 관리자 · 도메인) ·
 * 기본 코드(자동 설정 끔 · 고급 매칭 없음 · PageView 한 번) · Lead(서비스 이름만) · 코드 안에서 fbq 를 부르는 곳
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import {
  BOT_UA_RE,
  checkPixelId,
  DEFAULT_META_PIXEL,
  normalizeMetaPixel,
  PIXEL_ID_RE,
  pixelAllowedInBrowser,
  fbcClickIdInCookie,
  fbcCookieString,
  fbcFromSearch,
  FBC_MAX_AGE_SEC,
  installPixelQueue,
  pixelIdForPage,
  pixelReady,
  rememberClickId,
  resetPixelStateForTest,
  testPixelAllowed,
  trackLead,
} from "../src/lib/meta-pixel";

const ID = "1038314261861352";

test("기본값: 켬 · 워너비홈케어 홈페이지 데이터 세트 ID(16자리, Phase 4h)", () => {
  assert.deepEqual(DEFAULT_META_PIXEL, { enabled: true, id: ID });
  assert.ok(PIXEL_ID_RE.test(ID));
  assert.deepEqual(normalizeMetaPixel(null), DEFAULT_META_PIXEL);
  assert.deepEqual(normalizeMetaPixel({ enabled: false, id: "123456789012345" }), { enabled: false, id: "123456789012345" });
  assert.deepEqual(normalizeMetaPixel({ enabled: true, id: "<script>" }), { enabled: true, id: "" });
});

test("ID 확인: 숫자 15 – 16자리만 · 스크립트 · 주소 · 글자 · 길이가 다르면 거부", () => {
  assert.deepEqual(checkPixelId("123456789012345"), { ok: true, id: "123456789012345" });
  assert.deepEqual(checkPixelId(` ${ID} `), { ok: true, id: ID });
  assert.deepEqual(checkPixelId("1038-3142-6186-1352"), { ok: true, id: ID });
  for (const bad of ["", "abc", "<script>fbq('init','1')</script>", "https://connect.facebook.net/en_US/fbevents.js", "12345678901234", "12345678901234567", "1e15", "２３６８７８７５６０６２４３６７"]) {
    assert.equal(checkPixelId(bad).ok, false, bad);
  }
  const r = checkPixelId("<script>");
  assert.ok(!r.ok && r.error.includes("숫자만"));
});

test("싣는 곳(서버): 오픈 단계 · 격리 서버 아님 · 켬 · 맞는 ID 일 때만", () => {
  const on = { enabled: true, id: ID };
  assert.equal(pixelIdForPage({ stage: "production", isolated: false, settings: on }), ID);
  assert.equal(pixelIdForPage({ stage: "preview", isolated: false, settings: on }), null);
  assert.equal(pixelIdForPage({ stage: "production", isolated: true, settings: on }), null);
  assert.equal(pixelIdForPage({ stage: "production", isolated: false, settings: { enabled: false, id: ID } }), null);
  assert.equal(pixelIdForPage({ stage: "production", isolated: false, settings: { enabled: true, id: "" } }), null);
});

test("싣는 곳(브라우저): 자동화 · 봇 · /admin · /api · 실제 도메인이 아닌 주소는 아니다", () => {
  const human = {
    webdriver: false,
    userAgent: "Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    pathname: "/",
    hostname: "wannabhomecare.com",
    siteHost: "wannabhomecare.com",
  };
  assert.equal(pixelAllowedInBrowser(human), true);
  assert.equal(pixelAllowedInBrowser({ ...human, hostname: "www.wannabhomecare.com" }), true);
  assert.equal(pixelAllowedInBrowser({ ...human, pathname: "/kirby" }), true);
  for (const ua of [
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.9.5",
    "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 NAVER(inapp; search; 2000; 12.10.1)",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 360.0.0.0",
  ])
    assert.equal(pixelAllowedInBrowser({ ...human, userAgent: ua }), true, ua);
  assert.equal(pixelAllowedInBrowser({ ...human, webdriver: true }), false);
  for (const ua of [
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)",
    "Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 Chrome-Lighthouse",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36",
    "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
    "kakaotalk-scrap/1.0; +https://devtalk.kakao.com/",
    "Mozilla/5.0 (compatible; Daumoa/4.0)",
  ]) {
    assert.ok(BOT_UA_RE.test(ua), ua);
    assert.equal(pixelAllowedInBrowser({ ...human, userAgent: ua }), false, ua);
  }
  for (const p of ["/admin", "/admin/pixel", "/api", "/api/visit"]) assert.equal(pixelAllowedInBrowser({ ...human, pathname: p }), false, p);
  for (const h of ["wannabhomecare.vercel.app", "localhost", "wannabhomecare.com.evil.test"]) assert.equal(pixelAllowedInBrowser({ ...human, hostname: h }), false, h);
});

test("대기열(4g): 공식 기본 코드의 fbq 대기열 · 자동 설정 끄기(init 앞) · init 에 고급 매칭 값 없음 · PageView 한 번 · 두 번 세우지 않음", () => {
  type W = { fbq?: ((...a: unknown[]) => void) & { queue?: ArrayLike<unknown>[]; loaded?: boolean; version?: string; push?: unknown; callMethod?: (...a: unknown[]) => void }; _fbq?: unknown };
  const w: W = {};
  assert.equal(installPixelQueue(w as never, ID), true);
  assert.equal(typeof w.fbq, "function");
  assert.equal(w._fbq, w.fbq);
  assert.equal(w.fbq!.push, w.fbq);
  assert.equal(w.fbq!.loaded, true);
  assert.equal(w.fbq!.version, "2.0");
  const q = w.fbq!.queue!.map((a) => Array.from(a));
  assert.deepEqual(q, [
    ["set", "autoConfig", false, ID],
    ["init", ID],
    ["track", "PageView"],
  ]);
  assert.equal(installPixelQueue(w as never, ID), false, "이미 있으면 그대로");
  assert.equal(w.fbq!.queue!.length, 3);
  // 메타 코드가 뜨면(callMethod) 대기열 대신 바로 처리된다
  const seen: unknown[][] = [];
  w.fbq!.callMethod = (...a: unknown[]) => seen.push(a);
  w.fbq!("track", "Lead", { content_name: "청소" });
  assert.deepEqual(seen, [["track", "Lead", { content_name: "청소" }]]);
  assert.throws(() => installPixelQueue({}, "1');alert(1);//"));
});

test("fbclid → _fbc(4g): 메타 문서 형식 fb.1.<밀리초>.<fbclid> · 90일 · 값을 고치지 않음 · 이상한 글자는 남기지 않음", () => {
  const now = 1765090000123;
  assert.deepEqual(fbcFromSearch("?fbclid=IwAR2F4-dbP0l7Mn1_Iaw", now), { fbclid: "IwAR2F4-dbP0l7Mn1_Iaw", value: `fb.1.${now}.IwAR2F4-dbP0l7Mn1_Iaw` });
  assert.equal(fbcFromSearch("?a=1", now), null);
  assert.equal(fbcFromSearch("?fbclid=", now), null);
  for (const bad of ["a;b", "a=b", "a b", "가나", "x".repeat(501)]) assert.equal(fbcFromSearch(`?fbclid=${encodeURIComponent(bad)}`, now), null, bad);
  assert.equal(FBC_MAX_AGE_SEC, 7776000);
  assert.equal(
    fbcCookieString("fb.1.1.X", { hostname: "www.wannabhomecare.com", siteHost: "wannabhomecare.com", secure: true }),
    "_fbc=fb.1.1.X; Max-Age=7776000; Path=/; SameSite=Lax; Domain=.wannabhomecare.com; Secure",
  );
  assert.equal(fbcCookieString("fb.1.1.X", { hostname: "localhost", siteHost: "wannabhomecare.com", secure: false }), "_fbc=fb.1.1.X; Max-Age=7776000; Path=/; SameSite=Lax");
  assert.equal(fbcClickIdInCookie("a=1; _fbc=fb.1.123.AbC_d-1; _fbp=fb.1.2.3"), "AbC_d-1");
  assert.equal(fbcClickIdInCookie("a=1"), null);
  const doc = { cookie: "" };
  const loc = { search: "?fbclid=TEST", hostname: "wannabhomecare.com", protocol: "https:" };
  assert.equal(rememberClickId(doc, loc, "wannabhomecare.com", now), `fb.1.${now}.TEST`);
  assert.match(doc.cookie, /^_fbc=fb\.1\.\d+\.TEST; Max-Age=7776000; Path=\/; SameSite=Lax; Domain=\.wannabhomecare\.com; Secure$/);
  // 같은 클릭이 이미 있으면 만든 때를 바꾸지 않는다
  const kept = { cookie: `_fbc=fb.1.111.TEST` };
  assert.equal(rememberClickId(kept, loc, "wannabhomecare.com", now), null);
  assert.equal(kept.cookie, "_fbc=fb.1.111.TEST");
  // 다른 클릭이면 새로 남긴다 · fbclid 가 없으면 아무것도 안 한다
  assert.ok(rememberClickId({ cookie: "_fbc=fb.1.111.OLD" }, loc, "wannabhomecare.com", now));
  assert.equal(rememberClickId({ cookie: "" }, { ...loc, search: "" }, "wannabhomecare.com", now), null);
});

test("시험 표시(4g): 격리 서버 시험은 시험 브라우저 표시가 있을 때만 · 관리자 · API 아님", () => {
  assert.equal(testPixelAllowed({ flag: true, pathname: "/" }), true);
  assert.equal(testPixelAllowed({ flag: false, pathname: "/" }), false);
  for (const p of ["/admin", "/admin/pixel", "/api/visit"]) assert.equal(testPixelAllowed({ flag: true, pathname: p }), false, p);
});

test("Lead(4g): 고른 서비스 이름만 · 대기열이 서기 전이면 기억했다가 한 번 · 두 번 보내지 않음 · 메타 코드가 안 떴으면 바로 불러옴", () => {
  const g = globalThis as unknown as { window?: unknown; fbq?: unknown };
  g.window = globalThis;
  resetPixelStateForTest();
  try {
    // 1) 대기열 전: 보내지 못하고 기억 → 대기열이 서면 한 번
    assert.equal(trackLead("에어컨청소"), false);
    let loads = 0;
    installPixelQueue(globalThis as never, ID);
    assert.equal(pixelReady(() => loads++), true);
    const fbq = g.fbq as { queue: ArrayLike<unknown>[] };
    const leads = () => fbq.queue.map((a) => Array.from(a)).filter((a) => a[1] === "Lead");
    assert.deepEqual(leads(), [["track", "Lead", { content_name: "에어컨청소" }]]);
    assert.equal(loads, 1, "Lead 가 생기면 메타 코드를 바로 부른다");
    assert.equal(pixelReady(() => loads++), false, "기억은 한 번만");
    assert.equal(leads().length, 1);
    // 2) 대기열이 있으면 바로 넣는다(한 번 부르면 한 번)
    assert.equal(trackLead("줄눈"), true);
    assert.equal(leads().length, 2);
    assert.deepEqual(leads()[1], ["track", "Lead", { content_name: "줄눈" }]);
  } finally {
    delete g.fbq;
    delete (globalThis as { _fbq?: unknown })._fbq;
    delete g.window;
    resetPixelStateForTest();
  }
});

function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(f)) out.push(p);
  }
  return out;
}

test("코드: fbq 는 meta-pixel.ts 에서만 · Lead 는 견적 완료 한 곳 · 화면 이동 때 PageView 를 따로 보내지 않음 · 관리자에는 푸터 없음", () => {
  const files = walk("src");
  const withFbq = files.filter((f) => /\bfbq\s*\(|\bfbq\(/.test(readFileSync(f, "utf8"))).map((f) => f.replace(/\\/g, "/"));
  assert.deepEqual(withFbq, ["src/lib/meta-pixel.ts"]);
  const leadCallers = files.filter((f) => /trackLead\(/.test(readFileSync(f, "utf8")) && !f.endsWith("meta-pixel.ts")).map((f) => f.replace(/\\/g, "/"));
  assert.deepEqual(leadCallers, ["src/components/landing/QuoteWizard.tsx"]);
  const wizard = readFileSync("src/components/landing/QuoteWizard.tsx", "utf8");
  assert.match(wizard, /trackLead\(QUOTE_SERVICE_LABEL\[answers\.service\]\)/);
  const comp = readFileSync("src/components/common/MetaPixel.tsx", "utf8");
  assert.ok(!/PageView/.test(comp.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")), "MetaPixel 이 PageView 를 직접 보냄");
  // 무거운 메타 코드는 화면의 자원을 다 받은 뒤 한가할 때(load → requestIdleCallback). 대기열 · 쿠키는 바로
  assert.match(comp, /addEventListener\("load", later/);
  assert.match(comp, /requestIdleCallback\(load/);
  assert.ok(!/next\/script|strategy=/.test(comp), "next/script 로 바로 싣지 않음");
  // 격리 서버 시험 모드는 서버의 e2ePixel(격리 서버 + E2E_PIXEL=1)일 때만
  const footer = readFileSync("src/components/landing/Footer.tsx", "utf8");
  assert.match(footer, /const testPixel = withAdminValues && e2ePixel\(\);/);
  // 브라우저 번들에 환경변수 모듈(zod)을 싣지 않는다 — 공개 화면 성능(Phase 4e 에서 TBT 가 늘었던 원인)
  const clientFiles = files.filter((f) => /^["']use client["']/m.test(readFileSync(f, "utf8")));
  const withEnv = clientFiles.filter((f) => /from ["']@\/lib\/env["']/.test(readFileSync(f, "utf8"))).map((f) => f.replace(/\\/g, "/"));
  assert.deepEqual(withEnv, [], "client 파일이 @/lib/env 를 부름");
  assert.ok(!files.some((f) => f.includes("/app/admin/") && /<Footer\b/.test(readFileSync(f, "utf8"))), "관리자 화면에 푸터");
});
