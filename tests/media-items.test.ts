import assert from "node:assert/strict";
import test from "node:test";
import {
  beforeAfterBadges,
  beforeAfterPaths,
  moveItem,
  normalizeBeforeAfter,
  normalizePoints,
  normalizeReviews,
  publishedBeforeAfter,
  publishedReviews,
  ratioMismatch,
  setPublished,
} from "../src/lib/media-items";

const m = (p: string, w = 1200, h = 1600) => ({ url: `https://x.example/${p}`, path: p, width: w, height: h });

test("옛 후기 모양(service·region·month)을 새 모양으로 읽는다", () => {
  const out = normalizeReviews([{ id: "a", image: "/x.webp", service: "청소", region: "서울 중구", month: "2026-11", published: true }]);
  assert.equal(out.length, 1);
  assert.equal(out[0].label, "청소 · 서울 중구");
  assert.deepEqual(out[0].services, ["clean"]);
  assert.equal(out[0].image.url, "/x.webp");
});

test("새 후기 모양은 그대로, 모르는 서비스 키는 뺀다", () => {
  const out = normalizeReviews([{ id: "b", image: m("r.webp", 1080, 300), label: "이사청소", services: ["clean", "nope"], order: 2, published: true }]);
  assert.deepEqual(out[0].services, ["clean"]);
});

const ba = [
  { id: "c1", service: "clean", label: "창틀", before: m("1"), after: m("2"), order: 1, published: true },
  { id: "c2", service: "clean", label: "주방", before: m("3"), after: m("4"), order: 2, published: true },
  { id: "a1", service: "aircon", label: "필터", before: m("5"), after: m("6"), order: 1, published: true },
  { id: "c3", service: "clean", label: "욕실", before: m("7"), after: m("8"), order: 3, published: false },
];

test("순서 바꾸기: 같은 서비스 안에서만 움직이고 order 를 다시 매긴다", () => {
  const items = normalizeBeforeAfter(ba);
  const moved = moveItem(items, "c2", -1, (a, b) => a.service === b.service);
  const clean = moved.filter((x) => x.service === "clean").sort((a, b) => a.order - b.order).map((x) => x.id);
  assert.deepEqual(clean, ["c2", "c1", "c3"]);
  assert.equal(moved.find((x) => x.id === "a1")!.order, 1);
  // 맨 위에서 위로는 그대로
  assert.deepEqual(moveItem(items, "c1", -1, (a, b) => a.service === b.service), items);
});

test("공개 전환과 공개 목록", () => {
  const items = setPublished(normalizeBeforeAfter(ba), "c3", true);
  assert.deepEqual(publishedBeforeAfter(items, "clean").map((x) => x.id), ["c1", "c2", "c3"]);
  const hidden = setPublished(items, "c1", false);
  assert.deepEqual(publishedBeforeAfter(hidden, "clean").map((x) => x.id), ["c2", "c3"]);
});

test("후기는 services 에 그 서비스가 있는 공개 캡처만", () => {
  const r = normalizeReviews([
    { id: "1", image: m("a"), label: "", services: ["clean", "grout"], order: 1, published: true },
    { id: "2", image: m("b"), label: "", services: ["clean"], order: 2, published: false },
  ]);
  assert.equal(publishedReviews(r, "grout").length, 1);
  assert.equal(publishedReviews(r, "clean").length, 1);
  assert.equal(publishedReviews(r).length, 1);
});

test("배지와 비율 경고", () => {
  assert.deepEqual(beforeAfterBadges("clean"), ["청소 전", "청소 후"]);
  assert.deepEqual(beforeAfterBadges("aircon"), ["세척 전", "세척 후"]);
  assert.deepEqual(beforeAfterBadges("kirby"), ["케어 전", "케어 후"]);
  assert.deepEqual(beforeAfterBadges("coating"), ["시공 전", "시공 후"]);
  assert.equal(ratioMismatch({ width: 1200, height: 1600 }, { width: 600, height: 800 }), false);
  assert.equal(ratioMismatch({ width: 1600, height: 1200 }, { width: 1200, height: 1600 }), true);
});

test("전·후 새 칸: 보기 방식(없으면 slider) · 종류(없으면 real) · 실제 후 사진 · 효과 · 좌표", () => {
  const [a] = normalizeBeforeAfter([{ id: "x", service: "clean", label: "창틀", before: m("1"), after: m("2"), order: 1, published: true }]);
  assert.equal(a.display, "slider");
  assert.equal(a.kind, "real");
  assert.equal(a.proof, undefined);
  assert.equal(a.effect, undefined);
  assert.equal(a.points, undefined);

  const [b] = normalizeBeforeAfter([
    {
      id: "y",
      service: "aircon",
      label: "송풍팬",
      before: m("3", 1600, 1200),
      after: m("4", 1600, 1200),
      order: 1,
      published: true,
      display: "side",
      kind: "staged",
      proof: m("5", 1600, 1200),
      effect: "sparkle",
      points: [{ x: 0.2, y: 0.3 }, { x: 0.1, y: 0.1, x2: 0.1, y2: 0.9 }, { x: 1.2, y: 0.5 }, { x: "a", y: 0 }, null, { x: 0.5, y: 0.5, x2: 2 }],
    },
  ]);
  assert.equal(b.display, "side");
  assert.equal(b.kind, "staged");
  assert.equal(b.proof?.path, "5");
  assert.equal(b.effect, "sparkle");
  // 0~1 밖·글자·빈 값은 버리고, x2 만 틀린 선은 점으로
  assert.deepEqual(b.points, [{ x: 0.2, y: 0.3 }, { x: 0.1, y: 0.1, x2: 0.1, y2: 0.9 }, { x: 0.5, y: 0.5 }]);

  const [c] = normalizeBeforeAfter([
    { id: "z", service: "newhome", label: "방", before: m("6"), after: m("7"), order: 1, published: true, display: "grid", kind: "fake", proof: { url: 1 }, effect: "fire" },
  ]);
  assert.equal(c.display, "slider");
  assert.equal(c.kind, "real");
  assert.equal(c.proof, undefined);
  assert.equal(c.effect, undefined);
  // 좌표는 24개까지만
  const many = Array.from({ length: 40 }, (_, i) => ({ x: i / 40, y: 0.5 }));
  assert.equal(normalizePoints(many).length, 24);
});

test("짝을 지울 때 쓰는 파일 경로: 전 · 후 · 실제 후 사진 · 자르지 않은 실제 전 사진", () => {
  assert.deepEqual(beforeAfterPaths({ before: m("a"), after: m("b") }), ["a", "b"]);
  assert.deepEqual(beforeAfterPaths({ before: m("a"), after: m("b"), proof: m("c") }), ["a", "b", "c"]);
  assert.deepEqual(beforeAfterPaths({ before: m("a"), after: m("b"), proof: m("c"), proofBefore: m("d") }), ["a", "b", "c", "d"]);
  // 같은 파일은 한 번만
  assert.deepEqual(beforeAfterPaths({ before: m("a"), after: m("b"), proof: m("c"), proofBefore: m("a") }), ["a", "b", "c"]);
});

test("자르지 않은 실제 전 사진(proofBefore)은 실제 후 사진(proof)과 함께일 때만 읽는다", () => {
  const base = { service: "aircon", label: "냉각핀", before: m("crop", 1600, 1200), after: m("staged", 1600, 1200), order: 1, published: true, kind: "staged" };
  const [withBoth, onlyBefore, bad] = normalizeBeforeAfter([
    { id: "p", ...base, proof: m("real", 1600, 1200), proofBefore: m("orig", 1600, 1200) },
    { id: "q", ...base, order: 2, proofBefore: m("orig", 1600, 1200) },
    { id: "r", ...base, order: 3, proof: m("real", 1600, 1200), proofBefore: { url: 1 } },
  ]);
  assert.equal(withBoth.proofBefore?.path, "orig");
  assert.equal(withBoth.before.path, "crop");
  assert.equal(onlyBefore.proofBefore, undefined);
  assert.equal(bad.proof?.path, "real");
  assert.equal(bad.proofBefore, undefined);
});

test("효과 좌표의 세기(gain): 0.25 – 4 의 숫자만 지키고 아니면 버린다(= 1). 세기가 없는 예전 값은 그대로", () => {
  const pts = normalizePoints([
    { x: 0.1, y: 0.2, x2: 0.3, y2: 0.2, gain: 2 },
    { x: 0.1, y: 0.3, x2: 0.3, y2: 0.3, gain: 0.25 },
    { x: 0.1, y: 0.4, x2: 0.3, y2: 0.4, gain: 4 },
    { x: 0.1, y: 0.5, x2: 0.3, y2: 0.5, gain: 0.2 },
    { x: 0.1, y: 0.6, x2: 0.3, y2: 0.6, gain: 4.5 },
    { x: 0.1, y: 0.7, x2: 0.3, y2: 0.7, gain: "2" },
    { x: 0.1, y: 0.8, gain: Number.NaN },
    { x: 0.2, y: 0.9, gain: 1.5 },
  ]);
  assert.deepEqual(
    pts.map((p) => p.gain),
    [2, 0.25, 4, undefined, undefined, undefined, undefined, 1.5],
  );
  for (const i of [3, 4, 5, 6]) assert.equal("gain" in pts[i], false, `${i}: 버린 세기는 칸도 없다`);
  // 세기가 없는 예전 값(보완 1 의 선)은 한 글자도 바뀌지 않는다
  const old = [
    { x: 0.698, y: 0.175, x2: 0.6945, y2: 0.645 },
    { x: 0.5, y: 0.5 },
  ];
  assert.deepEqual(normalizePoints(old), old);
  // 저장 → 다시 읽기(관리자가 이름 · 순서 · 공개를 고쳐 저장해도 세기가 남는다)
  const [item] = normalizeBeforeAfter([
    { id: "n", service: "newhome", label: "방", before: m("1"), after: m("2"), order: 1, published: true, effect: "fumes", points: [{ x: 0.1, y: 0.1, x2: 0.1, y2: 0.9, gain: 2 }] },
  ]);
  const again = normalizeBeforeAfter(JSON.parse(JSON.stringify([{ ...item, label: "새 방", published: false }])))[0];
  assert.deepEqual(again.points, [{ x: 0.1, y: 0.1, x2: 0.1, y2: 0.9, gain: 2 }]);
  assert.equal(again.effect, "fumes");
});
