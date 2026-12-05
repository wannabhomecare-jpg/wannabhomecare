/**
 * 방문 통계 — 순수 함수(테스트로 고정).
 * 숫자만 센다: 방문자를 구분하는 값(IP · 쿠키 · 기기 정보 · 접속 경로)은 저장하지 않는다.
 * 브라우저에는 sessionStorage 에 '이번 방문을 이미 셌음'(값 1)과 들어온 곳 묶음 이름(Phase 4c),
 * 이번 방문에 답한 견적 질문 이름만 둔다.
 */
import { STEP_LABEL, type StepId } from "@/lib/quote";
import { normalizeSource, type SourceId } from "@/lib/source";

export const VISIT_KINDS = ["view", "visit", "tel", "kakao", "quote"] as const;
export type VisitKind = (typeof VISIT_KINDS)[number];

/** 그대로 받는 주소(그 밖은 OTHER_PATH 로 모은다) */
export const CATEGORY_PATHS = [
  "/clean",
  "/aircon",
  "/kirby",
  "/grout",
  "/coating",
  "/newhome",
] as const;
/** 작업 사례(Phase 4c 5단계): 목록과 글을 한 줄로 센다 */
export const CASES_STAT_PATH = "/cases";
export const KNOWN_PATHS = ["/", ...CATEGORY_PATHS, "/privacy", CASES_STAT_PATH] as const;
export const OTHER_PATH = "(기타)";

export const VISIT_BODY_MAX = 300;
export const VISIT_RATE_LIMIT = 60;
export const VISIT_RATE_WINDOW_MS = 60_000;
/** sessionStorage 표시 이름(값은 '1') */
export const VISIT_SESSION_KEY = "wb-visit";

/** 경로 정리: 쿼리 · # 를 버리고, 아는 주소만 그대로, 그 밖은 '(기타)' */
export function normalizePath(p: unknown): string {
  if (typeof p !== "string" || !p.startsWith("/")) return OTHER_PATH;
  let path = p.split(/[?#]/)[0];
  if (path.length > 1) path = path.replace(/\/+$/, "");
  if (path === "") path = "/";
  if (/^\/cases\/[1-9]\d{0,8}$/.test(path)) path = CASES_STAT_PATH;
  return (KNOWN_PATHS as readonly string[]).includes(path) ? path : OTHER_PATH;
}

export function normalizeKind(k: unknown): VisitKind | null {
  return typeof k === "string" && (VISIT_KINDS as readonly string[]).includes(k)
    ? (k as VisitKind)
    : null;
}

// ---------------------------------------------------------------- 들어온 곳별(Phase 4c 3단계)

/** 견적 질문에 답함: 'a:<질문>'(방문당 한 번) */
export type StepKind = `a:${StepId}`;
export const STEP_IDS = Object.keys(STEP_LABEL) as StepId[];
export const stepKind = (step: StepId): StepKind => `a:${step}`;
export function isStepKind(k: unknown): k is StepKind {
  return typeof k === "string" && k.startsWith("a:") && (STEP_IDS as string[]).includes(k.slice(2));
}

/** 들어온 곳별로 세는 종류. 화면 조회(view)는 세지 않는다. 견적 접수(submit)는 서버가 접수 뒤에만 센다 */
export const SOURCE_KINDS = ["visit", "tel", "kakao", "quote", "submit"] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];
export function countsBySource(k: VisitKind | StepKind): boolean {
  return isStepKind(k) || (SOURCE_KINDS as readonly string[]).includes(k);
}

/** 브라우저가 이번 방문에 답한 질문을 적어 두는 sessionStorage 이름(값은 질문 이름을 쉼표로) */
export const STEPS_SESSION_KEY = "wb-steps";

/**
 * 시험 날짜: 격리된 로컬 e2e 서버(SITE_CONTENT_NS)는 숫자를 이 날짜에만 올린다.
 * 실제 대시보드는 최근 30일만 읽으므로 이 날짜의 숫자는 실제 주소에 보이지 않고, 시험이 끝나면 이 날짜의 줄만 지운다.
 */
export const TEST_STATS_DAY = "2000-01-01";

/** 본문 `{ "p": "<경로>", "k": "<종류>", "s": "<묶음 이름>" }`(300바이트 이하)만 받는다. s 는 없어도 된다 */
export function parseVisitBody(text: string): { path: string; kind: VisitKind | StepKind; source: SourceId } | null {
  if (new TextEncoder().encode(text).length > VISIT_BODY_MAX) return null;
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return null;
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const { p, k, s } = body as Record<string, unknown>;
  const kind = normalizeKind(k) ?? (isStepKind(k) ? k : null);
  if (!kind) return null;
  return { path: normalizePath(p), kind, source: normalizeSource(s) };
}

/**
 * 봇 · 자동화 도구 · 미리보기 수집기의 User-Agent. 비어 있어도 세지 않는다.
 * (검색 수집기, 메신저 · SNS 미리보기, 헤드리스 브라우저, 성능 측정 도구, 명령줄 도구)
 */
const BOT_UA =
  /bot\b|bot\/|crawl|spider|slurp|mediapartners|yeti\/|daumoa|facebookexternalhit|facebookcatalog|meta-externalagent|scrap|preview|embedly|whatsapp\/|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptime|playwright|puppeteer|selenium|webdriver|phantom|curl\/|wget|python|httpie|axios|node-fetch|undici|go-http|java\/|okhttp|libwww|feedfetcher|vercel/i;

export function isBotUserAgent(ua: string | null | undefined): boolean {
  if (!ua || ua.trim().length < 10) return true;
  return BOT_UA.test(ua);
}

/** 요청의 Origin 이 사이트 주소와 같은지(대표 주소에서 보낸 것만 센다) */
export function sameOrigin(
  origin: string | null | undefined,
  siteUrl: string | null | undefined,
): boolean {
  if (!origin || !siteUrl) return false;
  try {
    return new URL(origin).origin === new URL(siteUrl).origin;
  } catch {
    return false;
  }
}

export type VisitSkip = "stage" | "origin" | "bot" | "admin" | "rate" | "body";

/**
 * 세지 않는 경우를 앞에서부터 확인한다(횟수 제한은 마지막에 따로).
 * isolated(격리된 로컬 e2e 서버)일 때만 단계를 보지 않고, Origin 은 그 서버 자신의 주소와 비교한다
 * (숫자는 TEST_STATS_DAY 에만 올린다). 실제 배포에는 격리 값이 없어(Vercel 에서는 늘 꺼짐) 동작이 그대로다.
 */
export function visitSkipReason(r: {
  stage: string | undefined;
  siteUrl: string | undefined;
  origin: string | null;
  userAgent: string | null;
  hasAdminCookie: boolean;
  isolated?: boolean;
  requestOrigin?: string | null;
}): VisitSkip | null {
  if (r.isolated) {
    if (!sameOrigin(r.origin, r.requestOrigin ?? undefined)) return "origin";
  } else {
    if (r.stage !== "production") return "stage";
    if (!sameOrigin(r.origin, r.siteUrl)) return "origin";
  }
  if (isBotUserAgent(r.userAgent)) return "bot";
  if (r.hasAdminCookie) return "admin";
  return null;
}

const KST_MS = 9 * 60 * 60 * 1000;

/** 한국 날짜(YYYY-MM-DD). 한국은 서머타임이 없어 UTC+9 로 계산한다 */
export function kstDay(now: Date = new Date()): string {
  return new Date(now.getTime() + KST_MS).toISOString().slice(0, 10);
}

/** 숫자를 올리고 읽는 날짜: 격리 서버는 시험 날짜, 그 밖은 오늘(한국 날짜) */
export function statsDay(isolated: boolean, now: Date = new Date()): string {
  return isolated ? TEST_STATS_DAY : kstDay(now);
}

/** 한국 날짜에서 n 일 더한 날짜 */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 한국 날짜의 0시를 UTC ISO 로(견적 접수 수를 셀 때) */
export function kstDayStartIso(day: string): string {
  return new Date(new Date(`${day}T00:00:00Z`).getTime() - KST_MS).toISOString();
}

export const STAT_RANGES = {
  today: "오늘",
  yesterday: "어제",
  "7d": "최근 7일",
  "30d": "최근 30일",
} as const;
export type StatRange = keyof typeof STAT_RANGES;
export const DEFAULT_RANGE: StatRange = "7d";

export function parseRange(v: unknown): StatRange {
  return typeof v === "string" && v in STAT_RANGES ? (v as StatRange) : DEFAULT_RANGE;
}

/** 기간의 첫날 · 마지막 날(한국 날짜, 둘 다 포함) */
export function rangeDays(range: StatRange, today: string): { from: string; to: string } {
  switch (range) {
    case "today":
      return { from: today, to: today };
    case "yesterday": {
      const y = addDays(today, -1);
      return { from: y, to: y };
    }
    case "7d":
      return { from: addDays(today, -6), to: today };
    case "30d":
      return { from: addDays(today, -29), to: today };
  }
}

export type StatRow = { day: string; path: string; kind: string; count: number };

/** 기간 안의 종류별 합계 · 화면별 조회 · 날짜별 방문 */
export function summarizeStats(
  rows: StatRow[],
  from: string,
  to: string,
  chartFrom: string,
  chartTo: string,
) {
  const totals: Record<VisitKind, number> = { view: 0, visit: 0, tel: 0, kakao: 0, quote: 0 };
  const views = new Map<string, number>();
  const visitsByDay = new Map<string, number>();
  for (const r of rows) {
    const n = Number(r.count) || 0;
    const kind = normalizeKind(r.kind);
    if (!kind) continue;
    if (r.day >= from && r.day <= to) {
      totals[kind] += n;
      if (kind === "view") views.set(r.path, (views.get(r.path) ?? 0) + n);
    }
    if (kind === "visit" && r.day >= chartFrom && r.day <= chartTo)
      visitsByDay.set(r.day, (visitsByDay.get(r.day) ?? 0) + n);
  }
  const days: { day: string; visits: number }[] = [];
  for (let d = chartFrom; d <= chartTo; d = addDays(d, 1))
    days.push({ day: d, visits: visitsByDay.get(d) ?? 0 });
  return { totals, views, days };
}
