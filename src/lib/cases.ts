/**
 * 작업 사례(Phase 4c 5단계) — 순수 함수(서버 · 브라우저 · 테스트 공통).
 *
 * - 실제 작업 사진만 쓴다. 기기에서 올린 사진만 받고 AI · 연출 이미지를 고르는 길은 없다.
 * - 지역은 시/도 · 시/군/구까지만 쓴다(견적 폼과 같은 목록, regions-kr).
 * - 사진은 site-media 의 cases/<사례 id>/ 에 둔다.
 */
import { isValidRegion } from "@/lib/regions-kr";
import { SERVICE_KEYS, type ServiceKey } from "@/lib/services";
import type { CasePhoto, CasePhotoKind, CaseRow } from "@/types/database";

export const CASE_TITLE_MAX = 60;
export const CASE_BODY_MAX = 800;
export const CASE_LABEL_MAX = 20;
export const CASE_PHOTOS_MAX = 12;
export const CASES_PAGE_SIZE = 12;
export const CASES_RECENT = 3;
export const CASES_PATH = "/cases";
export const CASES_TITLE = "작업 사례";
export const CASES_INTRO = "워너비홈케어가 직접 작업한 현장입니다. 모두 실제 작업 사진입니다.";
export const CASE_BODY_HINT = "어떤 상태였고 무엇을 했는지 두세 줄이면 충분합니다.";
/** 공개하기 전에 둘 다 확인해야 한다 */
export const CASE_CONSENTS = [
  "사진에 사람 얼굴, 차량 번호, 택배 송장, 동 · 호수, 창밖 간판이 보이지 않습니다.",
  "집 안이 보이는 사진은 고객께 올려도 되는지 여쭤봤습니다.",
] as const;
/** 건물 형태(선택) — 견적 폼의 목록에 상가를 더했다 */
export const CASE_BUILDINGS = ["아파트", "주상복합", "오피스텔", "빌라", "단독주택", "타운하우스", "상가"] as const;
export const PHOTO_KINDS = ["before", "after", "process"] as const satisfies readonly CasePhotoKind[];
export const PHOTO_KIND_LABEL: Record<CasePhotoKind, string> = { before: "전", after: "후", process: "과정" };

const chars = (s: string) => Array.from(s);
const clip = (s: string, n: number) => chars(s).slice(0, n).join("");
/** 한 줄로: 줄바꿈 · 여러 칸 띄어쓰기를 한 칸으로 */
const oneLine = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim();

/** 평수: 숫자만 적으면 '평'을 붙인다(32 → 32평) */
export function normalizeArea(v: unknown): string {
  const t = oneLine(v);
  return /^\d{1,3}(\.\d)?$/.test(t) ? `${t}평` : t;
}

/** 제목 미리 채우기: <시/군/구> <평수> <서비스 이름> (비어 있는 칸은 건너뛴다) */
export function caseTitle(p: { sigungu?: string | null; areaLabel?: string | null; serviceName?: string | null }): string {
  return clip([p.sigungu, normalizeArea(p.areaLabel), p.serviceName].map(oneLine).filter(Boolean).join(" "), CASE_TITLE_MAX);
}

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
/** 한국 시간 이번 달 YYYY-MM */
export const kstMonth = (now: Date = new Date()) => new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 7);
/** '2026-12' → '2026년 12월' (모양이 틀리면 null) */
export function monthLabel(m: string | null | undefined): string | null {
  const r = MONTH_RE.exec(m ?? "");
  return r ? `${Number(r[1])}년 ${Number(r[2])}월` : null;
}
/** '서울 강남구' */
export const regionLabel = (c: Pick<CaseRow, "sido" | "sigungu">) => `${c.sido} ${c.sigungu}`;
/** 카드 · 글의 한 줄: '서울 강남구 · 2026년 12월' */
export function caseMetaLine(c: Pick<CaseRow, "sido" | "sigungu" | "work_month">): string {
  return [regionLabel(c), monthLabel(c.work_month)].filter(Boolean).join(" · ");
}

export type CaseInput = {
  service: string;
  sido: string;
  sigungu: string;
  areaLabel: string;
  building: string;
  workMonth: string;
  title: string;
  body: string;
};
export type CaseFields = Pick<CaseRow, "sido" | "sigungu" | "area_label" | "building" | "work_month" | "title" | "body"> & {
  service: ServiceKey;
};
export type CaseErrors = Partial<Record<keyof CaseInput, string>>;

/** 저장 전 확인(관리자 화면과 서버가 같이 쓴다). now 는 '작업한 달'이 앞날인지 볼 때만 쓴다 */
export function checkCaseInput(input: CaseInput, now: Date = new Date()): { ok: true; value: CaseFields } | { ok: false; errors: CaseErrors } {
  const errors: CaseErrors = {};
  const service = String(input.service ?? "");
  if (!(SERVICE_KEYS as readonly string[]).includes(service)) errors.service = "서비스를 골라 주세요.";
  const sido = oneLine(input.sido);
  const sigungu = oneLine(input.sigungu);
  if (!isValidRegion(sido, sigungu)) errors.sigungu = "지역(시/도 · 시/군/구)을 골라 주세요.";
  const area = normalizeArea(input.areaLabel);
  if (chars(area).length > CASE_LABEL_MAX) errors.areaLabel = `평수는 ${CASE_LABEL_MAX}자까지 쓸 수 있습니다.`;
  const building = oneLine(input.building);
  if (chars(building).length > CASE_LABEL_MAX) errors.building = `건물 형태는 ${CASE_LABEL_MAX}자까지 쓸 수 있습니다.`;
  const month = oneLine(input.workMonth);
  if (month && !MONTH_RE.test(month)) errors.workMonth = "작업한 달을 다시 골라 주세요.";
  else if (month && month > kstMonth(now)) errors.workMonth = "작업한 달이 아직 오지 않았습니다.";
  const title = oneLine(input.title);
  if (!title) errors.title = "제목을 적어 주세요.";
  else if (chars(title).length > CASE_TITLE_MAX) errors.title = `제목은 ${CASE_TITLE_MAX}자까지 쓸 수 있습니다.`;
  // 설명은 줄바꿈을 지킨다(앞뒤 빈칸과 세 줄 넘는 빈 줄만 정리)
  const body = String(input.body ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (chars(body).length > CASE_BODY_MAX) errors.body = `설명은 ${CASE_BODY_MAX}자까지 쓸 수 있습니다.`;
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      service: service as ServiceKey,
      sido,
      sigungu,
      area_label: area || null,
      building: building || null,
      work_month: month || null,
      title,
      body: body || null,
    },
  };
}

/** 사진 경로는 이 사례의 폴더 안, 서버가 정한 이름(uuid.webp)만 */
export const caseFolder = (id: string) => `cases/${id}/`;
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
export const isUuid = (v: unknown): v is string => typeof v === "string" && new RegExp(`^${UUID}$`).test(v);
export function isCasePhotoPath(path: unknown, caseId: string): path is string {
  return typeof path === "string" && isUuid(caseId) && new RegExp(`^cases/${caseId}/${UUID}\\.webp$`).test(path);
}

/** 사진마다 대체 텍스트: '<제목> 작업 전 사진 1' */
export function photoAlt(title: string, kind: CasePhotoKind | null, index: number): string {
  return `${title} 작업${kind ? ` ${PHOTO_KIND_LABEL[kind]}` : ""} 사진 ${index + 1}`;
}

/** 관리자 화면이 보낸 사진 목록 확인 · 대체 텍스트는 서버가 제목으로 다시 만든다 */
export function checkCasePhotos(
  raw: unknown,
  caseId: string,
  title: string,
): { ok: true; value: CasePhoto[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: "사진 목록이 올바르지 않습니다." };
  if (raw.length > CASE_PHOTOS_MAX) return { ok: false, error: `사진은 ${CASE_PHOTOS_MAX}장까지 올릴 수 있습니다.` };
  const seen = new Set<string>();
  const out: CasePhoto[] = [];
  for (const [i, p] of raw.entries()) {
    const r = (p ?? {}) as Record<string, unknown>;
    if (!isCasePhotoPath(r.path, caseId) || seen.has(r.path)) return { ok: false, error: "사진 목록이 올바르지 않습니다." };
    seen.add(r.path);
    const width = Number(r.width);
    const height = Number(r.height);
    if (![width, height].every((n) => Number.isInteger(n) && n > 0 && n <= 4000)) return { ok: false, error: "사진 크기를 읽지 못했습니다." };
    const kind = (PHOTO_KINDS as readonly unknown[]).includes(r.kind) ? (r.kind as CasePhotoKind) : null;
    out.push({ path: r.path, width, height, kind, alt: photoAlt(title, kind, i) });
  }
  return { ok: true, value: out };
}

/** 공개하려면: 사진 한 장 이상 · 확인 둘 다 */
export function publishProblems(photos: readonly unknown[], consents: readonly boolean[]): string[] {
  const out: string[] = [];
  if (photos.length === 0) out.push("사진을 한 장 이상 올려 주세요.");
  if (consents.length !== CASE_CONSENTS.length || consents.some((c) => c !== true)) out.push("공개하려면 아래 두 가지를 확인해 주세요.");
  return out;
}

/** 주소의 번호: 1 이상의 정수만 */
export function parseCaseNo(v: unknown): number | null {
  return typeof v === "string" && /^[1-9]\d{0,8}$/.test(v) ? Number(v) : null;
}
export const casePath = (no: number) => `${CASES_PATH}/${no}`;

/** DB 행 → 화면에서 쓰는 모양(사진 목록이 틀린 줄은 사진 없이) */
export function normalizeCaseRow(r: CaseRow): CaseRow {
  const photos = Array.isArray(r.photos)
    ? r.photos.filter(
        (p): p is CasePhoto =>
          !!p && typeof p.path === "string" && p.path.startsWith(caseFolder(r.id)) && Number(p.width) > 0 && Number(p.height) > 0,
      )
    : [];
  return { ...r, photos };
}

/** 같은 서비스의 다른 사례(새것부터) */
export function otherCases<T extends Pick<CaseRow, "no" | "service">>(list: readonly T[], current: T, n = CASES_RECENT): T[] {
  return list.filter((c) => c.service === current.service && c.no !== current.no).slice(0, n);
}
