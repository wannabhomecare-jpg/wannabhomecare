import assert from "node:assert/strict";
import { test } from "node:test";
import { fumesIntroPosition, FUMES_INTRO_MS } from "../src/lib/before-after-view";
import { FUMES, fumeLook, fumeSources, seededRandom, spawnFume, stepFume, stepFumes, type Fume } from "../src/lib/fumes";

const LINES = [
  { x: 0.15, y: 0.52, x2: 0.38, y2: 0.511 },
  { x: 0.7, y: 0.477, x2: 0.845, y2: 0.528 },
  { x: 0.3, y: 0.2, x2: 0.3, y2: 0.6 }, // 세로선(문틈)
  { x: 0.5, y: 0.5 }, // 점
];

test("연무: 나오는 곳 — 길이만큼 무게, 세로선 구분", () => {
  const s = fumeSources(LINES);
  assert.equal(s.length, 4);
  assert.ok(s.every((x) => x.weight > 0));
  assert.deepEqual(s.map((x) => x.vertical), [false, false, true, false]);
  assert.ok(s[0].weight > s[3].weight, "긴 선이 점보다 많이 나온다");
});

test("연무: 개수는 PC 140 · 휴대폰 80 을 넘지 않고, 평소에는 거의 가득 찬다", () => {
  for (const max of [FUMES.maxDesktop, FUMES.maxMobile]) {
    const rand = seededRandom(7);
    const sources = fumeSources(LINES);
    const list: Fume[] = [];
    let debt = 0;
    let most = 0;
    for (let i = 0; i < 30 * 12; i++) {
      debt = stepFumes(list, sources, 1 / 30, max, debt, rand);
      most = Math.max(most, list.length);
    }
    assert.ok(most <= max, `${most} > ${max}`);
    assert.ok(list.length >= max * 0.8, `평소 ${list.length}`);
  }
});

test("연무: 틈에서 나와 위로 올라가고, 크기 0.6 → 1.8, 3~5초 뒤 사라진다", () => {
  const rand = seededRandom(11);
  const [line] = fumeSources([LINES[0]]);
  for (let k = 0; k < 50; k++) {
    const f = spawnFume(line, rand);
    // 선 위(± 지터)
    assert.ok(f.x >= 0.15 - 0.004 && f.x <= 0.38 + 0.004, `x ${f.x}`);
    assert.ok(f.y >= 0.511 - 0.004 && f.y <= 0.52 + 0.004, `y ${f.y}`);
    assert.ok(f.life >= FUMES.lifeMin && f.life <= FUMES.lifeMax);
    const first = fumeLook(f);
    assert.ok(first);
    assert.ok(Math.abs(first.r - f.r * FUMES.scaleFrom) < 1e-9);
    assert.equal(first.alpha, 0, "처음에는 보이지 않는다(점처럼 튀지 않게)");
    const y0 = f.y;
    let peak = 0;
    while (f.age + 0.05 < f.life) {
      stepFume(f, 0.05);
      const l = fumeLook(f);
      if (l) peak = Math.max(peak, l.alpha);
    }
    assert.ok(f.y < y0 - 0.05, "올라간다");
    assert.ok(peak > 0 && peak <= f.peak + 1e-9, `가장 짙을 때 ${peak}`);
    const end = fumeLook({ ...f, age: f.life - 1e-6 });
    assert.ok(end && end.alpha < 0.002, "끝에는 옅어진다");
    assert.ok(end && Math.abs(end.r - f.r * FUMES.scaleTo) < f.r * 0.01);
    stepFume(f, 0.1);
    assert.equal(fumeLook(f), null);
  }
});

test("연무: 세로선(문틈)은 양옆으로 나온다", () => {
  const rand = seededRandom(3);
  const [door] = fumeSources([LINES[2]]);
  const sides = new Set<number>();
  for (let k = 0; k < 40; k++) sides.add(Math.sign(spawnFume(door, rand).vx));
  assert.ok(sides.has(1) && sides.has(-1));
});

test("연무: 같은 시드면 같은 장면(움직임 줄이기의 한 장면이 늘 같다)", () => {
  const a = seededRandom(20261204);
  const b = seededRandom(20261204);
  for (let i = 0; i < 20; i++) assert.equal(a(), b());
});

test("연무 첫 움직임: 1.2초 어둡게(100) → 2.8초에 0 → 3.6초에 50", () => {
  const at = (ms: number) => fumesIntroPosition(ms / FUMES_INTRO_MS);
  assert.equal(at(0), 100);
  assert.equal(at(1200), 100);
  assert.ok(at(2000) < 100 && at(2000) > 0);
  assert.ok(Math.abs(at(2800)) < 1e-9);
  assert.ok(at(3200) > 0 && at(3200) < 50);
  assert.equal(at(3600), 50);
});
