/**
 * 관리자 사진 저장 · 지우기(서버에서만 쓴다 — 서버 키). 전·후 사진 · 고객 후기 · 카테고리 사진이 함께 쓴다.
 * 저장 확인: 사진 파일 · JPG/PNG/WebP · 5MB 이하 · 실제로 읽히는 사진. 경로는 서버가 정한다. 저장은 늘 WebP.
 * 지우기: 이 기능들이 만든 폴더(before-after/ · reviews/ · category/ · cases/)의 파일만.
 */
import sharp from "sharp";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { contentNamespace, deletablePaths } from "@/lib/content-ns";
import { SITE_MEDIA_BUCKET, publicMediaUrl } from "@/lib/media-items";
import type { MediaFile } from "@/types/database";

export const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED = new Set(["image/webp", "image/jpeg", "image/png"]);

/**
 * 파일 확인 후 저장. 실패하면 쉬운 말의 오류를 던진다.
 * stripMetadata: WebP 라도 사진 정보(EXIF · XMP · ICC)가 붙어 있으면 다시 만들어 뺀다(작업 사례 — 위치 · 날짜 · 기기 정보를 남기지 않는다)
 */
export async function store(file: unknown, path: string, opts: { stripMetadata?: boolean } = {}): Promise<MediaFile> {
  if (!(file instanceof File) || file.size === 0) throw new Error("사진을 골라 주세요.");
  if (!ALLOWED.has(file.type)) throw new Error("JPG·PNG·WebP 사진만 올릴 수 있어요.");
  if (file.size > MAX_BYTES) throw new Error("사진 한 장은 5MB 이하여야 해요.");
  const buf = Buffer.from(await file.arrayBuffer());
  let meta: sharp.Metadata;
  try {
    meta = await sharp(buf).metadata();
  } catch {
    throw new Error("사진 파일을 읽지 못했어요. 다른 사진으로 해 주세요.");
  }
  if (!meta.width || !meta.height || !["webp", "jpeg", "png"].includes(meta.format ?? "")) {
    throw new Error("사진 파일을 읽지 못했어요. 다른 사진으로 해 주세요.");
  }
  let width = meta.width;
  let height = meta.height;
  // 브라우저가 WebP 를 만들지 못해 JPEG·PNG 로 보낸 사진은 여기서 WebP 로 바꾼다(경로는 .webp). 메타데이터는 남기지 않는다
  let body: Buffer = buf;
  let contentType = file.type;
  const hasMetadata = Boolean(meta.exif || meta.xmp || meta.icc || meta.iptc);
  if (meta.format !== "webp" || (opts.stripMetadata && hasMetadata)) {
    // sharp 는 따로 시키지 않으면 메타데이터를 옮기지 않는다.
    // 작업 사례(stripMetadata)만 회전 정보를 먼저 그림에 반영한다(기존 기능의 변환은 그대로)
    body = await (opts.stripMetadata ? sharp(buf).rotate() : sharp(buf)).webp({ quality: 88 }).toBuffer();
    contentType = "image/webp";
    const m2 = await sharp(body).metadata();
    if (m2.width && m2.height) {
      width = m2.width;
      height = m2.height;
    }
  }
  const sb = createSupabaseAdminClient();
  const { error } = await sb.storage
    .from(SITE_MEDIA_BUCKET)
    .upload(path, body, { contentType, upsert: false, cacheControl: "31536000" });
  if (error) throw new Error("저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.");
  return { url: publicMediaUrl(process.env.NEXT_PUBLIC_SUPABASE_URL!, path), path, width, height };
}

/**
 * 이 기능들이 만든 폴더의 파일만 지운다.
 * 격리된 로컬 e2e 서버에서는 실제 키의 값이 쓰는 파일을 지우지 않는다(시험용 복사본이 같은 파일을 가리킨다)
 */
export async function removeFiles(paths: string[]): Promise<void> {
  let safe = paths.filter((p) => /^(before-after|reviews|category|cases)\/[\w./-]+$/.test(p) && !p.includes(".."));
  if (safe.length === 0) return;
  const sb = createSupabaseAdminClient();
  const ns = contentNamespace();
  if (ns) {
    const { data, error } = await sb.from("site_content").select("key, value");
    if (error || !data) throw new Error("저장소 파일을 지우지 못했어요. 잠시 뒤 다시 시도해 주세요.");
    safe = deletablePaths(safe, data, ns);
    if (safe.length === 0) return;
  }
  const { error } = await sb.storage.from(SITE_MEDIA_BUCKET).remove(safe);
  if (error) throw new Error("저장소 파일을 지우지 못했어요. 잠시 뒤 다시 시도해 주세요.");
}

/** 폴더 안의 파일 경로(작업 사례 정리용). 폴더는 서버가 만든 이름만 받는다 */
export async function listFolder(folder: string): Promise<string[]> {
  if (!/^cases\/[0-9a-f-]{36}\/$/.test(folder)) return [];
  const sb = createSupabaseAdminClient();
  const { data, error } = await sb.storage.from(SITE_MEDIA_BUCKET).list(folder.slice(0, -1), { limit: 1000 });
  if (error) throw new Error("저장소 파일 목록을 읽지 못했어요. 잠시 뒤 다시 시도해 주세요.");
  return (data ?? []).filter((f) => f.id).map((f) => `${folder}${f.name}`);
}
