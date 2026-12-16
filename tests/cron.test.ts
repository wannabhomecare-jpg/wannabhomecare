/**
 * Phase 7b · 하루 한 번 Cron — 세 단계를 응답 전에 함께 돌리고, 단계마다 시간 한도 · 결과 기록.
 * 가짜 단계만 쓴다(DB · 메타 · 메일 · 알림을 부르지 않는다).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  appendRun,
  digestOutcome,
  errorWord,
  instagramOutcome,
  KEEP_RUNS,
  lastAutoSync,
  readRuns,
  runCron,
  sheetsOutcome,
  STEP_LIMIT_MS,
  word,
  type CronDeps,
  type CronRun,
} from "../src/lib/cron/run";
import { autoSyncText } from "../src/app/admin/instagram/auto-sync-text";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const never = () => new Promise<never>(() => {});
const quiet = () => {};

function deps(over: Partial<CronDeps> = {}): CronDeps & { records: CronRun[] } {
  const records: CronRun[] = [];
  return {
    digest: async () => ({ ok: false, why: "none" }),
    sheets: async () => ({ processed: 0 }),
    instagram: async () => ({ ok: true, count: 9 }),
    record: async (run) => void records.push(run),
    log: quiet,
    ...over,
    records,
  };
}

test("Cron: 세 단계를 모두 기다리고(함께 돈다) 결과를 한 번에 기록한다", async () => {
  const order: string[] = [];
  const d = deps({
    digest: async () => (await sleep(60), order.push("digest"), { ok: true, sent: 2, accepted: 2 }),
    sheets: async () => (await sleep(30), order.push("sheets"), { processed: 1 }),
    instagram: async () => (await sleep(90), order.push("instagram"), { ok: true, count: 9 }),
  });
  const t0 = Date.now();
  const { run, recorded } = await runCron(d);
  const took = Date.now() - t0;
  assert.deepEqual(order, ["sheets", "digest", "instagram"]);
  assert.ok(took >= 85 && took < 250, `함께 돌아야 한다(${took}ms)`);
  assert.equal(recorded, true);
  assert.equal(d.records.length, 1);
  assert.deepEqual(
    Object.fromEntries(Object.entries(run.steps).map(([k, s]) => [k, [s.ok, s.result]])),
    { digest: [true, "sent:2/2"], sheets: [true, "processed:1"], instagram: [true, "ok:9"] },
  );
  assert.ok(!Number.isNaN(Date.parse(run.at)));
});

test("Cron: 한 단계가 멈춰도 그 단계의 한도 안에 응답하고, 다른 단계 결과와 기록은 그대로 남는다", async () => {
  const d = deps({ instagram: never, limits: { digest: 200, sheets: 200, instagram: 120, record: 200 } });
  const t0 = Date.now();
  const { run, recorded } = await runCron(d);
  const took = Date.now() - t0;
  assert.ok(took < 400, `멈춘 단계를 기다리지 않아야 한다(${took}ms)`);
  assert.deepEqual(run.steps.instagram.result, "timeout");
  assert.equal(run.steps.instagram.ok, false);
  assert.equal(run.steps.digest.result, "none");
  assert.equal(run.steps.sheets.result, "processed:0");
  assert.equal(recorded, true);
  assert.equal(d.records[0].steps.instagram.result, "timeout");
});

test("Cron: 세 단계가 모두 멈춰도 가장 긴 한도 안에 응답한다 · 기록 쓰기가 멈춰도 응답한다", async () => {
  const d = deps({ digest: never, sheets: never, instagram: never, record: never, limits: { digest: 50, sheets: 80, instagram: 100, record: 60 } });
  const t0 = Date.now();
  const { run, recorded } = await runCron(d);
  const took = Date.now() - t0;
  assert.ok(took < 350, `${took}ms`);
  assert.deepEqual(Object.values(run.steps).map((s) => s.result), ["timeout", "timeout", "timeout"]);
  assert.equal(recorded, false);
});

test("Cron: 한 단계가 예외를 던져도 다른 단계는 그대로 가고, 예외는 이름만 남긴다(오류 문장 · 값 없음)", async () => {
  const d = deps({
    digest: async () => {
      throw new Error("secret-token-ABC 를 포함한 문장");
    },
    sheets: async () => {
      throw new Error("db:42P01");
    },
  });
  const { run } = await runCron(d);
  assert.equal(run.steps.digest.result, "error:error");
  assert.equal(run.steps.sheets.result, "error:db:42p01");
  assert.equal(run.steps.instagram.result, "ok:9");
  assert.ok(!JSON.stringify(run).includes("secret"));
});

test("Cron: 기본 시간 한도 — 셋이 함께 돌고 기록까지 더해도 60초(maxDuration) 안", () => {
  const longest = Math.max(STEP_LIMIT_MS.digest, STEP_LIMIT_MS.sheets, STEP_LIMIT_MS.instagram);
  assert.ok(longest + STEP_LIMIT_MS.record <= 57_000, `${longest} + ${STEP_LIMIT_MS.record}`);
  const route = readFileSync("src/app/api/cron/sync/route.ts", "utf8");
  assert.match(route, /export const maxDuration = 60;/);
  // 응답 뒤(after)에 미루는 단계가 없다
  assert.ok(!/\bafter\(/.test(route), "after() 를 쓰지 않는다");
  assert.match(route, /runCron\(/);
});

test("Cron 결과 낱말: 아침 요약 · 시트 · 인스타그램", () => {
  assert.deepEqual(digestOutcome({ ok: true, sent: 3, accepted: 2 }), { ok: true, result: "sent:2/3" });
  for (const why of ["off", "already", "none", "no-devices", "isolated", "sync-disabled", "not-production"]) assert.equal(digestOutcome({ ok: false, why }).ok, true, why);
  for (const why of ["error", "no-keys", "no-site-url"]) assert.equal(digestOutcome({ ok: false, why }).ok, false, why);
  assert.deepEqual(sheetsOutcome({ processed: 4 }), { ok: true, result: "processed:4" });
  assert.deepEqual(sheetsOutcome({ processed: 0, error: "db:57014" }), { ok: false, result: "error:db:57014" });
  assert.deepEqual(instagramOutcome({ ok: true, count: 9 }), { ok: true, result: "ok:9" });
  assert.deepEqual(instagramOutcome({ ok: false, why: "reconnect", error: "token:190/463" }), { ok: false, result: "reconnect:token:190/463" });
  assert.deepEqual(instagramOutcome({ ok: false, why: "not-connected" }), { ok: false, result: "not-connected" });
});

test("기록 낱말: 영문 소문자 · 숫자 · 기호 몇 개만, 40자 — 한글 · 공백 · @ 는 남지 않고, 예외는 이름만", () => {
  assert.equal(word("Reconnect:TOKEN:190/463"), "reconnect:token:190/463");
  assert.equal(word("성함 홍길동 @ 010 #"), "010");
  assert.equal(word(""), "unknown");
  assert.ok(word("x".repeat(100)).length <= 40);
  assert.equal(errorWord(new TypeError("fetch failed for https://graph.facebook.com/?access_token=abc")), "error:typeerror");
});

test("기록: 새 실행을 맨 앞에 붙이고 최근 14번만 둔다 · 모양이 다른 줄은 버린다", async () => {
  let value: unknown = { runs: [{ junk: true }, "x"] };
  for (let i = 0; i < KEEP_RUNS + 3; i++) {
    const { run } = await runCron(deps({ now: () => new Date(Date.UTC(2026, 11, 1 + i)) }));
    value = appendRun(value, run);
  }
  const runs = readRuns(value);
  assert.equal(runs.length, KEEP_RUNS);
  assert.equal(runs[0].at, new Date(Date.UTC(2026, 11, KEEP_RUNS + 3)).toISOString());
  assert.deepEqual(readRuns(null), []);
  assert.deepEqual(readRuns({ runs: "x" }), []);
});

test("관리자 '마지막 자동 가져오기': 시각과 쉬운 말", async () => {
  assert.equal(lastAutoSync(null), null);
  const { run } = await runCron(deps({ now: () => new Date("2026-12-17T00:12:00Z") }));
  assert.deepEqual(lastAutoSync(appendRun(null, run)), { at: "2026-12-17T00:12:00.000Z", ok: true, result: "ok:9" });
  assert.equal(autoSyncText("ok:9", true), "성공(게시물 9개)");
  assert.equal(autoSyncText("timeout", false), "실패 · 시간 안에 끝나지 않았습니다");
  assert.equal(autoSyncText("reconnect:token:190/463", false), "실패 · 연결을 다시 해 주세요");
  assert.equal(autoSyncText("unconfigured:key", false), "실패 · 암호화 열쇠가 맞지 않습니다");
  assert.equal(autoSyncText("error:network", false), "실패 · 메타에 연결하지 못했습니다");
  assert.equal(autoSyncText("error:run", false), "실패 · 가져오는 중 오류가 났습니다");
  assert.equal(autoSyncText("not-connected", false), "연결 전이라 건너뛰었습니다");
  assert.equal(autoSyncText("error:something", false), "실패 · 가져오지 못했습니다");
});
