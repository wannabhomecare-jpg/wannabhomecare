/**
 * Phase 4d — 견적에서 에어컨청소 · 줄눈 · 탄성코트는 평수를 묻지 않는다(대표님 2026-12-05).
 * 질문 길 · 답 지우기 · 서버 검증 · 관리자 목록 · 답장 문구 · 견적 상세 · 휴대폰 알림 · 시트 한 줄 · 메일.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { asksArea, NO_AREA_SERVICES, pruneAnswers, QUOTE_SERVICES, serviceAreaLine, stepsFor } from "../src/lib/quote";
import { quotePayloadSchema } from "../src/lib/quote-schema";
import { answersText, DEFAULT_TEMPLATES, fillTemplate, replyVars, requestAnswers } from "../src/lib/leads";
import { quotePushMessage } from "../src/lib/push/content";
import { buildSheetRow, SHEET_HEADERS } from "../src/lib/sync/row";
import { buildNotifyEmail } from "../src/lib/sync/mail";
import type { SyncRow } from "../src/lib/sync/core";

const NO_AREA = ["aircon", "grout", "coating"] as const;
/** 평수 앞에 서비스 전용 질문이 하나 더 있는 서비스(Phase 4i, 2026-12-09) */
const EXTRA_STEP: Record<string, string[]> = { aircon: ["aircon"] };
const TAIL = ["address", "date", "contact", "message"];

test("다섯 서비스의 길: 에어컨청소 · 줄눈 · 탄성코트는 평수 없이 주소로, 청소 · 새집증후군은 그대로", () => {
  assert.deepEqual([...NO_AREA_SERVICES], [...NO_AREA]);
  for (const svc of NO_AREA) {
    assert.deepEqual(stepsFor({ service: svc }), ["service", ...(EXTRA_STEP[svc] ?? []), ...TAIL], svc);
    assert.equal(asksArea(svc), false);
  }
  assert.deepEqual(stepsFor({ service: "newhome" }), ["service", "kirby", "area", ...TAIL]);
  assert.deepEqual(stepsFor({ service: "clean", cleanType: "이사청소" }), [
    "service", "cleanType", "building", "rooms", "structure", "extras", "area", ...TAIL,
  ]);
  assert.deepEqual(stepsFor({ service: "clean", cleanType: "상가청소" }), ["service", "cleanType", "business", "extras", "area", ...TAIL]);
  assert.deepEqual(stepsFor({ service: "clean" }), ["service", "cleanType", "area", ...TAIL]);
  // 서비스를 고르기 전(첫 화면)의 단계 수는 그대로 6
  assert.deepEqual(stepsFor({}), ["service", "area", ...TAIL]);
  for (const svc of QUOTE_SERVICES) assert.equal(stepsFor({ service: svc }).includes("area"), asksArea(svc), svc);
});

test("평수를 묻지 않는 길로 바꾸면 적어 둔 평수를 지운다(카테고리 화면에서 미리 고른 경우도 같은 함수)", () => {
  const clean = pruneAnswers({ service: "clean", cleanType: "이사청소", area: "34평", extras: ["컬비청소"] });
  assert.equal(clean.area, "34평");
  for (const svc of NO_AREA) {
    const moved = pruneAnswers({ ...clean, service: svc });
    assert.equal(moved.area, undefined, svc);
    assert.equal("area" in moved, false);
  }
  assert.equal(pruneAnswers({ ...clean, service: "newhome" }).area, "34평");
  // 저장된 초안 복원 · 미리 고르기(applyPreset)도 pruneAnswers({ ...a, service }) 를 쓴다
  assert.equal(pruneAnswers({ extras: [], service: "aircon", area: "20평" }).area, undefined);
});

const base = {
  sido: "서울",
  sigungu: "중구",
  addressDetail: "OO아파트 101동",
  preferredDate: "날짜 미정",
  customerName: "시험",
  phone: "010-0000-0000",
  consent: true as const,
  extras: [],
};
const house = { service: "clean", cleanType: "이사청소", buildingType: "아파트", rooms: 3, bathrooms: 2, balconies: 2, structure: "복층" };

test("서버 검증: 세 서비스는 평수 없이 통과하고, 평수가 와도 버린다", () => {
  for (const svc of NO_AREA) {
    // 에어컨청소는 종류 · 대수가 있어야 통과한다(Phase 4i)
    const extra = svc === "aircon" ? { airconUnits: [{ type: "벽걸이에어컨", count: 1 }] } : {};
    const none = quotePayloadSchema.safeParse({ ...base, ...extra, service: svc });
    assert.equal(none.success, true, svc);
    assert.equal(none.data?.area, undefined);
    const sent = quotePayloadSchema.safeParse({ ...base, ...extra, service: svc, area: "34평" });
    assert.equal(sent.success, true, svc);
    assert.equal(sent.data?.area, undefined, `${svc}: 보내 와도 저장하지 않는다`);
  }
});

test("서버 검증: 청소 · 새집증후군은 평수가 있어야 하고, 값은 1–30자", () => {
  const cleanNo = quotePayloadSchema.safeParse({ ...base, ...house });
  assert.equal(cleanNo.success, false);
  assert.deepEqual(cleanNo.error?.issues.map((i) => i.path.join(".")), ["area"]);
  assert.equal(quotePayloadSchema.safeParse({ ...base, ...house, area: "   " }).success, false);
  assert.equal(quotePayloadSchema.safeParse({ ...base, ...house, area: "34평" }).data?.area, "34평");
  assert.equal(quotePayloadSchema.safeParse({ ...base, service: "newhome" }).success, false);
  assert.equal(quotePayloadSchema.safeParse({ ...base, service: "newhome", area: " 25평 " }).data?.area, "25평");
  assert.equal(quotePayloadSchema.safeParse({ ...base, service: "newhome", area: "가".repeat(31) }).success, false);
  assert.equal(quotePayloadSchema.safeParse({ ...base, service: "newhome", area: "가".repeat(30) }).success, true);
});

test("관리자 목록 서비스 칸: 평수가 없으면 서비스만(끝에 ' · ' 가 남지 않는다)", () => {
  assert.equal(serviceAreaLine("aircon", null, null), "에어컨청소");
  assert.equal(serviceAreaLine("grout", null, ""), "줄눈");
  assert.equal(serviceAreaLine("coating", null, "  "), "탄성코트");
  assert.equal(serviceAreaLine("clean", "입주청소", "34평"), "입주청소 · 34평");
  assert.equal(serviceAreaLine("newhome", null, "25평"), "새집증후군 · 25평");
});

const airconLead = {
  customer_name: "김예시",
  service: "aircon",
  clean_type: null,
  sido: "서울",
  sigungu: "중구",
  area: null,
  preferred_date: "12월 20일",
};

test("답장 문구: 기본 문구 3개는 평수가 빈 견적에도 깔끔하다", () => {
  const vars = replyVars(airconLead);
  assert.equal(vars.평수, "");
  assert.deepEqual(
    DEFAULT_TEMPLATES.map((t) => fillTemplate(t.body, vars)),
    [
      "안녕하세요, 워너비홈케어입니다. 김예시님이 남겨 주신 에어컨청소 견적 문의를 확인했습니다. 통화 괜찮으신 시간을 알려 주시면 그때 연락드리겠습니다.",
      "안녕하세요, 워너비홈케어입니다. 에어컨청소 견적 문의로 전화드렸는데 연결되지 않아 문자 남깁니다. 편하신 시간에 전화나 문자 주세요.",
      "안녕하세요, 워너비홈케어입니다. 에어컨청소 작업을 마쳤습니다. 살펴보시고 불편한 점이 있으면 편하게 말씀해 주세요. 이용해 주셔서 감사합니다.",
    ],
  );
});

test("답장 문구: 기본 문구 3개에 {평수}를 넣어도 비면 자리표시와 앞뒤 빈칸 · 쉼표 · 괄호가 깔끔하게 빠진다", () => {
  const [first, missed, done] = DEFAULT_TEMPLATES.map((t) => t.body);
  const withArea = [
    first.replace("{서비스} 견적", "{평수} {서비스} 견적"),
    missed.replace("{서비스} 견적", "{서비스}({평수}) 견적"),
    done.replace("{서비스} 작업", "{서비스}, {평수} 작업"),
  ];
  const empty = withArea.map((b) => fillTemplate(b, replyVars(airconLead)));
  const plain = DEFAULT_TEMPLATES.map((t) => fillTemplate(t.body, replyVars(airconLead)));
  assert.deepEqual(empty, plain);
  for (const s of empty) {
    assert.ok(!/[{}\u0000]/.test(s), s);
    assert.ok(!/ {2}| [,.]|\(\)/.test(s), s);
  }
  // 평수가 있으면 예전처럼 채운다
  const filled = withArea.map((b) => fillTemplate(b, replyVars({ ...airconLead, service: "newhome", area: "25" })));
  assert.ok(filled[0].includes("남겨 주신 25평 새집증후군 견적"));
  assert.ok(filled[1].includes("새집증후군(25평) 견적"));
  assert.ok(filled[2].includes("새집증후군, 25평 작업"));
});

test("답장 문구: {평수} 자리 정리 — 가운뎃점 · 문장 끝 · 줄 처음 · 겹친 자리, 다른 자리는 예전 그대로", () => {
  const v = replyVars(airconLead);
  assert.equal(fillTemplate("{서비스} · {평수} · {지역}", v), "에어컨청소 · 서울 중구");
  assert.equal(fillTemplate("{평수}, {날짜}에 뵙겠습니다.", v), "12월 20일에 뵙겠습니다.");
  assert.equal(fillTemplate("{지역} {평수}.", v), "서울 중구.");
  assert.equal(fillTemplate("{평수}{평수} 견적", v), "견적");
  assert.equal(fillTemplate("첫 줄\n{평수} 둘째 줄", v), "첫 줄\n둘째 줄");
  assert.equal(fillTemplate("{성함}님 {전화}", v), "김예시님 {전화}");
  assert.equal(fillTemplate("{날짜} 방문", { ...v, 날짜: "" }), "{날짜} 방문");
});

const airconAnswerRow = {
  service: "aircon",
  clean_type: null,
  building_type: null,
  building_other: null,
  business_type: null,
  business_other: null,
  rooms: null,
  bathrooms: null,
  balconies: null,
  structure: null,
  extra_services: [],
  area: null,
  sido: "서울",
  sigungu: "중구",
  address_detail: "시험 주소",
  preferred_date: "12월 20일",
  customer_name: "시험행",
  phone: "010-0000-0000",
  message: null,
};

test("견적 상세 '답한 내용': 평수 줄만 빠지고 다른 줄 번호는 그대로", () => {
  const answers = requestAnswers(airconAnswerRow);
  assert.deepEqual(
    answers.map(([k]) => k),
    ["1. 서비스", "10. 주소", "11. 원하는 날짜", "12. 성함", "12. 휴대폰", "13. 요청사항"],
  );
  assert.ok(!answersText(answers, "2026-12-06T01:00:00Z").includes("평수"));
  assert.ok(requestAnswers({ ...airconAnswerRow, service: "newhome", area: "25평" }).some(([k, v]) => k === "9. 공급 평수" && v === "25평"));
});

test("휴대폰 알림: 평수가 없으면 '서비스 · 시/구'만", () => {
  const msg = (service: string) => quotePushMessage({ id: "x", service, cleanType: null, sido: "서울", sigungu: "중구", area: null, airconUnits: null }).body;
  assert.equal(msg("aircon"), "에어컨청소 · 서울 중구");
  assert.equal(msg("grout"), "줄눈 · 서울 중구");
  assert.equal(msg("coating"), "탄성코트 · 서울 중구");
  assert.equal(quotePushMessage({ id: "x", service: "newhome", cleanType: null, sido: "서울", sigungu: "중구", area: "25평" }).body, "새집증후군 · 서울 중구 · 25평");
});

const syncRow: SyncRow = {
  id: "3f2a9c1e-1111-4222-8333-444455556666",
  created_at: "2026-12-06T05:07:00.000Z",
  status: "pending",
  service: "aircon",
  clean_type: null,
  building_type: null,
  building_other: null,
  business_type: null,
  business_other: null,
  rooms: null,
  bathrooms: null,
  balconies: null,
  structure: null,
  extra_services: [],
  aircon_units: null,
  mail_claimed_at: null,
  mail_skipped_at: null,
  area: null,
  sido: "서울",
  sigungu: "중구",
  address_detail: "가짜동 101호",
  preferred_date: "12월 둘째 주",
  customer_name: "가짜성함",
  phone: "010-0123-4567",
  message: null,
  image_paths: [],
  consent_at: "2026-12-06T05:07:00.000Z",
  visible_on_board: true,
  sheet_synced_at: null,
  notified_at: null,
  sync_attempts: 0,
  last_sync_error: null,
  push_sent_at: null,
  first_contact_at: null,
};
const SITE = "https://example.vercel.app";

test("시트 한 줄: 평수 칸만 빈칸, 칸 수와 다른 칸은 그대로", () => {
  const empty = buildSheetRow(syncRow, SITE);
  const filled = buildSheetRow({ ...syncRow, area: "32평" }, SITE);
  const i = SHEET_HEADERS.indexOf("공급 평수");
  assert.equal(empty.length, SHEET_HEADERS.length);
  assert.equal(empty[i], "");
  assert.equal(filled[i], "32평");
  assert.deepEqual(empty.filter((_, k) => k !== i), filled.filter((_, k) => k !== i));
  assert.ok(empty.every((v) => typeof v === "string"));
});

test("메일: 평수가 없으면 '공급 평수' 줄만 빠진다(제목 · 다른 줄 그대로)", () => {
  const { address_detail: _a, ...safe } = syncRow;
  void _a;
  const empty = buildNotifyEmail(safe, SITE);
  const filled = buildNotifyEmail({ ...safe, area: "32평" }, SITE);
  assert.equal(empty.subject, filled.subject);
  for (const body of [empty.html, empty.text]) assert.ok(!body.includes("공급 평수"));
  assert.ok(filled.text.includes("공급 평수: 32평"));
  assert.deepEqual(
    empty.text.split("\n"),
    filled.text.split("\n").filter((l) => l !== "공급 평수: 32평"),
  );
});
