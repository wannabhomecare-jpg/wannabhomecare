/**
 * 어디서 오셨나(Phase 4c 3단계) — 들어온 곳을 묶음 이름 하나로 정하는 순수 함수.
 *
 * 이번 방문의 첫 화면에서 브라우저가 한 번 정해 sessionStorage 에 묶음 이름(아래 SOURCE_IDS 중 하나)만 둔다.
 * 주소의 값(검색어 · 키워드 · 광고 이름)과 들어오기 전 주소는 어디에도 보내거나 저장하지 않는다.
 * 서버로 가는 것은 묶음 이름 하나다. 쿠키를 만들지 않는다.
 *
 * 정하는 순서
 *  ① 주소의 utm_source(아는 값만. utm_medium 이 cpc 같은 광고 값이면 광고 묶음)
 *  ② 광고 표시(네이버 검색광고 자동 추적 파라미터 · 구글 광고 클릭 표시)
 *  ③ 들어오기 전 주소(document.referrer)의 호스트
 *  ④ 앱 안 브라우저 표시(카카오톡 · 인스타그램 · 네이버 앱 · 페이스북 · 다음 앱)
 *  ⑤ 공유 표시(igshid → 인스타그램, fbclid → 페이스북)
 *  ⑥ 없으면 직접/알 수 없음
 */

export const SOURCE_IDS = [
  "naver_search",
  "naver_ad",
  "naver_place",
  "naver_blog",
  "naver_other",
  "google",
  "google_ad",
  "daum",
  "instagram",
  "kakao",
  "youtube",
  "daangn",
  "facebook",
  "flyer",
  "direct",
  "other",
] as const;
export type SourceId = (typeof SOURCE_IDS)[number];

/** 화면에 보이는 묶음 이름 */
export const SOURCE_LABEL: Record<SourceId, string> = {
  naver_search: "네이버 검색",
  naver_ad: "네이버 광고",
  naver_place: "네이버 지도/플레이스",
  naver_blog: "네이버 블로그/카페",
  naver_other: "네이버 그 밖",
  google: "구글",
  google_ad: "구글 광고",
  daum: "다음",
  instagram: "인스타그램",
  kakao: "카카오톡",
  youtube: "유튜브",
  daangn: "당근",
  facebook: "페이스북",
  flyer: "문자/전단",
  direct: "직접/알 수 없음",
  other: "그 밖",
};

/** 브라우저 sessionStorage 이름(값은 묶음 이름 하나) */
export const SOURCE_SESSION_KEY = "wb-src";

/** 서버가 받은 값 정리: 목록에 있으면 그대로, 없거나 이상하면 '그 밖', 비어 있으면 '직접/알 수 없음' */
export function normalizeSource(v: unknown): SourceId {
  if (v === undefined || v === null || v === "") return "direct";
  return typeof v === "string" && (SOURCE_IDS as readonly string[]).includes(v) ? (v as SourceId) : "other";
}

// ---------------------------------------------------------------- ① utm_source

/** 아는 utm_source 값(소문자) → 묶음. '정확히 세는 주소'의 값도 여기 있다 */
const UTM: Record<string, SourceId> = {
  naver: "naver_other",
  naver_search: "naver_search",
  naver_place: "naver_place",
  naverplace: "naver_place",
  naver_map: "naver_place",
  navermap: "naver_place",
  place: "naver_place",
  naver_blog: "naver_blog",
  naverblog: "naver_blog",
  blog: "naver_blog",
  naver_cafe: "naver_blog",
  navercafe: "naver_blog",
  cafe: "naver_blog",
  google: "google",
  daum: "daum",
  instagram: "instagram",
  insta: "instagram",
  ig: "instagram",
  kakao: "kakao",
  kakaotalk: "kakao",
  kakao_channel: "kakao",
  kakaochannel: "kakao",
  youtube: "youtube",
  yt: "youtube",
  daangn: "daangn",
  karrot: "daangn",
  danggeun: "daangn",
  facebook: "facebook",
  fb: "facebook",
  flyer: "flyer",
  sms: "flyer",
  qr: "flyer",
};

/** utm_medium 이 이런 값이면 네이버 · 구글은 광고 묶음 */
const PAID_MEDIUM = /^(cpc|ppc|paid|paidsearch|paid_search|sa|ad|ads|display|cpm)$/;

function fromUtm(params: URLSearchParams): SourceId | null {
  const raw = params.get("utm_source");
  if (!raw) return null;
  const v = raw.trim().toLowerCase();
  const hit = Object.prototype.hasOwnProperty.call(UTM, v) ? UTM[v] : null;
  if (!hit) return null;
  const medium = (params.get("utm_medium") ?? "").trim().toLowerCase();
  if (PAID_MEDIUM.test(medium)) {
    if (hit.startsWith("naver")) return "naver_ad";
    if (hit === "google") return "google_ad";
  }
  return hit;
}

// ---------------------------------------------------------------- ② 광고 표시

/**
 * 네이버 검색광고 자동 추적 파라미터(n_*)와 네이버 광고 클릭 표시(NaPm).
 * 공식 도움말을 이 환경에서 읽지 못해 널리 쓰이는 이름으로 정했다(리포트 '확인 필요').
 */
const NAVER_AD_PARAMS = [
  "n_media",
  "n_query",
  "n_rank",
  "n_ad_group",
  "n_ad",
  "n_keyword_id",
  "n_keyword",
  "n_campaign_type",
  "n_ad_group_type",
  "NaPm",
];
/** 구글 광고 클릭 표시(자동 태그 gclid, iOS 앱 gbraid · wbraid, gad_source) */
const GOOGLE_AD_PARAMS = ["gclid", "gbraid", "wbraid", "gad_source", "dclid"];

function fromAdMarkers(params: URLSearchParams): SourceId | null {
  if (NAVER_AD_PARAMS.some((k) => params.has(k))) return "naver_ad";
  if (GOOGLE_AD_PARAMS.some((k) => params.has(k))) return "google_ad";
  return null;
}

// ---------------------------------------------------------------- ③ 들어오기 전 주소의 호스트

const under = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

/** 호스트 → 묶음(같은 사이트는 null) */
export function sourceFromHost(rawHost: string, siteHosts: string[] = []): SourceId | null {
  const host = rawHost.toLowerCase().replace(/\.$/, "");
  if (!host) return null;
  if (siteHosts.some((h) => h.toLowerCase() === host) || under(host, "wannabhomecare.com")) return null;
  // 네이버
  if (host === "ad.search.naver.com" || host === "adcr.naver.com" || host === "searchad.naver.com") return "naver_ad";
  if (host === "search.naver.com" || host === "m.search.naver.com") return "naver_search";
  if (under(host, "map.naver.com") || under(host, "place.naver.com") || host === "m.place.naver.com") return "naver_place";
  if (under(host, "blog.naver.com") || under(host, "cafe.naver.com") || host === "blog.naver.com") return "naver_blog";
  if (under(host, "naver.com") || host === "naver.me" || under(host, "naver.net")) return "naver_other";
  // 구글
  if (under(host, "googleadservices.com") || under(host, "googlesyndication.com") || under(host, "doubleclick.net")) return "google_ad";
  if (/^(www\.|m\.)?google\.[a-z.]{2,6}$/.test(host) || host === "googlequicksearchbox") return "google";
  // 다음 · 카카오
  if (under(host, "daum.net")) return "daum";
  if (under(host, "kakao.com") || under(host, "kakaocorp.com")) return "kakao";
  // 그 밖의 서비스
  if (under(host, "instagram.com")) return "instagram";
  if (under(host, "youtube.com") || host === "youtu.be") return "youtube";
  if (under(host, "daangn.com") || under(host, "karrotmarket.com")) return "daangn";
  if (under(host, "facebook.com") || host === "fb.com" || host === "fb.me") return "facebook";
  return "other";
}

/** 안드로이드 앱이 남긴 referrer(android-app://<패키지>/) */
const ANDROID_APPS: Record<string, SourceId> = {
  "com.google.android.googlequicksearchbox": "google",
  "com.google.android.gm": "other",
  "com.nhn.android.search": "naver_other",
  "com.nhn.android.blog": "naver_blog",
  "com.nhn.android.nmap": "naver_place",
  "com.kakao.talk": "kakao",
  "net.daum.android.daum": "daum",
  "com.instagram.android": "instagram",
  "com.facebook.katana": "facebook",
  "com.google.android.youtube": "youtube",
  "com.towneers.www": "daangn",
};

function fromReferrer(referrer: string, siteHosts: string[]): SourceId | null {
  const r = referrer.trim();
  if (!r) return null;
  const app = /^android-app:\/\/([a-z0-9_.]+)/i.exec(r);
  if (app) return ANDROID_APPS[app[1].toLowerCase()] ?? "other";
  let url: URL;
  try {
    url = new URL(r);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  return sourceFromHost(url.hostname, siteHosts);
}

// ---------------------------------------------------------------- ④ 앱 안 브라우저

function fromUserAgent(ua: string): SourceId | null {
  if (/KAKAOTALK/i.test(ua)) return "kakao";
  if (/Instagram/i.test(ua)) return "instagram";
  if (/NAVER\(inapp|NAVER\/\d|\bwhale\/.*naver/i.test(ua)) return "naver_other";
  if (/FBAN|FBAV|FB_IAB/.test(ua)) return "facebook";
  if (/DaumApps/i.test(ua)) return "daum";
  return null;
}

// ---------------------------------------------------------------- 정하기

export type SourceInput = {
  /** 이번 방문의 첫 화면 주소(location.href) */
  href: string;
  /** document.referrer */
  referrer?: string | null;
  /** navigator.userAgent */
  userAgent?: string | null;
  /** 같은 사이트로 볼 호스트(location.host 등) */
  siteHosts?: string[];
};

export function classifySource(input: SourceInput): SourceId {
  let params = new URLSearchParams();
  try {
    params = new URL(input.href).searchParams;
  } catch {
    // 주소가 이상하면 파라미터 없이 정한다
  }
  return (
    fromUtm(params) ??
    fromAdMarkers(params) ??
    fromReferrer(input.referrer ?? "", input.siteHosts ?? []) ??
    fromUserAgent(input.userAgent ?? "") ??
    (params.has("igshid") || params.has("igsh") ? "instagram" : null) ??
    (params.has("fbclid") ? "facebook" : null) ??
    "direct"
  );
}

// ---------------------------------------------------------------- '정확히 세는 주소'

/** 대시보드에 보이는 주소 6개(utm_source 값은 위 UTM 표에 있다) */
/** 정확히 세는 주소는 어느 환경에서 보든 실제 도메인으로 만든다(프로필 · 전단에 넣는 주소) */
export const LIVE_SITE_URL = "https://wannabhomecare.com";

export const TRACKING_LINKS: { label: string; utm: string }[] = [
  { label: "인스타그램 프로필", utm: "instagram" },
  { label: "네이버 플레이스", utm: "naver_place" },
  { label: "네이버 블로그", utm: "naver_blog" },
  { label: "당근", utm: "daangn" },
  { label: "카카오톡 채널", utm: "kakao_channel" },
  { label: "문자/전단용", utm: "flyer" },
];

export function trackingUrl(siteUrl: string, utm: string): string {
  const base = siteUrl.replace(/\/+$/, "");
  return `${base}/?utm_source=${encodeURIComponent(utm)}`;
}
