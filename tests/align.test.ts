import assert from "node:assert/strict";
import { test } from "node:test";
import {
  FRAMES,
  canvasMatrix,
  clampZoom,
  covers,
  coverCrop,
  fillFrame,
  fillLayer,
  fillTogether,
  anyGap,
  loadSize,
  rotateAt,
  setRotation,
  setZoomPercent,
  zoomAt,
  zoomPercent,
  type Layer,
} from "../src/lib/align";

const IMG = { w: 2400, h: 1800 };
const PORTRAIT = { w: 1800, h: 2400 };
const F = FRAMES["4:3"];
const near = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

/** 틀 좌표의 점이 사진 안에 있는지(직접 역변환) */
function inside(img: { w: number; h: number }, l: Layer, px: number, py: number) {
  const t = (-l.rotation * Math.PI) / 180;
  const dx = px - l.x;
  const dy = py - l.y;
  const qx = (Math.cos(t) * dx - Math.sin(t) * dy) / l.scale;
  const qy = (Math.sin(t) * dx + Math.cos(t) * dy) / l.scale;
  return Math.abs(qx) <= img.w / 2 + 0.01 && Math.abs(qy) <= img.h / 2 + 0.01;
}
const corners = (f: { w: number; h: number }) => [
  [-f.w / 2, -f.h / 2],
  [f.w / 2, -f.h / 2],
  [f.w / 2, f.h / 2],
  [-f.w / 2, f.h / 2],
];
const coversByCorners = (img: { w: number; h: number }, f: { w: number; h: number }, l: Layer) => corners(f).every(([x, y]) => inside(img, l, x, y));

test("맞추기: 결과 크기 4:3 1600×1200 · 1:1 1400×1400 · 3:4 1200×1600", () => {
  assert.deepEqual(FRAMES["4:3"], { w: 1600, h: 1200 });
  assert.deepEqual(FRAMES["1:1"], { w: 1400, h: 1400 });
  assert.deepEqual(FRAMES["3:4"], { w: 1200, h: 1600 });
});

test("맞추기: 처음으로 = 돌리지 않고 가운데에서 틀을 꼭 채움", () => {
  const l = fillLayer(IMG, F);
  assert.deepEqual(l, { x: 0, y: 0, scale: 1600 / 2400, rotation: 0 });
  assert.ok(covers(IMG, F, l));
  // 세로 사진을 가로 틀에: 가로가 꼭 맞고 위아래가 남는다
  const p = fillLayer(PORTRAIT, F);
  near(p.scale, 1600 / 1800);
  assert.ok(covers(PORTRAIT, F, p));
  // 조금만 줄여도 빈 곳
  assert.ok(!covers(IMG, F, { ...l, scale: l.scale * 0.99 }));
});

test("맞추기: 빈 곳 판정은 네 모서리 직접 계산과 같다(옮기기 · 돌리기 · 크기)", () => {
  const base = fillLayer(IMG, F);
  const cases: Layer[] = [
    base,
    { ...base, x: 30 },
    { ...base, rotation: 5 },
    { ...base, scale: base.scale * 1.2, rotation: 5 },
    { ...base, scale: base.scale * 1.3, rotation: -12, x: 40, y: -25 },
    { ...base, scale: base.scale * 1.05, y: 300 },
  ];
  for (const l of cases) assert.equal(covers(IMG, F, l, 0.01), coversByCorners(IMG, F, l), JSON.stringify(l));
});

test("맞추기: 꽉 채우기 — 돌린 뒤 모자란 만큼만 키우고, 결과는 빈 곳 없음", () => {
  const rotated = rotateAt(fillLayer(IMG, F), 5);
  assert.ok(!covers(IMG, F, rotated), "돌리면 모서리가 빈다");
  const filled = fillFrame(IMG, F, rotated);
  assert.ok(covers(IMG, F, filled));
  assert.equal(filled.rotation, 5);
  // 딱 필요한 만큼: 조금이라도 작으면 빈 곳
  assert.ok(!covers(IMG, F, { ...filled, scale: filled.scale * 0.995 }, 0));
});

test("맞추기: 꽉 채우기 — 크기가 충분하면 키우지 않고 옮기기만", () => {
  const big = { ...fillLayer(IMG, F), scale: (1600 / 2400) * 1.5 };
  const moved = { ...big, x: 2000 };
  assert.ok(!covers(IMG, F, moved));
  const filled = fillFrame(IMG, F, moved);
  assert.equal(filled.scale, big.scale, "크기 그대로");
  assert.ok(covers(IMG, F, filled));
  // 옮긴 만큼은 가장자리까지만(더 당기지 않는다)
  near(filled.x, (big.scale * IMG.w) / 2 - F.w / 2, 1e-6);
  // 이미 덮고 있으면 그대로
  const ok = { ...big, x: 100, y: -50 };
  const same = fillFrame(IMG, F, ok);
  near(same.x, 100);
  near(same.y, -50);
  assert.equal(same.scale, ok.scale);
});

test("맞추기: 꽉 채우기 — 돌린 채로 옮겨도 빈 곳 없게(여러 각도 · 위치)", () => {
  for (const deg of [-15, -7.3, -0.1, 0, 2.5, 9, 15]) {
    for (const [x, y] of [[0, 0], [500, 0], [-300, 400], [900, -900]]) {
      const l = { ...fillLayer(IMG, F), rotation: deg, x, y };
      const f = fillFrame(IMG, F, l);
      assert.ok(covers(IMG, F, f, 0.01), `${deg}° (${x},${y})`);
      assert.ok(coversByCorners(IMG, F, f));
    }
  }
});

test("맞추기: 한 점을 그대로 둔 채 확대 · 돌리기", () => {
  const l = { x: 10, y: -20, scale: 0.8, rotation: 0 };
  const z = zoomAt(l, 1.5, 100, 50);
  near(z.scale, 1.2);
  // (100, 50) 에 있던 사진 점이 그대로
  const before = [(100 - l.x) / l.scale, (50 - l.y) / l.scale];
  const after = [(100 - z.x) / z.scale, (50 - z.y) / z.scale];
  near(before[0], after[0]);
  near(before[1], after[1]);
  const r = rotateAt(l, 30, 0, 0);
  assert.equal(r.rotation, 15, "±15° 안");
  const r2 = rotateAt({ ...l, rotation: -14 }, -5);
  assert.equal(r2.rotation, -15);
  near(setRotation(l, 1.234).rotation, 1.2);
});

test("맞추기: 확대 비율 % — 처음 크기 기준, 50~400% 안", () => {
  const l = fillLayer(IMG, F);
  near(zoomPercent(IMG, F, l), 100);
  near(zoomPercent(IMG, F, setZoomPercent(IMG, F, l, 125)), 125);
  near(zoomPercent(IMG, F, setZoomPercent(IMG, F, l, 1000)), 400);
  near(zoomPercent(IMG, F, setZoomPercent(IMG, F, l, 10)), 50);
  near(zoomPercent(IMG, F, clampZoom(IMG, F, zoomAt(l, 9))), 400);
});

test("맞추기: 캔버스 변환 — 사진 가운데가 틀 가운데 + (x, y) 에 온다", () => {
  const l = { x: 40, y: -30, scale: 0.5, rotation: 90 };
  const [a, b, c, d, e, f] = canvasMatrix(F, l);
  near(e, 800 + 40);
  near(f, 600 - 30);
  // 90° 회전: 사진의 오른쪽(1,0)이 틀의 아래(0,1) 방향
  near(a, 0);
  near(b, 0.5);
  near(c, -0.5);
  near(d, 0);
  const [, , , , e2, f2] = canvasMatrix(F, l, 0.25);
  near(e2, 210);
  near(f2, 142.5);
});

test("맞추기: 불러올 때 긴 변 2400 · 카메라 화면 범위(object-cover)", () => {
  assert.deepEqual(loadSize(4032, 3024), { w: 2400, h: 1800 });
  assert.deepEqual(loadSize(1200, 1600), { w: 1200, h: 1600 });
  const c = coverCrop({ w: 1920, h: 1080 }, { w: 4, h: 3 });
  near(c.sh, 1080);
  near(c.sw, 1440);
  near(c.sx, 240);
  near(c.sy, 0);
});

/** 사진1의 점 q1 이 사진2의 어느 점과 겹치는지(맞춘 관계) */
function mapBetween(l1: Layer, l2: Layer, q: [number, number]) {
  const r = (deg: number) => (deg * Math.PI) / 180;
  const p = [l1.x + l1.scale * (Math.cos(r(l1.rotation)) * q[0] - Math.sin(r(l1.rotation)) * q[1]), l1.y + l1.scale * (Math.sin(r(l1.rotation)) * q[0] + Math.cos(r(l1.rotation)) * q[1])];
  const dx = p[0] - l2.x;
  const dy = p[1] - l2.y;
  const t = r(-l2.rotation);
  return [(Math.cos(t) * dx - Math.sin(t) * dy) / l2.scale, (Math.sin(t) * dx + Math.cos(t) * dy) / l2.scale];
}

test("맞추기: 함께 꽉 채우기 — 이미 덮고 있으면 그대로", () => {
  const a = fillLayer(IMG, F);
  const b = { ...fillLayer(PORTRAIT, F), y: 100 };
  const out = fillTogether([IMG, PORTRAIT], F, [a, b])!;
  near(out[0].scale, a.scale);
  near(out[1].y, 100);
  assert.ok(!anyGap([IMG, PORTRAIT], F, out));
});

test("맞추기: 함께 꽉 채우기 — 후 사진을 돌리면 가장 작은 배율로 함께 키운다(가운데 그대로)", () => {
  const before = fillLayer(IMG, F);
  const after = rotateAt(fillLayer(IMG, F), 5);
  assert.ok(anyGap([IMG, IMG], F, [before, after]));
  const out = fillTogether([IMG, IMG], F, [before, after])!;
  assert.ok(!anyGap([IMG, IMG], F, out));
  // 한 장만 꽉 채울 때 필요한 크기와 같다(대칭이라 가운데는 그대로)
  near(out[1].scale, fillFrame(IMG, F, after).scale, 1e-6);
  near(out[0].scale / before.scale, out[1].scale / after.scale, 1e-9);
  near(out[0].x, 0, 1e-6);
  near(out[1].y, 0, 1e-6);
  assert.equal(out[1].rotation, 5);
});

test("맞추기: 함께 꽉 채우기 — 옆으로 옮긴 만큼 최소 배율 · 최소 이동(16/15배, 가운데 50px)", () => {
  const s0 = fillLayer(IMG, F).scale;
  const before = { x: 0, y: 0, scale: s0, rotation: 0 };
  const after = { x: 100, y: 0, scale: s0, rotation: 0 };
  const out = fillTogether([IMG, IMG], F, [before, after])!;
  near(out[0].scale / s0, 16 / 15, 1e-6);
  near(out[0].x, (-50 * 16) / 15, 1e-3);
  near(out[1].x, (50 * 16) / 15, 1e-3);
  assert.ok(!anyGap([IMG, IMG], F, out));
});

test("맞추기: 함께 꽉 채우기 — 맞춘 관계(전 사진의 점 ↔ 후 사진의 점)는 그대로", () => {
  const before = { ...fillLayer(IMG, F), x: -40, rotation: -3 };
  const after = { x: 120, y: -60, scale: fillLayer(PORTRAIT, F).scale * 0.9, rotation: 8.4 };
  const out = fillTogether([IMG, PORTRAIT], F, [before, after])!;
  assert.ok(out);
  assert.ok(!anyGap([IMG, PORTRAIT], F, out));
  for (const q of [[0, 0], [300, -200], [-900, 700]] as [number, number][]) {
    const m0 = mapBetween(before, after, q);
    const m1 = mapBetween(out[0], out[1], q);
    near(m0[0], m1[0], 1e-6);
    near(m0[1], m1[1], 1e-6);
  }
});

test("맞추기: 함께 꽉 채우기 — 여러 각도 · 위치에서 빈 곳 없음, 한 장(자르기)도 같은 방식", () => {
  for (const deg of [-15, -4.2, 0, 3.3, 15]) {
    for (const [x, y] of [[0, 0], [250, -80], [-500, 300]]) {
      const before = fillLayer(IMG, F);
      const after = { ...fillLayer(IMG, F), rotation: deg, x, y };
      const out = fillTogether([IMG, IMG], F, [before, after]);
      assert.ok(out && !anyGap([IMG, IMG], F, out), `${deg}° (${x},${y})`);
      const one = fillTogether([PORTRAIT], FRAMES["3:4"], [{ ...fillLayer(PORTRAIT, FRAMES["3:4"]), rotation: deg, x, y }]);
      assert.ok(one && !anyGap([PORTRAIT], FRAMES["3:4"], one));
    }
  }
});

test("맞추기: 함께 꽉 채우기 — 두 사진이 전혀 겹치지 않으면 null", () => {
  const s0 = fillLayer(IMG, F).scale;
  const out = fillTogether([IMG, IMG], F, [{ x: 0, y: 0, scale: s0, rotation: 0 }, { x: 5000, y: 0, scale: s0, rotation: 0 }]);
  assert.equal(out, null);
});
