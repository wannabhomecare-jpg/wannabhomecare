/**
 * 안내 띠 · 채널 주소(Phase 4c 4단계) — 순수 함수(테스트로 고정).
 *
 * - 안내 띠 `site_content("notice_bar")`: 켬/끔 · 문구(40자 이내) · 누르면 갈 곳 · 시작일 · 끝나는 날(한국 날짜, 비워도 됨).
 *   기본 문구는 없다. 값이 없거나 꺼져 있으면 공개 화면에 아무것도 그리지 않는다.
 * - 채널 주소 `site_content("channels")`: 네이버 플레이스 · 네이버 블로그 · 유튜브 · 당근. 각 서비스의 호스트일 때만 저장한다.
 */

export const NOTICE_KEY = "notice_bar";
export const CHANNELS_KEY = "channels";
export const NOTICE_MAX = 40;
/** 닫기(×)를 누른 안내 띠(저장 시각)를 이번 방문 동안 적어 두는 sessionStorage 이름 */
export const NOTICE_CLOSED_KEY = "wb-notice-closed";

export type NoticeLink = "none" | "quote" | "tel" | "kakao" | `cat:${string}`;
export type NoticeBar = {
  enabled: boolean;
  text: string;
  link: NoticeLink;
  /** 한국 날짜 YYYY-MM-DD, 없으면 바로 */
  start: string | null;
  /** 한국 날짜 YYYY-MM-DD(그날까지 보임), 없으면 끝없이 */
  end: string | null;
  /** 저장 시각(ISO). 닫기 기억에 쓴다: 문구를 바꿔 저장하면 닫았던 사람에게도 다시 보인다 */
  updatedAt: string;
};

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
export function isDay(v: unknown): v is string {
  if (typeof v !== "string" || !DAY_RE.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === v;
}

/** 글자 수(한글 · 이모지 하나를 한 글자로) */
export const charCount = (s: string) => Array.from(s).length;
/** 한 줄로: 줄바꿈 · 여러 칸 띄어쓰기를 한 칸으로 */
export const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

export function isNoticeLink(v: unknown, slugs: readonly string[]): v is NoticeLink {
  if (v === "none" || v === "quote" || v === "tel" || v === "kakao") return true;
  return typeof v === "string" && v.startsWith("cat:") && slugs.includes(v.slice(4));
}

/** 저장된 값 → 안내 띠(모양이 틀리면 null) */
export function normalizeNotice(raw: unknown, slugs: readonly string[]): NoticeBar | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const text = typeof r.text === "string" ? Array.from(oneLine(r.text)).slice(0, NOTICE_MAX).join("") : "";
  return {
    enabled: r.enabled === true,
    text,
    link: isNoticeLink(r.link, slugs) ? r.link : "none",
    start: isDay(r.start) ? r.start : null,
    end: isDay(r.end) ? r.end : null,
    updatedAt: typeof r.updatedAt === "string" ? r.updatedAt.slice(0, 40) : "",
  };
}

const KST_MS = 9 * 60 * 60 * 1000;
/** 한국 날짜 YYYY-MM-DD */
export const kstToday = (now: Date = new Date()) => new Date(now.getTime() + KST_MS).toISOString().slice(0, 10);
/** 끝나는 날의 다음 날 0시(한국 시간)의 시각(ms) — 이때부터 보이지 않는다 */
export const noticeEndMs = (end: string) => Date.parse(`${end}T00:00:00+09:00`) + 24 * 60 * 60 * 1000;

export type NoticeState = "none" | "off" | "empty" | "before" | "on" | "ended";
/** 지금 상태: 없음 · 꺼짐 · 문구 없음 · 시작 전 · 보이는 중 · 끝남 */
export function noticeState(n: NoticeBar | null, now: Date = new Date()): NoticeState {
  if (!n) return "none";
  if (!n.enabled) return "off";
  if (!n.text.trim()) return "empty";
  const today = kstToday(now);
  if (n.start && today < n.start) return "before";
  if (n.end && today > n.end) return "ended";
  return "on";
}
export const noticeVisible = (n: NoticeBar | null, now: Date = new Date()) => noticeState(n, now) === "on";

/**
 * 고객이 쓰지 않기로 한 표현(추가 비용이 없다는 약속 · 견적이나 금액이 그대로라는 약속 · 방문하거나 출장 가서 하는 견적)과
 * 확인하기 어려운 최상급 · 보장 표현(최고 · 1위 · 완벽 · 무조건).
 * 있으면 저장 전에 NOTICE_RISKY_MESSAGE 로 묻는다. 화면에는 관리자가 적은 글자 그대로를 보여 준다
 * (이 파일에는 그 표현을 글자로 적지 않는다 — 공개 화면 문구 검사 tests/repo-scan.test.mjs).
 */
const RISKY: RegExp[] = [
  /추가\s*(?:비용|금액|요금|금|비)\s*(?:0\s*원|영\s*원|없[음어다는고이]?|無|제로|zero|free)/gi,
  /(?:견적|금액|가격|비용)\s*(?:그대로|변동\s*없[음어다는고이]?)/g,
  /(?:방문|출장)\s*견적/g,
  /최고/g,
  /(?<![0-9])1위|넘버\s*원|no\.\s*1(?![0-9])/gi,
  /완벽/g,
  /무조건/g,
];
export const NOTICE_RISKY_MESSAGE = "확인하기 어려운 표현은 광고 규정에 걸릴 수 있습니다. 그래도 쓰시겠어요?";
/** 문구에서 찾은 표현(적은 글자 그대로, 겹치면 한 번) */
export function riskyWords(text: string): string[] {
  const found = new Set<string>();
  for (const re of RISKY) for (const m of text.matchAll(re)) found.add(m[0].trim());
  return [...found];
}

export type NoticeInput = { enabled: boolean; text: string; link: string; start: string; end: string };
export type NoticeCheck = { ok: true; value: Omit<NoticeBar, "updatedAt"> } | { ok: false; error: string };
/** 저장 전에 확인한다(관리자 화면과 서버가 같이 쓴다) */
export function checkNoticeInput(input: NoticeInput, slugs: readonly string[]): NoticeCheck {
  const text = oneLine(String(input.text ?? ""));
  if (charCount(text) > NOTICE_MAX) return { ok: false, error: `문구는 ${NOTICE_MAX}자까지 쓸 수 있습니다.` };
  if (input.enabled && !text) return { ok: false, error: "띠를 켜려면 문구를 적어 주세요." };
  if (!isNoticeLink(input.link, slugs)) return { ok: false, error: "누르면 갈 곳을 다시 골라 주세요." };
  const start = String(input.start ?? "").trim();
  const end = String(input.end ?? "").trim();
  if (start && !isDay(start)) return { ok: false, error: "시작일을 다시 골라 주세요." };
  if (end && !isDay(end)) return { ok: false, error: "끝나는 날을 다시 골라 주세요." };
  if (start && end && end < start) return { ok: false, error: "끝나는 날이 시작일보다 앞입니다." };
  return { ok: true, value: { enabled: !!input.enabled, text, link: input.link as NoticeLink, start: start || null, end: end || null } };
}

export type NoticeTarget = { href: string; external: boolean; track?: "tel" | "kakao" | "quote" };
/** 누르면 갈 곳 → 주소(연결할 곳이 없으면 null: 글자만 보인다) */
export function noticeTarget(
  link: NoticeLink,
  ctx: { tel?: string | null; kakaoUrl?: string | null; slugs: readonly string[] },
): NoticeTarget | null {
  if (link === "quote") return { href: "/#quote", external: false, track: "quote" };
  if (link === "tel") return ctx.tel ? { href: `tel:${ctx.tel}`, external: false, track: "tel" } : null;
  if (link === "kakao") return ctx.kakaoUrl ? { href: ctx.kakaoUrl, external: true, track: "kakao" } : null;
  if (link.startsWith("cat:")) {
    const slug = link.slice(4);
    return ctx.slugs.includes(slug) ? { href: `/${slug}`, external: false } : null;
  }
  return null;
}

// ---------------------------------------------------------------- 채널 주소

export const CHANNEL_FIELDS = [
  {
    key: "naverPlace",
    label: "네이버 플레이스",
    hosts: ["map.naver.com", "m.map.naver.com", "place.naver.com", "m.place.naver.com", "pcmap.place.naver.com", "naver.me"],
  },
  { key: "naverBlog", label: "네이버 블로그", hosts: ["blog.naver.com", "m.blog.naver.com"] },
  { key: "youtube", label: "유튜브", hosts: ["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"] },
  { key: "daangn", label: "당근", hosts: ["daangn.com", "www.daangn.com"] },
] as const;
export type ChannelKey = (typeof CHANNEL_FIELDS)[number]["key"];
export type Channels = Partial<Record<ChannelKey, string>>;
export const CHANNEL_URL_MAX = 300;

/**
 * 주소 한 칸 확인: 비면 null(지움), https 로 바꿔 그 서비스의 호스트일 때만 받는다.
 * 'http://' 는 'https://' 로, 앞에 'https://' 가 없으면 붙인다. 아이디 · 비밀번호 · 포트가 있는 주소는 받지 않는다.
 */
export function checkChannelUrl(key: ChannelKey, raw: string): { ok: true; url: string | null } | { ok: false; error: string } {
  const field = CHANNEL_FIELDS.find((f) => f.key === key);
  if (!field) return { ok: false, error: "모르는 칸입니다." };
  const v = String(raw ?? "").trim();
  if (!v) return { ok: true, url: null };
  if (v.length > CHANNEL_URL_MAX) return { ok: false, error: "주소가 너무 깁니다." };
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : `https://${v}`);
  } catch {
    return { ok: false, error: "주소를 다시 확인해 주세요." };
  }
  if (url.protocol === "http:") url.protocol = "https:";
  const hostOk = (field.hosts as readonly string[]).includes(url.hostname.toLowerCase());
  if (url.protocol !== "https:" || !hostOk || url.username || url.password || url.port) {
    return { ok: false, error: `${field.label} 주소만 넣을 수 있습니다(${field.hosts.join(" · ")}).` };
  }
  return { ok: true, url: url.toString() };
}

export function normalizeChannels(raw: unknown): Channels {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Channels = {};
  for (const f of CHANNEL_FIELDS) {
    const v = (raw as Record<string, unknown>)[f.key];
    if (typeof v !== "string") continue;
    const r = checkChannelUrl(f.key, v);
    if (r.ok && r.url) out[f.key] = r.url;
  }
  return out;
}

/** 푸터 · sameAs 에 넣을 순서(네이버 플레이스 · 네이버 블로그 · 유튜브 · 당근) */
export function channelLinks(ch: Channels): { key: ChannelKey; label: string; url: string }[] {
  return CHANNEL_FIELDS.flatMap((f) => (ch[f.key] ? [{ key: f.key, label: f.label, url: ch[f.key] as string }] : []));
}
