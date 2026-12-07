/**
 * 인스타그램 게시물 직접 올리기(Phase 4g) — 순수 함수.
 * 메타 연결이 늦어질 때 팀장님이 @wannab.homecare 게시물 사진과 그 게시물 주소를 넣는다(최대 9개).
 * 값은 site_content 의 'instagram_manual'(격리 서버는 'e2e:instagram_manual'), 사진은 site-media 의 instagram-manual/(시험은 e2e/instagram-manual/).
 *
 * 메인에 보이는 차례: 연결돼 있고 자동 게시물이 3개 이상 → 자동 게시물. 아니면 직접 올린 게시물이 3개 이상 → 그것. 아니면 안내 한 칸.
 */
import { altText, visibleCount } from "./pick";

export const MANUAL_KEY = "instagram_manual";
export const MAX_MANUAL = 9;
export const ALT_MAX = 100;
export const MANUAL_GUIDE = "@wannab.homecare 에 올라간 게시물 사진과 그 게시물 주소만 넣어 주세요.";
export const URL_ERROR = "인스타그램 게시물 주소(https://www.instagram.com/p/… 또는 /reel/…)만 넣어 주세요.";

export type ManualPost = { id: string; href: string; path: string; alt: string; createdAt: string };

const ID_RE = /^[0-9a-f-]{36}$/;
const SHORTCODE_RE = /^\/(p|reel)\/([A-Za-z0-9_-]{5,40})\/?$/;

/**
 * 게시물 주소 확인: https://www.instagram.com/p/<코드>/ 또는 /reel/<코드>/ 만.
 * 공유할 때 붙는 뒤쪽 값(?igsh= · ?utm_source= · #)은 떼고 같은 꼴로 바꿔 둔다(대표님이 복사한 그대로 넣어도 된다).
 */
export function normalizePostUrl(input: unknown): { ok: true; href: string } | { ok: false; error: string } {
  if (typeof input !== "string") return { ok: false, error: URL_ERROR };
  const raw = input.trim();
  if (!raw || raw.length > 300) return { ok: false, error: URL_ERROR };
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return { ok: false, error: URL_ERROR };
  }
  if (u.protocol !== "https:" || u.hostname !== "www.instagram.com" || u.port || u.username || u.password) return { ok: false, error: URL_ERROR };
  const m = u.pathname.match(SHORTCODE_RE);
  if (!m) return { ok: false, error: URL_ERROR };
  return { ok: true, href: `https://www.instagram.com/${m[1]}/${m[2]}/` };
}

/** 대체 텍스트: 앞뒤 빈칸 · 줄바꿈을 정리하고 100자까지. 비우면 '인스타그램 게시물 N' */
export function cleanAlt(input: unknown): string {
  return typeof input === "string" ? input.replace(/\s+/g, " ").trim().slice(0, ALT_MAX) : "";
}

/** 직접 올린 게시물의 대체 텍스트: 캡션과 같은 규칙(첫 문장 · 해시태그 · 이모지 빼고 60자, 비면 '@wannab.homecare 인스타그램 게시물') */
export function altOrDefault(alt: string): string {
  return altText(alt);
}

/** 저장 경로: 실제 instagram-manual/<id>.webp, 시험 e2e/instagram-manual/<id>.webp */
export function manualFolder(test: boolean): string {
  return test ? "e2e/instagram-manual" : "instagram-manual";
}

export function manualPath(id: string, test: boolean): string {
  return `${manualFolder(test)}/${id}.webp`;
}

/** 이 서버가 지울 수 있는 경로인가(자기 폴더의 <uuid>.webp 만 — 격리 서버는 실제 사진을 지우지 못한다) */
export function ownManualPath(path: string, test: boolean): boolean {
  const folder = manualFolder(test);
  return path.startsWith(`${folder}/`) && /^[0-9a-f-]{36}\.webp$/.test(path.slice(folder.length + 1));
}

/** DB 값 → 목록. 꼴이 맞지 않는 줄은 빼고, 9개까지 */
export function normalizeManual(value: unknown): ManualPost[] {
  if (!Array.isArray(value)) return [];
  const out: ManualPost[] = [];
  const seen = new Set<string>();
  for (const v of value) {
    const r = v as Partial<ManualPost> | null;
    if (!r || typeof r.id !== "string" || !ID_RE.test(r.id) || typeof r.path !== "string") continue;
    const url = normalizePostUrl(r.href);
    if (!url.ok || seen.has(r.id)) continue;
    if (!/^(e2e\/)?instagram-manual\/[0-9a-f-]{36}\.webp$/.test(r.path)) continue;
    seen.add(r.id);
    out.push({ id: r.id, href: url.href, path: r.path, alt: cleanAlt(r.alt), createdAt: typeof r.createdAt === "string" ? r.createdAt : "" });
    if (out.length === MAX_MANUAL) break;
  }
  return out;
}

/** 한 칸 앞(-1) · 뒤(1)로 */
export function moveManual(list: ManualPost[], id: string, dir: -1 | 1): ManualPost[] {
  const i = list.findIndex((p) => p.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/**
 * 메인에 보일 게시물: auto 는 연결 줄이 없으면 null.
 * 연결돼 있고 자동 게시물이 3개 이상이면 자동, 아니면 직접 올린 게시물이 3개 이상이면 그것(9 · 6 · 3개로 끊는다), 아니면 null(안내 한 칸).
 */
export function pickFeed<T>(auto: T[] | null, manual: T[]): { source: "auto" | "manual"; posts: T[] } | null {
  if (auto) {
    const n = visibleCount(auto.length);
    if (n) return { source: "auto", posts: auto.slice(0, n) };
  }
  const m = visibleCount(manual.length);
  return m ? { source: "manual", posts: manual.slice(0, m) } : null;
}
