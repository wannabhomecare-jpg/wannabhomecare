import type { QuoteBoardItem } from "@/types/database";

/**
 * 메인 첫 화면 오른쪽의 견적 현황(Phase 7c — 대표님 승인 2026-12-17).
 *
 * - 숫자 카드: "지금까지 홈페이지로 받은 견적 문의 N건" + [30초 무료 견적].
 *   N = 홈페이지 견적 폼으로 들어온 실제 견적 수. 시험 번호(010-0000-0000 · 격리 시험의 010-0000-0001),
 *   '실제 문의 아님'으로 표시한 견적, 직접 넣은 줄은 빼고 센다. 시작값을 더하거나 반올림하거나 '+' 를 붙이지 않는다.
 * - 목록: 가장 새 실제 접수가 48시간 안일 때만 보인다. 7일이 지난 줄은 빼고 최신순 최대 8줄.
 *   이때 숫자는 목록 위에 한 줄로 작게 붙는다. 48시간 안 접수가 없으면 목록 대신 숫자 카드만.
 * - 목록에 들어가는 줄: 홈페이지로 들어온 실제 견적만(노출중 · 시험 번호 아님 · 실제 문의 아님 아님). 직접 넣은 줄은 넣지 않는다.
 * - N 이 0 이면 숫자 대신 견적 시작 카드. 관리자가 '실시간 목록 보이기'를 끄면 숫자 카드와 목록이 모두 숨고 견적 시작 카드만.
 * - 숫자와 줄은 60초마다 함께 새로 읽는다(/api/board). 만든 줄(이름 · 지역 · 서비스 · 상태 · 시각)은 어디에도 없다.
 */
export type BoardRow = QuoteBoardItem;

/** 공개 화면이 읽는 값: 목록 줄(7일 안 · 최신순 · 최대 8)과 홈페이지 견적 수 */
export type BoardData = { rows: BoardRow[]; total: number };

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** 보이는 줄 수 */
export const BOARD_ROWS = 8;
/** 목록을 보이는 조건: 가장 새 실제 접수가 이 시간 안 */
export const LIST_WINDOW_MS = 48 * HOUR;
/** 목록에 넣는 줄: 접수한 지 이 시간 안 */
export const ROW_MAX_AGE_MS = 7 * DAY;
/** NEW 표시: 접수한 지 1시간 안인 줄만 */
export const NEW_WINDOW_MS = 60 * MIN;
/** 새 접수 · 숫자를 다시 읽는 간격 */
export const REFRESH_MS = 60_000;
/** 실시간 현황판이 1줄씩 위로 올라오는 간격 (1초) */
export const TICK_MS = 1_000;

/** 머리말 — '지금도 신청이 들어오고 있다'는 뜻의 문장은 쓰지 않는다 */
export const BOARD_HEAD = "최근 견적 접수 현황";

/** 관리자 '실제 접수 직접 넣기'를 내린 뒤의 안내 한 줄(Phase 7c). 전에 넣은 줄은 DB 에 그대로 두고 공개 화면에만 내보내지 않는다 */
export const MANUAL_RETIRED = "이제 홈페이지 목록에는 홈페이지로 들어온 실제 견적만 보입니다. 따로 넣지 않으셔도 됩니다.";

/** 숫자에서 빼는 시험 번호(숫자만): 시험 번호 010-0000-0000 · 격리 시험 번호 010-0000-0001 */
export const NOT_COUNTED_PHONES = ["01000000000", "01000000001"] as const;

/** 1234 → '1,234'. 서버 · 브라우저가 같은 글자를 내도록 직접 바꾼다(반올림 · 줄임 없음) */
export function formatCount(n: number): string {
  return String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** 숫자 카드 · 숫자 한 줄의 글자 */
export function totalText(n: number): string {
  return `지금까지 홈페이지로 받은 견적 문의 ${formatCount(n)}건`;
}

/** 같은 id 는 한 번만 · 접수 시각 최신순 · 최대 rows 줄 */
export function newestRows(items: QuoteBoardItem[], rows = BOARD_ROWS): BoardRow[] {
  const seen = new Set<string>();
  return [...items]
    .filter((it) => Number.isFinite(Date.parse(it.created_at)))
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .filter((it) => (seen.has(it.id) ? false : (seen.add(it.id), true)))
    .slice(0, rows);
}

/** 목록에 넣을 줄: 접수한 지 7일 안(7일째 그 시각까지 포함) · 최신순 · 같은 id 한 번 · 최대 8줄 */
export function boardRows(items: QuoteBoardItem[], now: Date, rows = BOARD_ROWS): BoardRow[] {
  const since = now.getTime() - ROW_MAX_AGE_MS;
  return newestRows(
    items.filter((it) => Date.parse(it.created_at) >= since),
    rows,
  );
}

export type BoardView = { mode: "list"; rows: BoardRow[]; total: number } | { mode: "count"; total: number } | { mode: "start" };

/**
 * 지금 무엇을 보일까.
 * - 가장 새 줄이 48시간 안(48시간째 그 시각까지 포함): 목록 + 숫자 한 줄
 * - 아니고 N 이 1 이상: 숫자 카드만
 * - N 이 0: 견적 시작 카드
 */
export function boardView(data: BoardData, now: Date): BoardView {
  const rows = boardRows(data.rows ?? [], now);
  const total = Number.isInteger(data.total) && data.total > 0 ? data.total : 0;
  if (rows.length > 0 && now.getTime() - Date.parse(rows[0].created_at) <= LIST_WINDOW_MS) return { mode: "list", rows, total };
  if (total > 0) return { mode: "count", total };
  return { mode: "start" };
}

/** 관리자가 목록을 껐으면 숫자 카드와 목록 모두 숨긴다(견적 시작 카드만) */
export function planBoard(o: { enabled: boolean; data: BoardData; now: Date }): BoardView | { mode: "off" } {
  if (!o.enabled) return { mode: "off" };
  return boardView(o.data, o.now);
}

/** 접수한 지 1시간 안인가(NEW 표시). 미래 시각은 아니다 */
export function isFresh(createdAt: string, now: Date): boolean {
  const t = Date.parse(createdAt);
  if (!Number.isFinite(t)) return false;
  const d = now.getTime() - t;
  return d >= 0 && d <= NEW_WINDOW_MS;
}

/** 홈페이지 견적 수에 들어가는 접수인가 — DB 뷰 quote_request_count 와 같은 규칙(시험 번호 2개 · 실제 문의 아님은 뺀다) */
export function countsAsQuote(r: { phone: string | null; not_real?: boolean | null }): boolean {
  const digits = (r.phone ?? "").replace(/\D/g, "");
  return !r.not_real && !(NOT_COUNTED_PHONES as readonly string[]).includes(digits);
}

/** 홈페이지 견적 접수 한 줄(서버 키로 읽은 모양). 공개 목록 뷰 quote_request_board 와 같은 규칙을 시험에서 확인하는 데 쓴다 */
export type QuoteLike = BoardRow & { phone: string | null; not_real?: boolean | null; visible_on_board: boolean };

/**
 * 홈페이지 접수로 공개 화면 값을 만든다 — DB 뷰 두 개(quote_request_board · quote_request_count)와 같은 규칙.
 * 줄: 노출중 · 숫자에 들어가는 접수 · 7일 안 · 최신순 · 최대 8. 숫자: 숫자에 들어가는 접수 전부(기간 · 노출과 상관없음).
 * 직접 넣은 줄은 받지 않는다(다른 표다).
 */
export function boardDataFrom(quotes: QuoteLike[], now: Date): BoardData {
  const counted = quotes.filter(countsAsQuote);
  const rows = boardRows(
    counted
      .filter((q) => q.visible_on_board)
      .map((q) => ({ id: q.id, masked_name: q.masked_name, region: q.region, service_label: q.service_label, status: q.status, created_at: q.created_at })),
    now,
  );
  return { rows, total: counted.length };
}

/** 관리자 미리보기의 안내: 지금 메인에 무엇이 보이는지 */
export function shownLine(view: BoardView | { mode: "off" }): string {
  switch (view.mode) {
    case "off":
      return "목록을 꺼 두어 메인에는 견적 시작 카드가 보입니다";
    case "start":
      return "홈페이지 견적이 아직 없어 메인에는 견적 시작 카드가 보입니다";
    case "count":
      return `48시간 안 접수가 없어 메인에는 숫자 카드만 보입니다(${formatCount(view.total)}건)`;
    case "list":
      return `메인에 목록 ${view.rows.length}줄과 숫자(${formatCount(view.total)}건)가 보입니다`;
  }
}
