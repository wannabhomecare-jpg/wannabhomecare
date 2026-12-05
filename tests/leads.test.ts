/**
 * Phase 4c 2단계 바로 답하기 — 순수 함수.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { OTHER_OPTION } from "../src/lib/quote";
import {
  answersText,
  DEFAULT_TEMPLATES,
  durationLabel,
  elapsed,
  EXAMPLE_VARS,
  fillTemplate,
  MAX_TEMPLATES,
  medianContactMinutes,
  normalizeTemplates,
  platformFromUA,
  requestAnswers,
  replyVars,
  smsHref,
  telHref,
  templatesError,
} from "../src/lib/leads";

test("기본 문구 3개는 글자 그대로", () => {
  assert.deepEqual(
    DEFAULT_TEMPLATES.map((t) => t.name),
    ["첫 인사", "전화가 안 될 때", "작업 후 인사"],
  );
  assert.equal(
    DEFAULT_TEMPLATES[0].body,
    "안녕하세요, 워너비홈케어입니다. {성함}님이 남겨 주신 {서비스} 견적 문의를 확인했습니다. 통화 괜찮으신 시간을 알려 주시면 그때 연락드리겠습니다.",
  );
  assert.equal(
    DEFAULT_TEMPLATES[1].body,
    "안녕하세요, 워너비홈케어입니다. {서비스} 견적 문의로 전화드렸는데 연결되지 않아 문자 남깁니다. 편하신 시간에 전화나 문자 주세요.",
  );
  assert.equal(
    DEFAULT_TEMPLATES[2].body,
    "안녕하세요, 워너비홈케어입니다. {서비스} 작업을 마쳤습니다. 살펴보시고 불편한 점이 있으면 편하게 말씀해 주세요. 이용해 주셔서 감사합니다.",
  );
  for (const t of DEFAULT_TEMPLATES) assert.ok(t.body.length <= 300);
});

test("자리 채우기: 아는 자리는 바꾸고 모르는 자리는 그대로", () => {
  const vars = { 성함: "김예시", 서비스: "입주청소", 지역: "서울 강남구", 평수: "34평", 날짜: "12월 20일" };
  assert.equal(fillTemplate("{성함}님 {서비스} {지역} {평수} {날짜}", vars), "김예시님 입주청소 서울 강남구 34평 12월 20일");
  assert.equal(fillTemplate("{성함}님 {전화} {성함}", vars), "김예시님 {전화} 김예시");
  assert.equal(fillTemplate("{날짜} 방문", { ...vars, 날짜: "" }), "{날짜} 방문");
  assert.equal(fillTemplate("{{성함}}", vars), "{김예시}");
  assert.equal(fillTemplate("중괄호 없음", vars), "중괄호 없음");
  assert.equal(fillTemplate("$& $1 {성함}", vars), "$& $1 김예시");
  assert.equal(fillTemplate(DEFAULT_TEMPLATES[0].body, EXAMPLE_VARS).includes("김예시님이 남겨 주신 입주청소 견적 문의"), true);
});

test("견적 행 → 문구 값", () => {
  const v = replyVars({
    customer_name: " 홍길동 ",
    service: "clean",
    clean_type: "입주청소",
    sido: "서울",
    sigungu: "강남구",
    area: "34",
    preferred_date: "2026-12-20",
  });
  assert.deepEqual(v, { 성함: "홍길동", 서비스: "입주청소", 지역: "서울 강남구", 평수: "34평", 날짜: "2026-12-20" });
  assert.equal(replyVars({ customer_name: "a", service: "grout", clean_type: null, sido: "경기", sigungu: "수원시", area: "모름", preferred_date: null }).평수, "모름");
});

test("문구 저장 값 확인", () => {
  assert.equal(normalizeTemplates(null).customized, false);
  assert.equal(normalizeTemplates(null).templates.length, 3);
  const many = Array.from({ length: 9 }, (_, i) => ({ id: `t${i}`, name: `이름${i}`, body: "내용" }));
  assert.equal(normalizeTemplates({ templates: many }).templates.length, MAX_TEMPLATES);
  const bad = normalizeTemplates({
    templates: [
      { id: "ok", name: "좋음", body: "내용" },
      { id: "ok", name: "같은 id", body: "내용" },
      { id: "BAD ID", name: "x", body: "y" },
      { id: "long", name: "x", body: "가".repeat(301) },
      { id: "empty", name: " ", body: "y" },
      "문자열",
    ],
  });
  assert.deepEqual(
    bad.templates.map((t) => t.id),
    ["ok"],
  );
  assert.deepEqual(normalizeTemplates({ templates: [] }), { templates: [], customized: true });
  assert.equal(templatesError([{ name: "a", body: "b" }]), null);
  assert.match(templatesError([{ name: "", body: "b" }]) ?? "", /이름/);
  assert.match(templatesError([{ name: "a", body: "가".repeat(301) }]) ?? "", /300자/);
  assert.match(templatesError(Array.from({ length: 7 }, () => ({ name: "a", body: "b" }))) ?? "", /6개/);
});

test("문자 주소: 아이폰은 &body=, 안드로이드는 ?body=", () => {
  assert.equal(smsHref("010-1234-5678", "안녕하세요", "ios"), "sms:01012345678&body=%EC%95%88%EB%85%95%ED%95%98%EC%84%B8%EC%9A%94");
  assert.equal(smsHref("010-1234-5678", "안녕하세요", "android"), "sms:01012345678?body=%EC%95%88%EB%85%95%ED%95%98%EC%84%B8%EC%9A%94");
  // 특수 문자 · 띄어쓰기 · 줄바꿈
  const body = "A&B=C?D#E %F\r\n둘째 줄\n+셋째";
  const ios = smsHref("010 1234 5678", body, "ios");
  const android = smsHref("(010)1234-5678", body, "android");
  assert.ok(ios.startsWith("sms:01012345678&body="));
  assert.ok(android.startsWith("sms:01012345678?body="));
  const iosBody = ios.split("&body=")[1];
  const androidBody = android.split("?body=")[1];
  assert.equal(iosBody, androidBody);
  assert.equal(decodeURIComponent(iosBody), "A&B=C?D#E %F\n둘째 줄\n+셋째");
  assert.ok(!/[ &?#\n]/.test(iosBody), "본문 안의 & ? # 띄어쓰기 줄바꿈은 모두 바뀐다");
  assert.ok(iosBody.includes("%0A") && iosBody.includes("%20") && iosBody.includes("%26") && iosBody.includes("%3F") && iosBody.includes("%23"));
  assert.equal(telHref("010-1234-5678"), "tel:01012345678");
  assert.equal(platformFromUA("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)"), "ios");
  assert.equal(platformFromUA("Mozilla/5.0 (Linux; Android 15; SM-S928N)"), "android");
  assert.equal(platformFromUA("Mozilla/5.0 (Windows NT 10.0; Win64; x64)"), "pc");
});

test("접수 후 지난 시간: 경계", () => {
  const now = new Date("2026-12-05T12:00:00Z");
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const M = 60_000;
  const H = 60 * M;
  assert.deepEqual(elapsed(ago(0), now), { label: "접수 후 0분", urgency: "normal" });
  assert.deepEqual(elapsed(ago(12 * M), now), { label: "접수 후 12분", urgency: "normal" });
  assert.deepEqual(elapsed(ago(30 * M - 1), now), { label: "접수 후 29분", urgency: "normal" });
  assert.deepEqual(elapsed(ago(30 * M), now), { label: "접수 후 30분", urgency: "soon" });
  assert.deepEqual(elapsed(ago(60 * M - 1), now), { label: "접수 후 59분", urgency: "soon" });
  assert.deepEqual(elapsed(ago(H), now), { label: "접수 후 1시간", urgency: "soon" });
  assert.deepEqual(elapsed(ago(3 * H - 1), now), { label: "접수 후 2시간", urgency: "soon" });
  assert.deepEqual(elapsed(ago(3 * H), now), { label: "접수 후 3시간", urgency: "late" });
  assert.deepEqual(elapsed(ago(24 * H - 1), now), { label: "접수 후 23시간", urgency: "late" });
  assert.deepEqual(elapsed(ago(24 * H), now), { label: "접수 후 1일", urgency: "late" });
  assert.deepEqual(elapsed(ago(50 * H), now), { label: "접수 후 2일", urgency: "late" });
  assert.deepEqual(elapsed(new Date(now.getTime() + 5 * M).toISOString(), now), { label: "접수 후 0분", urgency: "normal" });
});

test("첫 연락까지 중앙값: 5건 미만이면 없음", () => {
  const row = (mins: number) => ({ created_at: "2026-12-01T00:00:00Z", first_contact_at: new Date(Date.parse("2026-12-01T00:00:00Z") + mins * 60_000).toISOString() });
  assert.equal(medianContactMinutes([row(1), row(2), row(3), row(4)]), null);
  assert.equal(medianContactMinutes([row(1), row(2), row(3), row(4), row(100)]), 3);
  assert.equal(medianContactMinutes([row(1), row(2), row(3), row(4), row(10), row(100)]), 4);
  assert.equal(medianContactMinutes([row(5), row(5), row(5), row(5), { created_at: "2026-12-01T00:00:00Z", first_contact_at: null }]), null);
  assert.equal(durationLabel(12), "12분");
  assert.equal(durationLabel(60), "1시간");
  assert.equal(durationLabel(125), "2시간 5분");
  assert.equal(durationLabel(24 * 60 + 180), "1일 3시간");
  assert.equal(durationLabel(48 * 60), "2일");
});

test("내용 복사: 접수 시각 한 줄 + 답한 내용을 한 줄에 하나씩(기타 · 없음 처리)", () => {
  const row = {
    service: "clean",
    clean_type: "입주청소",
    building_type: OTHER_OPTION,
    building_other: "상가주택",
    business_type: null,
    business_other: null,
    rooms: 3,
    bathrooms: 2,
    balconies: null,
    structure: null,
    extra_services: [],
    area: "34평",
    sido: "서울",
    sigungu: "중구",
    address_detail: "시험 주소",
    preferred_date: "12월 20일",
    customer_name: "시험행",
    phone: "010-0000-0000",
    message: "",
  };
  const answers = requestAnswers(row);
  const text = answersText(answers, "2026-12-05T06:05:00Z");
  const lines = text.split("\n");
  assert.equal(lines[0], "견적 문의 · 접수 2026.12.05 15:05");
  assert.deepEqual(lines.slice(1), [
    "1. 서비스: 청소",
    "2. 청소 형태: 입주청소",
    "3. 건물 형태: 기타: 상가주택",
    "4. 방: 3",
    "5. 화장실: 2",
    "8. 함께 알아보는 견적: 없음",
    "9. 공급 평수: 34평",
    "10. 주소: 서울 중구 시험 주소",
    "11. 원하는 날짜: 12월 20일",
    "12. 성함: 시험행",
    "12. 휴대폰: 010-0000-0000",
    "13. 요청사항: 없음",
  ]);
  // 청소가 아니면 '함께 알아보는 견적' 줄이 없다
  assert.ok(!requestAnswers({ ...row, service: "aircon", clean_type: null }).some(([k]) => k.startsWith("8.")));
});
