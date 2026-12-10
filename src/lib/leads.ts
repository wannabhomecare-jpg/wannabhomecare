/**
 * 바로 답하기(Phase 4c 2단계) — 순수 함수.
 * 답장 문구 · 문자 주소 · 접수 후 지난 시간 · 첫 연락까지 걸린 시간(중앙값).
 */
import { areaLabel } from "@/lib/push/content";
import { airconSummary, boardServiceLabel, OTHER_OPTION, QUOTE_SERVICE_LABEL, type AirconUnit, type QuoteService } from "@/lib/quote";
import { formatDateTimeYMDHM } from "@/lib/time";

// ---------------------------------------------------------------- 답장 문구

export type ReplyTemplate = { id: string; name: string; body: string };
export type ReplyTemplates = { templates: ReplyTemplate[]; customized: boolean };

export const MAX_TEMPLATES = 6;
export const TEMPLATE_NAME_MAX = 20;
export const TEMPLATE_BODY_MAX = 300;
export const PLACEHOLDERS = ["{성함}", "{서비스}", "{지역}", "{평수}", "{날짜}"] as const;

/** 기본 문구 3개(대표님이 고쳐 쓰도록 둔 자리) */
export const DEFAULT_TEMPLATES: ReplyTemplate[] = [
  {
    id: "first",
    name: "첫 인사",
    body: "안녕하세요, 워너비홈케어입니다. {성함}님이 남겨 주신 {서비스} 견적 문의를 확인했습니다. 통화 괜찮으신 시간을 알려 주시면 그때 연락드리겠습니다.",
  },
  {
    id: "missed",
    name: "전화가 안 될 때",
    body: "안녕하세요, 워너비홈케어입니다. {서비스} 견적 문의로 전화드렸는데 연결되지 않아 문자 남깁니다. 편하신 시간에 전화나 문자 주세요.",
  },
  {
    id: "after",
    name: "작업 후 인사",
    body: "안녕하세요, 워너비홈케어입니다. {서비스} 작업을 마쳤습니다. 살펴보시고 불편한 점이 있으면 편하게 말씀해 주세요. 이용해 주셔서 감사합니다.",
  },
];

/** site_content("reply_templates") 값 → 쓸 수 있는 문구(모양이 틀린 것은 버린다). 없으면 기본 문구 */
export function normalizeTemplates(v: unknown): ReplyTemplates {
  // 값이 없거나 { reset: true }(기본 문구로 되돌림)면 기본 문구
  const list = v && typeof v === "object" ? (v as { templates?: unknown }).templates : undefined;
  if (!Array.isArray(list)) return { templates: DEFAULT_TEMPLATES, customized: false };
  const out: ReplyTemplate[] = [];
  const ids = new Set<string>();
  for (const t of list) {
    if (!t || typeof t !== "object") continue;
    const { id, name, body } = t as Record<string, unknown>;
    if (typeof id !== "string" || !/^[a-z0-9-]{1,40}$/.test(id) || ids.has(id)) continue;
    if (typeof name !== "string" || !name.trim() || name.trim().length > TEMPLATE_NAME_MAX) continue;
    if (typeof body !== "string" || !body.trim() || body.length > TEMPLATE_BODY_MAX) continue;
    ids.add(id);
    out.push({ id, name: name.trim(), body });
    if (out.length === MAX_TEMPLATES) break;
  }
  return { templates: out, customized: true };
}

/** 저장 전 확인: 오류 문장 또는 null */
export function templatesError(list: { name: string; body: string }[]): string | null {
  if (list.length > MAX_TEMPLATES) return `문구는 ${MAX_TEMPLATES}개까지 둘 수 있습니다.`;
  for (const [i, t] of list.entries()) {
    const n = i + 1;
    if (!t.name.trim()) return `${n}번째 문구의 이름을 적어 주세요.`;
    if (t.name.trim().length > TEMPLATE_NAME_MAX) return `${n}번째 문구의 이름은 ${TEMPLATE_NAME_MAX}자까지입니다.`;
    if (!t.body.trim()) return `${n}번째 문구의 내용을 적어 주세요.`;
    if (t.body.length > TEMPLATE_BODY_MAX) return `${n}번째 문구는 ${TEMPLATE_BODY_MAX}자까지입니다(지금 ${t.body.length}자).`;
  }
  return null;
}

export type ReplyVars = { 성함: string; 서비스: string; 지역: string; 평수: string; 날짜: string };

/** 견적 행 → 문구에 넣을 값 */
export function replyVars(r: {
  customer_name: string;
  service: string;
  clean_type: string | null;
  sido: string;
  sigungu: string;
  area: string | null;
  preferred_date: string | null;
}): ReplyVars {
  return {
    성함: r.customer_name.trim(),
    서비스: boardServiceLabel(r.service, r.clean_type),
    지역: `${r.sido} ${r.sigungu}`.trim(),
    평수: areaLabel(r.area) ?? (r.area ?? "").trim(),
    날짜: (r.preferred_date ?? "").trim(),
  };
}

/** 미리보기용 '예시' 값 */
export const EXAMPLE_VARS: ReplyVars = { 성함: "김예시", 서비스: "입주청소", 지역: "서울 강남구", 평수: "34평", 날짜: "12월 20일" };

/** 값이 빈 자리를 잠깐 표시하는 글자(정리한 뒤 남지 않는다) */
const EMPTY_MARK = "\u0000";

/**
 * {성함} 같은 자리를 채운다. 모르는 자리({전화} 등)와 값이 빈 자리는 그대로 둔다.
 * 예외: {평수}는 비어 있을 수 있다(에어컨청소 · 줄눈 · 탄성코트는 평수를 묻지 않는다, 2026-12-05).
 * 그때는 자리표시를 지우고 앞뒤를 정리한다(tidyEmpty).
 */
export function fillTemplate(body: string, vars: Partial<ReplyVars>): string {
  let emptied = false;
  const filled = body.replace(/\{([^{}]{1,10})\}/g, (whole, key: string) => {
    const v = (vars as Record<string, string | undefined>)[key];
    if (key === "평수" && typeof v === "string" && !v.trim()) {
      emptied = true;
      return EMPTY_MARK;
    }
    return typeof v === "string" && v ? v : whole;
  });
  return emptied ? tidyEmpty(filled) : filled;
}

/**
 * 지운 자리 앞뒤 정리: 빈 괄호를 없애고, 붙어 있던 쉼표 · 가운뎃점 하나(앞에 있으면 앞의 것, 없으면 뒤의 것)를 함께 지운다.
 * 남는 빈칸은 양쪽이 글자일 때만 하나 두고, 줄의 처음 · 끝이나 문장 부호 앞에서는 두지 않는다.
 */
function tidyEmpty(s: string): string {
  return s
    .replace(/[(\uFF08][ \t]*\u0000[ \t]*[)\uFF09]/g, EMPTY_MARK)
    .replace(/[ \t]*[,\uFF0C·\u30FB][ \t]*\u0000|\u0000[ \t]*[,\uFF0C·\u30FB][ \t]*/g, EMPTY_MARK)
    .replace(/[ \t]*\u0000[ \t]*/g, (m: string, off: number, str: string) => {
      // 앞에서 이미 지운 자리 표시는 없는 것으로 본다(겹친 자리)
      const before = str.slice(0, off).replaceAll(EMPTY_MARK, "");
      const after = str.slice(off + m.length);
      if (before === "" || before.endsWith("\n")) return "";
      if (after === "" || after.startsWith(EMPTY_MARK) || /^[\n.,!?)\]~:;…\u3002\uFF0C]/.test(after)) return "";
      return /[ \t]/.test(m) ? " " : "";
    });
}

// ---------------------------------------------------------------- 문자 주소

export type Platform = "ios" | "android" | "pc";

export function platformFromUA(ua: string): Platform {
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "pc";
}

/** 전화번호에서 숫자 · + 만 남긴다 */
export function dialable(phone: string): string {
  return phone.replace(/[^\d+]/g, "");
}

/**
 * 문자 앱을 여는 주소(본문을 미리 채움).
 * - 아이폰: `sms:<번호>&body=<본문>` — iOS 의 메시지 앱은 '?' 대신 '&' 로 body 를 받는다(iOS 8 부터 널리 쓰는 모양).
 * - 안드로이드: `sms:<번호>?body=<본문>` — RFC 5724(sms URI)의 모양.
 * 본문은 encodeURIComponent 로 바꾼다(띄어쓰기 %20, 줄바꿈 %0A, & · ? · # 도 바뀐다).
 */
export function smsHref(phone: string, body: string, platform: Exclude<Platform, "pc">): string {
  const to = dialable(phone);
  const text = encodeURIComponent(body.replace(/\r\n?/g, "\n"));
  return platform === "ios" ? `sms:${to}&body=${text}` : `sms:${to}?body=${text}`;
}

export function telHref(phone: string): string {
  return `tel:${dialable(phone)}`;
}

// ---------------------------------------------------------------- 지난 시간

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export type Urgency = "normal" | "soon" | "late";

/** 접수 후 지난 시간: '접수 후 12분 · 3시간 · 2일'. 30분부터 'soon', 3시간부터 'late' */
export function elapsed(createdAt: string | Date, now: Date = new Date()): { label: string; urgency: Urgency } {
  const ms = Math.max(0, now.getTime() - new Date(createdAt).getTime());
  const label =
    ms < HOUR ? `접수 후 ${Math.floor(ms / MIN)}분` : ms < DAY ? `접수 후 ${Math.floor(ms / HOUR)}시간` : `접수 후 ${Math.floor(ms / DAY)}일`;
  const urgency: Urgency = ms >= 3 * HOUR ? "late" : ms >= 30 * MIN ? "soon" : "normal";
  return { label, urgency };
}

/** 최근 30일, 접수 후 첫 연락까지 걸린 분(중앙값). 5건 미만이면 null */
export function medianContactMinutes(rows: { created_at: string; first_contact_at: string | null }[], min = 5): number | null {
  const mins = rows
    .filter((r) => r.first_contact_at)
    .map((r) => (new Date(r.first_contact_at as string).getTime() - new Date(r.created_at).getTime()) / MIN)
    .filter((m) => Number.isFinite(m) && m >= 0)
    .sort((a, b) => a - b);
  if (mins.length < min) return null;
  const mid = Math.floor(mins.length / 2);
  const m = mins.length % 2 ? mins[mid] : (mins[mid - 1] + mins[mid]) / 2;
  return Math.round(m);
}

/** 분 → '12분' · '2시간 5분' · '1일 3시간' */
export function durationLabel(minutes: number): string {
  if (minutes < 60) return `${minutes}분`;
  if (minutes < 24 * 60) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m ? `${h}시간 ${m}분` : `${h}시간`;
  }
  const d = Math.floor(minutes / (24 * 60));
  const h = Math.floor((minutes % (24 * 60)) / 60);
  return h ? `${d}일 ${h}시간` : `${d}일`;
}

// ---------------------------------------------------------------- 답한 내용

export type AnswerRow = {
  service: string;
  clean_type: string | null;
  building_type: string | null;
  building_other: string | null;
  business_type: string | null;
  business_other: string | null;
  rooms: number | null;
  bathrooms: number | null;
  balconies: number | null;
  structure: string | null;
  extra_services: string[];
  /** 에어컨청소의 종류 · 대수(Phase 4i). 예전 견적은 없다 */
  aircon_units?: AirconUnit[] | null;
  area: string | null;
  sido: string;
  sigungu: string;
  address_detail: string;
  preferred_date: string;
  customer_name: string;
  phone: string;
  message: string | null;
};

/** 견적 상세의 '답한 내용' 줄(질문 번호 · 답). 화면과 [내용 복사]가 같은 줄을 쓴다 */
export function requestAnswers(row: AnswerRow): [string, string][] {
  const answers: [string, string][] = [["1. 서비스", QUOTE_SERVICE_LABEL[row.service as QuoteService] ?? row.service]];
  if (row.clean_type) answers.push(["2. 청소 형태", row.clean_type]);
  // 에어컨청소(Phase 4i): 서비스 다음 질문. 예전 견적(종류 칸 없음)은 이 줄이 없다
  if (row.service === "aircon" && row.aircon_units?.length) answers.push(["2. 에어컨 종류 · 대수", airconSummary(row.aircon_units)]);
  if (row.building_type)
    answers.push(["3. 건물 형태", row.building_type === OTHER_OPTION ? `기타: ${row.building_other ?? ""}` : row.building_type]);
  if (row.business_type)
    answers.push(["3-1. 업종", row.business_type === OTHER_OPTION ? `기타: ${row.business_other ?? ""}` : row.business_type]);
  if (row.rooms != null) answers.push(["4. 방", `${row.rooms}`]);
  if (row.bathrooms != null) answers.push(["5. 화장실", `${row.bathrooms}`]);
  if (row.balconies != null) answers.push(["6. 베란다", `${row.balconies}`]);
  if (row.structure) answers.push(["7. 구조", row.structure]);
  if (row.service === "clean") answers.push(["8. 함께 알아보는 견적", row.extra_services.join(", ") || "없음"]);
  // 새집증후군(Phase 4i): '컬비청소도 함께 알아보시나요?' 답. 예전 견적(질문 전)은 extra_services 가 비어 '아니오'로 보인다
  if (row.service === "newhome") answers.push(["2. 컬비청소도 함께", row.extra_services.includes("컬비청소") ? "예" : "아니오"]);
  // 에어컨청소 · 줄눈 · 탄성코트는 평수를 묻지 않는다(2026-12-05). 그 줄만 빼고 다른 번호는 그대로
  if (row.area?.trim()) answers.push(["9. 공급 평수", row.area]);
  answers.push(["10. 주소", `${row.sido} ${row.sigungu} ${row.address_detail}`]);
  answers.push(["11. 원하는 날짜", row.preferred_date]);
  answers.push(["12. 성함", row.customer_name]);
  answers.push(["12. 휴대폰", row.phone]);
  answers.push(["13. 요청사항", row.message || "없음"]);
  return answers;
}

/** [내용 복사]: 접수 시각 한 줄 + 답한 내용을 한 줄에 하나씩 */
export function answersText(answers: [string, string][], createdAt: string): string {
  return [`견적 문의 · 접수 ${formatDateTimeYMDHM(createdAt)}`, ...answers.map(([k, v]) => `${k}: ${v}`)].join("\n");
}
