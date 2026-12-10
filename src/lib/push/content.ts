/**
 * 휴대폰 알림 내용(Phase 4c) — 순수 함수.
 *
 * 알림에는 서비스 · 시/도 시/군/구 · 평수 · 함께 알아보는 견적 이름(최대 2개, 나머지는 '외 N')만 쓴다. 성함 · 연락처 · 나머지 주소 · 요청사항은 인자로 받지도 않는다.
 * (잠금 화면에 뜨는 글자라, 휴대폰을 옆에 둔 다른 사람이 봐도 되는 것만)
 */
import { airconPushText, boardServiceLabel, togetherNames, type AirconUnit } from "@/lib/quote";

/** 알림을 만들 때 받는 값 — 이것뿐이다 */
export type QuotePushFields = {
  id: string;
  service: string;
  cleanType: string | null;
  sido: string;
  sigungu: string;
  area: string | null;
  /** 함께 알아보는 견적 이름(없으면 빈 목록 · 생략) */
  extras?: readonly string[] | null;
  /** 에어컨청소의 종류 · 대수(최대 2종류, 나머지는 '외 N') */
  airconUnits?: readonly AirconUnit[] | null;
};

export type PushMessage = {
  title: string;
  body: string;
  /** 누르면 열 관리자 주소(/admin 으로 시작) */
  url: string;
  /** 같은 문의는 하나로 묶인다 */
  tag: string;
  /** 홈 화면 아이콘 배지(연락 전 건수). 없으면 배지를 건드리지 않는다 */
  badge?: number;
};

/**
 * 평수 칸(손님이 자유롭게 적는 칸)이 숫자 모양일 때만 알림에 넣을 글자. 아니면 null.
 * 받는 모양: `34` · `34평` · `34.5평` · `84㎡` · `84m2` · `84m²` · `84 제곱미터`(앞뒤 띄어쓰기 · '약' 허용)
 */
export function areaLabel(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const t = raw.trim().replace(/^약\s*/, "").replace(/\s+/g, "");
  const m = t.match(/^(\d{1,4}(?:\.\d{1,2})?)(평|㎡|m2|m²|제곱미터)?$/i);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n <= 0 || n > 3000) return null;
  const unit = !m[2] || m[2] === "평" ? "평" : "㎡";
  return `${m[1]}${unit}`;
}

/** 새 견적 알림. 받는 값은 QuotePushFields 의 일곱 칸뿐이다(그 밖의 칸은 읽지 않는다) */
export function quotePushMessage(fields: QuotePushFields, badge?: number): PushMessage {
  const { id, service, cleanType, sido, sigungu, area } = fields;
  const parts = [boardServiceLabel(service, cleanType), `${sido} ${sigungu}`.trim()];
  const a = areaLabel(area);
  if (a) parts.push(a);
  const air = airconPushText(fields.airconUnits);
  if (air) parts.push(air);
  const together = togetherNames(fields.extras);
  if (together) parts.push(`함께 ${together}`);
  return {
    title: "새 견적 문의",
    body: parts.filter(Boolean).join(" · "),
    url: `/admin/requests/${encodeURIComponent(id)}`,
    tag: `quote-${id}`,
    ...(typeof badge === "number" ? { badge } : {}),
  };
}

/** 아침 요약: 연락 전 견적 N건 */
export function digestPushMessage(count: number): PushMessage {
  return {
    title: `연락 전 견적 ${count}건`,
    body: "아직 연락 전인 문의가 있습니다.",
    url: "/admin/requests?status=pending",
    tag: "digest",
    badge: count,
  };
}

/** 시험 알림 */
export function testPushMessage(): PushMessage {
  return { title: "[시험] 알림이 잘 옵니다", body: "워너비홈케어 관리자 알림 설정이 끝났습니다.", url: "/admin/alerts", tag: "test" };
}

/**
 * 푸시 서비스가 같은 주제의 안 간 알림을 하나로 바꿀 때 쓰는 Topic(URL-safe Base64 글자 32자 이내).
 * 견적은 문의 id(하이픈을 뺀 32글자)라 문의마다 다르다
 */
export function pushTopic(tag: string): string {
  return tag.replace(/[^A-Za-z0-9]/g, "").slice(-32) || "wb";
}

/**
 * 견적 행에서 알림에 쓰는 칸만 고른다. 성함 · 연락처 · 상세 주소 · 요청사항 · 사진은 여기서 버려진다.
 * (행 전체를 받아도 이 함수를 거치면 알림 글자에 들어갈 수 없다)
 */
export function pushFieldsFromRow(row: {
  id: string;
  service: string;
  clean_type: string | null;
  sido: string;
  sigungu: string;
  area: string | null;
  extra_services?: string[] | null;
  aircon_units?: AirconUnit[] | null;
}): QuotePushFields {
  return {
    id: row.id,
    service: row.service,
    cleanType: row.clean_type,
    sido: row.sido,
    sigungu: row.sigungu,
    area: row.area,
    extras: row.extra_services ?? [],
    airconUnits: row.aircon_units ?? [],
  };
}

/** 알림 설정(site_content "alerts") — 아침 요약은 기본으로 켠다 */
export type AlertSettings = { morningDigest: boolean };

export function normalizeAlertSettings(v: unknown): AlertSettings {
  const o = v && typeof v === "object" ? (v as { morningDigest?: unknown }) : {};
  return { morningDigest: o.morningDigest !== false };
}

/** 기기 이름: 아이폰 · 안드로이드 휴대폰 · PC 중 하나만 저장한다(그 밖의 기기 정보는 받지 않는다) */
export const DEVICE_LABELS = ["아이폰", "안드로이드 휴대폰", "PC"] as const;
export type DeviceLabel = (typeof DEVICE_LABELS)[number];

export function normalizeDeviceLabel(v: unknown): DeviceLabel {
  return (DEVICE_LABELS as readonly unknown[]).includes(v) ? (v as DeviceLabel) : "PC";
}

/** 브라우저에서 기기 이름을 고른다(User-Agent 는 서버로 보내지 않는다) */
export function deviceLabelFromUA(ua: string): DeviceLabel {
  if (/iPhone|iPod/i.test(ua)) return "아이폰";
  if (/Android/i.test(ua)) return "안드로이드 휴대폰";
  return "PC";
}

/** 기기 이름 바꾸기(Phase 4h): 1–20글자. 누구의 어떤 기기인지만 적는다 — 전화번호 · 메일 주소처럼 보이는 글자는 받지 않는다 */
export const DEVICE_NAME_MAX = 20;
export const DEVICE_NAME_HINT = "예: 대표님 아이폰. 전화번호는 적지 마세요.";

export function cleanDeviceName(v: unknown): { ok: true; name: string } | { ok: false; error: string } {
  if (typeof v !== "string") return { ok: false, error: "이름을 적어 주세요." };
  // 줄바꿈 · 제어 문자는 빈칸 하나로, 앞뒤 빈칸은 지운다
  const name = v.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").replace(/\s+/g, " ").trim();
  if (!name) return { ok: false, error: "이름을 적어 주세요." };
  if ([...name].length > DEVICE_NAME_MAX) return { ok: false, error: `이름은 ${DEVICE_NAME_MAX}글자까지 쓸 수 있습니다.` };
  if (/[<>]/.test(name)) return { ok: false, error: "이름에 < > 는 쓸 수 없습니다." };
  if (/@/.test(name) || /\d[\d\s.-]{5,}\d/.test(name)) return { ok: false, error: "전화번호나 메일 주소는 적지 마세요." };
  return { ok: true, name };
}

/** [시험 알림 보내기] 결과를 쉬운 말로(Phase 4h): '2대 중 2대에 보냈습니다.' · '1대는 알림이 꺼져 있어 지웠습니다.' */
export function testPushResultText(r: { sent: number; accepted: number; gone: number; failed: number }): string {
  const parts = [`${r.sent}대 중 ${r.accepted}대에 보냈습니다.`];
  if (r.gone) parts.push(`${r.gone}대는 알림이 꺼져 있어 지웠습니다.`);
  if (r.failed) parts.push(`${r.failed}대는 보내지 못했습니다. 잠시 뒤 다시 눌러 주세요.`);
  return parts.join(" ");
}
