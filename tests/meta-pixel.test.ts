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
  pixelBaseCode,
  pixelIdForPage,
  trackLead,
} from "../src/lib/meta-pixel";

const ID = "2368787560624367";

test("기본값: 켬 · 대표님이 준 ID(16자리)", () => {
  assert.deepEqual(DEFAULT_META_PIXEL, { enabled: true, id: ID });
  assert.ok(PIXEL_ID_RE.test(ID));
  assert.deepEqual(normalizeMetaPixel(null), DEFAULT_META_PIXEL);
  assert.deepEqual(normalizeMetaPixel({ enabled: false, id: "123456789012345" }), { enabled: false, id: "123456789012345" });
  assert.deepEqual(normalizeMetaPixel({ enabled: true, id: "<script>" }), { enabled: true, id: "" });
});

test("ID 확인: 숫자 15 – 16자리만 · 스크립트 · 주소 · 글자 · 길이가 다르면 거부", () => {
  assert.deepEqual(checkPixelId("123456789012345"), { ok: true, id: "123456789012345" });
  assert.deepEqual(checkPixelId(` ${ID} `), { ok: true, id: ID });
  assert.deepEqual(checkPixelId("2368-7875-6062-4367"), { ok: true, id: ID });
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

test("기본 코드: 공식 코드 + 자동 설정 끄기(init 앞) · init 에 고급 매칭 값 없음 · PageView 한 번 · noscript 없음", () => {
  const code = pixelBaseCode(ID);
  assert.ok(code.includes("https://connect.facebook.net/en_US/fbevents.js"));
  const auto = code.indexOf(`fbq('set','autoConfig',false,'${ID}');`);
  const init = code.indexOf(`fbq('init','${ID}');`);
  assert.ok(auto > 0 && init > auto, "autoConfig 끄기가 init 앞");
  assert.equal(code.match(/fbq\('init'/g)?.length, 1);
  assert.equal(code.match(/fbq\('track','PageView'\)/g)?.length, 1);
  assert.ok(!/fbq\('init','\d+',/.test(code), "init 의 세 번째 값(고급 매칭)");
  assert.ok(!/noscript|em:|ph:|external_id/i.test(code));
  assert.throws(() => pixelBaseCode("1');alert(1);//"));
});

test("Lead: 고른 서비스 이름만 · 픽셀이 없으면 아무것도 안 함", () => {
  const g = globalThis as unknown as { window?: unknown; fbq?: unknown };
  const calls: unknown[][] = [];
  g.window = globalThis;
  try {
    assert.equal(trackLead("에어컨청소"), false);
    g.fbq = (...a: unknown[]) => calls.push(a);
    assert.equal(trackLead("에어컨청소"), true);
    assert.deepEqual(calls, [["track", "Lead", { content_name: "에어컨청소" }]]);
  } finally {
    delete g.fbq;
    delete g.window;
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
  assert.match(comp, /strategy="lazyOnload"/);
  // 브라우저 번들에 환경변수 모듈(zod)을 싣지 않는다 — 공개 화면 성능(Phase 4e 에서 TBT 가 늘었던 원인)
  const clientFiles = files.filter((f) => /^["']use client["']/m.test(readFileSync(f, "utf8")));
  const withEnv = clientFiles.filter((f) => /from ["']@\/lib\/env["']/.test(readFileSync(f, "utf8"))).map((f) => f.replace(/\\/g, "/"));
  assert.deepEqual(withEnv, [], "client 파일이 @/lib/env 를 부름");
  assert.ok(!files.some((f) => f.includes("/app/admin/") && /<Footer\b/.test(readFileSync(f, "utf8"))), "관리자 화면에 푸터");
});
