/**
 * 맞추기 화면 · 카테고리 사진 자르기의 브라우저 쪽 그리기(캔버스).
 * - 불러올 때 긴 변 2400px 로 줄인다(1,200만 화소 사진도 휴대폰에서 멈추지 않게).
 * - 저장할 때는 틀 크기 캔버스에 옮기기 · 크기 · 돌리기만 해서 그린다(밝기 · 색 · 지우기 · 합성 없음).
 * - 캔버스로 다시 그리므로 위치 정보(EXIF)가 빠진다. 원본 파일은 서버로 보내지 않는다.
 */
import { LOAD_MAX_EDGE, OUTPUT_MAX_BYTES, canvasMatrix, loadSize, type Layer, type Size } from "@/lib/align";
import { loadBitmap } from "@/lib/image-resize";

export type AlignPhoto = { canvas: HTMLCanvasElement; size: Size };

function newCanvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("사진을 준비하지 못했어요.");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  return { c, ctx };
}

/** 그림 한 장(비트맵 · 이미지 · 캔버스)을 긴 변 max 이하 캔버스로 */
export function toPhoto(src: CanvasImageSource, w0: number, h0: number, max = LOAD_MAX_EDGE): AlignPhoto {
  const size = loadSize(w0, h0, max);
  const { c, ctx } = newCanvas(size.w, size.h);
  ctx.drawImage(src, 0, 0, size.w, size.h);
  return { canvas: c, size };
}

/** 고른 사진 파일 → 긴 변 2400px 캔버스(사진의 회전 정보는 반영) */
export async function loadPhoto(file: File, max = LOAD_MAX_EDGE): Promise<AlignPhoto> {
  let src: ImageBitmap | HTMLImageElement;
  try {
    src = await loadBitmap(file);
  } catch {
    throw new Error("열 수 없는 사진이에요. JPG·PNG·WebP 사진으로 다시 골라 주세요.");
  }
  const w0 = "naturalWidth" in src ? src.naturalWidth : src.width;
  const h0 = "naturalHeight" in src ? src.naturalHeight : src.height;
  if (!w0 || !h0) throw new Error("열 수 없는 사진이에요. JPG·PNG·WebP 사진으로 다시 골라 주세요.");
  const photo = toPhoto(src, w0, h0, max);
  if ("close" in src) src.close();
  return photo;
}

/** 층 하나를 틀 크기 캔버스에 그린다 */
export function renderLayer(photo: AlignPhoto, layer: Layer, frame: Size): HTMLCanvasElement {
  const { c, ctx } = newCanvas(frame.w, frame.h);
  ctx.setTransform(...canvasMatrix(frame, layer, 1));
  ctx.drawImage(photo.canvas, -photo.size.w / 2, -photo.size.h / 2, photo.size.w, photo.size.h);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return c;
}

const toBlob = (c: HTMLCanvasElement, type: string, q: number) => new Promise<Blob | null>((resolve) => c.toBlob(resolve, type, q));

/**
 * 캔버스 → 사진 파일(maxBytes 이하). WebP 로 만들고, 브라우저가 WebP 를 못 만들면(일부 사파리) JPEG 으로 만든다.
 * JPEG 으로 온 사진은 서버가 WebP 로 바꿔 저장한다(media-store).
 */
export async function encodePhoto(canvas: HTMLCanvasElement, name: string, maxBytes = OUTPUT_MAX_BYTES): Promise<File> {
  const qs = [0.9, 0.85, 0.75, 0.65];
  let webp = true;
  for (const q of qs) {
    const blob = await toBlob(canvas, "image/webp", q);
    if (!blob) break;
    if (blob.type !== "image/webp") {
      webp = false;
      break;
    }
    if (blob.size <= maxBytes) return new File([blob], `${name}.webp`, { type: "image/webp" });
  }
  if (!webp) {
    for (const q of qs) {
      const blob = await toBlob(canvas, "image/jpeg", q);
      if (blob && blob.size <= maxBytes) return new File([blob], `${name}.jpg`, { type: "image/jpeg" });
    }
  }
  throw new Error("사진 용량이 너무 커요. 다른 사진으로 해 주세요.");
}
