/**
 * 인스타그램 연결 시도 기록(Phase 4g) — 순수 함수. 저장 · 읽기는 store.ts 의 recordAttempt · readAttempts.
 * 남기는 것: 시각 · 단계 · 오류 종류 · 시작한 곳(관리자 · 링크) · 브라우저 묶음(카카오톡 · 브라우저 · 미리보기).
 * 남기지 않는 것: 토큰 · 코드 · state · 링크 값 · 링크 해시 · 주소 · IP · 기기 정보.
 */
import { formatMonthDayHM } from "@/lib/time";

export const ATTEMPT_STAGES = [
  "link_open",
  "link_closed",
  "start",
  "cancelled",
  "bad_state",
  "unconfigured",
  "exchange_failed",
  "account_failed",
  "no_account",
  "other_account",
  "connected",
] as const;
export type AttemptStage = (typeof ATTEMPT_STAGES)[number];
export type AttemptVia = "admin" | "link";
export type AttemptRow = { created_at: string; stage: AttemptStage; via: AttemptVia | null; detail: string | null };

/** 메타 로그인 화면에서 돌아올 수 있는 시간(연결 표시 15분과 같다) */
export const RETURN_WINDOW_MS = 15 * 60 * 1000;
/** 줄을 남겨 두는 날 수 */
export const KEEP_DAYS = 90;

/** 남길 수 있는 종류 이름(메타 오류 종류 · 브라우저 묶음 · 링크 상태). 그 밖은 'other' */
const DETAIL_KINDS = new Set(["token", "permission", "rate", "account", "network", "invalid", "other", "unconfigured", "kakao", "browser", "preview", "expired", "used"]);

/** DB 에 넣을 수 있는 짧은 오류 종류만(예: token:190/463). 종류 이름은 정한 것만, 뒤는 메타 오류 숫자만 */
export function cleanDetail(detail: string | null | undefined): string | null {
  if (detail == null || detail === "") return null;
  const [kind, code, ...rest] = detail.slice(0, 40).split(":");
  if (!DETAIL_KINDS.has(kind)) return "other";
  return code !== undefined && rest.length === 0 && /^[0-9]{1,6}(\/[0-9]{1,8})?$/.test(code) ? `${kind}:${code}` : kind;
}

/** 링크를 연 브라우저 묶음: 카카오톡 링크 미리보기(봇) · 카카오톡 안 브라우저 · 그 밖의 브라우저 */
export function browserKind(userAgent: string | null | undefined): "preview" | "kakao" | "browser" {
  const ua = userAgent ?? "";
  if (/kakaotalk-scrap|facebookexternalhit|bot\b|crawler|spider|preview/i.test(ua)) return "preview";
  if (/KAKAOTALK/i.test(ua)) return "kakao";
  return "browser";
}

const ERROR_KIND: Record<string, string> = {
  token: "권한 값이 맞지 않습니다",
  permission: "권한이 없습니다",
  rate: "메타 호출이 많습니다",
  account: "계정을 찾지 못했습니다",
  network: "메타에 연결하지 못했습니다",
  invalid: "메타가 보낸 값이 다릅니다",
  unconfigured: "토큰 암호화 값이 없습니다",
};

function errorWords(detail: string | null): string {
  if (!detail) return "";
  const [kind, code] = detail.split(":");
  const words = ERROR_KIND[kind] ?? "알 수 없는 오류입니다";
  return code ? ` · ${words}(메타 코드 ${code})` : ` · ${words}`;
}

/** 한 줄을 쉬운 말로 */
export function describeAttempt(row: AttemptRow): string {
  const from = row.via === "link" ? "연결 링크에서" : row.via === "admin" ? "관리자 화면에서" : "";
  switch (row.stage) {
    case "link_open":
      return row.detail === "kakao"
        ? "카카오톡 안에서 연결 링크를 열었습니다"
        : row.detail === "preview"
          ? "카카오톡 미리보기가 연결 링크를 읽었습니다(사람이 연 것이 아닙니다)"
          : "브라우저에서 연결 링크를 열었습니다";
    case "link_closed":
      return row.detail === "used" ? "이미 쓴 연결 링크를 열었습니다" : "기간이 끝난 연결 링크를 열었습니다";
    case "start":
      return `${from ? `${from} ` : ""}메타 로그인 화면으로 보냈습니다`;
    case "cancelled":
      return "메타 화면에서 허용하지 않고 돌아왔습니다";
    case "bad_state":
      return "연결 확인 값이 맞지 않거나 15분이 지났습니다";
    case "unconfigured":
      return "메타 앱 값이 없어 연결하지 못했습니다";
    case "exchange_failed":
      return `메타가 연결을 받아 주지 않았습니다${errorWords(row.detail)}`;
    case "account_failed":
      return `메타에서 계정을 확인하지 못했습니다${errorWords(row.detail)}`;
    case "no_account":
      return "메타 계정 목록에 인스타그램 계정이 없습니다";
    case "other_account":
      return "메타 계정 목록에 wannab.homecare 없음";
    case "connected":
      return "연결됐습니다";
  }
}

export type AttemptLine = { at: string; time: string; text: string; stage: AttemptStage | "no_return" | "waiting" };

/**
 * '마지막 연결 시도' 한 줄. 링크 열기는 시도가 아니다(그것뿐이면 그것을 보인다).
 * 마지막이 '메타 로그인 화면으로 보냄'이고 15분이 지나도 돌아온 기록이 없으면 '메타 화면에서 돌아오지 않았습니다'.
 */
export function lastAttempt(rows: AttemptRow[], now = new Date()): AttemptLine | null {
  const sorted = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const attempt = sorted.find((r) => r.stage !== "link_open" && r.stage !== "link_closed");
  const row = attempt ?? sorted.find((r) => r.stage !== "link_open" || r.detail !== "preview") ?? sorted[0];
  if (!row) return null;
  const line = (stage: AttemptLine["stage"], text: string): AttemptLine => ({ at: row.created_at, time: formatMonthDayHM(row.created_at), text, stage });
  if (row.stage === "start") {
    const age = now.getTime() - new Date(row.created_at).getTime();
    return age > RETURN_WINDOW_MS
      ? line("no_return", `${describeAttempt(row)} · 메타 화면에서 돌아오지 않았습니다`)
      : line("waiting", `${describeAttempt(row)} · 메타 화면에서 돌아오기를 기다립니다`);
  }
  return line(row.stage, describeAttempt(row));
}

/** 최근 기록 목록(새것부터) */
export function attemptLines(rows: AttemptRow[], limit = 8): { at: string; time: string; text: string; stage: AttemptStage }[] {
  return [...rows]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, limit)
    .map((r) => ({ at: r.created_at, time: formatMonthDayHM(r.created_at), text: describeAttempt(r), stage: r.stage }));
}
