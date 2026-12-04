/**
 * 방문 통계 — 순수 함수(테스트로 고정).
 * 숫자만 센다: 방문자를 구분하는 값(IP · 쿠키 · 기기 정보 · 접속 경로)은 저장하지 않는다.
 * 브라우저에는 sessionStorage 에 '이번 방문을 이미 셌음'(값 1) 하나만 둔다.
 */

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
export const KNOWN_PATHS = ["/", ...CATEGORY_PATHS, "/privacy"] as const;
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
  return (KNOWN_PATHS as readonly string[]).includes(path) ? path : OTHER_PATH;
}

export function normalizeKind(k: unknown): VisitKind | null {
  return typeof k === "string" && (VISIT_KINDS as readonly string[]).includes(k)
    ? (k as VisitKind)
    : null;
}

/** 본문 `{ "p": "<경로>", "k": "<종류>" }`(300바이트 이하)만 받는다 */
export function parseVisitBody(text: string): { path: string; kind: VisitKind } | null {
  if (new TextEncoder().encode(text).length > VISIT_BODY_MAX) return null;
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return null;
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const { p, k } = body as Record<string, unknown>;
  const kind = normalizeKind(k);
  if (!kind) return null;
  return { path: normalizePath(p), kind };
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

/** 세지 않는 경우를 앞에서부터 확인한다(횟수 제한은 마지막에 따로) */
export function visitSkipReason(r: {
  stage: string | undefined;
  siteUrl: string | undefined;
  origin: string | null;
  userAgent: string | null;
  hasAdminCookie: boolean;
}): VisitSkip | null {
  if (r.stage !== "production") return "stage";
  if (!sameOrigin(r.origin, r.siteUrl)) return "origin";
  if (isBotUserAgent(r.userAgent)) return "bot";
  if (r.hasAdminCookie) return "admin";
  return null;
}

const KST_MS = 9 * 60 * 60 * 1000;

/** 한국 날짜(YYYY-MM-DD). 한국은 서머타임이 없어 UTC+9 로 계산한다 */
export function kstDay(now: Date = new Date()): string {
  return new Date(now.getTime() + KST_MS).toISOString().slice(0, 10);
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
