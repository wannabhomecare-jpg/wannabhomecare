/**
 * 게시물 고르기(Phase 5) — 순수 함수. 메타가 준 목록에서 메인에 보일 최신 9개를 고른다.
 *
 * - 최신순(timestamp)으로 본다.
 * - 쓸 그림: 사진(IMAGE)은 media_url, 여러 장(CAROUSEL_ALBUM)은 media_url(없으면 thumbnail_url), 영상(VIDEO)은 thumbnail_url.
 *   media_url 은 빠질 수 있다(저작권 표시가 있는 게시물 등) → 위 규칙대로 thumbnail_url 로 대신하거나 건너뛴다.
 * - 쓸 그림이 없는 게시물은 건너뛰고 다음 것으로 채운다.
 * - 게시물 주소는 instagram.com 의 주소만 받는다.
 */
export const MAX_POSTS = 9;

export type MediaType = "IMAGE" | "VIDEO" | "CAROUSEL_ALBUM";

export type GraphMedia = {
  id?: string;
  caption?: string;
  media_type?: string;
  media_url?: string;
  thumbnail_url?: string;
  permalink?: string;
  timestamp?: string;
};

export type PickedPost = {
  id: string;
  mediaType: MediaType;
  imageUrl: string;
  permalink: string;
  caption: string | null;
  postedAt: string;
};

const TYPES = new Set<MediaType>(["IMAGE", "VIDEO", "CAROUSEL_ALBUM"]);

function httpsUrl(v: string | undefined): string | null {
  if (!v) return null;
  try {
    const u = new URL(v);
    return u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

export function permalinkOk(v: string | undefined): string | null {
  const u = httpsUrl(v);
  if (!u) return null;
  const host = new URL(u).hostname;
  return host === "instagram.com" || host === "www.instagram.com" ? u : null;
}

/** 그림 주소: https 만. 격리 서버 시험에서만 가짜 메타 서버 주소(testOrigin, http://127.0.0.1:<포트>)도 받는다 */
function imageUrl(v: string | undefined, testOrigin: string | null): string | null {
  if (testOrigin && v?.startsWith(`${testOrigin}/`)) return v;
  return httpsUrl(v);
}

/** 그 게시물에서 쓸 그림 주소 */
export function imageOf(m: GraphMedia, testOrigin: string | null = null): string | null {
  switch (m.media_type) {
    case "IMAGE":
      return imageUrl(m.media_url, testOrigin);
    case "CAROUSEL_ALBUM":
      return imageUrl(m.media_url, testOrigin) ?? imageUrl(m.thumbnail_url, testOrigin);
    case "VIDEO":
      return imageUrl(m.thumbnail_url, testOrigin);
    default:
      return null;
  }
}

/** 캡션 앞 200자(앞뒤 공백 정리). 없으면 null */
export function captionHead(caption: string | undefined, max = 200): string | null {
  const c = (caption ?? "").replace(/\s+/g, " ").trim();
  if (!c) return null;
  return [...c].slice(0, max).join("");
}

export function pickPosts(media: GraphMedia[], max = MAX_POSTS, testOrigin: string | null = null): PickedPost[] {
  const out: PickedPost[] = [];
  const seen = new Set<string>();
  const sorted = [...media]
    .filter((m) => m.timestamp && !Number.isNaN(Date.parse(m.timestamp)))
    .sort((a, b) => Date.parse(b.timestamp!) - Date.parse(a.timestamp!));
  for (const m of sorted) {
    if (out.length >= max) break;
    if (!m.id || !/^[0-9A-Za-z_]{1,64}$/.test(m.id) || seen.has(m.id)) continue;
    if (!TYPES.has(m.media_type as MediaType)) continue;
    const image = imageOf(m, testOrigin);
    const permalink = permalinkOk(m.permalink);
    if (!image || !permalink) continue;
    seen.add(m.id);
    out.push({
      id: m.id,
      mediaType: m.media_type as MediaType,
      imageUrl: image,
      permalink,
      caption: captionHead(m.caption),
      postedAt: new Date(m.timestamp!).toISOString(),
    });
  }
  return out;
}

/** 보여 줄 칸 수: 9 · 6 · 3 가운데 가진 것 이하로 가장 큰 것. 3개보다 적으면 0(구역을 숨긴다) */
export function visibleCount(n: number): 0 | 3 | 6 | 9 {
  if (n >= 9) return 9;
  if (n >= 6) return 6;
  if (n >= 3) return 3;
  return 0;
}

/** 캡션에서 쓸 글이 없을 때의 대체 텍스트(Phase 4h) */
export const ALT_FALLBACK = "@wannab.homecare 인스타그램 게시물";
export const ALT_MAX = 60;
// 그림 글자(이모지)와 그 꾸밈(피부색 · 국기 · 이어 붙이기 · 모양 고르기 · 키캡)
const EMOJI_RE = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u200D\uFE0E\uFE0F\u20E3]/gu;
// 해시태그: '#' 과 전각 샵(\uFF03)
const HASHTAG_RE = /[#\uFF03][^\s#\uFF03]*/gu;

/**
 * 칸의 대체 텍스트(Phase 4h): 캡션의 첫 문장 — 해시태그 · 이모지는 빼고 60자까지.
 * 쓸 글이 없으면 '@wannab.homecare 인스타그램 게시물'.
 */
export function altText(caption: string | null | undefined): string {
  const lines = (caption ?? "")
    .replace(HASHTAG_RE, " ")
    .replace(EMOJI_RE, " ")
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => /[\p{L}\p{N}]/u.test(l));
  const first = lines[0];
  if (!first) return ALT_FALLBACK;
  // 문장 끝: . ! ? 와 전각 마침표 · 느낌표 · 물음표(\u3002 · \uFF01 · \uFF1F)
  const sentence = (first.match(/^(.+?[.!?\u3002\uFF01\uFF1F])(?=\s|$)/u)?.[1] ?? first).trim();
  return [...sentence].slice(0, ALT_MAX).join("").trim() || ALT_FALLBACK;
}
