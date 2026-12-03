/**
 * 카테고리 화면 공유 이미지(OG): 그 화면 상단 사진을 1200×630 JPG 로 자른다 → public/og/<slug>.jpg
 * 실제 사진은 기준점(focus, 예: 'center 30%')을 따라 자른다.
 * AI 연출 이미지는 자르지 않고(오른쪽 아래 Gemini 표시가 남도록) 통째로 넣고 남는 곳은 brand-900 바탕.
 * 덧칠·글자 넣기는 하지 않는다.
 * sharp 는 메타데이터(EXIF·위치)를 남기지 않는다. 같은 입력이면 같은 결과.
 * 실행: npm run build:og
 */
import { mkdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { CATEGORIES } from "../src/content/categories";
import { DEFAULT_SERVICES } from "../src/lib/services";
import { resolveHeroMedia } from "../src/lib/category-media";
import { BRAND_900 } from "../src/lib/theme-tokens";

const root = path.resolve(import.meta.dirname, "..");
const W = 1200;
const H = 630;

/** 'center 30%' · 'left 20%' · 'center' → 0~1 비율 */
function focusRatio(focus: string): { x: number; y: number } {
  const word = (t: string | undefined, d: number) => {
    if (!t) return d;
    if (t.endsWith("%")) return Math.min(1, Math.max(0, parseFloat(t) / 100));
    return { left: 0, top: 0, center: 0.5, right: 1, bottom: 1 }[t] ?? d;
  };
  const [a, b] = focus.trim().split(/\s+/);
  return { x: word(a, 0.5), y: word(b, 0.5) };
}

await mkdir(path.join(root, "public/og"), { recursive: true });
for (const c of Object.values(CATEGORIES)) {
  const m = resolveHeroMedia(c.hero, DEFAULT_SERVICES);
  if (m.type === "none") {
    console.log(`${c.slug}: 상단 사진 없음 → 건너뜀(기본 og-image.png 를 씀)`);
    continue;
  }
  const src = path.join(root, "public", m.type === "video" ? m.poster : m.src);
  const out = path.join(root, "public/og", `${c.slug}.jpg`);
  if (m.kind === "ai") {
    await sharp(src)
      .resize(W, H, { fit: "contain", background: BRAND_900 })
      .jpeg({ quality: 82, mozjpeg: true })
      .toFile(out);
    console.log(
      `${c.slug}: ${path.relative(root, src)} → ${path.relative(root, out)} (AI 이미지, 자르지 않음)`,
    );
    continue;
  }
  const meta = await sharp(src).metadata();
  const scale = Math.max(W / meta.width!, H / meta.height!);
  const rw = Math.round(meta.width! * scale);
  const rh = Math.round(meta.height! * scale);
  const f = focusRatio(m.type === "image" ? m.focus : "center");
  const left = Math.round((rw - W) * f.x);
  const top = Math.round((rh - H) * f.y);
  await sharp(src)
    .resize(rw, rh)
    .extract({ left, top, width: W, height: H })
    .jpeg({ quality: 82, mozjpeg: true })
    .toFile(out);
  console.log(`${c.slug}: ${path.relative(root, src)} → ${path.relative(root, out)}`);
}
