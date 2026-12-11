import type { QuoteBoardItem } from "@/types/database";

/**
 * 메인 첫 화면의 '최근 견적 접수 현황' — 실제 접수만 보인다(Phase 4j).
 * 보이는 줄 = 공개 목록에 노출중인 실제 견적 + 관리자가 직접 넣은 실제 문의, 최신순 최대 8줄.
 * 만든 줄(이름 · 지역 · 서비스 · 상태 · 시각)은 어디에도 없다. 줄이 하나도 없으면 목록 상자를 숨긴다.
 */
export type BoardRow = QuoteBoardItem;

const MIN = 60_000;

/** 보이는 줄 수 */
export const BOARD_ROWS = 8;
/** NEW 표시: 접수한 지 1시간 안인 줄만 */
export const NEW_WINDOW_MS = 60 * MIN;
/** 새 접수가 있는지 다시 읽는 간격 */
export const REFRESH_MS = 60_000;

/** 머리말 — '지금도 신청이 들어오고 있다'는 뜻의 문장은 쓰지 않는다 */
export const BOARD_HEAD = "최근 견적 접수 현황";

/** 같은 id 는 한 번만 · 접수 시각 최신순 · 최대 rows 줄 */
export function newestRows(items: QuoteBoardItem[], rows = BOARD_ROWS): BoardRow[] {
  const seen = new Set<string>();
  return [...items]
    .filter((it) => Number.isFinite(Date.parse(it.created_at)))
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .filter((it) => (seen.has(it.id) ? false : (seen.add(it.id), true)))
    .slice(0, rows);
}

export type BoardPlan = { mode: "list"; rows: BoardRow[] } | { mode: "start" };

/**
 * 목록을 켜 두었으면 목록 부품을 놓는다(실제 줄은 0 ~ 8개). 줄이 하나도 없으면 부품이 상자 대신 견적 시작 카드를 그린다(빈 상자 · 채우기 줄 없음) —
 * 부품은 그대로 붙어 있어서 60초마다 새 접수를 읽고, 생기면 목록으로 바뀐다. 목록을 껐으면 견적 시작 카드만.
 */
export function planBoard(opts: { enabled: boolean; real: QuoteBoardItem[] }): BoardPlan {
  if (!opts.enabled) return { mode: "start" };
  return { mode: "list", rows: newestRows(opts.real) };
}

/** 접수한 지 1시간 안인가(NEW 표시). 미래 시각은 아니다 */
export function isFresh(createdAt: string, now: Date): boolean {
  const t = Date.parse(createdAt);
  if (!Number.isFinite(t)) return false;
  const d = now.getTime() - t;
  return d >= 0 && d <= NEW_WINDOW_MS;
}

/** 관리자 화면의 한 줄 안내: 최근 60일 실제 접수 수와 출처 */
export function boardCountsLine(o: { site: number; manual: number }): string {
  return `실제 접수 ${o.site + o.manual}건(홈페이지 ${o.site} · 직접 넣은 ${o.manual})`;
}

/** 관리자 미리보기의 안내: 지금 메인에 보이는 줄 수와 출처 */
export function shownCountsLine(o: { site: number; manual: number }): string {
  const n = o.site + o.manual;
  return n === 0 ? "지금 보이는 줄이 없습니다" : `지금 보이는 줄 ${n}개(홈페이지 접수 ${o.site} · 직접 넣은 ${o.manual})`;
}
