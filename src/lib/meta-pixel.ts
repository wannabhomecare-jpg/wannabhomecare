/**
 * 메타 픽셀(Phase 4e) — 규칙과 순수 함수. 서버 · 브라우저 둘 다 쓴다(비밀값 없음).
 *
 * - 관리자 '광고 픽셀'에는 숫자 ID(15 – 16자리)와 켜기 · 끄기만 둔다. 스크립트를 붙여넣는 칸은 없다.
 *   값은 site_content 의 `meta_pixel` 키. 저장된 값이 없으면 기본값(켬 · 대표님이 2026-12-06 카카오톡으로 준 ID).
 * - 불러오는 곳: 공개 화면 · 오픈 단계(production) · 실제 도메인 · 사람이 쓰는 브라우저.
 *   불러오지 않는 곳: /admin · /api · 미리보기 단계 · 격리 서버 · 자동화 브라우저(navigator.webdriver) · 봇 · 꺼짐 · 틀린 ID.
 * - 보내는 것: 화면 보기(PageView, 메타 기본 코드가 첫 화면과 주소가 바뀔 때 스스로 보낸다)와
 *   견적 접수 완료(Lead, 고른 서비스 이름만). 이름 · 연락처 · 주소 · 평수 · 요청 내용 · 사진은 보내지 않는다.
 *   고급 매칭(init 의 세 번째 값)은 쓰지 않는다. 자동 설정(autoConfig)은 끈다(버튼 · 화면 정보 자동 수집 끔).
 */

export const META_PIXEL_KEY = "meta_pixel";
export const PIXEL_ID_RE = /^\d{15,16}$/;

export type MetaPixelSettings = { enabled: boolean; id: string };

/**
 * 기본값: 켬 · 워너비홈케어 홈페이지 데이터 세트 ID(공개 값 — 브라우저에 그대로 나가는 번호).
 * Phase 4h(2026-12-07): 메타 이벤트 관리자의 데이터 세트 ID 로 바꿨다. 관리자 값(meta_pixel)이 있으면 그 값을 쓴다.
 */
export const DEFAULT_META_PIXEL: MetaPixelSettings = { enabled: true, id: "1038314261861352" };

export function normalizeMetaPixel(v: unknown): MetaPixelSettings {
  if (!v || typeof v !== "object") return { ...DEFAULT_META_PIXEL };
  const o = v as Record<string, unknown>;
  const id = typeof o.id === "string" ? o.id.trim() : "";
  return { enabled: o.enabled !== false, id: PIXEL_ID_RE.test(id) ? id : "" };
}

/** 관리자 입력 확인: 숫자만 15 – 16자리(띄어쓰기 · 하이픈은 지우고 본다) */
export function checkPixelId(input: string): { ok: true; id: string } | { ok: false; error: string } {
  const id = String(input ?? "").replace(/[\s-]/g, "");
  if (!id) return { ok: false, error: "메타 픽셀 ID를 넣어 주세요." };
  if (!/^\d+$/.test(id)) return { ok: false, error: "숫자만 넣어 주세요. 스크립트나 주소는 넣지 않습니다." };
  if (!PIXEL_ID_RE.test(id)) return { ok: false, error: "메타 픽셀 ID는 숫자 15 – 16자리입니다." };
  return { ok: true, id };
}

/** 서버에서: 이 화면에 픽셀을 실을 수 있나(단계 · 격리 서버 · 설정) */
export function pixelIdForPage(opts: { stage: string; isolated: boolean; settings: MetaPixelSettings }): string | null {
  if (opts.stage !== "production" || opts.isolated) return null;
  if (!opts.settings.enabled || !PIXEL_ID_RE.test(opts.settings.id)) return null;
  return opts.settings.id;
}

/** 봇 · 측정 도구 · 머리 없는 브라우저(UA) */
export const BOT_UA_RE =
  /bot|crawl|spider|slurp|mediapartners|lighthouse|pagespeed|headlesschrome|phantomjs|facebookexternalhit|facebot|yeti|daumoa|kakaotalk-scrap|ptst|gtmetrix|python|curl|wget|node-fetch|axios|go-http/i;

/** 브라우저에서: 사람이 쓰는 브라우저 · 공개 화면 · 실제 도메인인가 */
export function pixelAllowedInBrowser(opts: { webdriver: boolean; userAgent: string; pathname: string; hostname: string; siteHost: string }): boolean {
  if (opts.webdriver) return false;
  if (BOT_UA_RE.test(opts.userAgent)) return false;
  const p = opts.pathname;
  if (p === "/admin" || p.startsWith("/admin/") || p === "/api" || p.startsWith("/api/")) return false;
  const h = opts.hostname.toLowerCase();
  return h === opts.siteHost || h === `www.${opts.siteHost}`;
}

/** 메타 코드(무거운 쪽). 공식 기본 코드가 불러오는 주소 그대로 */
export const PIXEL_LIB_URL = "https://connect.facebook.net/en_US/fbevents.js";

/**
 * 격리 서버 시험(E2E_PIXEL=1)에서만 쓰는 값(Phase 4g). 실제 · 미리보기 배포에서는 쓰지 않는다(src/lib/content-ns.ts 의 e2ePixel).
 * 가짜 라이브러리 주소는 서버에 없는 주소다 — 시험 브라우저가 가로채 가짜 코드를 준다. 메타 코드 · 메타 주소는 부르지 않는다.
 */
export const TEST_PIXEL_LIB_PATH = "/e2e-fake/pixel-lib.js";
export const TEST_PIXEL_ID = "100000000000001";

type Fbq = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  queue?: unknown[];
  push?: unknown;
  loaded?: boolean;
  version?: string;
};
type PixelWindow = { fbq?: Fbq; _fbq?: unknown };

/**
 * 가벼운 대기열(Phase 4g): 메타 공식 기본 코드의 앞부분(fbq 대기열)을 지금 세우고,
 * 자동 설정 끄기(init 앞) → init(고급 매칭 값 없음) → PageView 를 대기열에 넣는다. 네트워크는 쓰지 않는다.
 * 무거운 메타 코드(fbevents.js)가 뜨면 대기열을 차례로 처리한다. 그 전에 부른 fbq(...)(Lead 등)도 대기열에 쌓인다.
 * 이미 있으면 아무것도 하지 않는다(false).
 */
export function installPixelQueue(w: PixelWindow, id: string): boolean {
  if (!PIXEL_ID_RE.test(id)) throw new Error("pixel id");
  if (w.fbq) return false;
  // 공식 코드: n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)}; …
  const n: Fbq = function () {
    // eslint-disable-next-line prefer-rest-params -- 공식 기본 코드와 같은 모양(arguments)으로 대기열에 넣는다
    const args = arguments;
    // eslint-disable-next-line prefer-spread -- 공식 기본 코드 그대로(n.callMethod.apply(n, arguments))
    if (n.callMethod) n.callMethod.apply(n, args as unknown as unknown[]);
    else n.queue!.push(args);
  };
  w.fbq = n;
  if (!w._fbq) w._fbq = n;
  n.push = n;
  n.loaded = true;
  n.version = "2.0";
  n.queue = [];
  n("set", "autoConfig", false, id);
  n("init", id);
  n("track", "PageView");
  return true;
}

/** 메타 코드(fbevents.js)를 한 번만 불러온다(id="meta-pixel"). 이미 있으면 false */
export function loadPixelLibrary(doc: Document, src: string): boolean {
  if (doc.getElementById("meta-pixel")) return false;
  const t = doc.createElement("script");
  t.id = "meta-pixel";
  t.async = true;
  t.src = src;
  doc.head.appendChild(t);
  return true;
}

/**
 * fbclid(메타 광고를 누르고 들어온 주소에 붙는 값) → _fbc 쿠키(Phase 4g).
 * 메타 코드는 뜰 때 주소에서 fbclid 를 읽어 _fbc 에 남긴다. 늦게 뜨는 사이에 화면을 옮기면 주소에서 fbclid 가 사라지므로,
 * 대기열을 세울 때 메타 문서의 형식 그대로 먼저 남겨 둔다: fb.<subdomainIndex>.<만든 때(밀리초)>.<fbclid>, 90일.
 * subdomainIndex 1 = 'example.com' 단계(쿠키를 wannabhomecare.com 에 둔다). fbclid 는 대소문자를 포함해 고치지 않는다.
 * 쿠키 글자를 깨지 않게 글자 · 숫자 · _ · - 로만 된 500자 이하 값만 받는다(아니면 남기지 않고 메타 코드에 맡긴다).
 */
export const FBC_MAX_AGE_SEC = 90 * 24 * 3600;
export function fbcFromSearch(search: string, now: number): { fbclid: string; value: string } | null {
  const fbclid = new URLSearchParams(search).get("fbclid");
  if (!fbclid || fbclid.length > 500 || !/^[A-Za-z0-9_-]+$/.test(fbclid)) return null;
  return { fbclid, value: `fb.1.${Math.floor(now)}.${fbclid}` };
}

/** 쿠키 글자에서 _fbc 의 fbclid 부분 */
export function fbcClickIdInCookie(cookie: string): string | null {
  const m = /(?:^|;\s*)_fbc=fb\.\d+\.\d+\.([^;]+)/.exec(cookie);
  return m ? m[1] : null;
}

/** _fbc 쿠키 한 줄. 실제 도메인(과 www)에서는 Domain=.<도메인> 으로 둔다 */
export function fbcCookieString(value: string, opts: { hostname: string; siteHost: string; secure: boolean }): string {
  const h = opts.hostname.toLowerCase();
  const onSite = h === opts.siteHost || h.endsWith(`.${opts.siteHost}`);
  return `_fbc=${value}; Max-Age=${FBC_MAX_AGE_SEC}; Path=/; SameSite=Lax${onSite ? `; Domain=.${opts.siteHost}` : ""}${opts.secure ? "; Secure" : ""}`;
}

/** 주소에 fbclid 가 있고 같은 클릭이 아직 _fbc 에 없으면 남긴다(같은 클릭이면 만든 때를 바꾸지 않는다). 남긴 값 또는 null */
export function rememberClickId(
  doc: { cookie: string },
  loc: { search: string; hostname: string; protocol: string },
  siteHost: string,
  now: number,
): string | null {
  const f = fbcFromSearch(loc.search, now);
  if (!f) return null;
  if (fbcClickIdInCookie(doc.cookie) === f.fbclid) return null;
  doc.cookie = fbcCookieString(f.value, { hostname: loc.hostname, siteHost, secure: loc.protocol === "https:" });
  return f.value;
}

/** 격리 서버 시험(E2E_PIXEL=1)에서: 시험 브라우저가 표시(__E2E_PIXEL__)를 세웠을 때만 · 관리자 · API 가 아닐 때만 */
export function testPixelAllowed(opts: { flag: boolean; pathname: string }): boolean {
  const p = opts.pathname;
  if (p === "/admin" || p.startsWith("/admin/") || p === "/api" || p.startsWith("/api/")) return false;
  return opts.flag;
}

/** 대기열을 세우기 전에 생긴 Lead(서비스 이름) — 대기열이 서면 한 번 보내고 지운다 */
let pendingLead: string | null = null;
/** 메타 코드를 지금 불러오는 함수(대기열을 세운 MetaPixel 이 넘긴다) */
let libraryLoader: (() => void) | null = null;

/**
 * 견적 접수 완료: 고른 서비스 이름만 보낸다. 이름 · 연락처 · 주소 · 평수 · 요청 내용 · 사진은 보내지 않는다.
 * - 대기열이 있으면 넣는다. 메타 코드가 아직 안 떴으면 지금 불러온다(늦게 뜨는 사이 손님이 창을 닫아도 남게). 메타 코드가 뜨면 한 번 처리된다.
 * - 대기열이 아직 없으면(픽셀을 싣기 전) 기억해 두고, 대기열이 서면(pixelReady) 한 번 보낸다.
 * - 픽셀을 싣지 않는 곳(꺼짐 · 봇 · 자동화 · 관리자 · 미리보기 · 격리 서버)에서는 대기열이 서지 않으니 보내지 않는다.
 * 부르는 쪽이 접수 한 번에 한 번만 부른다. 새로 고침하면 완료 화면이 없어지고 기억도 지워지므로 다시 보내지 않는다.
 */
export function trackLead(serviceName: string): boolean {
  if (typeof window === "undefined") return false;
  const fbq = (window as unknown as PixelWindow).fbq;
  if (typeof fbq !== "function") {
    pendingLead = serviceName;
    return false;
  }
  fbq("track", "Lead", { content_name: serviceName });
  if (!fbq.callMethod) libraryLoader?.();
  return true;
}

/** MetaPixel 이 대기열을 세운 뒤 부른다: 메타 코드를 바로 불러오는 함수를 받아 두고, 기억해 둔 Lead 가 있으면 한 번 보낸다 */
export function pixelReady(loader: () => void): boolean {
  libraryLoader = loader;
  if (pendingLead === null) return false;
  const name = pendingLead;
  pendingLead = null;
  return trackLead(name);
}

/** 시험용: 모듈 안의 기억을 비운다 */
export function resetPixelStateForTest(): void {
  pendingLead = null;
  libraryLoader = null;
}
