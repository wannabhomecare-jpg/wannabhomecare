import assert from "node:assert/strict";
import test from "node:test";
import { CATEGORIES } from "../src/content/categories";
import {
  applyTextOverrides,
  listTextFields,
  normalizeTextOverrides,
  categoryTextKey,
} from "../src/lib/category-text";
import { applyServiceOverrides, DEFAULT_SERVICES, SERVICE_KEYS } from "../src/lib/services";

const clean = CATEGORIES.clean;
/** 초안은 2026-12-04 에 모두 확정됐다. 초안 표시가 이어지는지는 초안을 하나 붙인 사본으로 본다 */
const drafted = structuredClone(clean);
drafted.why.need = { ...drafted.why.need, draft: true, draftNote: "시험용" };

test("고칠 수 있는 칸: 글자만, 사진 경로·위치·종류·주소·초안 메모·이름은 빠진다", () => {
  for (const slug of SERVICE_KEYS) {
    const fields = listTextFields(CATEGORIES[slug]);
    assert.ok(fields.length > 20, slug);
    const paths = fields.map((f) => f.path);
    assert.equal(new Set(paths).size, paths.length, `${slug} 경로 중복`);
    for (const p of paths) {
      const last = p.split(".").at(-1)!;
      assert.ok(
        ![
          "src",
          "poster",
          "focus",
          "kind",
          "swatch",
          "href",
          "icon",
          "draftNote",
          "slug",
          "source",
          "quoteService",
        ].includes(last),
        p,
      );
      assert.notEqual(p, "name");
      assert.doesNotMatch(p, /__proto__|constructor|prototype/);
    }
    assert.ok(fields.every((f) => f.label && f.section));
  }
  assert.ok(listTextFields(clean).every((f) => !f.draft), "확정된 문구에 초안 표시");
  const need = listTextFields(drafted).find((f) => f.path === "why.need.title");
  assert.equal(need?.draft, true);
  assert.ok(!listTextFields(drafted).some((f) => f.path.endsWith("draftNote")));
  assert.equal(need?.label, "왜 필요한가요 › 제목");
  assert.ok(listTextFields(clean).some((f) => f.path === "faq.0.q" && f.label === "1번 › 질문"));
});

test("저장 값 정리: 없는 칸·글자 아님·빈 값·기본값과 같음·너무 김은 버린다", () => {
  const ov = normalizeTextOverrides(
    {
      "why.need.title": "  새 제목\r\n둘째 줄 ",
      "hero.image.src": "/evil.webp",
      "__proto__.x": "a",
      "why.diff.title": clean.why.diff.title,
      "faq.0.q": "",
      "faq.0.a": 3,
      "faq.1.a": "x".repeat(3001),
      "nope.path": "a",
    },
    clean,
  );
  assert.deepEqual(ov, { "why.need.title": "새 제목\n둘째 줄" });
  assert.deepEqual(normalizeTextOverrides(null, clean), {});
  assert.deepEqual(normalizeTextOverrides(["a"], clean), {});
});

test("덮어쓰기: 고친 칸만 바뀌고 원본은 그대로", () => {
  const before = structuredClone(clean);
  const c = applyTextOverrides(clean, {
    "why.need.title": "새 제목",
    "faq.0.a": "새 답",
    "hero.chips.1": "새 칩",
    "hero.image.src": "/x.webp",
  });
  assert.equal(c.why.need.title, "새 제목");
  assert.equal(c.faq[0].a, "새 답");
  assert.equal(c.hero.chips[1], "새 칩");
  assert.equal(c.hero.image.src, clean.hero.image.src);
  assert.equal(c.why.need.draft, undefined);
  assert.equal(applyTextOverrides(drafted, { "why.need.title": "새 제목" }).why.need.draft, true);
  assert.deepEqual(clean, before);
  assert.equal(applyTextOverrides(clean, {}), clean);
  assert.equal(categoryTextKey("clean"), "category_text:clean");
  assert.ok(categoryTextKey("newhome").length <= 60);
});

test("메뉴 이름·순서: 저장 순서대로, 빠진 것은 기본 순서로 뒤에, 빈 이름은 기본값", () => {
  assert.deepEqual(
    applyServiceOverrides([]).map((s) => s.key),
    [...SERVICE_KEYS],
  );
  assert.deepEqual(
    applyServiceOverrides(null).map((s) => s.key),
    [...SERVICE_KEYS],
  );
  const list = applyServiceOverrides([
    { key: "grout", name: " 줄눈시공 ", summary: "" },
    { key: "clean" },
    { key: "zzz", name: "x" },
    "bad",
  ]);
  assert.deepEqual(
    list.map((s) => s.key),
    ["grout", "clean", "aircon", "kirby", "coating", "newhome"],
  );
  assert.equal(list[0].name, "줄눈시공");
  assert.equal(list[0].summary, DEFAULT_SERVICES.find((s) => s.key === "grout")!.summary);
  assert.equal(list.length, 6);
});
