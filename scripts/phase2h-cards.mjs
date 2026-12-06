/**
 * Phase 2h 1-1 — 컬비 · 줄눈 · 탄성코트 · 새집증후군 원칙 카드 사진 16장을 사이트용으로 만든다. 두 번 실행해도 결과가 같다.
 *
 * 실행: node scripts/phase2h-cards.mjs            카드 16장 만들기 + 확인
 *       node scripts/phase2h-cards.mjs --marks    위에 더해 16장의 오른쪽 아래 조각을 한 장으로 모은다(생성 표시 확인용)
 *
 * - 자료: materials/photos/ai/principle-<화면>-<번호>.jpg(2400×1792, README-cards-16.md). 청소 · 에어컨 카드(12/05)는 만들지 않는다.
 * - scripts/phase2g-ai-prep.mjs 가 청소 · 에어컨 카드를 만든 방식 그대로: 1200×900(4:3) · WebP 품질 82 · 메타데이터 없음(sharp 기본).
 * - 크기 맞춤 · 자르기(기하 변환)만 한다. 밝기 · 색 보정, 합성, 지우기는 하지 않는다.
 * - 생성 표시(오른쪽 아래)는 지우거나 가리지 않는다. 비율을 맞추느라 자르는 몇 픽셀(2400×1792 → 4:3 은 왼쪽 약 11px)은
 *   표시가 없는 왼쪽에서 자른다(position: right).
 * - 한 장이 200KB 를 넘거나, 크기가 1200×900 이 아니거나, 메타데이터가 남으면 멈춘다.
 *
 * 나오는 곳
 *   public/photos/ai/principle-<화면>-<번호>.webp     16장(커밋한다)
 *   docs/reports/phase-2h/marks-16.webp              --marks 일 때. 한 줄에 한 화면(컬비 · 줄눈 · 탄성코트 · 새집증후군), 왼쪽부터 1 – 4번
 */
import { existsSync, mkdirSync, statSync } from "node:fs";
import sharp from "sharp";

const SRC = "materials/photos/ai";
const CARDS = "public/photos/ai";
const MARKS = "docs/reports/phase-2h/marks-16.webp";
const SETS = ["kirby", "grout", "coating", "newhome"];
const MAX_BYTES = 200 * 1024;
/** 모아 볼 오른쪽 아래 조각(카드 1200×900 에서) */
const TILE = { width: 240, height: 180 };

const src = (name) => {
  const p = `${SRC}/${name}.jpg`;
  if (!existsSync(p)) throw new Error(`없음: ${p}`);
  return p;
};

/** 비율이 조금 다르면(2400×1792 → 4:3) 표시가 없는 왼쪽에서 자르고 크기를 맞춘다 — phase2g-ai-prep.mjs 의 fit 과 같다 */
const fit = (input, w, h) => sharp(input).resize(w, h, { fit: "cover", position: "right" });

mkdirSync(CARDS, { recursive: true });
const made = [];
for (const s of SETS) {
  for (let i = 1; i <= 4; i++) {
    const name = `principle-${s}-${i}`;
    const out = `${CARDS}/${name}.webp`;
    await fit(src(name), 1200, 900).webp({ quality: 82 }).toFile(out);
    made.push(out);
  }
}

let total = 0;
for (const f of made) {
  const m = await sharp(f).metadata();
  const bytes = statSync(f).size;
  total += bytes;
  if (m.exif || m.xmp || m.iptc || m.icc) throw new Error(`메타데이터가 남음: ${f}`);
  if (m.width !== 1200 || m.height !== 900) throw new Error(`크기가 다름: ${f} ${m.width}×${m.height}`);
  if (bytes > MAX_BYTES) throw new Error(`200KB 넘음: ${f} ${Math.round(bytes / 1024)}KB`);
  console.log(`${f} ${m.width}×${m.height} ${Math.round(bytes / 1024)}KB`);
}
console.log(`만든 파일 ${made.length}개 · 모두 ${Math.round(total / 1024)}KB`);

if (process.argv.includes("--marks")) {
  mkdirSync("docs/reports/phase-2h", { recursive: true });
  const gap = 8;
  const tiles = [];
  for (const [row, f] of made.entries()) {
    const r = Math.floor(row / 4);
    const c = row % 4;
    const buf = await sharp(f)
      .extract({ left: 1200 - TILE.width, top: 900 - TILE.height, width: TILE.width, height: TILE.height })
      .png()
      .toBuffer();
    tiles.push({ input: buf, left: gap + c * (TILE.width + gap), top: gap + r * (TILE.height + gap) });
  }
  await sharp({
    create: { width: gap + 4 * (TILE.width + gap), height: gap + 4 * (TILE.height + gap), channels: 3, background: "#ffffff" },
  })
    .composite(tiles)
    .webp({ quality: 90 })
    .toFile(MARKS);
  console.log(`${MARKS} — 오른쪽 아래 ${TILE.width}×${TILE.height} 조각 16개(줄: ${SETS.join(" · ")}, 칸: 1 – 4번)`);
}
