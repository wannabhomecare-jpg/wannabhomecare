import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { seededRandom } from "../src/lib/fumes";
import { normalizePoints } from "../src/lib/media-items";
import {
  createSparkles,
  pointOnLines,
  SPARKLE,
  sparkleAlpha,
  sparkleDrawSize,
  sparkleGap,
  sparkleLines,
  sparkleSize,
  stepSparkles,
  stillSparkles,
} from "../src/lib/sparkle";

const raw: { where: string; x: number; y: number; x2: number; y2: number }[] = JSON.parse(readFileSync(new URL("../scripts/data/grout-bath-lines.json", import.meta.url), "utf8"));
const LINES = raw.map((entry) => {
  const { where, ...p } = entry;
  void where;
  return p;
});
const ASPECT = 4 / 3;

/** 선분까지 거리(틀 너비 단위) */
function distToLines(p: { x: number; y: number }, aspect = ASPECT) {
  return Math.min(
    ...LINES.map((l) => {
      const ax = l.x, ay = l.y / aspect, vx = l.x2 - l.x, vy = (l.y2 - l.y) / aspect;
      const px = p.x, py = p.y / aspect;
      const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy)));
      return Math.hypot(px - ax - t * vx, py - ay - t * vy);
    }),
  );
}

test("줄눈 욕실 바닥 선(scripts/data/grout-bath-lines.json): 바닥 줄눈 12 – 20개 · 두 방향 · 길게 · 저장해도 그대로", () => {
  assert.ok(raw.length >= 12 && raw.length <= 20, `${raw.length}개`);
  for (const p of raw) {
    assert.ok(p.where.startsWith("바닥 줄눈"), `바닥 줄눈만: ${p.where}`);
    for (const v of [p.x, p.y, p.x2, p.y2]) assert.ok(v >= 0 && v <= 1);
  }
  // 두 방향(오른쪽 위로 · 오른쪽 아래로)이 다 있다
  const up = LINES.filter((l) => (l.y2 - l.y) * (l.x2 - l.x) < 0).length;
  assert.ok(up >= 5 && LINES.length - up >= 5, `↗ ${up} · ↘ ${LINES.length - up}`);
  // 대부분 길다(틀 너비의 0.25 이상)
  const lines = sparkleLines(LINES, ASPECT);
  assert.equal(lines.length, LINES.length);
  assert.ok(lines.filter((l) => l.len >= 0.25).length >= lines.length * 0.8);
  // 오른쪽 아래 생성 표시(x 0.9 – 1 · y 0.88 – 1)에는 닿지 않는다
  for (let k = 0; k < 4000; k++) {
    const p = pointOnLines(lines, lines.reduce((a, l) => a + l.len, 0), ASPECT, seededRandom(k + 1));
    assert.ok(!(p.x > 0.9 && p.y > 0.88), `생성 표시 근처 ${p.x.toFixed(3)},${p.y.toFixed(3)}`);
  }
  assert.deepEqual(normalizePoints(LINES), LINES);
});

test("반짝임: 지름은 틀 너비의 0.5 – 1.2%, 아래쪽이 조금 크다", () => {
  const r = seededRandom(7);
  for (let i = 0; i < 2000; i++) {
    const d = sparkleSize(r(), r);
    assert.ok(d >= 0.005 && d <= 0.012, String(d));
  }
  const mean = (y: number) => {
    const rr = seededRandom(9);
    let s = 0;
    for (let i = 0; i < 500; i++) s += sparkleSize(y, rr);
    return s / 500;
  };
  assert.ok(mean(0.9) > mean(0.3) * 1.1, `${mean(0.9)} > ${mean(0.3)}`);
});

test("반짝임: 선 위에서 틀 너비의 0.4% 안 · 점(x2 없는 것)은 쓰지 않는다", () => {
  const lines = sparkleLines([...LINES, { x: 0.5, y: 0.5 }], ASPECT);
  assert.equal(lines.length, LINES.length);
  const total = lines.reduce((a, l) => a + l.len, 0);
  const r = seededRandom(11);
  let far = 0;
  for (let i = 0; i < 3000; i++) far = Math.max(far, distToLines(pointOnLines(lines, total, ASPECT, r)));
  assert.ok(far <= SPARKLE.jitter + 1e-9, `가장 먼 ${far}`);
  assert.equal(SPARKLE.jitter, 0.004);
});

test("반짝임: 켜졌다 꺼짐 0.5 – 1.4초 · 가장 밝을 때 0.55 – 0.95 · 처음과 끝은 0", () => {
  const s = createSparkles(LINES, seededRandom(3), ASPECT, 40);
  const r = seededRandom(4);
  const seen = { life: [9, 0], peak: [9, 0] };
  for (let f = 0; f < 900; f++) {
    stepSparkles(s, 1 / 30, r);
    for (const sp of s.list) {
      if (!sp.on) continue;
      seen.life = [Math.min(seen.life[0], sp.life), Math.max(seen.life[1], sp.life)];
      seen.peak = [Math.min(seen.peak[0], sp.peak), Math.max(seen.peak[1], sp.peak)];
      const a = sparkleAlpha(sp);
      assert.ok(a >= 0 && a <= sp.peak + 1e-9);
    }
  }
  assert.ok(seen.life[0] >= 0.5 && seen.life[1] <= 1.4, String(seen.life));
  assert.ok(seen.peak[0] >= 0.55 && seen.peak[1] <= 0.95, String(seen.peak));
  const one = { x: 0.5, y: 0.5, d: 0.01, peak: 0.8, warm: 0, cross: false, age: 0, life: 1, rest: 0, on: true };
  assert.equal(sparkleAlpha(one), 0);
  assert.ok(Math.abs(sparkleAlpha({ ...one, age: 0.5 }) - 0.8) < 1e-9);
  assert.ok(sparkleAlpha({ ...one, age: 1 }) < 1e-6);
  assert.ok(sparkleAlpha({ ...one, age: 0.2 }) < sparkleAlpha({ ...one, age: 0.4 }), "서서히 밝아진다");
  assert.equal(sparkleAlpha({ ...one, on: false }), 0);
  assert.ok(sparkleDrawSize({ ...one, age: 0.5 }) === 0.01 && sparkleDrawSize(one) >= 0.0085 - 1e-12);
});

test("반짝임: 또렷하게(불투명도 0.30 이상) 켜진 수 — PC 8 – 36 · 휴대폰 5 – 22, 서로 떨어져 있다", () => {
  for (const [slots, lo, hi] of [
    [SPARKLE.slotsDesktop, 8, 36],
    [SPARKLE.slotsMobile, 5, 22],
  ] as const) {
    const s = createSparkles(LINES, seededRandom(slots), ASPECT, slots);
    const r = seededRandom(slots + 1);
    let min = 99;
    let max = 0;
    let sum = 0;
    let n = 0;
    let close = 0;
    let pairs = 0;
    for (let f = 0; f < 30 * 60; f++) {
      stepSparkles(s, 1 / 30, r);
      const lit = s.list.filter((sp) => sparkleAlpha(sp) >= 0.3);
      min = Math.min(min, lit.length);
      max = Math.max(max, lit.length);
      sum += lit.length;
      n++;
      for (let i = 0; i < lit.length; i++)
        for (let j = i + 1; j < lit.length; j++) {
          pairs++;
          if (sparkleGap(lit[i], lit[j], ASPECT) < 0.01) close++;
        }
    }
    const avg = sum / n;
    assert.ok(avg >= lo + 2 && avg <= hi - 4, `자리 ${slots}: 평균 ${avg.toFixed(1)}`);
    assert.ok(min >= lo - 2 && max <= hi, `자리 ${slots}: ${min} – ${max}`);
    assert.ok(close / Math.max(1, pairs) < 0.01, `겹침 ${close}/${pairs}`);
  }
});

test("반짝임: 큰 점 4개 중 1개 정도에 십자 빛, 작은 점에는 없다", () => {
  const s = createSparkles(LINES, seededRandom(21), ASPECT, 60);
  const r = seededRandom(22);
  let big = 0;
  let cross = 0;
  for (let f = 0; f < 30 * 90; f++) {
    stepSparkles(s, 1 / 30, r);
    for (const sp of s.list) {
      if (!sp.on || sp.age > 1 / 30 + 1e-9) continue; // 막 켜진 것만 한 번씩
      if (sp.cross) assert.ok(sp.d >= SPARKLE.big);
      if (sp.d >= SPARKLE.big) {
        big++;
        if (sp.cross) cross++;
      }
    }
  }
  assert.ok(big > 300, `큰 점 ${big}`);
  assert.ok(cross / big > 0.17 && cross / big < 0.33, `${cross}/${big}`);
});

test("반짝임 움직임 줄이기: 멈춘 빛 점 10 – 16개, 서로 떨어져 있고 또렷하다(같은 시드면 같은 장면)", () => {
  const a = stillSparkles(LINES, seededRandom(1205), ASPECT);
  const b = stillSparkles(LINES, seededRandom(1205), ASPECT);
  assert.deepEqual(a, b);
  assert.ok(a.length >= 10 && a.length <= 16, `${a.length}개`);
  for (const sp of a) {
    assert.ok(sp.peak >= 0.55 && sp.peak <= 0.95);
    assert.ok(distToLines(sp) <= SPARKLE.jitter + 1e-9);
  }
  for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) assert.ok(sparkleGap(a[i], a[j], ASPECT) >= 0.03, `${i}·${j} 가까움`);
  assert.deepEqual(stillSparkles([{ x: 0.5, y: 0.5 }], seededRandom(1), ASPECT), []);
});
