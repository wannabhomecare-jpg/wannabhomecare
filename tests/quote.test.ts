import assert from "node:assert/strict";
import test from "node:test";
import {
  AIRCON_TYPES,
  airconPushText,
  airconSummary,
  airconUnitText,
  serviceAreaLine,
  CLEAN_TYPES,
  EXTRA_SERVICES,
  isStepComplete,
  pruneAnswers,
  QUOTE_SERVICES,
  stepsFor,
  boardServiceLabel,
  maskName,
} from "../src/lib/quote";
import { quotePayloadSchema } from "../src/lib/quote-schema";

test("1번 선택지에 컬비청소가 없고, 8번에만 있다", () => {
  assert.deepEqual([...QUOTE_SERVICES], ["clean", "aircon", "grout", "coating", "newhome"]);
  assert.ok((EXTRA_SERVICES as readonly string[]).includes("컬비청소"));
});

test("2번 설명은 고객 문구 그대로", () => {
  assert.equal(CLEAN_TYPES.length, 7);
  assert.equal(CLEAN_TYPES[2].desc, "기존 세입자 퇴거와 신규 입주 사이의 짧은 시간 동안 신속하게 진행하는 당일 맞춤 청소");
});

test("집 청소 순서: 1 → 2 → 3 → 4·5·6 → 7 → 8 → 9–13", () => {
  assert.deepEqual(stepsFor({ service: "clean", cleanType: "이사청소" }), [
    "service", "cleanType", "building", "rooms", "structure", "extras", "area", "address", "date", "contact", "message",
  ]);
});

test("상가청소(3-1번)를 고르면 4–7번이 나오지 않는다", () => {
  const s = stepsFor({ service: "clean", cleanType: "상가청소" });
  assert.deepEqual(s, ["service", "cleanType", "business", "extras", "area", "address", "date", "contact", "message"]);
  for (const id of ["building", "rooms", "structure"] as const) assert.ok(!s.includes(id));
});

test("청소가 아닌 서비스는 2–8번이 나오지 않는다(평수는 새집증후군만 — 2026-12-05, tests/quote-area.test.ts)", () => {
  assert.deepEqual(stepsFor({ service: "newhome" }), ["service", "kirby", "area", "address", "date", "contact", "message"]);
  assert.deepEqual(stepsFor({ service: "aircon" }), ["service", "aircon", "address", "date", "contact", "message"]);
  for (const svc of ["grout", "coating"] as const) {
    assert.deepEqual(stepsFor({ service: svc }), ["service", "address", "date", "contact", "message"]);
  }
});

test("다른 길로 바꾸면 쓰이지 않는 답을 지운다", () => {
  const a = pruneAnswers({ service: "grout", cleanType: "이사청소", rooms: 3, extras: ["줄눈"] });
  assert.equal(a.cleanType, undefined);
  assert.equal(a.rooms, undefined);
  assert.deepEqual(a.extras, []);
});

test("8번·13번 말고는 답해야 넘어간다", () => {
  const a = { extras: [] };
  assert.equal(isStepComplete("extras", a), true);
  assert.equal(isStepComplete("message", a), true);
  assert.equal(isStepComplete("area", a), false);
  assert.equal(isStepComplete("building", { extras: [], buildingType: "기타 (직접 입력)" }), false);
  assert.equal(isStepComplete("building", { extras: [], buildingType: "기타 (직접 입력)", buildingOther: "상가주택" }), true);
  assert.equal(isStepComplete("contact", { extras: [], customerName: "홍길동", phone: "010-1234-5678", consent: false }), false);
});

const base = {
  area: "34평",
  sido: "서울",
  sigungu: "중구",
  addressDetail: "OO아파트 101동",
  preferredDate: "날짜 미정",
  customerName: "시험",
  phone: "010-0000-0000",
  consent: true as const,
};

test("서버 검증: 집 청소에 방 수가 없으면 거부, 있으면 통과", () => {
  const bad = quotePayloadSchema.safeParse({ ...base, service: "clean", cleanType: "이사청소", buildingType: "아파트", extras: [] });
  assert.equal(bad.success, false);
  const ok = quotePayloadSchema.safeParse({
    ...base, service: "clean", cleanType: "이사청소", buildingType: "아파트", rooms: 3, bathrooms: 2, balconies: 2, structure: "복층", extras: ["컬비청소"],
  });
  assert.equal(ok.success, true);
});

test("서버 검증: 동의가 없으면 거부", () => {
  assert.equal(quotePayloadSchema.safeParse({ ...base, consent: false, service: "grout" }).success, false);
  assert.equal(quotePayloadSchema.safeParse({ ...base, service: "grout" }).success, true);
});

test("공개 목록 칩과 이름 가리기", () => {
  assert.equal(boardServiceLabel("clean", "입주청소"), "입주청소");
  assert.equal(boardServiceLabel("grout", null), "줄눈");
  assert.equal(maskName("김철수"), "김○○");
});

test("에어컨청소(4i): 종류 · 대수를 하나 이상 골라야 하고, 대수 1–50, 기타는 이름 필요", () => {
  const base = { extras: [] as string[] };
  assert.equal(isStepComplete("aircon", base), false);
  assert.equal(isStepComplete("aircon", { ...base, airconUnits: [] }), false);
  assert.equal(isStepComplete("aircon", { ...base, airconUnits: [{ type: "벽걸이에어컨", count: 2 }] }), true);
  assert.equal(isStepComplete("aircon", { ...base, airconUnits: [{ type: "벽걸이에어컨", count: 0 }] }), false);
  assert.equal(isStepComplete("aircon", { ...base, airconUnits: [{ type: "벽걸이에어컨", count: 51 }] }), false);
  assert.equal(isStepComplete("aircon", { ...base, airconUnits: [{ type: "기타에어컨", count: 1 }] }), false);
  assert.equal(isStepComplete("aircon", { ...base, airconUnits: [{ type: "기타에어컨", count: 1, other: " " }] }), false);
  assert.equal(isStepComplete("aircon", { ...base, airconUnits: [{ type: "기타에어컨", count: 1, other: "창문형" }] }), true);
});

test("에어컨 · 새집증후군 글자: 선택한 내용 · 알림 · 목록 줄", () => {
  const u = [{ type: "벽걸이에어컨", count: 2 }, { type: "스탠드에어컨", count: 1 }];
  assert.equal(airconSummary(u), "벽걸이에어컨 2 · 스탠드에어컨 1");
  assert.equal(airconSummary(null), "");
  assert.equal(airconUnitText({ type: "기타에어컨", count: 3, other: "천장형" }), "기타에어컨(천장형) 3");
  assert.equal(airconPushText(u), "벽걸이에어컨 2 · 스탠드에어컨 1");
  assert.equal(airconPushText([...u, { type: "시스템에어컨 4웨이", count: 1 }, { type: "시스템에어컨 원형", count: 1 }]), "벽걸이에어컨 2 · 스탠드에어컨 1 외 2");
  assert.equal(serviceAreaLine("aircon", null, null, u), "에어컨청소 · 벽걸이에어컨 2 · 스탠드에어컨 1");
  assert.equal(serviceAreaLine("aircon", null, null, null), "에어컨청소");
  assert.equal(AIRCON_TYPES.length, 6);
});

test("길을 바꾸면 에어컨 답과 컬비 답을 지운다", () => {
  const air = { service: "aircon" as const, extras: [] as string[], airconUnits: [{ type: "벽걸이에어컨", count: 1 }] };
  assert.equal(pruneAnswers(air).airconUnits?.length, 1);
  assert.equal(pruneAnswers({ ...air, service: "grout" }).airconUnits, undefined);
  assert.deepEqual(pruneAnswers({ service: "newhome", extras: ["컬비청소", "줄눈"] }).extras, ["컬비청소"]);
  assert.deepEqual(pruneAnswers({ service: "grout", extras: ["컬비청소"] }).extras, []);
  assert.deepEqual(pruneAnswers({ service: "clean", cleanType: "이사청소", extras: ["컬비청소", "줄눈"] }).extras, ["컬비청소", "줄눈"]);
});

test("서버 검증(4i): 에어컨 종류 · 대수 모양과 새집증후군 컬비", async () => {
  const { quotePayloadSchema } = await import("../src/lib/quote-schema");
  const common = { sido: "서울", sigungu: "중구", addressDetail: "가", preferredDate: "내일", customerName: "가", phone: "010-1234-5678", consent: true };
  const ok = quotePayloadSchema.safeParse({ ...common, service: "aircon", extras: [], airconUnits: [{ type: "벽걸이에어컨", count: 2, other: "무시" }, { type: "기타에어컨", count: 1, other: "창문형" }] });
  assert.ok(ok.success);
  assert.deepEqual(ok.data.airconUnits, [{ type: "벽걸이에어컨", count: 2 }, { type: "기타에어컨", count: 1, other: "창문형" }]);
  assert.equal(quotePayloadSchema.safeParse({ ...common, service: "aircon", extras: [] }).success, false, "종류가 없으면 거부");
  assert.equal(quotePayloadSchema.safeParse({ ...common, service: "aircon", extras: [], airconUnits: [{ type: "기타에어컨", count: 1 }] }).success, false);
  assert.equal(quotePayloadSchema.safeParse({ ...common, service: "aircon", extras: [], airconUnits: [{ type: "벽걸이에어컨", count: 51 }] }).success, false);
  assert.equal(quotePayloadSchema.safeParse({ ...common, service: "aircon", extras: [], airconUnits: [{ type: "벽걸이에어컨", count: 1 }, { type: "벽걸이에어컨", count: 2 }] }).success, false, "같은 종류 두 번");
  const g = quotePayloadSchema.safeParse({ ...common, service: "grout", extras: ["줄눈"], airconUnits: [{ type: "벽걸이에어컨", count: 1 }] });
  assert.ok(g.success);
  assert.equal(g.data.airconUnits, undefined);
  assert.deepEqual(g.data.extras, []);
  const n = quotePayloadSchema.safeParse({ ...common, service: "newhome", area: "30평", extras: ["컬비청소", "줄눈"] });
  assert.ok(n.success);
  assert.deepEqual(n.data.extras, ["컬비청소"]);
});
