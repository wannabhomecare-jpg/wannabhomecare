/**
 * 30초 무료 견적 — 서버 검증(브라우저 번들에 넣지 않으려고 따로 둔다).
 */
import { z } from "zod";
import {
  AIRCON_MAX_COUNT,
  AIRCON_OTHER_MAX,
  AIRCON_TYPES,
  asksArea,
  BUILDING_TYPES,
  BUSINESS_TYPES,
  CLEAN_TYPES,
  EXTRA_SERVICES,
  isStepComplete,
  PHONE_RE,
  QUOTE_SERVICES,
  STEP_LABEL,
  stepsFor,
  STRUCTURE_TYPES,
  type StepId,
} from "./quote";
import { eulReul } from "./josa";

/** 답이 빠진 질문 알림. 괄호 조사 대신 항목 이름의 받침에 맞춰 '을' · '를' 하나를 붙인다(Phase 2h) */
export function stepCheckMessage(step: StepId): string {
  const label = STEP_LABEL[step];
  return `${label}${eulReul(label)} 확인해 주세요`;
}

/** 서버에서 쓰는 검증. 고른 길에 필요한 답이 모두 있어야 통과한다. */
const trimmed = (max: number) => z.string().trim().max(max);

export const quotePayloadSchema = z
  .object({
    service: z.enum(QUOTE_SERVICES),
    cleanType: z.enum(CLEAN_TYPES.map((c) => c.label) as [string, ...string[]]).optional(),
    buildingType: z.enum(BUILDING_TYPES).optional(),
    buildingOther: trimmed(50).optional(),
    businessType: z.enum(BUSINESS_TYPES).optional(),
    businessOther: trimmed(50).optional(),
    rooms: z.number().int().min(1).max(6).optional(),
    bathrooms: z.number().int().min(1).max(4).optional(),
    balconies: z.number().int().min(1).max(6).optional(),
    structure: z.enum(STRUCTURE_TYPES).optional(),
    extras: z.array(z.enum(EXTRA_SERVICES)).max(EXTRA_SERVICES.length).default([]),
    // 에어컨청소: 종류마다 대수(1–50). 같은 종류를 두 번 보낼 수 없다. 기타에어컨은 이름(30자)이 필요하다(isStepComplete)
    airconUnits: z
      .array(
        z.object({
          type: z.enum(AIRCON_TYPES),
          count: z.number().int().min(1).max(AIRCON_MAX_COUNT),
          other: trimmed(AIRCON_OTHER_MAX).optional(),
        }),
      )
      .max(AIRCON_TYPES.length)
      .refine((u) => new Set(u.map((x) => x.type)).size === u.length, "같은 종류가 두 번 있습니다")
      .optional(),
    // 평수는 묻는 길(청소 · 새집증후군)에서만 필수다(아래 superRefine 의 isStepComplete). 값이 있으면 1–30자
    area: trimmed(30).optional(),
    sido: z.enum(["서울", "경기", "인천"]),
    sigungu: trimmed(20).min(1),
    addressDetail: trimmed(100).min(1, "나머지 주소를 적어 주세요"),
    preferredDate: trimmed(40).min(1, "날짜를 적어 주세요"),
    customerName: trimmed(20).min(1, "성함을 적어 주세요"),
    phone: z.string().trim().regex(PHONE_RE, "휴대폰 번호를 확인해 주세요"),
    consent: z.literal(true),
    message: trimmed(1000).optional(),
  })
  .superRefine((v, ctx) => {
    for (const step of stepsFor(v)) {
      if (!isStepComplete(step, { ...v, extras: v.extras ?? [] })) {
        ctx.addIssue({ code: "custom", path: [step], message: stepCheckMessage(step) });
      }
    }
  })
  // 에어컨청소 · 줄눈 · 탄성코트는 평수를 묻지 않는다(2026-12-05). 예전 화면이 보내 와도 저장하지 않는다
  // 에어컨 종류는 에어컨청소에서만, 기타가 아닌 종류의 이름 칸은 버린다. 새집증후군의 함께 견적은 컬비청소만
  .transform((v) => {
    const out = { ...v };
    if (!asksArea(v.service)) out.area = undefined;
    if (v.service !== "aircon") out.airconUnits = undefined;
    else out.airconUnits = v.airconUnits?.map((u) => ({ type: u.type, count: u.count, ...(u.type === "기타에어컨" && u.other ? { other: u.other } : {}) }));
    if (v.service === "newhome") out.extras = v.extras.filter((x) => x === "컬비청소");
    else if (v.service !== "clean") out.extras = [];
    return out;
  });

export type QuotePayload = z.infer<typeof quotePayloadSchema>;
