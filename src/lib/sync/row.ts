/**
 * 견적 요청 한 건 → 시트 한 줄 · 알림 메일. 화면에 보이는 이름을 그대로 쓴다.
 * 순수 함수만 둔다(테스트에서 바로 부른다).
 */
import { airconSummary, OTHER_OPTION, QUOTE_SERVICE_LABEL, type QuoteService } from "../quote";
import { STATUS_LABEL, type QuoteRequest, type RequestStatus } from "../../types/database";

export const SHEET_TAB = "견적 문의";

/** 시트 머리글. 맨 앞 셋은 고정(접수 시각 · 접수 번호 · 상태) */
export const SHEET_HEADERS = [
  "접수 시각(한국 시간)",
  "접수 번호",
  "상태",
  "서비스",
  "에어컨 종류 · 대수",
  "청소 형태",
  "건물 형태",
  "업종",
  "방",
  "화장실",
  "베란다",
  "구조",
  "함께 알아보는 견적",
  "공급 평수",
  "시·도",
  "시·군·구",
  "나머지 주소",
  "원하는 날짜",
  "성함",
  "연락처",
  "요청사항",
  "사진",
  "개인정보 동의 시각(한국 시간)",
  "공개 목록 노출",
  "관리자 화면",
] as const;

/** 상태 칸의 열 글자(C) — 관리자에서 상태를 바꾸면 이 칸만 고친다 */
export const STATUS_COLUMN = "C";
export const ID_COLUMN = "B";
export const LAST_COLUMN = String.fromCharCode(64 + SHEET_HEADERS.length);

export type SheetSource = Pick<
  QuoteRequest,
  | "id"
  | "created_at"
  | "status"
  | "service"
  | "clean_type"
  | "building_type"
  | "building_other"
  | "business_type"
  | "business_other"
  | "rooms"
  | "bathrooms"
  | "balconies"
  | "structure"
  | "extra_services"
  | "aircon_units"
  | "area"
  | "sido"
  | "sigungu"
  | "address_detail"
  | "preferred_date"
  | "customer_name"
  | "phone"
  | "message"
  | "image_paths"
  | "consent_at"
  | "visible_on_board"
>;

/** 접수 번호: id 앞 8자, 대문자 */
export function requestNo(id: string): string {
  return id.replace(/-/g, "").slice(0, 8).toUpperCase();
}

const KST = 9 * 60 * 60 * 1000;
const p2 = (n: number) => String(n).padStart(2, "0");

/** 한국 시간 'YYYY-MM-DD HH:mm' */
export function kstDateTime(iso: string): string {
  const d = new Date(new Date(iso).getTime() + KST);
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
}

/** 한국 시간 'MM/DD HH:mm'(메일 제목) */
export function kstShort(iso: string): string {
  return kstDateTime(iso).slice(5).replace("-", "/");
}

export function serviceLabel(service: string): string {
  return QUOTE_SERVICE_LABEL[service as QuoteService] ?? service;
}

export function statusLabel(status: string): string {
  return STATUS_LABEL[status as RequestStatus] ?? status;
}

const withOther = (v: string | null, other: string | null) =>
  !v ? "" : v === OTHER_OPTION ? `기타: ${other ?? ""}` : v;

export function adminLink(siteUrl: string, id: string): string {
  return `${siteUrl.replace(/\/+$/, "")}/admin/requests/${id}`;
}

export function photoCount(r: Pick<SheetSource, "image_paths">): string {
  return `${r.image_paths?.length ?? 0}장`;
}

/** 시트 한 줄(값은 모두 글자. RAW 로 넣어 전화번호 앞 0 이 그대로 남는다) */
export function buildSheetRow(r: SheetSource, siteUrl: string): string[] {
  const n = (v: number | null) => (v == null ? "" : String(v));
  const row = [
    kstDateTime(r.created_at),
    requestNo(r.id),
    statusLabel(r.status),
    serviceLabel(r.service),
    // 에어컨청소만(예전 견적 · 다른 서비스는 빈칸)
    airconSummary(r.aircon_units),
    r.clean_type ?? "",
    withOther(r.building_type, r.building_other),
    withOther(r.business_type, r.business_other),
    n(r.rooms),
    n(r.bathrooms),
    n(r.balconies),
    r.structure ?? "",
    (r.extra_services ?? []).join(", "),
    // 에어컨청소 · 줄눈 · 탄성코트는 평수를 묻지 않아 빈칸(2026-12-05)
    r.area ?? "",
    r.sido,
    r.sigungu,
    r.address_detail,
    r.preferred_date,
    r.customer_name,
    r.phone,
    r.message ?? "",
    photoCount(r),
    kstDateTime(r.consent_at),
    r.visible_on_board ? "예" : "아니오",
    adminLink(siteUrl, r.id),
  ];
  return row;
}

/** 메일·목록의 '세부 항목' 한 줄 */
export function detailLine(r: SheetSource): string {
  const parts: string[] = [];
  if (r.clean_type) parts.push(r.clean_type);
  const air = airconSummary(r.aircon_units);
  if (air) parts.push(`에어컨 ${air}`);
  const b = withOther(r.building_type, r.building_other);
  if (b) parts.push(b);
  const biz = withOther(r.business_type, r.business_other);
  if (biz) parts.push(biz);
  if (r.rooms != null) parts.push(`방 ${r.rooms}`);
  if (r.bathrooms != null) parts.push(`화장실 ${r.bathrooms}`);
  if (r.balconies != null) parts.push(`베란다 ${r.balconies}`);
  if (r.structure) parts.push(r.structure);
  if (r.extra_services?.length) parts.push(`함께: ${r.extra_services.join(", ")}`);
  return parts.join(" · ") || "없음";
}
