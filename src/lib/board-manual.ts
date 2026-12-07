/**
 * 실제 접수 직접 넣기(Phase 4h 3단계) — 규칙(순수 함수, 관리자 화면 · 서버 · 시험이 함께 쓴다).
 *
 * 전화 · 카카오톡 등으로 실제로 받은 문의를 관리자가 한 줄씩 넣는다. 홈페이지 접수 목록에 실제 접수로 보인다.
 * - 받는 값: 서비스(청소면 청소 형태) · 시/도 · 시/군/구 · 성 한 글자 · 받은 날짜와 시각 · 상태 · 받은 경로.
 * - 전체 이름 · 전화번호 · 동 · 상세 주소 · 메모는 받지 않는다(칸도 열도 없다).
 * - 받은 경로는 관리자만 본다. 공개 목록에는 가린 이름 · 시/구 · 서비스 · 상태 · 시각만 나간다(manualBoardItem).
 * - 한 번에 한 줄씩만 넣는다. 여러 줄 넣기 · 자동 채우기 · 무작위 만들기는 없다.
 * - 받은 시각은 지금보다 뒤일 수 없고 60일보다 오래될 수 없다. 기본값 없이 직접 고른다(지금 시각으로 저절로 넣지 않는다).
 */
import { boardServiceLabel, CLEAN_TYPES, QUOTE_SERVICES, type QuoteService } from "@/lib/quote";
import { isValidRegion } from "@/lib/regions-kr";
import { STATUS_ORDER, type QuoteBoardItem, type RequestStatus } from "@/types/database";

export const MANUAL_CHANNELS = [
  { value: "phone", label: "전화" },
  { value: "kakao", label: "카카오톡" },
  { value: "naver", label: "네이버" },
  { value: "other", label: "기타" },
] as const;
export type ManualChannel = (typeof MANUAL_CHANNELS)[number]["value"];
export const MANUAL_CHANNEL_LABEL: Record<ManualChannel, string> = Object.fromEntries(MANUAL_CHANNELS.map((c) => [c.value, c.label])) as Record<
  ManualChannel,
  string
>;

/** 홈페이지 목록에 보이는 기간(홈페이지 접수 · 직접 넣은 접수 모두) */
export const BOARD_MAX_AGE_DAYS = 60;
/** 기기 시계 차이로 '지금'을 넣었는데 미래로 보이는 일을 막는 여유 */
export const FUTURE_SLACK_MS = 2 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
const KST = 9 * 60 * 60 * 1000;

export const MANUAL_GUIDE = "전화 · 카카오톡 등으로 실제로 받은 문의만 넣어 주세요. 홈페이지 목록에 실제 접수로 보입니다.";

/** 화면 칸에서 오는 값(모두 글자) */
export type ManualEntryInput = {
  service: string;
  cleanType?: string | null;
  sido: string;
  sigungu: string;
  surname: string;
  /** 'YYYY-MM-DDTHH:mm' — 한국 시각(datetime-local 칸) */
  receivedAt: string;
  status: string;
  channel: string;
};

/** 확인을 마친 값 */
export type ManualEntry = {
  service: QuoteService;
  cleanType: string | null;
  sido: string;
  sigungu: string;
  surname: string;
  /** ISO 시각 */
  receivedAt: string;
  status: RequestStatus;
  channel: ManualChannel;
};

export type ManualField = "service" | "cleanType" | "region" | "surname" | "receivedAt" | "status" | "channel";
export type ManualErrors = Partial<Record<ManualField, string>>;

/** DB 줄(board_manual_entries) — 관리자 화면에 보내는 모양 */
export type ManualEntryRow = {
  id: string;
  service: string;
  clean_type: string | null;
  sido: string;
  sigungu: string;
  surname: string;
  received_at: string;
  status: string;
  channel: string;
};

/** 한국 시각 'YYYY-MM-DDTHH:mm' → ISO. 모양이 다르거나 없는 날짜(2월 30일 등)면 null */
export function kstLocalToIso(v: string): string | null {
  const s = (v ?? "").trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(s);
  if (!m) return null;
  const ms = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00+09:00`);
  if (Number.isNaN(ms)) return null;
  const iso = new Date(ms).toISOString();
  return isoToKstLocal(iso) === s ? iso : null;
}

/** ISO → 한국 시각 'YYYY-MM-DDTHH:mm'(datetime-local 칸에 넣는 모양) */
export function isoToKstLocal(iso: string | number | Date): string {
  const ms = typeof iso === "string" ? Date.parse(iso) : new Date(iso).getTime();
  return new Date(ms + KST).toISOString().slice(0, 16);
}

/** 받은 시각 칸의 최소 · 최대(한국 시각) */
export function receivedBounds(now: Date = new Date()): { min: string; max: string } {
  return { min: isoToKstLocal(now.getTime() - BOARD_MAX_AGE_DAYS * DAY), max: isoToKstLocal(now) };
}

const SURNAME_RE = /^[가-힣]$/u;
const CLEAN_TYPE_LABELS: readonly string[] = CLEAN_TYPES.map((c) => c.label);

/** 넣을 값 확인. 틀린 칸마다 쉬운 말 한 문장 */
export function checkManualEntry(input: ManualEntryInput, now: Date = new Date()): { ok: true; value: ManualEntry } | { ok: false; errors: ManualErrors } {
  const errors: ManualErrors = {};
  const service = String(input?.service ?? "");
  if (!(QUOTE_SERVICES as readonly string[]).includes(service)) errors.service = "서비스를 골라 주세요.";
  const rawClean = String(input?.cleanType ?? "").trim();
  let cleanType: string | null = null;
  if (service === "clean" && rawClean) {
    if (CLEAN_TYPE_LABELS.includes(rawClean)) cleanType = rawClean;
    else errors.cleanType = "청소 형태를 다시 골라 주세요.";
  }
  const sido = String(input?.sido ?? "");
  const sigungu = String(input?.sigungu ?? "");
  if (!isValidRegion(sido, sigungu)) errors.region = "시/도와 시/군/구를 골라 주세요.";
  const surname = String(input?.surname ?? "").trim();
  if (!SURNAME_RE.test(surname)) errors.surname = "성을 한 글자로 적어 주세요. 예: 김";
  const iso = kstLocalToIso(String(input?.receivedAt ?? ""));
  if (!iso) errors.receivedAt = "받은 날짜와 시각을 넣어 주세요.";
  else if (Date.parse(iso) > now.getTime() + FUTURE_SLACK_MS) errors.receivedAt = "지금보다 뒤의 시각은 넣을 수 없습니다.";
  else if (Date.parse(iso) < now.getTime() - BOARD_MAX_AGE_DAYS * DAY) errors.receivedAt = `${BOARD_MAX_AGE_DAYS}일보다 오래된 문의는 넣을 수 없습니다.`;
  const status = String(input?.status ?? "");
  if (!(STATUS_ORDER as readonly string[]).includes(status)) errors.status = "상태를 골라 주세요.";
  const channel = String(input?.channel ?? "");
  if (!MANUAL_CHANNELS.some((c) => c.value === channel)) errors.channel = "받은 경로를 골라 주세요.";
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      service: service as QuoteService,
      cleanType,
      sido,
      sigungu,
      surname,
      receivedAt: iso as string,
      status: status as RequestStatus,
      channel: channel as ManualChannel,
    },
  };
}

/** 확인한 값 → DB 에 넣는 열 */
export function manualEntryColumns(v: ManualEntry) {
  return {
    service: v.service,
    clean_type: v.service === "clean" ? v.cleanType : null,
    sido: v.sido,
    sigungu: v.sigungu,
    surname: v.surname,
    received_at: v.receivedAt,
    status: v.status,
    channel: v.channel,
  };
}

/** 공개 목록 한 줄(공개 뷰 board_manual_board 와 같은 6개 열). 받은 경로는 넣지 않는다 */
export function manualBoardItem(row: Pick<ManualEntryRow, "id" | "service" | "clean_type" | "sido" | "sigungu" | "surname" | "received_at" | "status">): QuoteBoardItem {
  return {
    id: row.id,
    masked_name: `${row.surname}○○`,
    region: `${row.sido} ${row.sigungu}`,
    service_label: boardServiceLabel(row.service, row.clean_type),
    status: row.status as RequestStatus,
    created_at: row.received_at,
  };
}

/**
 * 홈페이지 접수 + 직접 넣은 접수 → 공개 목록의 실제 줄.
 * 최근 60일 안 · 최신순 · 같은 id 는 한 번만 · 최대 limit 줄.
 */
export function mergeBoardItems(lists: QuoteBoardItem[][], opts: { now?: Date; limit?: number; maxAgeDays?: number } = {}): QuoteBoardItem[] {
  const now = (opts.now ?? new Date()).getTime();
  const limit = opts.limit ?? 40;
  const since = now - (opts.maxAgeDays ?? BOARD_MAX_AGE_DAYS) * DAY;
  const seen = new Set<string>();
  return lists
    .flat()
    .filter((it) => {
      const t = Date.parse(it.created_at);
      return Number.isFinite(t) && t >= since;
    })
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .filter((it) => (seen.has(it.id) ? false : (seen.add(it.id), true)))
    .slice(0, limit);
}

/** 관리자 목록의 받은 시각 글자: '12월 5일 14:30'(한국 시각) */
export function manualWhenText(iso: string): string {
  const d = new Date(Date.parse(iso) + KST);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${hh}:${mm}`;
}

/** 홈페이지 목록에 보이는 기간 안인가(60일) */
export function inBoardWindow(iso: string, now: Date = new Date()): boolean {
  return Date.parse(iso) >= now.getTime() - BOARD_MAX_AGE_DAYS * DAY;
}
