/**
 * Phase 4d 컬비 전·후 사진 넣기 — 두 번 실행해도 결과가 같다.
 *
 * 실행:
 *   node --env-file=.env.local scripts/phase4d-kirby-media.mjs         넣기(이미 있으면 사진 · 보기 방식 · 종류만 맞춘다)
 *   --dry 를 붙이면 바꾸지 않고 표만 보여 준다.
 *   --files-only 는 사진만 올리고(같으면 건너뜀) 항목은 건드리지 않는다.
 *   격리 시험(tests/e2e/kirby-ba.mjs)은 SITE_CONTENT_NS=e2e 로 부른다: 'e2e:before_after' 에만 쓰고, 사진은 올리지 않는다
 *   (먼저 --files-only 로 올려 둔 사진을 가리키기만 한다. 실제 키는 건드리지 않는다).
 *
 * - 자료: materials/photos/kirby/ (대표님이 2026-12-05 저녁에 준 필터 사진. zip 을 푼 곳이며 커밋하지 않는다).
 *   README 대로 kirby-filters-before.jpg 가 '전'(먼지가 많이 묻은 왼쪽 두 장), kirby-filters-after.jpg 가 '후'(오른쪽 두 장)다.
 *   kirby-filters-full.jpg(자르지 않은 원본)는 기록용이라 쓰지 않는다.
 * - 사진은 형식만 바꾼다(JPG → WebP 품질 90, 크기 그대로 1950×1560). 더 자르거나 보정하지 않는다. 메타데이터는 남기지 않는다.
 * - 이 스크립트가 넣고 바꾸는 항목은 id 가 p4d-kirby-filters 인 것 하나뿐이다.
 *   이미 있으면 사진 · 보기 방식 · 종류만 맞추고, 이름 · 설명 · 순서 · 공개 여부(관리자가 바꿀 수 있는 것)는 그대로 둔다.
 * - 파일은 site-media 버킷 before-after/kirby/p4d/ 에 둔다. 같은 경로에 다른 내용이 있으면 덮지 않고
 *   이름 끝에 내용 해시를 붙인 새 경로로 올린다(오래 캐시된 예전 사진이 보이지 않게).
 * - 저장한 뒤 다시 읽어, 다른 항목이 한 글자도 바뀌지 않았는지 확인한다.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";

const DRY = process.argv.includes("--dry");
const FILES_ONLY = process.argv.includes("--files-only");
const SRC = "materials/photos/kirby";
const BUCKET = "site-media";
const NS = process.env.SITE_CONTENT_NS?.trim() || "";
const KEY = NS ? `${NS}:before_after` : "before_after";
const ID = "p4d-kirby-filters";
const SIZE = { width: 1950, height: 1560 };

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY 가 필요합니다.");
  process.exit(1);
}
const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const publicUrl = (p) => `${url.replace(/\/$/, "")}/storage/v1/object/public/${BUCKET}/${p.split("/").map(encodeURIComponent).join("/")}`;
const sha = (buf) => createHash("sha256").update(buf).digest("hex");
/** 키 순서와 상관없이 같은 값인지 비교하려고 키를 정렬해 문자열로 */
const stable = (v) => JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));

/** JPG → WebP(형식만). 원본에 메타데이터가 있거나 크기가 README 와 다르면 멈춘다 */
async function webp(file) {
  const buf = readFileSync(`${SRC}/${file}`);
  const m = await sharp(buf).metadata();
  if (m.exif || m.xmp || m.iptc) throw new Error(`메타데이터가 있는 사진: ${file}`);
  if (m.width !== SIZE.width || m.height !== SIZE.height) throw new Error(`크기가 README 와 다릅니다: ${file} ${m.width}×${m.height}`);
  const out = await sharp(buf).webp({ quality: 90 }).toBuffer();
  const o = await sharp(out).metadata();
  if (o.exif || o.xmp || o.iptc || o.icc) throw new Error(`바꾼 사진에 메타데이터가 남았습니다: ${file}`);
  if (o.width !== SIZE.width || o.height !== SIZE.height) throw new Error(`바꾼 사진 크기가 다릅니다: ${file}`);
  return out;
}

async function remoteHash(p) {
  const { data, error } = await sb.storage.from(BUCKET).download(p);
  if (error || !data) return null;
  return sha(Buffer.from(await data.arrayBuffer()));
}

/** 올리고 MediaFile 을 돌려준다. 같은 경로에 같은 내용이 있으면 건너뛰고, 다른 내용이면 해시 붙인 경로로 */
async function ensureFile(buf, path, stats) {
  const h = sha(buf);
  const hashed = path.replace(/\.webp$/, `-${h.slice(0, 8)}.webp`);
  const existing = await remoteHash(path);
  let p = path;
  let again = existing;
  if (existing !== h) {
    const atHashed = await remoteHash(hashed);
    if (existing || atHashed === h) {
      p = hashed;
      again = atHashed;
    }
  }
  if (again === h) stats.skipped++;
  else if (NS) throw new Error(`격리 시험에서는 사진을 올리지 않습니다. 먼저 --files-only 로 올려 두세요: ${path}`);
  else {
    if (!DRY) {
      const { error } = await sb.storage.from(BUCKET).upload(p, buf, { contentType: "image/webp", upsert: false, cacheControl: "31536000" });
      if (error) throw new Error(`올리기 실패 ${p}: ${error.message}`);
    }
    stats.uploaded++;
  }
  return { url: publicUrl(p), path: p, width: SIZE.width, height: SIZE.height };
}

async function readItems() {
  const { data, error } = await sb.from("site_content").select("value").eq("key", KEY).maybeSingle();
  if (error) throw new Error(`site_content 읽기 실패: ${error.message}`);
  return Array.isArray(data?.value) ? data.value : [];
}

function table(items, title) {
  const rows = items
    .filter((b) => b.service === "kirby")
    .map((b) => `| ${b.id} | ${b.label} | ${b.display ?? "slider"} | ${b.kind ?? "real"} | ${b.order} | ${b.published} | ${b.before?.width}×${b.before?.height} · ${b.after?.width}×${b.after?.height} |`);
  console.log(`\n${title} — 컬비 항목 ${rows.length}개 · 전체 ${items.length}개\n| id | 이름 | 보기 | 종류 | 순서 | 공개 | 크기(전 · 후) |\n| --- | --- | --- | --- | --- | --- | --- |\n${rows.join("\n")}`);
}

const stats = { uploaded: 0, skipped: 0 };
const before = await ensureFile(await webp("kirby-filters-before.jpg"), "before-after/kirby/p4d/filters-before.webp", stats);
const after = await ensureFile(await webp("kirby-filters-after.jpg"), "before-after/kirby/p4d/filters-after.webp", stats);

if (NS) console.log(`이름표 '${NS}:' 키에만 씁니다(${KEY})`);
if (FILES_ONLY) {
  console.log(`파일: 올림 ${stats.uploaded} · 이미 있음 ${stats.skipped} (--files-only: 항목은 그대로)\n${JSON.stringify({ before, after })}`);
  process.exit(0);
}

const current = await readItems();
table(current, "바꾸기 전");
const others = current.filter((x) => x.id !== ID);
const owned = { before, after, display: "side", kind: "real" };
const i = current.findIndex((x) => x.id === ID);
let next = current;
let action;
if (i < 0) {
  const order = current.filter((x) => x.service === "kirby").reduce((m, x) => Math.max(m, x.order ?? 0), 0) + 1;
  next = [...current, { id: ID, service: "kirby", label: "먼지 필터", ...owned, order, published: true }];
  action = "더함";
} else {
  const merged = { ...current[i], ...owned };
  if (stable(merged) === stable(current[i])) action = "같음";
  else {
    next = current.map((x, k) => (k === i ? merged : x));
    action = "바꿈(사진 · 보기 · 종류만)";
  }
}

if (action !== "같음" && !DRY) {
  const { error } = await sb.from("site_content").upsert({ key: KEY, value: next }, { onConflict: "key" });
  if (error) throw new Error(`site_content 저장 실패: ${error.message}`);
}

const saved = DRY ? next : await readItems();
table(saved, `바꾼 뒤${DRY ? "(--dry: 저장 안 함)" : ""}`);
const savedOthers = saved.filter((x) => x.id !== ID);
const othersSame = stable(savedOthers) === stable(others);
const mine = saved.find((x) => x.id === ID);
console.log(`\n파일: 올림 ${stats.uploaded} · 이미 있음 ${stats.skipped} | 항목 ${ID}: ${action} | 다른 항목 ${others.length}개: ${othersSame ? "한 글자도 같음" : "달라짐!"}`);
if (!othersSame) process.exit(1);
if (!DRY) {
  const codes = await Promise.all([mine.before.url, mine.after.url].map(async (u) => (await fetch(`${u}?t=${Date.now()}`)).status));
  console.log(`사진 주소 200: ${codes.filter((c) => c === 200).length}/2`);
  if (codes.some((c) => c !== 200)) process.exit(1);
}
