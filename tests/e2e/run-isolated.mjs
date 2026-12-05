/**
 * 값을 쓰는 시험을 격리된 로컬 e2e 서버에서 돌린다(Phase 2g 보완 1, 2026-12-05).
 *
 * 순서
 *  1. 실제 키(site_content 의 이름표 없는 키)를 글자 그대로 적어 둔다
 *  2. 실제 키를 모두 'e2e:' 키로 복사한다
 *  3. 격리 서버를 띄운다: next start + SITE_CONTENT_NS=e2e · SYNC_DISABLED=1 (먼저 next build)
 *  4. 값을 쓰는 시험을 차례로 돌린다(각 시험도 시작할 때 격리 서버인지 다시 확인한다)
 *  5. 실패해도: 'e2e:' 키를 지우고 서버를 끈다
 *  6. 실제 키가 시험 전과 한 글자도 다르지 않은지, 시험 접수가 공개 목록에 0건인지 확인한다
 *
 * 실행: npm run test:e2e
 *       node --env-file=.env.local tests/e2e/run-isolated.mjs [--only=quote-flow,admin-media] [--port=3200]
 * 실제 주소 · 프리뷰 주소에서는 읽기만 하는 확인만 한다: npm run test:e2e:live
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { adminClient, copyRealToNs, diffReal, dropNsKeys, isIsolatedServer, isRealKey, NS, REAL_EXACT, snapshotReal, testQuotes } from "./lib/isolation.mjs";

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const PORT = Number(arg("port") || 3200);
const BASE = `http://localhost:${PORT}`;
const ALL = ["quote-flow", "admin-content", "admin-media", "admin-category-media"];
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
const realKeys = [...before.keys()].filter(isRealKey);
// 저장되지 않은 키(기본값을 쓰는 키)는 시험 뒤에도 없어야 같다
const absent = REAL_EXACT.filter((k) => !before.has(k));
add("시험 전 실제 키 적어 두기", true, `${before.size}개(지켜볼 키 ${realKeys.length}개${absent.length ? ` · 저장 안 된 키 ${absent.join(", ")}` : ""})`);
try {
  const copied = await copyRealToNs(sb);
  add(`실제 키 → '${NS}:' 키 복사`, copied === before.size, `${copied}개`);

  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], {
    stdio: ["ignore", "ignore", "inherit"],
    env: { ...process.env, SITE_CONTENT_NS: NS, SYNC_DISABLED: "1" },
  });
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    if (server.exitCode !== null) break;
    up = await isIsolatedServer(BASE);
  }
  add("격리 서버(SITE_CONTENT_NS=e2e · SYNC_DISABLED=1)", up, `${BASE}/api/e2e → { ns: "${NS}" }`);
  if (!up) throw new Error("격리 서버를 띄우지 못했습니다(포트가 쓰이는 중이거나 빌드 오류)");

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
  const q = await testQuotes(sb);
  add("시험 접수: 남은 행 0 · 공개 목록 0", q.rows === 0 && q.onBoard === 0, `남은 행 ${q.rows} · 공개 목록 ${q.onBoard}`);
  if (q.rows || q.onBoard) failed = true;
  console.log(`\n격리 시험(${BASE})\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
  process.exit(failed ? 1 : 0);
}
