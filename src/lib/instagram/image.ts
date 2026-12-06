/**
 * 게시물 사진 옮기기(Phase 5) — 서버 전용.
 *
 * - 내려받기: https 의 메타 사진 서버(cdninstagram.com · fbcdn.net)만. 이미지 형식만, 15MB · 10초 상한.
 *   (격리 서버의 가짜 메타 서버는 시험에서만 허용)
 * - 바꾸기: 가운데를 정사각형으로 잘라 640px 이하 WebP 로. 내용 보정(색 · 밝기 · 선명도 등)은 하지 않는다.
 *   sharp 는 따로 시키지 않으면 사진 정보(EXIF 등)를 옮기지 않는다.
 * - 요청 주소는 기록하지 않는다(메타 사진 주소에는 서명 값이 들어 있다).
 */
import sharp from "sharp";
import { metaHosts } from "./config";

export const IMAGE_MAX_BYTES = 15 * 1024 * 1024;
export const IMAGE_TIMEOUT_MS = 10_000;
export const SQUARE_PX = 640;

export class ImageError extends Error {
  name = "ImageError";
}

/** 내려받아도 되는 사진 주소인가 */
export function imageHostAllowed(url: string, env: Record<string, string | undefined> = process.env): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  const hosts = metaHosts(env);
  if (hosts.fake) return url.startsWith(`${new URL(hosts.graph).origin}/`);
  if (u.protocol !== "https:") return false;
  const h = u.hostname.toLowerCase();
  return h.endsWith(".cdninstagram.com") || h.endsWith(".fbcdn.net");
}

export async function downloadImage(url: string, opts: { fetchImpl?: typeof fetch; env?: Record<string, string | undefined> } = {}): Promise<Buffer> {
  if (!imageHostAllowed(url, opts.env)) throw new ImageError("host");
  let res: Response;
  try {
    res = await (opts.fetchImpl ?? fetch)(url, { signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS), cache: "no-store" });
  } catch {
    throw new ImageError("network");
  }
  if (!res.ok || !res.body) throw new ImageError(`status:${res.status}`);
  const type = (res.headers.get("content-type") ?? "").toLowerCase();
  if (!type.startsWith("image/")) throw new ImageError("type");
  const declared = Number(res.headers.get("content-length") ?? "0");
  if (declared > IMAGE_MAX_BYTES) throw new ImageError("size");
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = res.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > IMAGE_MAX_BYTES) throw new ImageError("size");
      chunks.push(value);
    }
  } catch (e) {
    await reader.cancel().catch(() => {});
    throw e instanceof ImageError ? e : new ImageError("network");
  }
  return Buffer.concat(chunks);
}

/** 가운데 정사각형 · 640px 이하 · WebP. 사진이 아니면 예외 */
export async function toSquareWebp(input: Buffer): Promise<Buffer> {
  let meta: sharp.Metadata;
  try {
    meta = await sharp(input).metadata();
  } catch {
    throw new ImageError("decode");
  }
  const w = meta.width ?? 0;
  const h = meta.height ?? 0;
  if (!w || !h) throw new ImageError("decode");
  const side = Math.min(w, h);
  return sharp(input)
    .extract({ left: Math.floor((w - side) / 2), top: Math.floor((h - side) / 2), width: side, height: side })
    .resize(Math.min(SQUARE_PX, side), Math.min(SQUARE_PX, side))
    .webp({ quality: 82 })
    .toBuffer();
}
