/**
 * Phase 2h — 견적 화면의 괄호 조사 '을(를)'를 받침에 맞는 조사 하나로 바꿨다.
 * - eulReul: 마지막 글자에 받침이 있으면 '을', 없으면 '를'
 * - 견적 항목 이름 12개가 모두 한글로 끝나는지(한글이 아닌 글자로 끝나는 이름이 생기면 여기서 실패한다)
 * - 답이 빠진 질문 알림 14개, PC 옆 안내('이어서 …를 차례로 여쭤봅니다.')
 * - 화면 글자(주석 밖)에 괄호 조사가 없는지(src 전체)
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { endsWithHangul, eulReul } from "../src/lib/josa";
import { STEP_LABEL, stepsFor, type StepId } from "../src/lib/quote";
import { stepCheckMessage } from "../src/lib/quote-schema";

/** 프롬프트 표: 항목 · 바뀐 뒤 글자 */
const EXPECTED: Record<StepId, string> = {
  service: "서비스 선택을",
  cleanType: "청소 형태를",
  building: "건물 형태를",
  business: "업종을",
  rooms: "방 · 화장실 · 베란다를",
  structure: "구조를",
  extras: "함께 알아보는 견적을",
  aircon: "에어컨 종류 · 대수를",
  kirby: "컬비청소를",
  area: "평수를",
  address: "주소를",
  date: "날짜를",
  contact: "연락처를",
  message: "요청사항을",
};

test("eulReul: 받침이 있으면 '을', 없으면 '를'", () => {
  for (const w of ["업종", "견적", "요청사항", "서비스 선택", "책"]) assert.equal(eulReul(w), "을", w);
  for (const w of ["날짜", "연락처", "주소", "평수", "구조", "베란다", "형태", "가"]) assert.equal(eulReul(w), "를", w);
  // 끝 공백은 보지 않는다
  assert.equal(eulReul("주소 "), "를");
  assert.equal(eulReul("업종 "), "을");
});

test("endsWithHangul: 한글 음절(가 – 힣)로 끝나는지", () => {
  for (const w of ["가", "힣", "연락처", "방 · 화장실 · 베란다"]) assert.equal(endsWithHangul(w), true, w);
  for (const w of ["", "A/S", "1:1", "HEPA", "평수)", "ㄱ"]) assert.equal(endsWithHangul(w), false, w);
});

test("견적 항목 이름 14개는 모두 한글로 끝난다(아니면 조사를 정해야 한다)", () => {
  const labels = Object.entries(STEP_LABEL);
  assert.equal(labels.length, 14);
  for (const [step, label] of labels) {
    assert.ok(endsWithHangul(label), `${step}: '${label}' 가 한글로 끝나지 않습니다 — 조사를 정해 주세요`);
  }
});

test("답이 빠진 질문 알림 14개: 괄호 조사 없이 받침에 맞는 조사 하나", () => {
  for (const step of Object.keys(STEP_LABEL) as StepId[]) {
    const m = stepCheckMessage(step);
    assert.equal(m, `${EXPECTED[step]} 확인해 주세요`);
    assert.ok(!m.includes("("), m);
  }
});

test("PC 옆 안내: 남은 항목의 마지막 이름에 맞춘 조사(요청사항은 넣지 않음)", () => {
  /** QuoteWizard 의 옆 안내와 같은 방식 */
  const note = (steps: StepId[], idx: number) => {
    const remaining = steps
      .slice(idx + 1)
      .filter((s) => s !== "message")
      .map((s) => STEP_LABEL[s]);
    return remaining.length ? `이어서 ${remaining.join(", ")}${eulReul(remaining[remaining.length - 1])} 차례로 여쭤봅니다.` : null;
  };
  assert.equal(note(stepsFor({ service: "aircon" }), 1), "이어서 주소, 날짜, 연락처를 차례로 여쭤봅니다.");
  assert.equal(note(stepsFor({ service: "newhome" }), 1), "이어서 평수, 주소, 날짜, 연락처를 차례로 여쭤봅니다.");
  assert.equal(note(stepsFor({ service: "clean" }), 1), "이어서 평수, 주소, 날짜, 연락처를 차례로 여쭤봅니다.");
  // 연락처 화면에서는 남은 항목이 요청사항뿐이라 안내가 없다
  const air = stepsFor({ service: "aircon" });
  assert.equal(note(air, air.indexOf("contact")), null);
});

/** 주석을 뺀 소스(scripts/lib/site-chars.mjs 와 같은 방식) */
function stripComments(text: string) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*)/.test(l))
    .map((l) => l.replace(/\s\/\/.*$/, ""))
    .join("\n");
}
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

test("화면 글자(주석 밖)에 괄호 조사가 없다 — src 전체(관리자 화면 포함)", () => {
  const BRACKET = /을\(를\)|를\(을\)|이\(가\)|가\(이\)|은\(는\)|는\(은\)|와\(과\)|과\(와\)|\(으\)로|\(이\)라/;
  const found = walk("src")
    .filter((f) => /\.(tsx?|mjs)$/.test(f))
    .flatMap((f) =>
      stripComments(readFileSync(f, "utf8"))
        .split("\n")
        .filter((l) => BRACKET.test(l))
        .map((l) => `${f}: ${l.trim().slice(0, 80)}`),
    );
  assert.deepEqual(found, []);
});
