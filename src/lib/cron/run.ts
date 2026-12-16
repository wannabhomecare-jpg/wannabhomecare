/**
 * 하루 한 번 Cron 의 세 단계(아침 요약 · 시트 · 메일 다시 시도 · 인스타그램 가져오기)를 돌리고 결과를 정리한다(Phase 7b).
 * 순수 함수 — Next · DB 를 모른다(단위 시험이 가짜 단계로 그대로 부른다).
 *
 * - 세 단계를 응답 전에 함께 돌린다(Promise.allSettled). 어느 단계가 실패하거나 멈춰도 다른 단계는 그대로 간다.
 * - 단계마다 시간 한도를 둔다. 한도를 넘으면 그 단계는 'timeout' 으로 적고 기다리지 않는다(전체 60초 안에 응답).
 *   Phase 5 – 7a 에서는 인스타그램 단계가 응답 뒤(after)에 돌았는데, 12/08 – 12/16 동안 DB 에 흔적이 하나도 없었다.
 * - 기록에는 시각 · 걸린 시간 · 결과 낱말(영문 소문자 · 숫자 · 기호 몇 개, 40자)만 남긴다. 비밀값 · 개인정보 · 주소는 넣지 않는다.
 */

export type StepName = "digest" | "sheets" | "instagram";
export const STEP_NAMES: readonly StepName[] = ["digest", "sheets", "instagram"];

export type StepOutcome = { ok: boolean; result: string };
export type StepRecord = StepOutcome & { ms: number };
export type CronRun = { at: string; ms: number; steps: Record<StepName, StepRecord> };

/** 단계마다 시간 한도(ms). 셋은 함께 돌고, 기록 쓰기까지 더해도 maxDuration(60초) 안에 끝난다 */
export const STEP_LIMIT_MS: Readonly<Record<StepName | "record", number>> = {
  digest: 20_000,
  sheets: 45_000,
  instagram: 50_000,
  record: 5_000,
};

/** DB 에 남기는 최근 실행 수 */
export const KEEP_RUNS = 14;

export class StepTimeout extends Error {
  name = "StepTimeout";
}

/** 기록에 남길 낱말: 영문 소문자 · 숫자 · ':' '/' '_' '-' '.' 만, 40자까지 */
export function word(s: string): string {
  return (
    String(s)
      .toLowerCase()
      .replace(/[^a-z0-9:/_.-]/g, "")
      .slice(0, 40) || "unknown"
  );
}

/** 예외를 낱말로: 우리가 만든 짧은 꼴('db:42P01' 등)만 그대로, 나머지는 예외 이름만(오류 문장은 남기지 않는다) */
export function errorWord(e: unknown): string {
  if (e instanceof StepTimeout) return "timeout";
  if (e instanceof Error && /^[a-z]+:[A-Za-z0-9_/]{1,20}$/.test(e.message)) return `error:${word(e.message)}`;
  return `error:${word(e instanceof Error ? e.name : "unknown")}`;
}

/** fn 을 ms 안에 끝나기를 기다린다. 넘으면 StepTimeout(fn 자체는 멈추지 않는다 — 기다리지 않을 뿐) */
export async function withLimit<T>(fn: () => Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new StepTimeout()), ms);
  });
  try {
    return await Promise.race([Promise.resolve().then(fn), limit]);
  } finally {
    clearTimeout(timer);
  }
}

export type Step = { name: StepName; limitMs: number; run: () => Promise<StepOutcome> };

/** 단계들을 함께 돌려 모두 끝나거나(또는 한도가 지나) 결과를 모은다. 이 함수는 예외를 던지지 않는다 */
export async function runSteps(steps: Step[], now: () => Date = () => new Date()): Promise<CronRun> {
  const at = now().toISOString();
  const t0 = Date.now();
  const settled = await Promise.allSettled(
    steps.map(async (s): Promise<StepRecord> => {
      const s0 = Date.now();
      try {
        const r = await withLimit(s.run, s.limitMs);
        return { ok: r.ok === true, result: word(r.result), ms: Date.now() - s0 };
      } catch (e) {
        return { ok: false, result: errorWord(e), ms: Date.now() - s0 };
      }
    }),
  );
  const out = {} as Record<StepName, StepRecord>;
  steps.forEach((s, i) => {
    const r = settled[i];
    out[s.name] = r.status === "fulfilled" ? r.value : { ok: false, result: errorWord(r.reason), ms: Date.now() - t0 };
  });
  for (const name of STEP_NAMES) if (!out[name]) out[name] = { ok: false, result: "skipped", ms: 0 };
  return { at, ms: Date.now() - t0, steps: out };
}

// ---------- 세 단계 ----------

/** 아침 요약 결과(push/notify 의 DeliverResult 와 같은 모양) */
export type DigestResult = { ok: true; sent: number; accepted: number } | { ok: false; why: string };
/** 시트 · 메일 다시 시도 결과(sync/index 의 syncPending) */
export type SheetsResult = { processed: number; error?: string };
/** 인스타그램 가져오기 결과(instagram/sync 의 SyncResult) */
export type InstagramResult = { ok: true; count: number } | { ok: false; why: string; error?: string };

/** 아침 요약이 보내지 않은 까닭 가운데 '고장'인 것. 나머지(꺼 둠 · 이미 보냄 · 보낼 견적 없음 · 시험 서버)는 정상 */
const DIGEST_FAILURES = new Set(["error", "no-keys", "no-site-url"]);

export function digestOutcome(d: DigestResult): StepOutcome {
  return d.ok ? { ok: true, result: `sent:${d.accepted}/${d.sent}` } : { ok: !DIGEST_FAILURES.has(d.why), result: d.why };
}

export function sheetsOutcome(r: SheetsResult): StepOutcome {
  return r.error ? { ok: false, result: `error:${r.error}` } : { ok: true, result: `processed:${r.processed}` };
}

export function instagramOutcome(r: InstagramResult): StepOutcome {
  return r.ok ? { ok: true, result: `ok:${r.count}` } : { ok: false, result: r.error ? `${r.why}:${r.error}` : r.why };
}

export type CronDeps = {
  digest: () => Promise<DigestResult>;
  sheets: () => Promise<SheetsResult>;
  instagram: () => Promise<InstagramResult>;
  /** 실행 기록을 DB 한 곳에 남긴다(실패해도 응답은 간다) */
  record: (run: CronRun) => Promise<void>;
  limits?: Partial<Record<StepName | "record", number>>;
  now?: () => Date;
  log?: (line: string) => void;
};

/** Cron 한 번: 세 단계를 함께 돌리고 → 기록을 남기고 → 결과를 돌려준다. 예외를 던지지 않는다 */
export async function runCron(deps: CronDeps): Promise<{ run: CronRun; recorded: boolean }> {
  const limit = (k: StepName | "record") => deps.limits?.[k] ?? STEP_LIMIT_MS[k];
  const log = deps.log ?? ((l: string) => console.info(l));
  const run = await runSteps(
    [
      { name: "digest", limitMs: limit("digest"), run: async () => digestOutcome(await deps.digest()) },
      { name: "sheets", limitMs: limit("sheets"), run: async () => sheetsOutcome(await deps.sheets()) },
      { name: "instagram", limitMs: limit("instagram"), run: async () => instagramOutcome(await deps.instagram()) },
    ],
    deps.now,
  );
  for (const name of STEP_NAMES) {
    const s = run.steps[name];
    log(`[cron] ${name}: ${s.ok ? "ok" : "fail"} ${s.result} ${s.ms}ms`);
  }
  let recorded = true;
  try {
    await withLimit(() => deps.record(run), limit("record"));
  } catch (e) {
    recorded = false;
    log(`[cron] record: ${errorWord(e)}`);
  }
  return { run, recorded };
}

// ---------- 기록 읽기 ----------

function isRecord(v: unknown): v is StepRecord {
  const r = v as StepRecord | null;
  return !!r && typeof r.ok === "boolean" && typeof r.result === "string" && typeof r.ms === "number";
}

function isRun(v: unknown): v is CronRun {
  const r = v as CronRun | null;
  return !!r && typeof r.at === "string" && !Number.isNaN(Date.parse(r.at)) && typeof r.ms === "number" && !!r.steps && STEP_NAMES.every((n) => isRecord(r.steps[n]));
}

/** 저장된 값에서 실행 목록(새것부터). 모양이 다른 줄은 버린다 */
export function readRuns(value: unknown): CronRun[] {
  const runs = (value as { runs?: unknown } | null)?.runs;
  return Array.isArray(runs) ? runs.filter(isRun) : [];
}

/** 새 실행을 맨 앞에 붙이고 최근 keep 개만 남긴다 */
export function appendRun(prev: unknown, run: CronRun, keep = KEEP_RUNS): { runs: CronRun[] } {
  return { runs: [run, ...readRuns(prev)].slice(0, keep) };
}

/** 관리자 › 인스타그램의 '마지막 자동 가져오기'(쉬운 말은 src/app/admin/instagram/auto-sync-text.ts). 기록이 없으면 null */
export type AutoSync = { at: string; ok: boolean; result: string };

export function lastAutoSync(value: unknown): AutoSync | null {
  const last = readRuns(value)[0];
  if (!last) return null;
  const s = last.steps.instagram;
  return { at: last.at, ok: s.ok, result: s.result };
}
