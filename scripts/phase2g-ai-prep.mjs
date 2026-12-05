/**
 * Phase 2g 4-3 — 검수한 연출 이미지(materials/photos/ai/*.jpg)를 사이트용으로 만든다. 두 번 실행해도 결과가 같다.
 *
 * 실행: node scripts/phase2g-ai-prep.mjs
 *
 * - 짝은 두 장을 같은 크기(1600×1200)로, 원칙 카드는 1200×900(4:3)으로. WebP, 메타데이터 없음(sharp 기본).
 * - 크기 맞춤 · 자르기(기하 변환)만 한다. 밝기 · 색 보정, 합성, 지우기는 하지 않는다.
 * - 생성 표시(오른쪽 아래)는 지우거나 가리지 않는다. 비율을 맞추느라 자르는 몇 픽셀은 표시가 없는 왼쪽에서 자른다.
 * - 4-2 판정(2026-12-05)에서 18장 모두 '사용'. 판정표는 docs/reports/phase-2g.md '보완 1 · 연출 이미지'.
 *
 * 나오는 곳
 *   materials/raw/phase2g/ready/   — 전·후 짝(커밋하지 않는다. scripts/phase2g-media.mjs 가 저장소에 올린다)
 *   public/photos/ai/              — 원칙 카드 사진(커밋한다)
 */
import { existsSync, mkdirSync } from "node:fs";
import sharp from "sharp";

const SRC = "materials/photos/ai";
const READY = "materials/raw/phase2g/ready";
const CARDS = "public/photos/ai";

/** 에어컨 연출 후 사진: 가로로 돌린 실제 전 사진(1600×1200)과 0.1 – 0.3% 안에서 겹친다 → 크기만 맞춘다 */
const AIRCON = ["fan", "drain", "coil", "vane", "filter"];
/** AI 전·후 짝(두 장이 0.1 – 0.15% 안에서 겹친다) */
const PAIRS = ["grout-bath", "coating-veranda"];
const CARD_SETS = ["clean", "aircon"];

const src = (name) => {
  const p = `${SRC}/${name}.jpg`;
  if (!existsSync(p)) throw new Error(`없음: ${p}`);
  return p;
};

/** 비율이 조금 다르면(2400×1792 → 4:3) 표시가 없는 왼쪽에서 자르고 크기를 맞춘다 */
const fit = (input, w, h) => sharp(input).resize(w, h, { fit: "cover", position: "right" });

async function main() {
  mkdirSync(READY, { recursive: true });
  mkdirSync(CARDS, { recursive: true });
  const made = [];
  for (const k of AIRCON) {
    const out = `${READY}/aircon-${k}-after-staged.webp`;
    // 비율 차이 0.03% 이하 — 늘이지 않고 같은 크기로(fill)
    await sharp(src(`aircon-${k}-after`)).resize(1600, 1200, { fit: "fill" }).webp({ quality: 88 }).toFile(out);
    made.push(out);
  }
  for (const n of PAIRS) {
    for (const side of ["before", "after"]) {
      const out = `${READY}/${n}-${side}.webp`;
      await fit(src(`${n}-${side}`), 1600, 1200).webp({ quality: 88 }).toFile(out);
      made.push(out);
    }
  }
  {
    const out = `${READY}/newhome-room.webp`;
    await fit(src("newhome-room"), 1600, 1200).webp({ quality: 90 }).toFile(out);
    made.push(out);
  }
  for (const s of CARD_SETS) {
    for (let i = 1; i <= 4; i++) {
      const out = `${CARDS}/principle-${s}-${i}.webp`;
      await fit(src(`principle-${s}-${i}`), 1200, 900).webp({ quality: 82 }).toFile(out);
      made.push(out);
    }
  }
  for (const f of made) {
    const m = await sharp(f).metadata();
    if (m.exif || m.xmp || m.iptc || m.icc) throw new Error(`메타데이터가 남음: ${f}`);
    console.log(`${f} ${m.width}×${m.height}`);
  }
  console.log(`만든 파일 ${made.length}개`);
}

await main();
