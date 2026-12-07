/**
 * 인스타그램 게시물 직접 올리기(Phase 4g) — 서버 전용. 관리자 화면 · 저장 함수 · 메인 구역이 부른다.
 * 사진: 받은 사진을 사진 정보(EXIF · 위치 등) 없이 다시 만든다 — 방향만 반영하고, 가운데를 1:1 로 자르고, 긴 변 1080px 이하 WebP.
 * 내용은 고치지 않는다(자르기 · 줄이기만).
 */
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { publicMediaUrl, SITE_MEDIA_BUCKET } from "@/lib/media-items";
import { getSiteContent, setSiteContent } from "@/lib/site-content";
import { isTestRows } from "./config";
import { dbStore } from "./store";
import { visibleCount } from "./pick";
import {
  altOrDefault,
  cleanAlt,
  MANUAL_KEY,
  manualPath,
  MAX_MANUAL,
  moveManual,
  normalizeManual,
  normalizePostUrl,
  ownManualPath,
  type ManualPost,
} from "./manual";

export const MANUAL_MAX_BYTES = 5 * 1024 * 1024;
export const MANUAL_PX = 1080;
const ALLOWED = new Set(["image/webp", "image/jpeg", "image/png"]);

const mediaUrl = (path: string) => publicMediaUrl(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "", path);

export async function readManual(): Promise<ManualPost[]> {
  return normalizeManual(await getSiteContent<unknown>(MANUAL_KEY, []));
}

export type ManualView = { id: string; href: string; src: string; alt: string; altSet: boolean };
export type ManualAdmin = { posts: ManualView[]; autoActive: boolean };

export function manualViews(list: ManualPost[]): ManualView[] {
  return list.map((p, i) => ({ id: p.id, href: p.href, src: mediaUrl(p.path), alt: altOrDefault(p.alt, i), altSet: p.alt !== "" }));
}

/** 자동 게시물이 메인에 보이는 중인가(연결 줄이 있고 자동 게시물 3개 이상) */
async function autoActive(): Promise<boolean> {
  try {
    const store = dbStore();
    if (!(await store.readConnection())) return false;
    return visibleCount((await store.readPosts()).length) > 0;
  } catch {
    return false;
  }
}

export async function getManualAdmin(): Promise<ManualAdmin> {
  const [list, auto] = await Promise.all([readManual(), autoActive()]);
  return { posts: manualViews(list), autoActive: auto };
}

/** 사진 확인 → 정사각형 WebP. 쉬운 말 오류를 던진다 */
export async function squareWebp(file: unknown): Promise<Buffer> {
  if (!(file instanceof File) || file.size === 0) throw new Error("사진을 골라 주세요.");
  if (!ALLOWED.has(file.type)) throw new Error("JPG·PNG·WebP 사진만 올릴 수 있어요.");
  if (file.size > MANUAL_MAX_BYTES) throw new Error("사진 한 장은 5MB 이하여야 해요.");
  const buf = Buffer.from(await file.arrayBuffer());
  let rotated: Buffer;
  try {
    // 방향 정보를 먼저 그림에 반영한다. sharp 는 따로 시키지 않으면 사진 정보를 옮기지 않는다
    rotated = await sharp(buf).rotate().toBuffer();
  } catch {
    throw new Error("사진 파일을 읽지 못했어요. 다른 사진으로 해 주세요.");
  }
  const meta = await sharp(rotated).metadata();
  const w = meta.width ?? 0;
  const h = meta.height ?? 0;
  if (!w || !h) throw new Error("사진 파일을 읽지 못했어요. 다른 사진으로 해 주세요.");
  const side = Math.min(w, h);
  const px = Math.min(MANUAL_PX, side);
  return sharp(rotated)
    .extract({ left: Math.floor((w - side) / 2), top: Math.floor((h - side) / 2), width: side, height: side })
    .resize(px, px)
    .webp({ quality: 84 })
    .toBuffer();
}

/** 하나 더하기(맨 뒤). 9개면 막는다. 같은 게시물 주소는 두 번 넣지 않는다 */
export async function addManual(input: { file: unknown; url: unknown; alt: unknown }): Promise<ManualPost[]> {
  const url = normalizePostUrl(input.url);
  if (!url.ok) throw new Error(url.error);
  const list = await readManual();
  if (list.length >= MAX_MANUAL) throw new Error(`게시물은 ${MAX_MANUAL}개까지 넣을 수 있어요. 하나를 지운 뒤 넣어 주세요.`);
  if (list.some((p) => p.href === url.href)) throw new Error("이미 넣은 게시물이에요.");
  const body = await squareWebp(input.file);
  const id = randomUUID();
  const path = manualPath(id, isTestRows());
  const sb = createSupabaseAdminClient();
  const { error } = await sb.storage.from(SITE_MEDIA_BUCKET).upload(path, body, { contentType: "image/webp", upsert: false, cacheControl: "31536000" });
  if (error) throw new Error("저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.");
  const next = [...list, { id, href: url.href, path, alt: cleanAlt(input.alt), createdAt: new Date().toISOString() }];
  try {
    await setSiteContent(MANUAL_KEY, next);
  } catch (e) {
    await sb.storage.from(SITE_MEDIA_BUCKET).remove([path]);
    throw e;
  }
  return next;
}

export async function moveManualPost(id: string, dir: -1 | 1): Promise<ManualPost[]> {
  const list = await readManual();
  if (!list.some((p) => p.id === id)) throw new Error("이미 지워진 게시물이에요.");
  const next = moveManual(list, id, dir);
  await setSiteContent(MANUAL_KEY, next);
  return next;
}

/** 지우기: 목록에서 빼고 이 서버 폴더의 사진만 지운다(격리 서버는 실제 사진을 지우지 않는다) */
export async function deleteManualPost(id: string): Promise<ManualPost[]> {
  const list = await readManual();
  const target = list.find((p) => p.id === id);
  if (!target) throw new Error("이미 지워진 게시물이에요.");
  const next = list.filter((p) => p.id !== id);
  await setSiteContent(MANUAL_KEY, next);
  if (ownManualPath(target.path, isTestRows())) {
    const { error } = await createSupabaseAdminClient().storage.from(SITE_MEDIA_BUCKET).remove([target.path]);
    if (error) console.warn("[instagram] manual remove: storage");
  }
  return next;
}
