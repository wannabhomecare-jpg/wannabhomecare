/**
 * 인스타그램 구역(Phase 5) — 메인 화면 모바일 성능 점수를 구역이 없을 때 · 9칸일 때 잰다. 격리된 로컬 e2e 서버에서만 돈다.
 * '없을 때'를 재려면 오픈 단계(production)로 만든 빌드가 필요하다(미리보기 단계는 연결 전에도 자리표시가 보인다):
 *   NEXT_PUBLIC_SITE_STAGE=production npx next build
 *   LH_RUNS=5 OUT=<파일.json> node --env-file=.env.local tests/e2e/run-isolated.mjs --only=instagram-perf
 * 구역은 가짜 메타 서버 + 토큰 옮기기 스크립트로 시험 줄(is_test=true) · e2e/instagram/ 사진만 만든다. 끝나면 지운다.
 * 기준: 9칸일 때 점수(중간값)가 없을 때보다 3점 넘게 떨어지지 않는다 · CLS(여러 번 중 가장 큰 값)가 0.02 넘게 늘지 않는다.
 */
import { writeFileSync } from "node:fs";
import { adminClient, assertWriteTarget, dropTestInstagram } from "./lib/isolation.mjs";
import { FAKE_PORT, runSeed, SEED_TOKEN, startFakeMeta } from "./lib/fake-meta.mjs";
import { lighthouseOnce } from "./lighthouse.mjs";

const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
await assertWriteTarget(BASE);
const RUNS = Number(process.env.LH_RUNS || 5);
const sb = adminClient();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)];

/** 메인 HTML 의 인스타그램 구역: hidden · placeholder · grid:<n> */
async function section() {
  const html = await (await fetch(`${BASE}/?t=${Date.now()}`, { cache: "no-store" })).text();
  const grid = html.match(/data-instagram-grid="(\d+)"/);
  if (grid) return `grid:${grid[1]}`;
  return html.includes('id="instagram"') ? "placeholder" : "hidden";
}
async function waitSection(want) {
  let last = "";
  for (let i = 0; i < 80; i++) {
    if ((last = await section()) === want) return;
    await sleep(700);
  }
  throw new Error(`메인의 인스타그램 구역이 '${want}' 가 되지 않음(${last})`);
}
function measure(label) {
  const all = [];
  for (let i = 0; i < RUNS; i++) all.push(lighthouseOnce(`${BASE}/`));
  const m = median(all.map((x) => x.score));
  const at = all.find((x) => x.score === m);
  return { label, scores: all.map((x) => x.score), median: m, clsMax: Math.max(...all.map((x) => x.cls)), at };
}

let failed = false;
const out = { base: BASE, runs: RUNS, at: new Date().toISOString() };
const fake = await startFakeMeta({ port: FAKE_PORT, appId: process.env.META_APP_ID, appSecret: process.env.META_APP_SECRET });
try {
  await dropTestInstagram(sb);
  await fetch(`${BASE}/api/e2e`, { method: "POST" });
  await sleep(1000);
  if ((await section()) === "placeholder") throw new Error("미리보기 단계 빌드입니다. NEXT_PUBLIC_SITE_STAGE=production 으로 빌드한 뒤 재 주세요");
  await waitSection("hidden");
  await fetch(`${BASE}/`).catch(() => null);
  out.without = measure("구역 없음");

  const r = await runSeed({ SITE_CONTENT_NS: "e2e", INSTAGRAM_FAKE_META: fake.base, INSTAGRAM_SEED_TOKEN: SEED_TOKEN.owner, BASE_URL: BASE });
  if (r.status !== 0) throw new Error(`토큰 옮기기 실패 ${r.status}: ${`${r.stdout}${r.stderr}`.slice(0, 200)}`);
  await fetch(`${BASE}/api/e2e`, { method: "POST" });
  await waitSection("grid:9");
  await fetch(`${BASE}/`).catch(() => null);
  out.with = measure("구역 9칸");

  out.drop = out.without.median - out.with.median;
  out.clsIncrease = out.with.clsMax - out.without.clsMax;
  out.pass = out.drop <= 3 && out.clsIncrease <= 0.02;
  if (!out.pass) failed = true;
} catch (e) {
  failed = true;
  out.error = String(e?.message ?? e);
} finally {
  await fake.close();
  const gone = await dropTestInstagram(sb).catch(() => ({ rows: -1, files: -1 }));
  await fetch(`${BASE}/api/e2e`, { method: "POST" }).catch(() => null);
  out.cleanup = gone;
  const s = (ms) => `${(ms / 1000).toFixed(1)}초`;
  const row = (x) =>
    x && `| ${x.label} | ${x.scores.join(" · ")} → **${x.median}** | ${s(x.at.fcp)} · ${s(x.at.lcp)} · ${Math.round(x.at.tbt)}ms | ${x.clsMax.toFixed(3)} |`;
  console.log(
    `\n인스타그램 구역 성능(${BASE} /, Lighthouse 모바일 기본값 · ${RUNS}번)\n| 상태 | 성능(→ 중간값) | 중간값 번의 FCP · LCP · TBT | CLS(가장 큰 값) |\n| --- | --- | --- | --- |\n${[row(out.without), row(out.with)].filter(Boolean).join("\n")}\n` +
      (out.without && out.with ? `떨어진 점수 ${out.drop}점(기준 3 이하) · CLS 늘어난 값 ${out.clsIncrease.toFixed(3)}(기준 0.02 이하) → ${out.pass ? "통과" : "실패"}\n` : "") +
      `정리: ${gone.rows}줄 · 사진 ${gone.files}장${out.error ? `\n오류: ${out.error}` : ""}`,
  );
  if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(out, null, 2));
  process.exit(failed ? 1 : 0);
}
