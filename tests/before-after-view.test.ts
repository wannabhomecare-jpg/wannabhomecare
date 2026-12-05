import assert from "node:assert/strict";
import test from "node:test";
import {
  AI_NOTE,
  BADGE_FADE,
  badgeShown,
  FUMES_NOTE,
  STAGED_NOTE,
  baAlt,
  beforeAfterTitle,
  hintPosition,
  kindNote,
  proofButtonLabel,
  sideKindLabels,
  sideSizes,
  sliderFrameWidth,
  sliderKindLabel,
  sliderSizes,
} from "../src/lib/before-after-view";

const real = { kind: "real" as const };
const staged = { kind: "staged" as const };
const ai = { kind: "ai" as const };
const fumes = { kind: "staged" as const, effect: "fumes" as const };

test("겹쳐 보기 표시: 실제 · 후만 연출 · AI · 연무(종류와 상관없이 '연출 이미지')", () => {
  assert.equal(sliderKindLabel(real), "실제 현장 사진");
  assert.equal(sliderKindLabel({}), "실제 현장 사진");
  assert.equal(sliderKindLabel(staged), "전: 실제 사진 · 후: 연출 이미지");
  assert.equal(sliderKindLabel(ai), "AI 연출 이미지");
  assert.equal(sliderKindLabel(fumes), "연출 이미지");
  assert.equal(sliderKindLabel({ kind: "ai", effect: "fumes" }), "연출 이미지");
});

test("나란히 보기 표시: 사진마다 실제/연출", () => {
  assert.deepEqual(sideKindLabels(real), ["실제 현장 사진", "실제 현장 사진"]);
  assert.deepEqual(sideKindLabels(staged), ["실제 현장 사진", "연출 이미지"]);
  assert.deepEqual(sideKindLabels(ai), ["AI 연출 이미지", "AI 연출 이미지"]);
  assert.deepEqual(sideKindLabels(fumes), ["연출 이미지", "연출 이미지"]);
});

test("틀 아래 안내 문장: real 만 카테고리 문구, 나머지는 코드에 고정된 문장", () => {
  assert.equal(kindNote(real, "카테고리 문구"), "카테고리 문구");
  assert.equal(kindNote(staged, "카테고리 문구"), STAGED_NOTE);
  assert.equal(kindNote(ai, "카테고리 문구"), AI_NOTE);
  assert.equal(kindNote(fumes, "카테고리 문구"), FUMES_NOTE);
  // 연출 문장에 '실제 작업 사진' · '실제 시공 사진'이라는 말이 없다
  for (const t of [STAGED_NOTE, AI_NOTE, FUMES_NOTE]) assert.doesNotMatch(t, /실제 (작업|시공) 사진(입니다|이에요)/);
});

test("대체 텍스트: 연출인 사진만 끝에 '(연출 이미지)'", () => {
  const b: [string, string] = ["세척 전", "세척 후"];
  assert.equal(baAlt({ ...real, label: "송풍팬" }, "before", b), "송풍팬 세척 전");
  assert.equal(baAlt({ ...real, label: "송풍팬" }, "after", b), "송풍팬 세척 후");
  assert.equal(baAlt({ ...staged, label: "송풍팬" }, "before", b), "송풍팬 세척 전");
  assert.equal(baAlt({ ...staged, label: "송풍팬" }, "after", b), "송풍팬 세척 후 (연출 이미지)");
  assert.equal(baAlt({ ...ai, label: "욕실 바닥" }, "before", ["시공 전", "시공 후"]), "욕실 바닥 시공 전 (연출 이미지)");
  assert.equal(baAlt({ ...fumes, label: "새 아파트 방" }, "before", ["시공 전", "시공 후"]), "새 아파트 방 시공 전 (연출 이미지)");
  assert.equal(baAlt({ ...fumes, label: "새 아파트 방" }, "after", ["시공 전", "시공 후"]), "새 아파트 방 시공 후 (연출 이미지)");
  assert.equal(proofButtonLabel(b), "실제 세척 후 사진 보기");
});

test("구역 제목: 공개된 짝에 실제 사진이 하나도 없으면 titleWhenStaged", () => {
  const ba = { title: "같은 자리, 줄눈 시공 전과 후", titleWhenStaged: "줄눈 시공 전과 후, 한눈에 비교해 보세요" };
  assert.equal(beforeAfterTitle(ba, [ai, ai]), ba.titleWhenStaged);
  assert.equal(beforeAfterTitle(ba, [ai, real]), ba.title);
  assert.equal(beforeAfterTitle(ba, [{}]), ba.title);
  assert.equal(beforeAfterTitle(ba, []), ba.title);
  assert.equal(beforeAfterTitle(ba, [fumes]), ba.titleWhenStaged);
  assert.equal(beforeAfterTitle({ title: "제목" }, [ai]), "제목");
});

test("틀 크기 · sizes", () => {
  assert.equal(sliderFrameWidth({ width: 1600, height: 1200 }), "min(100%, 920px, calc(72svh * 1.3333))");
  assert.equal(sliderFrameWidth({ width: 1200, height: 1600 }), "min(100%, 480px, calc(72svh * 0.75))");
  assert.equal(sliderSizes({ width: 1600, height: 1200 }), "(min-width: 1024px) 920px, 94vw");
  assert.equal(sliderSizes({ width: 1200, height: 1600 }), "(min-width: 640px) 480px, 94vw");
  assert.equal(sideSizes({ width: 1200, height: 1600 }), "(min-width: 1024px) 432px, 47vw");
  assert.equal(sideSizes({ width: 1600, height: 1200 }), "(min-width: 640px) 432px, 94vw");
});

test("손잡이 안내 움직임: 50 → 38 → 62 → 50", () => {
  assert.equal(hintPosition(0), 50);
  assert.equal(Math.round(hintPosition(1 / 3)), 38);
  assert.equal(Math.round(hintPosition(2 / 3)), 62);
  assert.equal(hintPosition(1), 50);
  for (let t = 0; t <= 1; t += 0.05) {
    const v = hintPosition(t);
    assert.ok(v >= 38 && v <= 62, `t=${t} v=${v}`);
  }
});

test("겹쳐 보기 '전' · '후' 이름표: 8% 아래면 '전', 92% 위면 '후'를 숨긴다(0.15초)", () => {
  assert.deepEqual(BADGE_FADE, { beforeBelow: 8, afterAbove: 92, ms: 150 });
  assert.deepEqual(badgeShown(0), { before: false, after: true });
  assert.deepEqual(badgeShown(7.9), { before: false, after: true });
  assert.deepEqual(badgeShown(8), { before: true, after: true });
  assert.deepEqual(badgeShown(50), { before: true, after: true });
  assert.deepEqual(badgeShown(92), { before: true, after: true });
  assert.deepEqual(badgeShown(92.1), { before: true, after: false });
  assert.deepEqual(badgeShown(100), { before: true, after: false });
});
