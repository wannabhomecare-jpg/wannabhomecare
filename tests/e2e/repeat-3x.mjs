/**
 * '연달아 저장' 시험을 격리 서버에서 3번 연달아 돌리고 동작별로 모은다(Phase 4c 보완 1, 2026-12-05).
 * 문제가 절반쯤만 나오던 것이라, 한 번이라도 '5초 안에 다시 눌리지 않음'이 나오면 그 동작은 '문제 있음'이다.
 *
 * 실행: npm run test:e2e:repeat            (빌드 → 3번)
 *       node --env-file=.env.local tests/e2e/repeat-3x.mjs [--runs=3] [--only=admin-repeat-content,...] [--json=<파일>]
 * 한 번마다 run-isolated.mjs 가 실제 키를 'e2e:' 로 복사 → 격리 서버 → 시험 → 정리 → 실제 키 비교를 한다.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const RUNS = Number(arg("runs") || 3);
const ALL = ["admin-repeat-content", "admin-repeat-requests", "admin-repeat-category-media", "admin-repeat-before-after", "admin-repeat-reviews", "admin-repeat-cases"];
const ONLY = (arg("only") || "").split(",").filter(Boolean);
const FILES = ONLY.length ? ONLY : ALL;
const JSON_OUT = arg("json");
const dir = mkdtempSync(join(tmpdir(), "e2e-repeat-"));

function run(i) {
  const out = join(dir, `run-${i}.jsonl`);
  return new Promise((resolve) => {
    const p = spawn(process.execPath, ["tests/e2e/run-isolated.mjs", `--only=${FILES.join(",")}`], {
      stdio: "inherit",
      env: { ...process.env, E2E_REPEAT_OUT: out },
    });
    p.once("exit", (code) => resolve({ code: code ?? 1, out }));
  });
}

const runs = [];
for (let i = 1; i <= RUNS; i++) {
  console.log(`\n===== ${i} / ${RUNS} 번째 =====`);
  runs.push(await run(i));
}

// 동작별로 모은다
const byAction = new Map();
const checks = [];
runs.forEach(({ out }, k) => {
  if (!existsSync(out)) return;
  for (const line of readFileSync(out, "utf8").split("\n").filter(Boolean)) {
    const r = JSON.parse(line);
    if (r.checks) {
      for (const c of r.checks) if (c.includes("| 실패 |")) checks.push(`${k + 1}번째 ${r.file}: ${c}`);
      continue;
    }
    const key = `${r.screen}::${r.name}`;
    if (!byAction.has(key)) byAction.set(key, { screen: r.screen, name: r.name, part: r.part, note: r.note, runs: [] });
    byAction.get(key).runs.push({ run: k + 1, reps: r.reps, reload: r.reload });
  }
});

const rows = [];
const summary = [];
for (const a of byAction.values()) {
  if (a.note) {
    rows.push(`| ${a.screen} | ${a.name} | ${a.part} | - | - | ${a.note} |`);
    summary.push({ ...a, problem: null });
    continue;
  }
  const failedRuns = a.runs.filter((r) => r.reps.some((x) => !x.ok)).length;
  const reps = a.runs.flatMap((r) => r.reps);
  const bad = reps.filter((x) => !x.ok);
  const okMs = reps.filter((x) => x.ok).map((x) => x.ms);
  const states = [...new Set(bad.map((x) => `${x.miss}${x.state ? ` (${x.state})` : ""}${x.recoveredMs ? ` → ${(x.recoveredMs / 1000).toFixed(1)}초에 풀림` : x.miss === "시험 진행 오류" ? "" : " → 20초까지 그대로"}`))];
  const reloads = [...new Set(a.runs.map((r) => r.reload).filter(Boolean))];
  rows.push(
    `| ${a.screen} | ${a.name} | ${a.part} | ${failedRuns}/${a.runs.length} | ${bad.length}/${reps.length} | ${bad.length ? states.join(" / ").replace(/\|/g, "\\|") : `가장 늦은 ${okMs.length ? Math.max(...okMs) : "-"}ms`}${reloads.length ? ` · 새로 고친 뒤 ${reloads.join(", ")}` : ""} |`,
  );
  summary.push({ screen: a.screen, name: a.name, part: a.part, failedRuns, runs: a.runs.length, failedReps: bad.length, reps: reps.length, maxMs: okMs.length ? Math.max(...okMs) : null, states, reloads, problem: failedRuns > 0 });
}

console.log(`\n연달아 저장 ${RUNS}번 모음
| 화면 | 동작 | 부품 | 실패한 번(3번 중) | 실패한 회(4회 × 번) | 실패 때 화면 · 가장 늦은 시간 |
| --- | --- | --- | --- | --- | --- |
${rows.join("\n")}`);
console.log(`\n격리 실행 종료 코드: ${runs.map((r) => r.code).join(", ")}`);
if (checks.length) console.log(`\n그 밖의 실패 줄\n${checks.join("\n")}`);
const problems = summary.filter((s) => s.problem);
console.log(`\n'문제 있음' 동작 ${problems.length}개: ${problems.map((p) => `${p.screen} ${p.name}(${p.part})`).join(", ") || "없음"}`);
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify({ runs: runs.map((r) => r.code), summary, checks }, null, 2));
process.exit(runs.every((r) => r.code === 0) ? 0 : 1);
