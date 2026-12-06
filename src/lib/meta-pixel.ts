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

/** 기본값: 켬 · 대표님이 준 ID(공개 값 — 브라우저에 그대로 나가는 번호) */
export const DEFAULT_META_PIXEL: MetaPixelSettings = { enabled: true, id: "2368787560624367" };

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

/**
 * 메타 기본 코드(공식 문서의 코드 그대로 + 자동 설정 끄기 한 줄). init 에 고급 매칭 값을 넣지 않는다.
 * noscript 이미지는 넣지 않는다(스크립트가 없는 방문자 · 봇을 가려낼 수 없어서).
 */
export function pixelBaseCode(id: string): string {
  if (!PIXEL_ID_RE.test(id)) throw new Error("pixel id");
  return [
    "!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};",
    "if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;",
    "t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');",
    `fbq('set','autoConfig',false,'${id}');`,
    `fbq('init','${id}');`,
    "fbq('track','PageView');",
  ].join("\n");
}

type Fbq = (...args: unknown[]) => void;

/**
 * 견적 접수 완료: 고른 서비스 이름만 보낸다. 픽셀이 없으면(꺼짐 · 봇 · 자동화 · 관리자 · 미리보기) 아무것도 하지 않는다.
 * 부르는 쪽이 접수 한 번에 한 번만 부른다. 새로 고침하면 완료 화면이 없어지므로 다시 보내지 않는다.
 */
export function trackLead(serviceName: string): boolean {
  if (typeof window === "undefined") return false;
  const fbq = (window as unknown as { fbq?: Fbq }).fbq;
  if (typeof fbq !== "function") return false;
  fbq("track", "Lead", { content_name: serviceName });
  return true;
}
