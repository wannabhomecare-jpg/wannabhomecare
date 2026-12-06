import assert from "node:assert/strict";
import { test } from "node:test";
import { CATEGORIES } from "../src/content/categories";
import type { CategoryContent } from "../src/content/categories/types";
import { applyTextOverrides } from "../src/lib/category-text";
import { principlesMode } from "../src/lib/category-media";
import { applyMediaOverrides, categoryMediaKey, listMediaSlots, normalizeMediaOverrides, slotStatus } from "../src/lib/category-media-overrides";
import { SERVICE_KEYS } from "../src/lib/services";

const BASE = "https://example.supabase.co/storage/v1/object/public/site-media/";
const file = (slug: string, name: string) => `category/${slug}/${name}.webp`;
const ov = (slug: string, name: string, extra: Record<string, unknown> = {}) => ({
  url: `${BASE}${file(slug, name)}`,
  path: file(slug, name),
  width: 1600,
  height: 1200,
  alt: "시험 사진",
  kind: "real",
  ...extra,
});

test("카테고리 사진: 칸 — 첫 화면 1 · 원칙 4 · 작업 과정 5(에어컨) · 청소 범위 6(청소), 늘리거나 줄이지 않음", () => {
  assert.equal(categoryMediaKey("clean"), "category_media:clean");
  const clean = listMediaSlots(CATEGORIES.clean);
  assert.deepEqual(clean.map((s) => s.group).join(","), ["hero", ...Array(4).fill("principles"), ...Array(6).fill("scope")].join(","));
  const aircon = listMediaSlots(CATEGORIES.aircon);
  assert.equal(aircon.filter((s) => s.group === "process").length, 5);
  for (const slug of ["kirby", "grout", "coating", "newhome"] as const) {
    assert.equal(listMediaSlots(CATEGORIES[slug]).length, 5, slug);
  }
  const entry = clean.find((s) => s.label === "청소 범위 · 현관");
  assert.ok(entry && entry.crop === "4:3" && entry.realOnly);
  assert.ok(aircon.filter((s) => s.group === "process").every((s) => s.crop === "3:4" && s.realOnly));
  assert.ok(clean.filter((s) => s.group === "principles").every((s) => s.crop === "4:3" && !s.realOnly));
  assert.equal(clean[0].crop, null, "첫 화면은 자르지 않음");
});

test("카테고리 사진: 덮어쓰기 — 현관 사진 · 설명 · 종류가 바뀌고 원본은 그대로", () => {
  const slot = listMediaSlots(CATEGORIES.clean).find((s) => s.label === "청소 범위 · 현관")!;
  const out = applyMediaOverrides(CATEGORIES.clean, { [slot.path]: ov("clean", "abc-1") }, BASE);
  const idx = Number(slot.path.split(".")[2]);
  assert.deepEqual(out.scope!.rooms[idx].image, { src: `${BASE}category/clean/abc-1.webp`, alt: "시험 사진", focus: "center", kind: "real" });
  assert.equal(CATEGORIES.clean.scope!.rooms[idx].image.src, "/real/clean/scope-entry-v2.webp", "원본 객체는 그대로");
  assert.equal(applyMediaOverrides(CATEGORIES.clean, {}, BASE), CATEGORIES.clean, "덮을 것이 없으면 같은 객체");
});

test("카테고리 사진: 올린 사진의 설명이 '카테고리 문구'에서 고친 설명보다 앞선다", () => {
  const path = "scope.rooms.0.image";
  const texted = applyTextOverrides(CATEGORIES.clean, { [`${path}.alt`]: "문구에서 고친 설명" });
  assert.equal(texted.scope!.rooms[0].image.alt, "문구에서 고친 설명");
  const out = applyMediaOverrides(texted, { [path]: ov("clean", "x", { alt: "올린 사진 설명" }) }, BASE);
  assert.equal(out.scope!.rooms[0].image.alt, "올린 사진 설명");
});

test("카테고리 사진: 모르는 경로 · 틀린 값은 버린다", () => {
  const good = ov("clean", "ok");
  const raw = {
    "hero.videos.0.poster": good, // 바꿀 수 없는 칸
    "scope.rooms.99.image": good, // 없는 칸
    "principles.items.0.image": { ...good, url: "https://other.example.com/x.webp" }, // 다른 곳 주소
    "principles.items.1.image": { ...good, path: "before-after/clean/x.webp", url: `${BASE}before-after/clean/x.webp` }, // 다른 폴더
    "principles.items.2.image": { ...good, path: file("aircon", "y"), url: `${BASE}${file("aircon", "y")}` }, // 다른 카테고리 폴더
    "principles.items.3.image": { ...good, alt: "" }, // 설명 없음
    "scope.rooms.0.image": { ...good, kind: "ai" }, // 청소 범위에 AI
    "scope.rooms.1.image": { ...good, width: 0 },
    "scope.rooms.2.image": { ...good, alt: "가".repeat(121) },
    "scope.rooms.3.image": "문자열",
    "hero.image": good,
  };
  assert.deepEqual(Object.keys(normalizeMediaOverrides(raw, CATEGORIES.clean, BASE)), ["hero.image"]);
  assert.deepEqual(normalizeMediaOverrides(null, CATEGORIES.clean, BASE), {});
  assert.deepEqual(normalizeMediaOverrides([good], CATEGORIES.clean, BASE), {});
  // 작업 과정도 실제 사진만
  const air = normalizeMediaOverrides({ "process.gallery.items.0.image": ov("aircon", "p", { kind: "ai", width: 1200, height: 1600 }) }, CATEGORIES.aircon, BASE);
  assert.deepEqual(air, {});
});

/** 원칙 카드 사진을 뺀 사본(기본 사진이 없는 화면을 흉내 — 2h 부터는 여섯 화면 모두 기본 사진이 있다) */
function withoutPrincipleImages(c: CategoryContent): CategoryContent {
  const copy = structuredClone(c);
  copy.principles.items.forEach((it) => delete it.image);
  return copy;
}

test("카테고리 사진: 원칙 네 칸을 모두 채우면 사진 카드, 한 칸이라도 비면 그림 카드", () => {
  // 기본 사진이 없는 화면(줄눈에서 사진을 뺀 사본)으로 규칙을 본다
  const bare = withoutPrincipleImages(CATEGORIES.grout);
  assert.deepEqual(principlesMode(bare.principles.items), { photo: false });
  const four = Object.fromEntries([0, 1, 2, 3].map((i) => [`principles.items.${i}.image`, ov("grout", `p${i}`)]));
  const all = applyMediaOverrides(bare, four, BASE);
  assert.deepEqual(principlesMode(all.principles.items), { photo: true, lead: "사진은 실제 작업 현장입니다." });
  const withAi = applyMediaOverrides(bare, { ...four, "principles.items.2.image": ov("grout", "p2", { kind: "ai" }) }, BASE);
  assert.equal(principlesMode(withAi.principles.items).lead, "사진은 이해를 돕기 위한 AI 연출 이미지입니다.");
  const three = { ...four };
  delete (three as Record<string, unknown>)["principles.items.3.image"];
  assert.deepEqual(principlesMode(applyMediaOverrides(bare, three, BASE).principles.items), { photo: false });
  // 아이콘은 그대로 남아 있다(한 칸이라도 비면 아이콘으로)
  assert.ok(all.principles.items.every((it) => it.icon));
});

test("카테고리 사진: 줄눈 원칙 카드는 기본이 AI 연출 사진 4장(2h) — 실제 사진 세 칸만 올리면 남은 칸은 기본 AI 사진 + AI 안내", () => {
  assert.deepEqual(principlesMode(CATEGORIES.grout.principles.items), { photo: true, lead: "사진은 이해를 돕기 위한 AI 연출 이미지입니다." });
  const three = Object.fromEntries([0, 1, 2].map((i) => [`principles.items.${i}.image`, ov("grout", `p${i}`)]));
  const mixed = applyMediaOverrides(CATEGORIES.grout, three, BASE);
  assert.deepEqual(
    mixed.principles.items.map((it) => it.image?.kind),
    ["real", "real", "real", "ai"],
  );
  assert.equal(mixed.principles.items[3].image?.src, "/photos/ai/principle-grout-4.webp");
  assert.deepEqual(principlesMode(mixed.principles.items), { photo: true, lead: "사진은 이해를 돕기 위한 AI 연출 이미지입니다." });
  const four = { ...three, "principles.items.3.image": ov("grout", "p3") };
  assert.deepEqual(principlesMode(applyMediaOverrides(CATEGORIES.grout, four, BASE).principles.items), { photo: true, lead: "사진은 실제 작업 현장입니다." });
});

test("카테고리 사진: '카테고리 문구'에서 고친 글자가 있어도 원칙 카드 사진은 그대로 붙는다(네 화면)", () => {
  for (const slug of ["kirby", "grout", "coating", "newhome"] as const) {
    const text = { "principles.items.0.title": "고친 제목", "principles.items.1.body": "고친 본문", "principles.items.2.image.alt": "고친 사진 설명 (AI 연출 이미지)" };
    const c = applyMediaOverrides(applyTextOverrides(CATEGORIES[slug], text), {}, BASE);
    assert.equal(c.principles.items[0].title, "고친 제목", slug);
    assert.equal(c.principles.items[1].body, "고친 본문", slug);
    assert.equal(c.principles.items[2].image?.alt, "고친 사진 설명 (AI 연출 이미지)", slug);
    assert.deepEqual(
      c.principles.items.map((it) => it.image?.src),
      [1, 2, 3, 4].map((n) => `/photos/ai/principle-${slug}-${n}.webp`),
      slug,
    );
    assert.deepEqual(principlesMode(c.principles.items), { photo: true, lead: "사진은 이해를 돕기 위한 AI 연출 이미지입니다." }, slug);
  }
});

test("카테고리 사진: 청소 원칙 카드는 기본이 AI 연출 사진 4장 — 실제 사진으로 바꿔도 AI 칸이 남으면 AI 안내", () => {
  assert.deepEqual(principlesMode(CATEGORIES.clean.principles.items), { photo: true, lead: "사진은 이해를 돕기 위한 AI 연출 이미지입니다." });
  const three = Object.fromEntries([0, 1, 2].map((i) => [`principles.items.${i}.image`, ov("clean", `p${i}`)]));
  const mixed = applyMediaOverrides(CATEGORIES.clean, three, BASE);
  assert.equal(mixed.principles.items[3].image?.kind, "ai");
  assert.deepEqual(principlesMode(mixed.principles.items), { photo: true, lead: "사진은 이해를 돕기 위한 AI 연출 이미지입니다." });
  const four = { ...three, "principles.items.3.image": ov("clean", "p3") };
  assert.deepEqual(principlesMode(applyMediaOverrides(CATEGORIES.clean, four, BASE).principles.items), { photo: true, lead: "사진은 실제 작업 현장입니다." });
});

test("카테고리 사진: 칸 상태 — 올린 사진 / 기본 사진 / 그림", () => {
  const slots = listMediaSlots(CATEGORIES.clean);
  const o = normalizeMediaOverrides({ "hero.image": ov("clean", "h") }, CATEGORIES.clean, BASE);
  assert.equal(slotStatus(slots[0], o), "uploaded");
  assert.equal(slotStatus(slots[0], {}), "default");
  assert.equal(slotStatus(slots[1], {}), "default", "청소 원칙 카드는 기본 사진(AI 연출)");
  assert.equal(slotStatus(slots[5], {}), "default", "청소 범위는 기본 사진");
  // 2h 부터 여섯 화면 모두 원칙 카드에 기본 사진이 있다. '그림'은 기본 사진이 없는 칸(사진을 뺀 사본)에서만
  for (const slug of SERVICE_KEYS) {
    const principleSlots = listMediaSlots(CATEGORIES[slug]).filter((x) => x.group === "principles");
    assert.deepEqual(principleSlots.map((x) => slotStatus(x, {})), ["default", "default", "default", "default"], `${slug} 원칙 카드는 기본 사진`);
  }
  assert.equal(slotStatus(listMediaSlots(withoutPrincipleImages(CATEGORIES.grout))[1], {}), "icon", "기본 사진이 없으면 그림");
});
