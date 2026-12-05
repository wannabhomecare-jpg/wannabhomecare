/**
 * 작업 사례(Phase 4c 5단계) — 카테고리 화면 모바일 성능 점수를 사례 0개 · 3개로 잰다. 격리된 로컬 e2e 서버에서만 돈다.
 * 시험 표시 줄(is_test=true) 3개를 넣고(사진은 코드로 만든 그림, 고객 사진 아님) 잰 뒤 줄과 사진을 모두 지운다.
 * 기준: 사례 3개가 있는 상태의 점수가 시작 때(5단계 전)보다 3점 넘게 떨어지지 않는다.
 *
 * 실행(러너로): LH_RUNS=5 OUT=<파일.json> node --env-file=.env.local tests/e2e/run-isolated.mjs --only=cases-perf
 *   CASES_PERF_PATH=/clean(기본) · LH_RUNS=5(기본)
 */
import { randomBytes, randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import sharp from "sharp";
import { adminClient, assertWriteTarget, caseState, dropTestCases } from "./lib/isolation.mjs";
import { formatRow, lighthouseMedian } from "./lighthouse.mjs";

const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
await assertWriteTarget(BASE);
const PATH = process.env.CASES_PERF_PATH || "/clean";
const SERVICE = PATH.replace(/^\//, "");
const RUNS = Number(process.env.LH_RUNS || 5);
const sb = adminClient();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 실제 사진 정도의 크기가 되도록 흐린 잡음 그림(1600×1200 WebP) */
async function testPhoto(seed) {
  const w = 1600;
  const h = 1200;
  const raw = randomBytes(w * h * 3);
  for (let i = 0; i < raw.length; i += 3) raw[i] = (raw[i] + seed * 40) % 256;
  return sharp(raw, { raw: { width: w, height: h, channels: 3 } }).blur(2.5).webp({ quality: 85 }).toBuffer();
}

async function cards() {
  const html = await (await fetch(`${BASE}${PATH}`, { cache: "no-store" })).text();
  return (html.match(/data-case-card="/g) ?? []).length;
}
async function waitCards(n) {
  for (let i = 0; i < 60; i++) {
    if ((await cards()) === n) return;
    await sleep(700);
  }
  throw new Error(`${PATH} 의 사례 카드가 ${n}개가 되지 않음`);
}

let failed = false;
const out = { base: BASE, path: PATH, runs: RUNS, at: new Date().toISOString() };
try {
  const st = await caseState(sb);
  if (st.testRows) throw new Error("시작 전 시험 사례가 남아 있음");
  await waitCards(0);
  out.zero = lighthouseMedian(`${BASE}${PATH}`, RUNS);

  const bytes = [];
  for (let k = 0; k < 3; k++) {
    const id = randomUUID();
    const photos = [];
    for (let j = 0; j < 2; j++) {
      const path = `cases/${id}/${randomUUID()}.webp`;
      const buf = await testPhoto(k * 2 + j);
      bytes.push(buf.length);
      const up = await sb.storage.from("site-media").upload(path, buf, { contentType: "image/webp" });
      if (up.error) throw new Error(up.error.message);
      photos.push({ path, width: 1600, height: 1200, alt: `시험 사례 ${k + 1} 작업 사진 ${j + 1}`, kind: j === 0 ? "before" : "after" });
    }
    const ins = await sb.from("cases").insert({
      id,
      is_test: true,
      published: true,
      published_at: new Date(Date.now() - k * 60e3).toISOString(),
      service: SERVICE,
      sido: "서울",
      sigungu: "중구",
      title: `중구 시험 사례 ${k + 1}`,
      photos,
    });
    if (ins.error) throw new Error(ins.error.message);
  }
  out.photoBytes = bytes;
  // 관리자 저장을 거치지 않았으니 격리 서버의 화면 캐시를 비운다
  await fetch(`${BASE}/api/e2e`, { method: "POST" });
  await waitCards(3);
  out.three = lighthouseMedian(`${BASE}${PATH}`, RUNS);
} catch (e) {
  failed = true;
  out.error = String(e?.message ?? e);
} finally {
  const gone = await dropTestCases(sb).catch(() => ({ rows: -1, files: -1 }));
  await fetch(`${BASE}/api/e2e`, { method: "POST" }).catch(() => null);
  const st = await caseState(sb);
  const clean = st.testRows === 0 && st.testFiles === 0 && st.strayFiles === 0;
  await waitCards(0).catch(() => {
    failed = true;
  });
  out.cleanup = { rows: gone.rows, files: gone.files, left: st };
  if (!clean) failed = true;
  const lines = [out.zero && formatRow(out.zero).replace(/^\| `[^`]+`/, `| \`${PATH}\` 사례 0개`), out.three && formatRow(out.three).replace(/^\| `[^`]+`/, `| \`${PATH}\` 사례 3개`)].filter(Boolean);
  console.log(
    `\n작업 사례 성능(${BASE}, Lighthouse 모바일 기본값 · ${RUNS}번 중간값)\n| 화면 | 성능(→ 중간값) | 중간값 FCP · LCP · TBT · CLS |\n| --- | --- | --- |\n${lines.join("\n")}\n` +
      `${out.photoBytes ? `시험 사진 6장 ${out.photoBytes.map((b) => `${Math.round(b / 1024)}KB`).join(" · ")}\n` : ""}` +
      `정리: ${gone.rows}줄 · 사진 ${gone.files}장 → 시험 줄 ${st.testRows} · 시험 사진 ${st.testFiles} · 주인 없는 사진 ${st.strayFiles}${out.error ? `\n오류: ${out.error}` : ""}`,
  );
  if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(out, null, 2));
  process.exit(failed ? 1 : 0);
}
