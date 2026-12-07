/**
 * 실시간 접수 목록 규칙(순수 함수 — 테스트로 고정한다).
 *
 * preview: 예시 행을 섞어 보여 준다('예시' 표시). 상태는 견적접수 → 상담진행까지만 넘긴다(예전 그대로).
 * production(Phase 4e, 2026-12-06 에 바꿈):
 *   - 실제 접수를 최신순으로 먼저 두고, 보이는 8칸 가운데 남는 칸을 예시 줄로 채운다('예시 줄 함께 보이기'가 켜져 있을 때).
 *     실제 줄이 8줄 이상이면 예시 줄은 0이다.
 *   - 예시 줄은 시각이 없다(시각 자리에 '예시'). NEW · '방금' · 상태 바뀜도 없다. 같은 날에는 같은 순서, 상태는 줄마다 고정.
 *   - (Phase 4g) 예시 줄 묶음은 약 1초마다(처음 3초 → 2초 → 1초) 한 줄씩 위로 흐르고, 맨 아래에는 그날 순서의 다음 예시 줄이 들어온다(한 화면에 같은 줄 두 번 없음).
 *     실제 줄은 맨 위에 고정이고 흐르지 않는다. 실제 접수는 15초마다 다시 읽는다.
 *   - 실제 줄은 실제 접수 시각 · 상태 그대로. 시각을 '방금'으로 다시 찍거나 상태를 넘기거나 같은 줄을 두 번 보이지 않는다.
 *   - '예시 줄 함께 보이기'가 꺼져 있으면 예전 규칙: 실제 요청이 5건 미만이면 목록 대신 '견적 시작 카드'.
 *   - LIVE 머리줄은 24시간 안에 실제 접수가 있을 때만.
 *   - (Phase 4h) 실제 줄 = 홈페이지 접수(시험 번호 · 숨김 제외) + 관리자가 직접 넣은 실제 문의. 최근 60일 · 최신순 · 최대 40줄.
 *     실제 줄이 8줄 이상이면 예시 줄 · '예시' 칩 · 안내 한 줄이 없다. 실제 줄이 보이는 칸 + 2(PC · 휴대폰 모두 8 → 10)줄 이상이면
 *     실제 줄만으로 예시 줄과 같은 간격(약 1초)으로 흐른다(끝에 닿으면 처음으로, 한 화면에 같은 줄 두 번 없음, 시각 · 상태는 실제 그대로).
 *     실제 줄 시각은 24시간 안이면 '25분 전' · '3시간 전', 그보다 오래되면 '12월 5일'.
 */
import { DEMO_POOL } from "@/data/live-board-demo";
import { cyrb53, kstDateKey } from "./live-board-rand";
import type { QuoteBoardItem, RequestStatus } from "@/types/database";

export type BoardRow = QuoteBoardItem & {
  demo: boolean;
  /** board: 실제 줄(Phase 4h — 24시간 안 '25분 전' · '3시간 전', 그 밖 '12월 5일') */
  time_variant: "relative" | "absolute" | "board";
};

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export const MIN_REAL_ROWS = 5;
/** 첫 화면 오른쪽 목록에 보이는 줄 수(시안 8줄) */
export const BOARD_ROWS = 8;
/** 실제 줄만으로 흐르려면 보이는 칸보다 몇 줄 더 있어야 하나(Phase 4h — 한 화면에 같은 줄이 두 번 보이지 않게) */
export const REAL_FLOW_EXTRA = 2;
export const NEW_WINDOW_MS = 10 * MIN;
export const LIVE_WINDOW_MS = DAY;
export const ROW_INTERVAL_MS = 2_500;
export const STATUS_INTERVAL_MS = 1_500;
export const NEW_BADGE_MS = 2_000;
/** production 실제 접수를 다시 읽는 간격(Phase 4g: 60초 → 15초) */
export const REFRESH_MS = 15_000;
/**
 * production 예시 줄 묶음이 한 줄씩 위로 흐르는 간격과 한 줄 올라가는 데 걸리는 시간.
 * Phase 4g 는 3초 · 0.7초였다. 2026-12-07 팀장님 요청으로 2초 · 0.6초, 같은 날 다시 약 1초 · 0.45초로 더 빠르게.
 */
export const FLOW_INTERVAL_MS = 1_000;
export const FLOW_SLIDE_MS = 450;
/** 관리자 시연 화면(/admin/live-board/demo)에서 새 줄이 들어오는 간격 — 공개 화면에는 쓰지 않는다 */
export const SHOWCASE_ROW_INTERVAL_MS = 1_800;

const OFFSETS = [
  { weight: 10, min: 10_000, max: 50_000 },
  { weight: 25, min: MIN, max: HOUR },
  { weight: 30, min: HOUR, max: 12 * HOUR },
  { weight: 20, min: 12 * HOUR, max: DAY },
  { weight: 15, min: DAY, max: 2 * DAY },
];

function pickOffset(h1: number, h2: number) {
  const total = OFFSETS.reduce((a, b) => a + b.weight, 0);
  let pick = h1 % total;
  let bucket = OFFSETS[OFFSETS.length - 1];
  for (const b of OFFSETS) {
    if (pick < b.weight) {
      bucket = b;
      break;
    }
    pick -= b.weight;
  }
  return bucket.min + (h2 % (bucket.max - bucket.min));
}

function demoStatus(offsetMs: number): RequestStatus {
  if (offsetMs < 40 * MIN) return "pending";
  if (offsetMs < 6 * HOUR) return "quote";
  return "done";
}

/** 예시 행(같은 날이면 같은 결과) */
export function buildDemoRows(now: Date): BoardRow[] {
  const seed = kstDateKey(now);
  return DEMO_POOL.map((row) => {
    const offset = pickOffset(cyrb53(`${seed}|${row.id}|o`), cyrb53(`${seed}|${row.id}|w`));
    const created = new Date(now.getTime() - offset).toISOString();
    return {
      id: row.id,
      masked_name: row.masked_name,
      region: row.region,
      service_label: row.service_label,
      status: demoStatus(offset),
      created_at: created,
      demo: true,
      time_variant: cyrb53(`${seed}|${row.id}|t`) % 10 < 7 ? "relative" : "absolute",
    } satisfies BoardRow;
  }).sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export function realRows(items: QuoteBoardItem[]): BoardRow[] {
  return items.map((it) => ({ ...it, demo: false, time_variant: "board" as const }));
}

/** 실제 줄만으로 흐르는가(Phase 4h): 실제 줄이 보이는 칸 + 2줄 이상(8칸이면 10줄) */
export function realFlowOn(realCount: number, rows = BOARD_ROWS): boolean {
  return realCount >= rows + REAL_FLOW_EXTRA;
}

/**
 * production 의 빈 칸을 채우는 예시 줄. 같은 날(한국 날짜)이면 같은 줄 · 같은 순서다.
 * 시각이 없다(created_at 빈 글자 — 화면은 시각 대신 '예시'). 상태는 시안 순서로 줄마다 고정한다.
 * 실제 줄 수가 바뀌어도 남은 예시 줄의 상태는 그대로다(그날의 8줄에서 앞에서부터 잘라 쓴다).
 */
export const FILLER_STATUS: readonly RequestStatus[] = ["pending", "quote", "pending", "pending", "quote", "done", "done", "done"];

export function buildFillerRows(now: Date, count: number): BoardRow[] {
  const n = Math.max(0, Math.min(count, BOARD_ROWS));
  return buildDemoCycle(now).slice(0, n);
}

/**
 * 그날(한국 날짜)의 예시 줄 전체 순서(Phase 4g — 흐름에 쓴다). 앞의 8줄은 buildFillerRows 와 같다.
 * 상태는 그날 순서에서의 자리로 줄마다 정한다(FILLER_STATUS 를 되풀이). 줄이 위로 흘러가도 그 줄의 상태는 바뀌지 않는다.
 */
export function buildDemoCycle(now: Date): BoardRow[] {
  const seed = kstDateKey(now);
  return [...DEMO_POOL]
    .map((row) => ({ row, k: cyrb53(`${seed}|${row.id}|fill`) }))
    .sort((a, b) => a.k - b.k || a.row.id.localeCompare(b.row.id))
    .map(({ row }, i) => ({
      id: `demo-${row.id}`,
      masked_name: row.masked_name,
      region: row.region,
      service_label: row.service_label,
      status: FILLER_STATUS[i % FILLER_STATUS.length],
      created_at: "",
      demo: true,
      time_variant: "relative" as const,
    }));
}

/**
 * 흐름 창(Phase 4g): 그날 순서에서 offset 번째부터 count 줄(끝에 닿으면 처음으로 돌아간다).
 * count 가 전체 줄 수보다 많아도 전체까지만 — 같은 줄이 한 창에 두 번 들어가지 않는다.
 * 화면은 보이는 예시 칸 수 + 1줄(아래에서 들어오는 줄)을 그린다.
 */
export function demoWindow(cycle: readonly BoardRow[], offset: number, count: number): BoardRow[] {
  const n = cycle.length;
  const c = Math.min(Math.max(0, Math.floor(count)), n);
  if (c === 0) return [];
  const start = ((Math.floor(offset) % n) + n) % n;
  return Array.from({ length: c }, (_, i) => cycle[(start + i) % n]);
}

/** 흐름을 멈추는가(Phase 4g): 마우스를 올림 · 동작 줄이기 · 화면 밖 · 탭 숨김 · 보이는 예시 칸 없음 */
export function flowStopped(s: { hovered: boolean; reducedMotion: boolean; onScreen: boolean; tabHidden: boolean; demoSlots: number }): boolean {
  return s.hovered || s.reducedMotion || !s.onScreen || s.tabHidden || s.demoSlots <= 0;
}

/** 실제 줄: 같은 id 는 한 번만, 최신순 */
export function newestReal(items: QuoteBoardItem[]): QuoteBoardItem[] {
  const seen = new Set<string>();
  return [...items]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .filter((it) => (seen.has(it.id) ? false : (seen.add(it.id), true)));
}

export type BoardPlan =
  | {
      mode: "list";
      rows: BoardRow[];
      /** 24시간 안에 실제 접수가 있다(LIVE 머리줄) */
      live: boolean;
      /** 목록에 예시 줄이 하나라도 있다('예시' 칩 · 안내 한 줄) */
      demo: boolean;
      /** preview 단계(예전 움직임 그대로) */
      preview: boolean;
      /** production · 예시 줄 켬: 그날의 예시 줄 전체 순서(흐름에 쓴다, Phase 4g). 그 밖에는 빈 배열 */
      demoCycle: BoardRow[];
      /** production: 실제 줄 전체(최신순, 최대 40줄 — 실제 줄만으로 흐를 때 쓴다, Phase 4h). preview 는 빈 배열 */
      reals: BoardRow[];
    }
  | { mode: "start" };

/** 단계·설정·실제 요청으로 무엇을 보여 줄지 정한다 */
export function planBoard(opts: {
  stage: "preview" | "production";
  enabled: boolean;
  /** '예시 줄 함께 보이기'(관리자). 값이 없으면 켬 */
  fillDemo?: boolean;
  real: QuoteBoardItem[];
  now: Date;
}): BoardPlan {
  const { stage, enabled, real, now } = opts;
  const fillDemo = opts.fillDemo !== false;
  if (!enabled) return { mode: "start" };
  if (stage === "production") {
    const reals = realRows(newestReal(real));
    const live = hasRecent(reals, now);
    if (fillDemo) {
      const shown = reals.slice(0, BOARD_ROWS);
      const demoCycle = buildDemoCycle(now);
      const rows = [...shown, ...demoCycle.slice(0, BOARD_ROWS - shown.length)];
      return { mode: "list", rows, live, demo: rows.some((r) => r.demo), preview: false, demoCycle, reals };
    }
    if (reals.length < MIN_REAL_ROWS) return { mode: "start" };
    return { mode: "list", rows: reals.slice(0, BOARD_ROWS), live, demo: false, preview: false, demoCycle: [], reals };
  }
  const reals = realRows(real);
  return { mode: "list", rows: [...reals, ...buildDemoRows(now)], live: true, demo: true, preview: true, demoCycle: [], reals: [] };
}

/**
 * 관리자 › 실시간 현황판의 실제 접수 줄 수 안내(Phase 4h).
 * 예: '실제 접수 7건(홈페이지 2 · 직접 넣은 5) · 1건 더 있으면 예시 줄 없이 실제 접수만 보입니다 · 3건 더 있으면 실제 접수만으로 흐릅니다'
 */
export function boardCountsLine(o: { site: number; manual: number; fillDemo: boolean; rows?: number }): string {
  const rows = o.rows ?? BOARD_ROWS;
  const n = o.site + o.manual;
  const flowAt = rows + REAL_FLOW_EXTRA;
  const parts = [`실제 접수 ${n}건(홈페이지 ${o.site} · 직접 넣은 ${o.manual})`];
  if (realFlowOn(n, rows)) {
    parts.push(o.fillDemo ? "예시 줄 없이 실제 접수만으로 흐릅니다" : "실제 접수만으로 흐릅니다");
    return parts.join(" · ");
  }
  if (o.fillDemo) {
    parts.push(n < rows ? `${rows - n}건 더 있으면 예시 줄 없이 실제 접수만 보입니다` : "예시 줄 없이 실제 접수만 보입니다");
  } else {
    parts.push(n < MIN_REAL_ROWS ? `${MIN_REAL_ROWS - n}건 더 있으면 견적 시작 카드 대신 목록이 보입니다` : "실제 접수만 보입니다");
  }
  parts.push(`${flowAt - n}건 더 있으면 실제 접수만으로 흐릅니다`);
  return parts.join(" · ");
}

/** production 목록에 새 실제 줄을 더한다: 실제 줄은 최신순으로 맨 위, 예시 줄은 그 아래에서 남는 칸만큼. 같은 줄은 한 번만 */
export function mergeRealRows(visible: BoardRow[], added: QuoteBoardItem[], rows = BOARD_ROWS): BoardRow[] {
  const known = new Map(visible.filter((r) => !r.demo).map((r) => [r.id, r] as const));
  for (const it of added) if (!known.has(it.id)) known.set(it.id, { ...it, demo: false, time_variant: "board" });
  const reals = realRows(newestReal([...known.values()])).slice(0, rows);
  const demos = visible.filter((r) => r.demo).slice(0, rows - reals.length);
  return [...reals, ...demos];
}

/** 화면의 머리줄 글자 */
export const BOARD_HEAD = {
  live: "지금도 견적 신청이 들어오고 있습니다",
  recent: "최근 견적 접수 현황",
} as const;
/** production 목록 아래 안내 한 줄(예시 줄이 있을 때) */
export const BOARD_NOTE = "‘예시’ 표시 줄은 화면 이해를 돕기 위한 예시입니다. 실제 접수는 맨 위에 보입니다.";

/** 24시간 안에 실제 접수가 있는가(예시 줄은 세지 않는다) */
export function hasRecent(rows: (Pick<BoardRow, "created_at"> & { demo?: boolean })[], now: Date): boolean {
  return rows.some((r) => {
    if (r.demo || !r.created_at) return false;
    const d = now.getTime() - new Date(r.created_at).getTime();
    return d >= 0 && d <= LIVE_WINDOW_MS;
  });
}

/** production 의 NEW: 10분 안에 실제로 들어온 요청에만 */
export function isFresh(createdAt: string, now: Date): boolean {
  if (!createdAt) return false;
  const d = now.getTime() - new Date(createdAt).getTime();
  return d >= 0 && d <= NEW_WINDOW_MS;
}

/** 예시 행의 상태 넘김: 견적접수 → 상담진행까지만 */
export function advanceDemoStatus(s: RequestStatus): RequestStatus {
  return s === "pending" ? "quote" : s;
}
