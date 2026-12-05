import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_SERVICES } from "../src/lib/services";
import {
  CATEGORY_PATHS,
  OTHER_PATH,
  addDays,
  isBotUserAgent,
  kstDay,
  kstDayStartIso,
  normalizeKind,
  normalizePath,
  parseRange,
  parseVisitBody,
  rangeDays,
  sameOrigin,
  summarizeStats,
  visitSkipReason,
  countsBySource,
  isStepKind,
  statsDay,
  TEST_STATS_DAY,
} from "../src/lib/visit-stats";

const CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const KAKAO_INAPP =
  "Mozilla/5.0 (Linux; Android 14; SM-S921N Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36;KAKAOTALK 2410650";
const NAVER_INAPP =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 NAVER(inapp; search; 2000; 12.6.1; 15PRO)";

test("방문 통계: 경로 — 아는 주소만 그대로, 쿼리 · # 버림, 그 밖은 (기타)", () => {
  assert.equal(normalizePath("/"), "/");
  assert.equal(normalizePath("/clean"), "/clean");
  assert.equal(normalizePath("/clean/"), "/clean");
  assert.equal(normalizePath("/aircon?utm_source=x#quote"), "/aircon");
  assert.equal(normalizePath("/#quote"), "/");
  assert.equal(normalizePath("/privacy"), "/privacy");
  for (const p of [
    "/terms",
    "/admin",
    "/clean/x",
    "/없는주소",
    "clean",
    "",
    null,
    3,
    "https://x.com/clean",
  ])
    assert.equal(normalizePath(p), OTHER_PATH, String(p));
});

test("방문 통계: 종류는 5가지만", () => {
  for (const k of ["view", "visit", "tel", "kakao", "quote"]) assert.equal(normalizeKind(k), k);
  for (const k of ["submit", "VIEW", "", null, 1]) assert.equal(normalizeKind(k), null);
});

test("방문 통계: 본문 — 300바이트 이하 JSON {p, k}만", () => {
  // Phase 4c: 들어온 곳(s)이 없으면 '직접/알 수 없음'
  assert.deepEqual(parseVisitBody(JSON.stringify({ p: "/clean?x=1", k: "view" })), {
    path: "/clean",
    kind: "view",
    source: "direct",
  });
  assert.deepEqual(parseVisitBody(JSON.stringify({ p: "/somewhere", k: "tel" })), {
    path: OTHER_PATH,
    kind: "tel",
    source: "direct",
  });
  assert.equal(parseVisitBody(JSON.stringify({ p: "/", k: "x" })), null);
  assert.equal(parseVisitBody("not json"), null);
  assert.equal(parseVisitBody("[1,2]"), null);
  assert.equal(
    parseVisitBody(JSON.stringify({ p: "/" + "a".repeat(300), k: "view" })),
    null,
    "300바이트 넘음",
  );
  assert.equal(
    parseVisitBody(JSON.stringify({ p: "/" + "가".repeat(95), k: "view" })),
    null,
    "한글은 3바이트씩",
  );
});

test("방문 통계: 봇 · 자동화 도구는 세지 않고, 일반 브라우저 · 인앱 브라우저는 센다", () => {
  for (const ua of [CHROME, IPHONE, KAKAO_INAPP, NAVER_INAPP])
    assert.equal(isBotUserAgent(ua), false, ua);
  for (const ua of [
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)",
    "Mozilla/5.0 (compatible; Daum/4.1; +http://cs.daum.net/faq/15/4118.html?faqId=28966) Daumoa",
    "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
    "kakaotalk-scrap/1.0; +https://devtalk.kakao.com/",
    "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 Chrome-Lighthouse",
    `${IPHONE} Playwright`,
    "curl/8.5.0",
    "python-requests/2.31.0",
    "vercel-screenshot/1.0",
    "",
    null,
  ])
    assert.equal(isBotUserAgent(ua), true, String(ua));
});

test("방문 통계: 세지 않는 경우 — 단계 · Origin · 봇 · 관리자 쿠키", () => {
  const ok = {
    stage: "production",
    siteUrl: "https://wannabhomecare.com",
    origin: "https://wannabhomecare.com",
    userAgent: CHROME,
    hasAdminCookie: false,
  };
  assert.equal(visitSkipReason(ok), null);
  assert.equal(visitSkipReason({ ...ok, stage: "preview" }), "stage");
  assert.equal(visitSkipReason({ ...ok, stage: undefined }), "stage");
  assert.equal(visitSkipReason({ ...ok, origin: "https://wannabhomecare.vercel.app" }), "origin");
  assert.equal(visitSkipReason({ ...ok, origin: "https://evil.example" }), "origin");
  assert.equal(visitSkipReason({ ...ok, origin: null }), "origin");
  assert.equal(visitSkipReason({ ...ok, userAgent: "Googlebot/2.1" }), "bot");
  assert.equal(visitSkipReason({ ...ok, hasAdminCookie: true }), "admin");
  assert.equal(sameOrigin("https://wannabhomecare.com", "https://wannabhomecare.com/"), true);
  assert.equal(sameOrigin("http://localhost:3101", "http://localhost:3101"), true);
  assert.equal(sameOrigin("https://www.wannabhomecare.com", "https://wannabhomecare.com"), false);
});

test("방문 통계: 한국 날짜 — UTC 15시가 다음 날 0시", () => {
  assert.equal(kstDay(new Date("2026-12-04T14:59:59Z")), "2026-12-04");
  assert.equal(kstDay(new Date("2026-12-04T15:00:00Z")), "2026-12-05");
  assert.equal(kstDay(new Date("2026-12-31T15:00:00Z")), "2027-01-01");
  assert.equal(kstDayStartIso("2026-12-05"), "2026-12-04T15:00:00.000Z");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(addDays("2028-03-01", -1), "2028-02-29");
});

test("방문 통계: 기간 — 오늘 · 어제 · 최근 7일 · 최근 30일(기본 7일)", () => {
  assert.deepEqual(rangeDays("today", "2026-12-04"), { from: "2026-12-04", to: "2026-12-04" });
  assert.deepEqual(rangeDays("yesterday", "2026-12-01"), { from: "2026-11-30", to: "2026-11-30" });
  assert.deepEqual(rangeDays("7d", "2026-12-04"), { from: "2026-11-28", to: "2026-12-04" });
  assert.deepEqual(rangeDays("30d", "2026-12-04"), { from: "2026-11-05", to: "2026-12-04" });
  assert.equal(parseRange("30d"), "30d");
  assert.equal(parseRange("1y"), "7d");
  assert.equal(parseRange(undefined), "7d");
});

test("방문 통계: 합계 · 화면별 조회 · 날짜별 방문 14일", () => {
  const rows = [
    { day: "2026-12-04", path: "/", kind: "view", count: 5 },
    { day: "2026-12-04", path: "/clean", kind: "view", count: 3 },
    { day: "2026-12-04", path: "/", kind: "visit", count: 4 },
    { day: "2026-12-03", path: "/clean", kind: "visit", count: 2 },
    { day: "2026-12-03", path: "/clean", kind: "tel", count: 1 },
    { day: "2026-11-20", path: "/", kind: "visit", count: 9 },
    { day: "2026-12-04", path: "/", kind: "unknown", count: 100 },
  ];
  const s = summarizeStats(rows, "2026-12-04", "2026-12-04", "2026-11-21", "2026-12-04");
  assert.deepEqual(s.totals, { view: 8, visit: 4, tel: 0, kakao: 0, quote: 0 });
  assert.equal(s.views.get("/"), 5);
  assert.equal(s.views.get("/clean"), 3);
  assert.equal(s.days.length, 14);
  assert.deepEqual(s.days.slice(-2), [
    { day: "2026-12-03", visits: 2 },
    { day: "2026-12-04", visits: 4 },
  ]);
  assert.equal(s.days[0].day, "2026-11-21");
});

test("방문 통계: 카테고리 주소 6개 = 서비스 주소", () => {
  assert.deepEqual(
    [...CATEGORY_PATHS],
    DEFAULT_SERVICES.map((s) => `/${s.slug}`),
  );
});

test("Phase 4c 들어온 곳: 본문의 s 는 묶음 이름만(목록 밖은 '그 밖'), 견적 질문 답함 a:<질문>", () => {
  assert.deepEqual(parseVisitBody(JSON.stringify({ p: "/", k: "visit", s: "instagram" })), { path: "/", kind: "visit", source: "instagram" });
  assert.deepEqual(parseVisitBody(JSON.stringify({ p: "/", k: "visit", s: "https://m.search.naver.com/?query=x" })), {
    path: "/",
    kind: "visit",
    source: "other",
  });
  assert.deepEqual(parseVisitBody(JSON.stringify({ p: "/", k: "a:service", s: "naver_search" })), {
    path: "/",
    kind: "a:service",
    source: "naver_search",
  });
  // 모르는 질문 · 접수(서버만 센다) · 이상한 값은 받지 않는다
  assert.equal(parseVisitBody(JSON.stringify({ p: "/", k: "a:unknown", s: "direct" })), null);
  assert.equal(parseVisitBody(JSON.stringify({ p: "/", k: "submit", s: "direct" })), null);
  assert.equal(parseVisitBody(JSON.stringify({ p: "/", k: "a:", s: "direct" })), null);
  assert.equal(isStepKind("a:contact"), true);
  assert.equal(isStepKind("a:__proto__"), false);
  // 들어온 곳별로 세는 것: 방문 · 전화 · 카톡 · 견적 버튼 · 질문 답함(화면 조회는 아님)
  assert.deepEqual(
    (["view", "visit", "tel", "kakao", "quote", "a:area"] as const).map((k) => countsBySource(k)),
    [false, true, true, true, true, true],
  );
});

test("Phase 4c 격리 서버: 단계는 보지 않고 Origin 은 그 서버 주소와 비교, 숫자는 시험 날짜에만", () => {
  const base = { stage: "preview", siteUrl: "https://wannabhomecare.com", userAgent: CHROME, hasAdminCookie: false };
  // 격리가 아니면 지금과 같다(단계가 production 이 아니면 안 센다)
  assert.equal(visitSkipReason({ ...base, origin: "https://wannabhomecare.com" }), "stage");
  assert.equal(visitSkipReason({ ...base, origin: "https://wannabhomecare.com", isolated: false, requestOrigin: "http://localhost:3200" }), "stage");
  // 격리 서버
  const iso = { ...base, isolated: true, requestOrigin: "http://localhost:3200" };
  assert.equal(visitSkipReason({ ...iso, origin: "http://localhost:3200" }), null);
  assert.equal(visitSkipReason({ ...iso, origin: "https://wannabhomecare.com" }), "origin");
  assert.equal(visitSkipReason({ ...iso, origin: "http://localhost:3200", userAgent: "HeadlessChrome/131" }), "bot");
  assert.equal(visitSkipReason({ ...iso, origin: "http://localhost:3200", hasAdminCookie: true }), "admin");
  assert.equal(statsDay(true), TEST_STATS_DAY);
  assert.equal(statsDay(false, new Date("2026-12-05T03:00:00Z")), "2026-12-05");
  assert.ok(TEST_STATS_DAY < "2026-01-01", "실제 대시보드(최근 30일)에 보이지 않는 날짜");
});
