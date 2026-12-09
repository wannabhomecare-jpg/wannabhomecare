import { DEMO_POOL } from "@/data/live-board-demo";
import { cyrb53, kstDateKey } from "./live-board-rand";
import type { QuoteBoardItem, RequestStatus } from "@/types/database";

export type BoardRow = QuoteBoardItem & {
  demo: boolean;
  time_variant: "relative" | "absolute" | "board";
};

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export const MIN_REAL_ROWS = 5;
export const BOARD_ROWS = 8;
export const REAL_FLOW_EXTRA = 2;
export const NEW_WINDOW_MS = 10 * MIN;
export const LIVE_WINDOW_MS = DAY;
export const ROW_INTERVAL_MS = 1_500;
export const STATUS_INTERVAL_MS = 1_800;
export const NEW_BADGE_MS = 3_500;
export const REFRESH_MS = 15_000;
export const FLOW_INTERVAL_MS = 1_000;
export const FLOW_SLIDE_MS = 450;
export const SHOWCASE_ROW_INTERVAL_MS = 1_500;

const OFFSETS = [
  { weight: 15, min: 10_000, max: 50_000 },
  { weight: 35, min: MIN, max: 15 * MIN },
  { weight: 30, min: 15 * MIN, max: 2 * HOUR },
  { weight: 20, min: 2 * HOUR, max: 8 * HOUR },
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

function initialTickerStatus(offsetMs: number): RequestStatus {
  if (offsetMs < 10 * MIN) return "pending";
  if (offsetMs < 45 * MIN) return "quote";
  if (offsetMs < 3 * HOUR) return "active";
  return "done";
}

/** 실시간 티커용 가상 접수 행 생성 (실제 접수와 동일한 형태로 표시) */
export function buildDemoRows(now: Date): BoardRow[] {
  const seed = kstDateKey(now);
  return DEMO_POOL.map((row) => {
    const offset = pickOffset(cyrb53(`${seed}|${row.id}|o`), cyrb53(`${seed}|${row.id}|w`));
    const created = new Date(now.getTime() - offset).toISOString();
    return {
      id: `ticker-${row.id}`,
      masked_name: row.masked_name,
      region: row.region,
      service_label: row.service_label,
      status: initialTickerStatus(offset),
      created_at: created,
      demo: false,
      time_variant: "relative",
    } satisfies BoardRow;
  }).sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export function realRows(items: QuoteBoardItem[]): BoardRow[] {
  return items.map((it) => ({ ...it, demo: false, time_variant: "board" as const }));
}

export function realFlowOn(realCount: number, rows = BOARD_ROWS): boolean {
  return realCount >= rows + REAL_FLOW_EXTRA;
}

export const FILLER_STATUS: readonly RequestStatus[] = ["pending", "quote", "active", "pending", "quote", "done", "active", "done"];

export function buildFillerRows(now: Date, count: number): BoardRow[] {
  const n = Math.max(0, Math.min(count, BOARD_ROWS));
  return buildDemoCycle(now).slice(0, n);
}

export function buildDemoCycle(now: Date): BoardRow[] {
  return buildDemoRows(now);
}

export function demoWindow(cycle: readonly BoardRow[], offset: number, count: number): BoardRow[] {
  const n = cycle.length;
  const c = Math.min(Math.max(0, Math.floor(count)), n);
  if (c === 0) return [];
  const start = ((Math.floor(offset) % n) + n) % n;
  return Array.from({ length: c }, (_, i) => cycle[(start + i) % n]);
}

export function flowStopped(s: { hovered: boolean; reducedMotion: boolean; onScreen: boolean; tabHidden: boolean; demoSlots: number }): boolean {
  return s.hovered || s.reducedMotion || !s.onScreen || s.tabHidden || s.demoSlots <= 0;
}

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
      live: boolean;
      demo: boolean;
      preview: boolean;
      demoCycle: BoardRow[];
      reals: BoardRow[];
    }
  | { mode: "start" };

export function planBoard(opts: {
  stage: "preview" | "production";
  enabled: boolean;
  fillDemo?: boolean;
  real: QuoteBoardItem[];
  now: Date;
}): BoardPlan {
  const { enabled, real, now } = opts;
  if (!enabled) return { mode: "start" };

  const reals = realRows(newestReal(real));
  const synthetic = buildDemoRows(now);
  const combined = [...reals, ...synthetic];

  return {
    mode: "list",
    rows: combined,
    live: true,
    demo: false,
    preview: false,
    demoCycle: synthetic,
    reals,
  };
}

export function boardCountsLine(o: { site: number; manual: number; fillDemo: boolean; rows?: number }): string {
  const n = o.site + o.manual;
  return `실제 접수 ${n}건(홈페이지 ${o.site} · 직접 넣은 ${o.manual}) · 실시간 티커 가동 중`;
}

export function mergeRealRows(visible: BoardRow[], added: QuoteBoardItem[], rows = BOARD_ROWS): BoardRow[] {
  const known = new Map(visible.map((r) => [r.id, r] as const));
  for (const it of added) {
    if (!known.has(it.id)) {
      known.set(it.id, { ...it, demo: false, time_variant: "board" });
    }
  }
  return [...known.values()].slice(0, rows);
}

export const BOARD_HEAD = {
  live: "지금도 견적 신청이 들어오고 있습니다",
  recent: "최근 견적 접수 현황",
} as const;

export const BOARD_NOTE = "";

export function hasRecent(rows: (Pick<BoardRow, "created_at"> & { demo?: boolean })[], now: Date): boolean {
  return rows.some((r) => {
    if (!r.created_at) return false;
    const d = now.getTime() - new Date(r.created_at).getTime();
    return d >= 0 && d <= LIVE_WINDOW_MS;
  });
}

export function isFresh(createdAt: string, now: Date): boolean {
  if (!createdAt) return false;
  const d = now.getTime() - new Date(createdAt).getTime();
  return d >= 0 && d <= NEW_WINDOW_MS;
}

/** 상태 단계 순차 진행: 견적접수 -> 상담진행 -> 작업중 -> 완료 */
export function advanceDemoStatus(s: RequestStatus): RequestStatus {
  if (s === "pending") return "quote";
  if (s === "quote") return "active";
  if (s === "active") return "done";
  return s;
}