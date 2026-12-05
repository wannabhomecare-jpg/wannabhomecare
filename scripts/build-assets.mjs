#!/usr/bin/env node
/**
 * 로고·사진 파일을 사이트용으로 만든다. 같은 입력이면 같은 결과(여러 번 실행해도 안전).
 *
 * - materials/logo/logo-mark.svg → public/favicon-32.png, favicon-192.png, apple-touch-icon.png, og-image.png
 * - materials/photos/*.png (README 표의 7장) → public/photos/*.webp (품질 85)
 *   서비스 사진이 1248px 보다 넓으면 같은 비율로 1248px 로 줄인다(나머지 서비스 사진과 같은 크기).
 *   자르기·덧칠·합성 없이 형식만 바꾼다. sharp 는 기본으로 메타데이터(EXIF·위치)를 남기지 않는다.
 * - public/photos/ 에 표에 없는 파일이 남아 있으면 지운다.
 * - (Phase 4c) 관리자 홈 화면 앱: materials/logo/logo-mark.svg → public/admin-icon-192.png, admin-icon-512.png,
 *   admin-icon-maskable-512.png(가운데 80% 안에 로고), public/admin.webmanifest(색은 src/lib/theme-tokens.ts 에서 읽는다)
 *
 * 실행: node scripts/build-assets.mjs          (전부)
 *       node scripts/build-assets.mjs --admin  (관리자 앱 아이콘 · manifest 만)
 */
import { readdir, readFile, rm, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const logoDir = path.join(root, "materials/logo");
const photoDir = path.join(root, "materials/photos");
const pub = path.join(root, "public");

// 로고 색(로고에서 잰 값). 토큰 파일(globals.css)과 같은 값이다.
const BRAND_50 = { r: 0xf3, g: 0xf8, b: 0xfd, alpha: 1 };
const WHITE = { r: 255, g: 255, b: 255, alpha: 1 };

const PHOTOS = [
  "hero-1-window.png",
  "service-1-clean.png",
  "service-2-aircon.png",
  "service-3-kirby.png",
  "service-4-grout.png",
  "service-5-coating.png",
  "service-6-newhome.png",
];

async function markOnSquare(size, padRatio, background) {
  const svg = await readFile(path.join(logoDir, "logo-mark.svg"));
  const inner = Math.round(size * (1 - padRatio * 2));
  const mark = await sharp(svg, { density: 600 }).resize(inner, inner, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background } })
    .composite([{ input: mark, gravity: "center" }])
    .png()
    .toBuffer();
}

/** theme-tokens.ts 의 색 토큰 읽기(색 값을 여기에 다시 적지 않는다) */
async function tokenColor(pattern) {
  const src = await readFile(path.join(root, "src/lib/theme-tokens.ts"), "utf8");
  const m = src.match(pattern);
  if (!m) throw new Error(`theme-tokens.ts 에서 색을 찾지 못함: ${pattern}`);
  return m[1];
}

/** 관리자 홈 화면 앱(알림용): 아이콘 3개 + manifest */
async function adminApp() {
  await sharp(await markOnSquare(192, 0.1, WHITE)).toFile(path.join(pub, "admin-icon-192.png"));
  await sharp(await markOnSquare(512, 0.1, WHITE)).toFile(path.join(pub, "admin-icon-512.png"));
  // maskable: 휴대폰이 동그라미 · 둥근 네모로 잘라도 로고가 안 잘리게 가운데 80% 원 안에 둔다
  await sharp(await markOnSquare(512, 0.22, WHITE)).toFile(path.join(pub, "admin-icon-maskable-512.png"));
  const theme = await tokenColor(/export const BRAND_600 = "(#[0-9A-Fa-f]{6})"/);
  const background = await tokenColor(/white: "(#[0-9A-Fa-f]{6})"/);
  const manifest = {
    name: "워너비홈케어 관리자",
    short_name: "워너비 관리자",
    id: "/admin",
    start_url: "/admin",
    scope: "/admin",
    display: "standalone",
    lang: "ko",
    theme_color: theme,
    background_color: background,
    icons: [
      { src: "/admin-icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/admin-icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/admin-icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
  await writeFile(path.join(pub, "admin.webmanifest"), `${JSON.stringify(manifest, null, 2)}\n`);
}

async function main() {
  if (process.argv.includes("--admin")) {
    await adminApp();
    console.log("assets: admin ok");
    return;
  }
  await mkdir(path.join(pub, "photos"), { recursive: true });
  await adminApp();

  await sharp(await markOnSquare(32, 0.04, WHITE)).toFile(path.join(pub, "favicon-32.png"));
  await sharp(await markOnSquare(192, 0.1, WHITE)).toFile(path.join(pub, "favicon-192.png"));
  await sharp(await markOnSquare(180, 0.12, WHITE)).toFile(path.join(pub, "apple-touch-icon.png"));

  // OG 1200×630: 옅은 바탕 가운데 세로 로고
  const vertical = await sharp(await readFile(path.join(logoDir, "logo-vertical.svg")), { density: 300 })
    .resize(560, 400, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  await sharp({ create: { width: 1200, height: 630, channels: 4, background: BRAND_50 } })
    .composite([{ input: vertical, gravity: "center" }])
    .png()
    .toFile(path.join(pub, "og-image.png"));

  for (const file of PHOTOS) {
    const src = path.join(photoDir, file);
    const out = path.join(pub, "photos", file.replace(/\.png$/, ".webp"));
    await sharp(src).resize({ width: 1248, withoutEnlargement: true }).webp({ quality: 85 }).toFile(out);
  }

  const keep = new Set(PHOTOS.map((f) => f.replace(/\.png$/, ".webp")));
  for (const f of await readdir(path.join(pub, "photos"))) {
    if (!keep.has(f)) await rm(path.join(pub, "photos", f));
  }
  console.log("assets: ok");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
