/**
 * Phase 2g 전·후 사진 넣기·바꾸기 — 두 번 실행해도 결과가 같다.
 *
 * 실행:
 *   node --env-file=.env.local scripts/phase2g-media.mjs             새 짝 넣기(2-5) + 준비된 연출 짝 반영(5단계)
 *   node --env-file=.env.local scripts/phase2g-media.mjs --cleanup   예전 짝 정리(2-6). 새 9쌍이 들어가 있어야 한다
 *   --dry 를 붙이면 바꾸지 않고 표만 보여 준다.
 *   --only=clean,aircon 처럼 서비스를 고르면 그 서비스의 짝만 다룬다(효과 코드가 배포되기 전에 새집증후군 짝이 먼저 보이지 않게).
 *
 * - 이 스크립트가 넣고 바꾸는 항목은 id 가 p2f-clean-* 와 p2g-* 인 것뿐이다.
 *   이미 있는 항목은 사진 · 보기 방식 · 종류 · 효과만 맞추고, 이름 · 설명 · 순서 · 공개 여부(관리자가 바꿀 수 있는 것)는 그대로 둔다.
 * - --cleanup 은 정해진 예전 항목만 지우거나 숨긴다(목록은 아래 OLD). 그 밖의 항목은 건드리지 않는다.
 * - 파일은 site-media 버킷 before-after/<서비스>/p2f/ · p2g/ 에 둔다. 같은 경로에 내용이 다른 파일이 있으면 덮지 않고
 *   이름 끝에 내용 해시를 붙인 새 경로로 올린다(오래 캐시된 예전 사진이 보이지 않게).
 * - 자료: materials/raw/phase2f/(zip 을 푼 곳), materials/raw/phase2g/(돌린 사진 · 사이트용으로 만든 연출 이미지). 둘 다 커밋하지 않는다.
 *
 * 실제 사진은 돌리기와 크기 맞춤만 한다. 예외 하나: 새집증후군 효과의 '전' 사진(연출 효과로 어둡게, 2026-12-04 대표님 요청).
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";

const ARGS = new Set(process.argv.slice(2));
const DRY = ARGS.has("--dry");
const DO_CLEANUP = ARGS.has("--cleanup");
const ONLY = (process.argv.find((a) => a.startsWith("--only=")) || "").slice(7).split(",").filter(Boolean);
const RAW = "materials/raw/phase2f";
const WORK = "materials/raw/phase2g";
const READY = `${WORK}/ready`; // 4-3 에서 기준을 통과해 사이트용으로 만든 연출 이미지만 둔다
const BUCKET = "site-media";
const KEY = "before_after";
const LIVE = (process.env.LIVE_URL || "https://wannabhomecare.com").replace(/\/$/, "");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY 가 필요합니다.");
  process.exit(1);
}
const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const publicUrl = (p) => `${url.replace(/\/$/, "")}/storage/v1/object/public/${BUCKET}/${p.split("/").map(encodeURIComponent).join("/")}`;
const sha = (buf) => createHash("sha256").update(buf).digest("hex");
const OWNED = (id) => /^p2f-clean-/.test(id) || /^p2g-/.test(id);

// ============================================================
// 원하는 상태
// ============================================================

/** 청소 4쌍: zip 의 seed.json 그대로(실제 사진, 겹쳐 보기) */
function cleanPairs() {
  const seed = JSON.parse(readFileSync(path.join(RAW, "seed", "seed.json"), "utf8"));
  return seed.before_after
    .filter((b) => b.service === "clean")
    .map((b) => ({
      id: b.id,
      service: "clean",
      label: b.label,
      caption: "입주청소",
      display: "slider",
      kind: "real",
      order: b.order,
      published: true,
      files: {
        before: { local: path.join(RAW, b.before.file), path: b.before.storagePath },
        after: { local: path.join(RAW, b.after.file), path: b.after.storagePath },
      },
    }));
}

const AIRCON = [
  { key: "fan", label: "송풍팬", order: 1 },
  { key: "drain", label: "드레인판", order: 2 },
  { key: "vane", label: "토출구 날개", order: 3 },
  { key: "filter", label: "필터", order: 4 },
  { key: "coil", label: "냉각핀", order: 5 },
];

/**
 * 에어컨 짝 순서(보완 2 · 2026-12-05): 처음 넣은 순서(송풍팬 1 · 드레인판 2 · 냉각핀 3 · 토출구 날개 4 · 필터 5)
 * 그대로일 때만 위 AIRCON 순서(송풍팬 · 드레인판 · 토출구 날개 · 필터 · 냉각핀)로 바꾼다.
 * 관리자가 순서를 바꿨으면 그대로 둔다. 이름 · 설명 · 공개 여부는 건드리지 않는다.
 * 한 번 바꾸면 처음 순서가 아니므로 다시 돌려도 바뀌지 않는다
 */
const AIRCON_FIRST_ORDER = { fan: 1, drain: 2, coil: 3, vane: 4, filter: 5 };
function airconReorder(items) {
  const want = Object.fromEntries(AIRCON.map((a) => [`p2g-aircon-${a.key}`, a.order]));
  const mine = items.filter((x) => x.id in want);
  const first = mine.length === AIRCON.length && mine.every((x) => x.order === AIRCON_FIRST_ORDER[x.id.slice("p2g-aircon-".length)]);
  if (!first) {
    const done = mine.length === AIRCON.length && mine.every((x) => x.order === want[x.id]);
    return { items, changed: 0, note: done ? "이미 새 순서 — 그대로" : "처음 순서가 아님(관리자가 바꿈) — 그대로" };
  }
  return {
    items: items.map((x) => (x.id in want ? { ...x, order: want[x.id] } : x)),
    changed: mine.filter((x) => x.order !== want[x.id]).length,
    note: "처음 순서 → 송풍팬 · 드레인판 · 토출구 날개 · 필터 · 냉각핀",
  };
}

/** zip 의 세로 사진(1200×1600)을 시계 방향으로 90° 돌려 가로(1600×1200)로. 내용은 손대지 않는다 */
async function rotated(name) {
  mkdirSync(`${WORK}/rotated`, { recursive: true });
  const out = `${WORK}/rotated/${name}.webp`;
  if (!existsSync(out)) {
    const src = path.join(RAW, "seed", "before-after", `${name.replace(/-real$/, "")}.webp`);
    await sharp(src).rotate(90).webp({ quality: 90 }).toFile(out);
  }
  return out;
}

/**
 * 냉각핀: 연출 후 사진이 전 사진과 겹치는 범위로 잘려 왔다(materials/photos/ai/README.md '냉각핀').
 * 겹쳐 보기의 전 사진도 같은 범위로 자르고(기하 변환만) 후 사진과 같은 크기로. 가로로 돌린 전 사진(1600×1200) 기준.
 * 실제 후 사진(proof)과 '실제 … 사진 보기'의 실제 전 사진(proofBefore)은 자르지 않은 원래 것.
 */
const CROP = { coil: { left: 64, top: 47, width: 1532, height: 1149 } };

async function cropped(local, key) {
  const out = `${WORK}/rotated/aircon-${key}-before-crop.webp`;
  if (!existsSync(out)) {
    const m = await sharp(local).metadata();
    if (m.width !== 1600 || m.height !== 1200) throw new Error(`자를 전 사진이 1600×1200 이 아닙니다: ${local}`);
    await sharp(local).extract(CROP[key]).resize(1600, 1200).webp({ quality: 90 }).toFile(out);
  }
  return out;
}

/**
 * 에어컨 5쌍: 우선 실제 사진끼리 나란히 보기.
 * 사이트용 연출 후 사진(READY/aircon-<key>-after-staged.webp)이 있는 짝만 겹쳐 보기 + staged(실제 후 사진은 proof).
 * 전 사진을 잘라 쓴 짝(냉각핀)은 자르지 않은 실제 전 사진을 proofBefore 로.
 */
async function airconPairs() {
  const out = [];
  for (const a of AIRCON) {
    const before = { local: await rotated(`aircon-${a.key}-before`), path: `before-after/aircon/p2g/${a.key}-before.webp` };
    const real = { local: await rotated(`aircon-${a.key}-after-real`), path: `before-after/aircon/p2g/${a.key}-after-real.webp` };
    const stagedLocal = `${READY}/aircon-${a.key}-after-staged.webp`;
    const staged = existsSync(stagedLocal);
    const crop = staged && CROP[a.key] ? { local: await cropped(before.local, a.key), path: `before-after/aircon/p2g/${a.key}-before-crop.webp` } : null;
    out.push({
      id: `p2g-aircon-${a.key}`,
      service: "aircon",
      label: a.label,
      caption: "천장형(시스템) 에어컨",
      display: staged ? "slider" : "side",
      kind: staged ? "staged" : "real",
      order: a.order,
      published: true,
      files: staged
        ? {
            before: crop ?? before,
            after: { local: stagedLocal, path: `before-after/aircon/p2g/${a.key}-after-staged.webp` },
            proof: real,
            ...(crop ? { proofBefore: before } : {}),
          }
        : { before, after: real },
    });
  }
  return out;
}

/** 줄눈 · 탄성코트: 사이트용 AI 전·후가 둘 다 있을 때만(AI 연출, 겹쳐 보기) */
function aiPairs() {
  const defs = [
    // 욕실 바닥만 '시공 후' 펄 반짝임(보완 2 · 2026-12-05): 바닥 줄눈 선 14개는 scripts/data/grout-bath-lines.json(후 사진의 밝은 골로 잰 자리)
    { id: "p2g-grout-bath", service: "grout", name: "grout-bath", file: "bath", label: "욕실 바닥", order: 1, sparkle: "grout-bath-lines.json" },
    { id: "p2g-grout-entry", service: "grout", name: "grout-entry", file: "entry", label: "현관 바닥", order: 2 },
    { id: "p2g-coating-veranda", service: "coating", name: "coating-veranda", file: "veranda", label: "베란다 벽", order: 1 },
    { id: "p2g-coating-laundry", service: "coating", name: "coating-laundry", file: "laundry", label: "세탁실 벽", order: 2 },
  ];
  const out = [];
  for (const d of defs) {
    const b = `${READY}/${d.name}-before.webp`;
    const a = `${READY}/${d.name}-after.webp`;
    if (!existsSync(b) || !existsSync(a)) continue;
    const sparkle = d.sparkle ? readLines(d.sparkle) : null;
    out.push({
      id: d.id,
      service: d.service,
      label: d.label,
      display: "slider",
      kind: "ai",
      order: d.order,
      published: true,
      ...(sparkle?.length ? { effect: "sparkle", points: sparkle } : {}),
      files: {
        before: { local: b, path: `before-after/${d.service}/p2g/${d.file}-before.webp` },
        after: { local: a, path: `before-after/${d.service}/p2g/${d.file}-after.webp` },
      },
    });
  }
  return out;
}

/** scripts/data/ 의 효과 선(where 는 어디인지 적은 설명이라 저장하지 않는다) */
function readLines(file) {
  return JSON.parse(readFileSync(new URL(`./data/${file}`, import.meta.url), "utf8")).map((entry) => {
    const { where, ...p } = entry;
    void where;
    return p;
  });
}

/** 새집증후군 AI 침실의 연기 선 */
const NEWHOME_ROOM_POINTS = readLines("newhome-room-points.json");

/**
 * 새집증후군 연무 효과의 바탕 사진. newhome-room(AI)이 준비됐으면 그것, 없으면 밝은 빈 거실 실제 사진.
 * 연무가 나오는 곳(points)은 사진을 보고 실제 틈 위에 정했다.
 */
const NEWHOME_BASES = [
  {
    local: `${READY}/newhome-room.webp`,
    kind: "ai",
    // 1600×1200 침실(AI 연출) — 선 15개와 선마다 세기(gain)는 scripts/data/newhome-room-points.json(사진의 밝기 골로 잰 자리).
    // 보완 2(2026-12-05): 손잡이가 50% 에 멈춘 화면에서도 연기가 보이게 왼쪽 절반에 5개를 더하고 협탁 서랍 틈을 실제 틈에 맞췄다.
    // 왼쪽 절반(x < 0.5)에서 나오는 몫 45 – 55% 는 tests/fumes.test.ts 가 같은 파일로 확인한다
    points: NEWHOME_ROOM_POINTS,
  },
  {
    local: "public/real/clean/hero.webp",
    kind: "staged",
    // 1920×1440 빈 거실(사진의 밝기 경계로 잰 자리, 보완 1 · 2026-12-05):
    // 앞 벽 걸레받이 2 · 오른쪽 벽 걸레받이 2 · 왼쪽 벽 걸레받이, 앞 창틀 · 오른쪽 창틀,
    // 스탠드 에어컨 바람 구멍 2(세로), 마루 틈 2(바닥 가운데는 비운다 — 방이 보이게)
    points: [
      { x: 0.135, y: 0.519, x2: 0.37, y2: 0.507 },
      { x: 0.37, y: 0.507, x2: 0.605, y2: 0.492 },
      { x: 0.612, y: 0.497, x2: 0.8, y2: 0.615 },
      { x: 0.8, y: 0.615, x2: 0.995, y2: 0.744 },
      { x: 0.0, y: 0.621, x2: 0.062, y2: 0.54 },
      { x: 0.172, y: 0.438, x2: 0.555, y2: 0.432 },
      { x: 0.69, y: 0.472, x2: 0.848, y2: 0.534 },
      { x: 0.077, y: 0.28, x2: 0.083, y2: 0.405 },
      { x: 0.112, y: 0.28, x2: 0.118, y2: 0.405 },
      { x: 0.1, y: 0.66, x2: 0.19, y2: 0.655 },
      { x: 0.8, y: 0.84, x2: 0.9, y2: 0.835 },
    ],
  },
];

async function newhomePair() {
  const base = NEWHOME_BASES.find((b) => existsSync(b.local));
  const points = base.points;
  mkdirSync(`${WORK}/newhome`, { recursive: true });
  const tag = base.kind === "ai" ? "ai" : "real";
  const after = `${WORK}/newhome/room-after-${tag}.webp`;
  const before = `${WORK}/newhome/room-before-${tag}.webp`;
  // 후: 바탕 사진 그대로(크기만 1600×1200) / 전: 같은 사진을 어둡고 탁하게(밝기 0.66 · 채도 0.7) — 연출 효과
  await sharp(base.local).resize(1600, 1200, { fit: "cover" }).webp({ quality: 88 }).toFile(after);
  await sharp(base.local).resize(1600, 1200, { fit: "cover" }).modulate({ brightness: 0.66, saturation: 0.7 }).webp({ quality: 88 }).toFile(before);
  return {
    id: "p2g-newhome-room",
    service: "newhome",
    label: "새 아파트 방",
    display: "slider",
    kind: base.kind,
    effect: "fumes",
    points,
    order: 1,
    published: true,
    files: {
      before: { local: before, path: `before-after/newhome/p2g/room-before.webp` },
      after: { local: after, path: `before-after/newhome/p2g/room-after.webp` },
    },
  };
}

// ============================================================
// 저장소
// ============================================================

async function remoteHash(p) {
  const { data, error } = await sb.storage.from(BUCKET).download(p);
  if (error || !data) return null;
  return sha(Buffer.from(await data.arrayBuffer()));
}

/** 파일을 올리고 MediaFile 을 돌려준다. 같은 경로에 같은 내용이 있으면 건너뛰고, 다른 내용이면 해시 붙인 경로로 */
async function ensureFile(f, stats) {
  const buf = readFileSync(f.local);
  const meta = await sharp(buf).metadata();
  if (meta.exif || meta.xmp || meta.iptc) throw new Error(`메타데이터가 있는 사진: ${f.local}`);
  const h = sha(buf);
  const hashed = f.path.replace(/\.webp$/, `-${h.slice(0, 8)}.webp`);
  const existing = await remoteHash(f.path);
  let p = f.path;
  let again = existing;
  if (existing !== h) {
    // 예전에 해시 붙인 경로로 올린 같은 내용이 있으면 그 경로를 쓴다(원래 경로가 나중에 비어도 다시 실행하면 같게)
    const atHashed = await remoteHash(hashed);
    if (existing || atHashed === h) {
      p = hashed;
      again = atHashed;
    }
  }
  if (again === h) stats.skipped++;
  else if (!DRY) {
    const { error } = await sb.storage.from(BUCKET).upload(p, buf, { contentType: "image/webp", upsert: false, cacheControl: "31536000" });
    if (error) throw new Error(`올리기 실패 ${p}: ${error.message}`);
    stats.uploaded++;
  } else stats.uploaded++;
  return { url: publicUrl(p), path: p, width: meta.width, height: meta.height };
}

async function readItems() {
  const { data, error } = await sb.from("site_content").select("value").eq("key", KEY).maybeSingle();
  if (error) throw new Error(`site_content 읽기 실패: ${error.message}`);
  return Array.isArray(data?.value) ? data.value : [];
}

async function writeItems(items) {
  if (DRY) return;
  const { error } = await sb.from("site_content").upsert({ key: KEY, value: items }, { onConflict: "key" });
  if (error) throw new Error(`site_content 저장 실패: ${error.message}`);
}

/** 키 순서와 상관없이 같은 값인지 비교하려고 키를 정렬해 문자열로 */
const stable = (v) => JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));
const pathsOf = (it) => [it.before?.path, it.after?.path, it.proof?.path, it.proofBefore?.path].filter(Boolean);
/** 이 스크립트가 지워도 되는 파일: before-after/<서비스>/p2f|p2g/ 아래 */
const scriptFolder = (p) => /^before-after\/[a-z]+\/(p2f|p2g)\/[\w.-]+$/.test(p);

async function removeFiles(paths) {
  const safe = [...new Set(paths)].filter((p) => /^before-after\/[\w./-]+$/.test(p) && !p.includes(".."));
  if (!safe.length || DRY) return safe;
  const { error } = await sb.storage.from(BUCKET).remove(safe);
  if (error) throw new Error(`파일 지우기 실패: ${error.message}`);
  return safe;
}

function table(items, title) {
  const rows = [...items]
    .sort((a, b) => a.service.localeCompare(b.service) || a.order - b.order)
    .map((b) => `| ${b.id} | ${b.service} | ${b.label} | ${b.display ?? "slider"} | ${b.kind ?? "real"} | ${b.order} | ${b.published} | ${b.effect ?? ""} | ${b.after?.width}×${b.after?.height} |`);
  console.log(`\n${title}\n| id | service | label | display | kind | order | published | effect | 크기 |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n${rows.join("\n")}`);
}

async function head(u) {
  const r = await fetch(`${u}${u.includes("?") ? "&" : "?"}t=${Date.now()}`, { method: "GET" });
  await r.arrayBuffer();
  return r.status;
}

// ============================================================
// 2-5 · 5단계: 넣기·바꾸기
// ============================================================

async function upsert() {
  const want = (svc) => !ONLY.length || ONLY.includes(svc);
  const desired = [
    ...(want("clean") ? cleanPairs() : []),
    ...(want("aircon") ? await airconPairs() : []),
    ...aiPairs().filter((d) => want(d.service)),
    ...(want("newhome") ? [await newhomePair()] : []),
  ];
  const current = await readItems();
  table(current, "바꾸기 전");
  const stats = { uploaded: 0, skipped: 0, added: 0, updated: 0, same: 0 };
  const next = [...current];
  const orphan = [];
  for (const d of desired) {
    const media = {};
    for (const [k, f] of Object.entries(d.files)) media[k] = await ensureFile(f, stats);
    const owned = {
      before: media.before,
      after: media.after,
      display: d.display,
      kind: d.kind,
      ...(media.proof ? { proof: media.proof } : {}),
      ...(media.proofBefore ? { proofBefore: media.proofBefore } : {}),
      ...(d.effect ? { effect: d.effect, points: d.points } : {}),
    };
    const i = next.findIndex((x) => x.id === d.id);
    if (i < 0) {
      next.push({ id: d.id, service: d.service, label: d.label, ...(d.caption ? { caption: d.caption } : {}), ...owned, order: d.order, published: d.published });
      stats.added++;
      continue;
    }
    const old = next[i];
    // 관리자가 바꿀 수 있는 이름 · 설명 · 순서 · 공개 여부는 그대로
    const rest = Object.fromEntries(Object.entries(old).filter(([k]) => !["proof", "proofBefore", "effect", "points"].includes(k)));
    const merged = { ...rest, ...owned };
    if (stable(merged) === stable(old)) {
      stats.same++;
      continue;
    }
    const keep = new Set(pathsOf(merged));
    orphan.push(...pathsOf(old).filter((p) => !keep.has(p) && scriptFolder(p)));
    next[i] = merged;
    stats.updated++;
  }
  if (want("aircon")) {
    const r = airconReorder(next);
    next.splice(0, next.length, ...r.items);
    stats.reordered = r.changed;
    console.log(`\n에어컨 순서: ${r.note}`);
  }
  if (stats.added || stats.updated || stats.reordered) await writeItems(next);
  // 다른 항목이 쓰지 않는 예전 파일만 지운다(이 스크립트 폴더 안)
  const used = new Set(next.flatMap(pathsOf));
  const removed = await removeFiles(orphan.filter((p) => !used.has(p)));
  table(DRY ? next : await readItems(), `바꾼 뒤${DRY ? "(--dry: 저장 안 함)" : ""}`);
  console.log(
    `\n파일: 올림 ${stats.uploaded} · 이미 있음 ${stats.skipped} · 지움 ${removed.length} | 항목: 더함 ${stats.added} · 바꿈 ${stats.updated} · 같음 ${stats.same} · 순서만 바꿈 ${stats.reordered ?? 0}`,
  );
  // 사진 주소 확인
  const mine = (DRY ? next : await readItems()).filter((x) => OWNED(x.id));
  const urls = mine.flatMap((x) => [x.before.url, x.after.url, x.proof?.url, x.proofBefore?.url].filter(Boolean));
  if (!DRY) {
    const codes = await Promise.all(urls.map(head));
    const bad = urls.filter((_, i) => codes[i] !== 200);
    console.log(`사진 주소 ${urls.length}개 중 200: ${urls.length - bad.length}${bad.length ? ` · 실패 ${bad.join(" ")}` : ""}`);
    if (bad.length) process.exit(1);
  }
}

// ============================================================
// 2-6: 예전 짝 정리
// ============================================================

const OLD = {
  remove: ["seed-clean-window", "seed-clean-bath", "seed-clean-veranda", "seed-aircon-fan", "seed-aircon-vane", "seed-aircon-filter"],
  hide: ["seed-clean-kitchen", "seed-aircon-fan-fin"],
  hideOrder: { "seed-clean-kitchen": 5, "seed-aircon-fan-fin": 6 },
  // 이전 실행(phase-2e · 2f 프롬프트)의 흔적
  trace: (id) => /^p2e-/.test(id) || /^p2f-aircon-/.test(id),
};
const NEW9 = ["p2f-clean-window", "p2f-clean-veranda", "p2f-clean-bath", "p2f-clean-bath-floor", ...AIRCON.map((a) => `p2g-aircon-${a.key}`)];

async function listFolder(prefix) {
  const out = [];
  const { data, error } = await sb.storage.from(BUCKET).list(prefix, { limit: 1000 });
  if (error) return out;
  for (const f of data) {
    if (f.id === null) out.push(...(await listFolder(`${prefix}/${f.name}`)));
    else out.push(`${prefix}/${f.name}`);
  }
  return out;
}

async function cleanup() {
  const current = await readItems();
  table(current, "바꾸기 전");
  // 새 9쌍이 공개돼 있고 사진이 열려야 지운다
  const missing = NEW9.filter((id) => !current.some((x) => x.id === id && x.published));
  if (missing.length) {
    console.error(`새 짝이 아직 없습니다: ${missing.join(", ")} — 먼저 넣기를 실행하세요.`);
    process.exit(1);
  }
  const newUrls = current.filter((x) => NEW9.includes(x.id)).flatMap((x) => [x.before.url, x.after.url]);
  const codes = await Promise.all(newUrls.map(head));
  if (codes.some((c) => c !== 200)) {
    console.error("새 짝 사진 중 열리지 않는 것이 있습니다. 정리를 멈춥니다.");
    process.exit(1);
  }
  const removeItems = current.filter((x) => OLD.remove.includes(x.id) || OLD.trace(x.id));
  const filePaths = removeItems.flatMap(pathsOf).filter((p) => p.startsWith("before-after/"));
  // v2/ 폴더(이전 실행 흔적)의 파일
  const v2 = [];
  for (const s of ["clean", "aircon"]) v2.push(...(await listFolder(`before-after/${s}/v2`)));
  const next = current
    .filter((x) => !removeItems.includes(x))
    // 숨긴 짝은 새 짝 뒤로(관리자 목록에서 순서가 겹치지 않게): 주방 5, 송풍팬·냉각핀 6
    .map((x) => (OLD.hide.includes(x.id) ? { ...x, published: false, display: "side", order: OLD.hideOrder[x.id] } : x));
  const untouched = next.filter((x) => !OWNED(x.id) && !OLD.hide.includes(x.id));
  await writeItems(next);
  // 다른 항목이 같은 파일을 쓰면 남긴다
  const used = new Set(next.flatMap(pathsOf));
  const toDelete = [...filePaths, ...v2].filter((p) => !used.has(p));
  // 실제 주소가 지울 사진을 더 이상 쓰지 않을 때까지 기다린 뒤 지운다(화면 캐시 60초 — 깨진 사진이 보이지 않게)
  if (!DRY && toDelete.length) {
    const enc = toDelete.map((p) => encodeURIComponent(p));
    for (let i = 0; i < 30; i++) {
      const html = (await Promise.all(["/clean", "/aircon"].map(async (p) => (await fetch(`${LIVE}${p}?t=${Date.now()}`)).text()))).join("");
      const still = enc.filter((e) => html.includes(e));
      if (!still.length) break;
      if (i === 0) console.log(`실제 주소가 아직 예전 사진 ${still.length}개를 씁니다. 화면이 바뀔 때까지 기다립니다…`);
      await new Promise((r) => setTimeout(r, 15000));
    }
  }
  const removed = await removeFiles(toDelete);
  table(DRY ? next : await readItems(), `바꾼 뒤${DRY ? "(--dry: 저장 안 함)" : ""}`);
  console.log(`\n지운 항목(${removeItems.length}): ${removeItems.map((x) => x.id).join(", ") || "없음"}`);
  console.log(`지운 파일(${removed.length}):\n${removed.map((p) => `  ${p}`).join("\n") || "  없음"}`);
  console.log(`숨긴 항목: ${OLD.hide.filter((id) => next.some((x) => x.id === id)).join(", ")}`);
  console.log(`목록에 없어 건드리지 않은 항목: ${untouched.map((x) => x.id).join(", ") || "없음"}`);
}

if (DO_CLEANUP) await cleanup();
else await upsert();
