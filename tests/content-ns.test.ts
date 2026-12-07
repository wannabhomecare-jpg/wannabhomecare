import assert from "node:assert/strict";
import { test } from "node:test";
import { contentKey, contentNamespace, deletablePaths, e2ePixel, TEST_NS } from "../src/lib/content-ns";

// 실제 주소가 읽는 키(시험 전후로 한 글자도 바뀌면 안 되는 것)
const REAL_KEYS = ["services", "before_after", "review_captures", "live_board", "hero_slides", "promise_section", "category_text:clean", "category_media:aircon"];

test("시험 격리: 값이 없으면 예전과 똑같다(키 그대로)", () => {
  assert.equal(contentNamespace({}), null);
  assert.equal(contentNamespace({ SITE_CONTENT_NS: "" }), null);
  for (const k of REAL_KEYS) {
    assert.equal(contentKey(k, contentNamespace({})), k);
    assert.equal(contentKey(k, null), k);
  }
});

test("시험 격리: SITE_CONTENT_NS=e2e 인 로컬 서버만 'e2e:' 키를 쓴다", () => {
  assert.equal(TEST_NS, "e2e");
  assert.equal(contentNamespace({ SITE_CONTENT_NS: "e2e" }), "e2e");
  assert.equal(contentNamespace({ SITE_CONTENT_NS: " e2e " }), "e2e");
  for (const k of REAL_KEYS) assert.equal(contentKey(k, contentNamespace({ SITE_CONTENT_NS: "e2e" })), `e2e:${k}`);
  // 다른 이름은 받지 않는다(시험이 /api/e2e 로 확인하고 멈춘다)
  assert.equal(contentNamespace({ SITE_CONTENT_NS: "test" }), null);
  assert.equal(contentNamespace({ SITE_CONTENT_NS: "E2E" }), null);
  // 키 길이 제한(60자) 안
  assert.ok(REAL_KEYS.every((k) => `e2e:${k}`.length <= 60));
});

test("시험 격리: Vercel(production · preview)에서는 값이 있어도 쓰지 않는다", () => {
  assert.equal(contentNamespace({ SITE_CONTENT_NS: "e2e", VERCEL: "1" }), null);
  assert.equal(contentKey("services", contentNamespace({ SITE_CONTENT_NS: "e2e", VERCEL: "1" })), "services");
});

test("시험 격리: 격리 서버는 실제 키의 값이 쓰는 사진 파일을 지우지 않는다", () => {
  const rows = [
    { key: "category_media:clean", value: { "scope.rooms.5.image": { url: "https://x/site-media/category/clean/owner.webp", path: "category/clean/owner.webp" } } },
    { key: "before_after", value: [{ id: "a", before: { path: "before-after/aircon/p2g/coil-before.webp" } }] },
    // 시험 복사본(같은 파일 + 시험 중 올린 파일)
    { key: "e2e:category_media:clean", value: { "scope.rooms.5.image": { path: "category/clean/test-1.webp" }, "hero.image": { path: "category/clean/owner.webp" } } },
  ];
  const want = ["category/clean/owner.webp", "category/clean/test-1.webp", "before-after/aircon/p2g/coil-before.webp", "before-after/clean/test-2.webp"];
  assert.deepEqual(deletablePaths(want, rows, "e2e"), ["category/clean/test-1.webp", "before-after/clean/test-2.webp"]);
  // 격리 서버가 아니면 예전과 똑같이 모두
  assert.deepEqual(deletablePaths(want, rows, null), want);
});

test("픽셀 시험 모드(Phase 4g): 격리 서버 + E2E_PIXEL=1 일 때만 · Vercel 에서는 값이 있어도 아님", () => {
  assert.equal(e2ePixel({ SITE_CONTENT_NS: "e2e", E2E_PIXEL: "1" }), true);
  assert.equal(e2ePixel({ SITE_CONTENT_NS: "e2e" }), false);
  assert.equal(e2ePixel({ E2E_PIXEL: "1" }), false);
  assert.equal(e2ePixel({ SITE_CONTENT_NS: "e2e", E2E_PIXEL: "1", VERCEL: "1" }), false);
});
