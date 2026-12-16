/**
 * 값을 쓰는 시험을 격리된 로컬 e2e 서버에서 돌린다(Phase 2g 보완 1, 2026-12-05).
 *
 * 순서
 *  1. 실제 키(site_content 의 이름표 없는 키)를 글자 그대로 적어 둔다
 *  2. 실제 키를 모두 'e2e:' 키로 복사한다
 *  3. 격리 서버를 띄운다: next start + SITE_CONTENT_NS=e2e · SYNC_DISABLED=1 (먼저 next build)
 *     서버가 이번 빌드(.next/BUILD_ID)를 내보내는지 확인하고(포트에 예전 서버가 떠 있으면 멈춤),
 *     공개 화면 캐시를 비운 뒤 화면마다 열어 'e2e:' 값으로 새로 그리게 한다(빌드 때 그린 화면이 첫 요청에 나가지 않게)
 *  4. 값을 쓰는 시험을 차례로 돌린다(각 시험도 시작할 때 격리 서버인지 다시 확인한다)
 *  5. 실패해도: 'e2e:' 키를 지우고 서버를 끈다
 *  6. 실제 키가 시험 전과 한 글자도 다르지 않은지, 시험 접수가 공개 목록에 0건인지 확인한다
 *  7. (Phase 4c) 격리 서버가 올린 방문 · 들어온 곳 숫자는 시험 날짜(2000-01-01)에만 있다. 시작 전과 끝난 뒤 그 날짜 줄을 지우고 0줄인지 본다
 *  8. (Phase 4c 5단계) 작업 사례: 격리 서버는 시험 표시 줄(is_test=true)만 만든다. 시작 전과 끝난 뒤 시험 줄과 그 사진을 지우고,
 *     시험 줄 0 · 시험 사진 0 · 어느 줄에도 없는 사진 0 인지 본다. 실제 줄 수와 실제 사진 수는 시험 전과 같아야 한다
 *  9. (Phase 4c 보완 1) 전·후 · 후기 · 카테고리 사진: 'e2e:' 키를 지운 뒤 어느 키도 가리키지 않는 파일(시험이 남긴 사진)이
 *     시작 전보다 늘지 않았는지 본다(세기만 한다. 지우지 않는다)
 * 10. (Phase 5) 인스타그램: 격리 서버는 가짜 메타 서버(INSTAGRAM_FAKE_META)를 부르고 시험 줄(is_test=true) · e2e/instagram/ 사진만 쓴다.
 *     시작 전과 끝난 뒤 시험 줄 · 시험 사진을 지우고 0 인지, 실제 연결 줄 · 게시물 줄 · instagram/ 사진이 시험 전과 같은지 본다
 *
 * 실행: npm run test:e2e
 *       node --env-file=.env.local tests/e2e/run-isolated.mjs [--only=quote-flow,admin-media] [--port=3200]
 *       '연달아 저장' 시험(admin-repeat-*)만 3번: npm run test:e2e:repeat
 * 실제 주소 · 프리뷰 주소에서는 읽기만 하는 확인만 한다: npm run test:e2e:live
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { adminClient, caseState, copyRealToNs, diffReal, dropNsKeys, dropTestCases, dropTestDayStats, dropTestInstagram, freshPages, instagramState, isIsolatedServer, isRealKey, mediaOrphans, NS, REAL_EXACT, servedBuildId, snapshotReal, TEST_STATS_DAY, testDayStatCount, testQuoteIds, testQuotes, manualState, dropTestManual } from "./lib/isolation.mjs";
import { FAKE_PORT } from "./lib/fake-meta.mjs";

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const PORT = Number(arg("port") || 3200);
const BASE = `http://localhost:${PORT}`;
const REPEAT = ["admin-repeat-content", "admin-repeat-requests", "admin-repeat-category-media", "admin-repeat-before-after", "admin-repeat-reviews", "admin-repeat-cases"];
const ALL = ["quote-flow", "quote-area", "quote-4i", "admin-content", "admin-media", "kirby-ba", "admin-category-media", "admin-alerts", "admin-leads", "source-stats", "admin-notice", "admin-cases", "admin-instagram", "admin-instagram-cron", "admin-instagram-link", "admin-instagram-manual", "admin-pixel", "pixel-late", "test-number", "board-manual", "admin-mobile-check", ...REPEAT];
const ONLY = (arg("only") || "").split(",").filter(Boolean);
const TESTS = ONLY.length ? ONLY : ALL;
for (const t of TESTS) if (!existsSync(`tests/e2e/${t}.mjs`)) throw new Error(`시험 파일 없음: ${t}`);
if (!existsSync(".next/BUILD_ID")) {
  console.error("빌드가 없습니다. 먼저 npx next build (npm run test:e2e 는 빌드부터 합니다)");
  process.exit(2);
}

const rows = [];
const add = (what, ok, value = "") => rows.push(`| ${what} | ${ok ? "통과" : "실패"} | ${value} |`);
const sb = adminClient();
let server = null;
let failed = false;
/** 시험 전 작업 사례 상태(실제 줄 · 실제 사진 수가 끝난 뒤에도 같아야 한다) */
let casesBefore = null;
/** 시험 전 전·후 · 후기 · 카테고리 폴더의 주인 없는 사진(끝난 뒤 늘면 안 된다) */
let mediaBefore = null;
/** 시험 전 인스타그램 실제 줄 · 사진(끝난 뒤 같아야 한다) */
let igBefore = null;
/** 시험 전부터 있던 시험 번호 줄(실제 주소에서 사람이 넣은 시험 접수) — 세지도 지우지도 않는다(Phase 4h) */
let keepQuotes = new Set();
/** 시험 전 직접 넣기 실제 줄 수(끝난 뒤 같아야 한다, Phase 4h) */
let manualBefore = null;

async function stopServer() {
  if (!server || server.exitCode !== null) return;
  server.kill("SIGTERM");
  await new Promise((r) => {
    const t = setTimeout(() => {
      server.kill("SIGKILL");
      r();
    }, 5000);
    server.once("exit", () => {
      clearTimeout(t);
      r();
    });
  });
}

let cleaned = false;
async function cleanup() {
  if (cleaned) return;
  cleaned = true;
  await stopServer();
  const n = await dropNsKeys(sb);
  const left = (await sb.from("site_content").select("key").like("key", `${NS}:%`)).data?.length ?? -1;
  add(`'${NS}:' 키 지우기(실패해도 늘)`, left === 0, `지움 ${n}개 · 남음 ${left}개`);
  if (left !== 0) failed = true;
  // 시험 날짜의 방문 · 들어온 곳 숫자(격리 서버만 그 날짜에 올린다)
  const dropped = await dropTestDayStats(sb);
  const statLeft = await testDayStatCount(sb);
  const statOk = Object.values(statLeft).every((v) => v === 0);
  add(`시험 날짜(${TEST_STATS_DAY}) 숫자 지우기(실패해도 늘)`, statOk, `지움 ${dropped}줄 · 남음 ${Object.entries(statLeft).map(([t, v]) => `${t} ${v}`).join(" · ")}`);
  if (!statOk) failed = true;
  // 작업 사례의 시험 줄과 그 사진(격리 서버만 만든다)
  const gone = await dropTestCases(sb);
  const cs = await caseState(sb);
  const casesOk =
    cs.testRows === 0 && cs.testFiles === 0 && cs.strayFiles === 0 && (!casesBefore || (cs.realRows === casesBefore.realRows && cs.realFiles === casesBefore.realFiles));
  add(
    "작업 사례 시험 줄 · 사진 지우기(실패해도 늘)",
    casesOk,
    `지움 ${gone.rows}줄 · 사진 ${gone.files}장 · 남은 시험 줄 ${cs.testRows} · 시험 사진 ${cs.testFiles} · 주인 없는 사진 ${cs.strayFiles} · 실제 줄 ${casesBefore?.realRows} → ${cs.realRows} · 실제 사진 ${casesBefore?.realFiles} → ${cs.realFiles}`,
  );
  if (!casesOk) failed = true;
  // 전·후 · 후기 · 카테고리 사진: 'e2e:' 키를 지운 뒤라 시험 사진은 어느 키도 가리키지 않는다
  const media = await mediaOrphans(sb);
  const extra = mediaBefore ? media.orphans.filter((p) => !mediaBefore.orphans.includes(p)) : media.orphans;
  add(
    "전·후 · 후기 · 카테고리: 시험 사진 0(주인 없는 파일이 늘지 않음)",
    extra.length === 0,
    `파일 ${mediaBefore?.total} → ${media.total} · 주인 없는 파일 ${mediaBefore?.orphans.length} → ${media.orphans.length}${extra.length ? ` · 새로 남은 것 ${extra.slice(0, 5).join(", ")}` : ""}`,
  );
  if (extra.length) failed = true;
  // 인스타그램 시험 줄 · 시험 사진(격리 서버만 만든다)
  const igGone = await dropTestInstagram(sb);
  const ig = await instagramState(sb);
  const igTestZero = Object.values(ig.test).every((v) => v === 0);
  const igRealSame = igBefore && ["instagram_connection", "instagram_posts", "instagram_connect_links", "files", "manualFiles"].every((k) => ig.real[k] === igBefore.real[k]);
  add(
    "인스타그램 시험 줄 · 사진 지우기(실패해도 늘) · 실제 줄 · 사진 그대로",
    igTestZero && igRealSame,
    `지움 ${igGone.rows}줄 · 사진 ${igGone.files}장 · 남은 시험 줄 ${["instagram_connection", "instagram_posts", "instagram_oauth_states", "instagram_connect_links", "instagram_connect_events"].map((t) => ig.test[t]).join("/")} · 시험 사진 ${ig.test.files} · 직접 올린 시험 사진 ${ig.test.manualFiles} · 실제 연결 · 게시물 · 연결 링크 · 사진 ${igRealSame ? "같음" : "다름"}`,
  );
  if (!igTestZero || !igRealSame) failed = true;
  // 실제 접수 직접 넣기의 시험 줄(격리 서버만 만든다, Phase 4h)
  const manualGone = await dropTestManual(sb);
  const ms = await manualState(sb);
  const manualOk = ms.test === 0 && (!manualBefore || ms.real === manualBefore.real);
  add("직접 넣기 시험 줄 지우기(실패해도 늘) · 실제 줄 그대로", manualOk, `지움 ${manualGone}줄 · 남은 시험 줄 ${ms.test} · 실제 줄 ${manualBefore?.real} → ${ms.real}`);
  if (!manualOk) failed = true;
}
for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, async () => {
    console.error(`\n${sig}: 정리하고 끝냅니다`);
    await cleanup().catch((e) => console.error(e.message));
    process.exit(130);
  });
}

function run(cmd, args, env) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { stdio: "inherit", env });
    p.once("exit", (code) => resolve(code ?? 1));
  });
}

const before = await snapshotReal(sb);
mediaBefore = await mediaOrphans(sb);
{
  const was = await instagramState(sb);
  const gone = await dropTestInstagram(sb);
  igBefore = await instagramState(sb);
  add(
    "시작 전 인스타그램",
    Object.values(igBefore.test).every((v) => v === 0),
    `시험 줄 ${["instagram_connection", "instagram_posts", "instagram_oauth_states", "instagram_connect_links", "instagram_connect_events"].map((t) => was.test[t]).join("/")} · 시험 사진 ${was.test.files} · 직접 올린 시험 사진 ${was.test.manualFiles}${gone.rows || gone.files ? ` → 지움 ${gone.rows}줄 · ${gone.files}장` : ""}`,
  );
}
add("시작 전 전·후 · 후기 · 카테고리 사진", true, `파일 ${mediaBefore.total} · 주인 없는 파일 ${mediaBefore.orphans.length}`);
// 작업 사례: 예전 시험이 남긴 시험 줄 · 사진이 있으면 먼저 지운다(실제 배포는 시험 줄을 읽지 않는다)
const casesWas = await caseState(sb);
const casesDropped = await dropTestCases(sb);
casesBefore = await caseState(sb);
add(
  "시작 전 작업 사례",
  casesBefore.testRows === 0 && casesBefore.testFiles === 0,
  `시험 줄 ${casesWas.testRows} · 시험 사진 ${casesWas.testFiles}${casesDropped.rows || casesDropped.files ? ` → 지움 ${casesDropped.rows}줄 · ${casesDropped.files}장` : ""} · 실제 줄 ${casesBefore.realRows} · 실제 사진 ${casesBefore.realFiles}${casesBefore.strayFiles ? ` · 주인 없는 사진 ${casesBefore.strayFiles}(${casesBefore.strayFolders.join(", ")})` : ""}`,
);
// 예전 시험이 남긴 시험 날짜 숫자가 있으면 먼저 지운다(그 날짜는 실제 주소가 읽지 않는다)
{
  const was = await testDayStatCount(sb);
  const n = await dropTestDayStats(sb);
  add(`시작 전 시험 날짜(${TEST_STATS_DAY}) 숫자`, true, `${Object.entries(was).map(([t, v]) => `${t} ${v}줄`).join(" · ")}${n ? ` → 지움 ${n}줄` : ""}`);
}
keepQuotes = await testQuoteIds(sb);
add("시작 전 시험 번호 줄(사람이 넣은 시험 접수 — 그대로 둠)", true, `${keepQuotes.size}줄`);
{
  manualBefore = await manualState(sb);
  const n = manualBefore.test ? await dropTestManual(sb) : 0;
  add("시작 전 직접 넣기", true, `실제 줄 ${manualBefore.real} · 시험 줄 ${manualBefore.test}${n ? ` → 지움 ${n}줄` : ""}`);
}
const realKeys = [...before.keys()].filter(isRealKey);
// 저장되지 않은 키(기본값을 쓰는 키)는 시험 뒤에도 없어야 같다
const absent = REAL_EXACT.filter((k) => !before.has(k));
add("시험 전 실제 키 적어 두기", true, `${before.size}개(지켜볼 키 ${realKeys.length}개${absent.length ? ` · 저장 안 된 키 ${absent.join(", ")}` : ""})`);
try {
  const copied = await copyRealToNs(sb);
  add(`실제 키 → '${NS}:' 키 복사`, copied === before.size, `${copied}개`);

  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], {
    stdio: ["ignore", "ignore", "inherit"],
    // E2E_PRODUCTION=1: 실시간 접수 목록을 오픈 단계 규칙으로 그린다(격리 서버에서만 듣는 값, Phase 4e)
    // E2E_PIXEL=1: 픽셀 시험용 — 시험 ID · 가짜 라이브러리, 시험 브라우저가 표시를 세운 창에서만(Phase 4g, 메타 코드 · 메타 주소 0)
    env: { ...process.env, SITE_CONTENT_NS: NS, SYNC_DISABLED: "1", INSTAGRAM_FAKE_META: `http://127.0.0.1:${FAKE_PORT}`, E2E_PRODUCTION: "1", E2E_PIXEL: "1" },
  });
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    if (server.exitCode !== null) break;
    up = await isIsolatedServer(BASE);
  }
  add("격리 서버(SITE_CONTENT_NS=e2e · SYNC_DISABLED=1)", up, `${BASE}/api/e2e → { ns: "${NS}" }`);
  if (!up) throw new Error("격리 서버를 띄우지 못했습니다(포트가 쓰이는 중이거나 빌드 오류)");

  // 이번 빌드를 내보내는 서버인가(같은 포트에 예전 서버가 떠 있으면 next start 는 못 뜨고, 예전 서버가 답한다)
  const buildId = readFileSync(".next/BUILD_ID", "utf8").trim();
  let served = null;
  for (let i = 0; i < 20 && served !== buildId; i++) {
    served = await servedBuildId(BASE);
    if (served !== buildId) await new Promise((r) => setTimeout(r, 500));
  }
  add("격리 서버가 이번 빌드를 내보냄", served === buildId, served === buildId ? "화면의 빌드 id = .next/BUILD_ID" : `화면의 빌드 id ${served ? "다름" : "못 읽음"}`);
  if (served !== buildId) throw new Error("격리 서버가 이번 빌드를 내보내지 않습니다(같은 포트에 예전 서버가 떠 있는지 확인)");
  const fresh = await freshPages(BASE);
  add("공개 화면 캐시 비우고 'e2e:' 값으로 새로 그리기", fresh.ok, `${fresh.count}개 화면 200${fresh.why ? ` · ${fresh.why}` : ""}`);
  if (!fresh.ok) throw new Error(`공개 화면을 새로 그리지 못했습니다: ${fresh.why}`);

  for (const t of TESTS) {
    const started = Date.now();
    const code = await run(process.execPath, [`tests/e2e/${t}.mjs`], { ...process.env, BASE_URL: BASE, SITE_CONTENT_NS: NS });
    add(`시험: ${t}`, code === 0, `종료 코드 ${code} · ${Math.round((Date.now() - started) / 1000)}초`);
    if (code !== 0) failed = true;
  }
} catch (e) {
  failed = true;
  add("시험 실행", false, e instanceof Error ? e.message : String(e));
} finally {
  await cleanup().catch((e) => {
    failed = true;
    add("정리", false, e.message);
  });
  const now = await snapshotReal(sb);
  const changed = diffReal(before, now);
  const watched = changed.filter((k) => isRealKey(k.replace(/\(.*\)$/, "")));
  add(
    "실제 키가 시험 전과 한 글자도 같다",
    changed.length === 0,
    changed.length
      ? `바뀐 키: ${changed.join(", ")}`
      : `${realKeys.join(", ")} 글자 그대로${absent.length ? ` · ${absent.join(", ")} 는 그대로 없음` : ""}${before.size > realKeys.length ? ` · 그 밖 ${before.size - realKeys.length}개도 같음` : ""}`,
  );
  if (changed.length) failed = true;
  if (watched.length) console.error(`실제 주소가 읽는 키가 바뀌었습니다: ${watched.join(", ")}`);
  const q = await testQuotes(sb, keepQuotes);
  add("시험 접수: 남은 행 0 · 공개 목록 0", q.rows === 0 && q.onBoard === 0, `이번 시험이 남긴 행 ${q.rows} · 공개 목록 ${q.onBoard} · 시험 전부터 있던 줄 ${q.kept}(그대로)`);
  if (q.rows || q.onBoard) failed = true;
  console.log(`\n격리 시험(${BASE})\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
  process.exit(failed ? 1 : 0);
}
