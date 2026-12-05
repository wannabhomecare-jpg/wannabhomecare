import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fumesIntroPosition, FUMES_INTRO_MS } from "../src/lib/before-after-view";
import {
  createFumes,
  emissionShare,
  FUME_KINDS,
  FUMES,
  fumeJets,
  fumeLook,
  meanPulse,
  POINT_GAIN,
  pointGain,
  prewarmFumes,
  pulseLevel,
  seededRandom,
  seepLines,
  spawnFume,
  stepFume,
  stepFumes,
  type FumeKind,
} from "../src/lib/fumes";
import { normalizePoints } from "../src/lib/media-items";

const LINES = [
  { x: 0.135, y: 0.519, x2: 0.37, y2: 0.507 }, // 앞 벽 걸레받이
  { x: 0.69, y: 0.472, x2: 0.848, y2: 0.534 }, // 오른쪽 창틀
  { x: 0.077, y: 0.28, x2: 0.083, y2: 0.405 }, // 세로 틈(에어컨 바람 구멍)
  { x: 0.5, y: 0.5 }, // 점
];

const kinds = (list: { kind: FumeKind }[]) => Object.fromEntries(FUME_KINDS.map((k) => [k, list.filter((f) => f.kind === k).length]));

test("연무: 입자 세 가지의 시작 값은 정한 범위 안이다", () => {
  const K = FUMES.kinds;
  assert.deepEqual([K.core.rMin, K.core.rMax, K.core.peakMin, K.core.peakMax, K.core.lifeMin, K.core.lifeMax], [0.012, 0.024, 0.55, 0.8, 0.9, 1.6]);
  assert.deepEqual([K.core.speedMin, K.core.speedMax], [0.18, 0.34]);
  assert.deepEqual([K.body.rMin, K.body.rMax, K.body.peakMin, K.body.peakMax, K.body.lifeMin, K.body.lifeMax], [0.03, 0.06, 0.28, 0.45, 2.2, 3.6]);
  assert.deepEqual([K.body.speedMin, K.body.speedMax], [0.08, 0.16]);
  assert.deepEqual([K.haze.rMin, K.haze.rMax, K.haze.peakMin, K.haze.peakMax, K.haze.lifeMin, K.haze.lifeMax], [0.08, 0.14, 0.08, 0.14, 5, 8]);
  assert.equal(FUMES.maxDesktop, 300);
  assert.equal(FUMES.maxMobile, 170);
  const P = FUMES.pulse;
  assert.deepEqual([P.periodMin, P.periodMax, P.onMin, P.onMax, P.boost], [2.4, 4, 0.8, 1.2, 3]);
});

test("연무: 선마다 분출구 1~4개, 세로 틈 구분, 칸이 선을 빈틈없이 나눈다", () => {
  const jets = fumeJets(LINES, seededRandom(5));
  const first = jets.filter((j) => Math.abs(j.y - 0.513) < 0.01 && j.x < 0.4);
  assert.ok(first.length >= 1 && first.length <= 4, `앞 벽 ${first.length}`);
  // 칸 길이 × 개수 = 선 길이
  const sum = first.reduce((s, j) => s + j.sx, 0);
  assert.ok(Math.abs(sum - (0.37 - 0.135)) < 1e-9);
  assert.ok(jets.some((j) => j.vertical), "세로 틈");
  assert.equal(jets.filter((j) => j.sx === 0 && j.sy === 0).length, 1, "점은 분출구 하나");
  for (const j of jets) {
    assert.ok(j.period >= 2.4 && j.period <= 4, `주기 ${j.period}`);
    assert.ok(j.on >= 0.8 && j.on <= 1.2, `세게 ${j.on}`);
    assert.ok(j.weight > 0);
  }
  // 주기가 분출구마다 어긋난다
  assert.ok(new Set(jets.map((j) => j.offset.toFixed(3))).size > jets.length / 2);
});

test("연무: 세로 틈은 길이 몫을 줄인다(한쪽에 몰려 뭉치지 않게)", () => {
  assert.ok(FUMES.verticalWeight > 0 && FUMES.verticalWeight < 1);
  const rand = seededRandom(9);
  // 같은 길이의 가로 · 세로 틈 하나씩(틀 비율 4:3 에서 가로 0.15 = 세로 0.2)
  const jets = fumeJets([{ x: 0.2, y: 0.8, x2: 0.35, y2: 0.8 }, { x: 0.7, y: 0.3, x2: 0.7, y2: 0.5 }], rand);
  const sum = (v: boolean) => jets.filter((j) => j.vertical === v).reduce((s, j) => s + j.weight, 0);
  assert.ok(Math.abs(sum(true) / sum(false) - FUMES.verticalWeight) < 1e-9, `${sum(true)} / ${sum(false)}`);
});

test("연무: 선마다 세기(gain)를 분출 몫에 곱한다 — 숫자가 아니거나 0.25 – 4 밖이면 1", () => {
  assert.deepEqual(POINT_GAIN, { min: 0.25, max: 4 });
  const line = { x: 0.2, y: 0.8, x2: 0.35, y2: 0.8 };
  const sum = (p: typeof line & { gain?: number }) => fumeJets([p], seededRandom(3)).reduce((s, j) => s + j.weight, 0);
  const base = sum(line);
  assert.ok(Math.abs(sum({ ...line, gain: 2 }) / base - 2) < 1e-9);
  assert.ok(Math.abs(sum({ ...line, gain: 0.25 }) / base - 0.25) < 1e-9);
  assert.ok(Math.abs(sum({ ...line, gain: 4 }) / base - 4) < 1e-9);
  for (const bad of [0.2, 4.5, Number.NaN, Number.POSITIVE_INFINITY, "2" as unknown as number]) assert.equal(sum({ ...line, gain: bad }), base, String(bad));
  assert.equal(pointGain({}), 1);
});

test("연무: 연기 몫은 분출구가 맡은 칸이 걸친 만큼 나눈다", () => {
  const rand = seededRandom(5);
  // 분출구 하나(칸 0.45 – 0.55)가 가운데에 걸치면 왼쪽 절반 몫은 정확히 절반
  assert.ok(Math.abs(emissionShare(fumeJets([{ x: 0.45, y: 0.7, x2: 0.55, y2: 0.7 }], rand), 0, 0.5) - 0.5) < 1e-9);
  // 세로선은 선이 있는 쪽에 모두
  const v = fumeJets([{ x: 0.3, y: 0.2, x2: 0.3, y2: 0.8 }], rand);
  assert.equal(emissionShare(v, 0, 0.5), 1);
  assert.equal(emissionShare(v, 0.5, 1), 0);
  // 세기 2 인 선은 몫도 두 배
  const two = fumeJets([{ x: 0.1, y: 0.7, x2: 0.2, y2: 0.7, gain: 2 }, { x: 0.8, y: 0.7, x2: 0.9, y2: 0.7 }], rand);
  assert.ok(Math.abs(emissionShare(two, 0, 0.5) - 2 / 3) < 1e-9);
  assert.equal(emissionShare([], 0, 0.5), 0);
});

test("새집증후군 침실 선(scripts/data/newhome-room-points.json): 24개 이하 · 저장해도 그대로 · 왼쪽 절반 몫 45 – 55%", () => {
  const raw: { where: string; x: number; y: number; x2?: number; y2?: number; gain?: number }[] = JSON.parse(
    readFileSync(new URL("../scripts/data/newhome-room-points.json", import.meta.url), "utf8"),
  );
  assert.ok(raw.length > 10 && raw.length <= 24, `${raw.length}개`);
  for (const p of raw) assert.ok(typeof p.where === "string" && p.where.length > 0, "선마다 어디인지 적는다");
  const points = raw.map((entry) => {
    const { where, ...p } = entry;
    void where;
    return p;
  });
  // 저장하고 다시 읽어도(관리자가 다른 칸을 고쳐도) 좌표와 세기가 그대로
  assert.deepEqual(normalizePoints(points), points);
  assert.ok(points.every((p) => p.x2 !== undefined && p.y2 !== undefined), "모두 선");
  // 분출구 자리의 작은 흔들림(시드)과 상관없이
  for (let seed = 1; seed <= 12; seed++) {
    const left = emissionShare(fumeJets(points, seededRandom(seed)), 0, 0.5);
    assert.ok(left >= 0.45 && left <= 0.55, `시드 ${seed}: 왼쪽 몫 ${(left * 100).toFixed(1)}%`);
  }
});

test("연무: 틈 선은 선마다 하나, 양 끝은 0, 세게 뿜는 분출구 자리가 더 짙다, 점은 그리지 않는다", () => {
  const jets = fumeJets(LINES, seededRandom(5));
  const S = FUMES.seep;
  assert.ok(S.width < S.halo && S.width < 0.01, "가늘다");
  // 분출구마다 세게 뿜는 때 · 평소인 때를 찾아 그 자리의 짙기를 본다
  const lines = (time: number) => seepLines(LINES, jets, time);
  const at0 = lines(0);
  assert.equal(at0.length, 3, "점은 빼고 선 3개");
  for (const l of at0) {
    assert.equal(l.stops[0].a, 0);
    assert.equal(l.stops.at(-1)!.a, 0);
    for (let i = 1; i < l.stops.length; i++) assert.ok(l.stops[i].t >= l.stops[i - 1].t, "선을 따라 차례대로");
  }
  const jet = jets.find((j) => j.line === 0)!;
  const idx = jets.filter((j) => j.line === 0).sort((a, b) => a.t - b.t).indexOf(jet) + 1;
  const strongT = jet.period - jet.offset + jet.on / 2; // 세게 뿜는 한가운데
  const calmT = jet.period - jet.offset + (jet.on + jet.period) / 2; // 평소
  const strong = lines(strongT)[0].stops[idx].a;
  const calm = lines(calmT)[0].stops[idx].a;
  assert.ok(Math.abs(calm - S.base) < 1e-9, `평소 ${calm}`);
  assert.ok(Math.abs(strong - (S.base + S.pulse)) < 1e-9, `세게 ${strong}`);
  assert.ok(strong <= 1);
});

test("연무: 숨 쉬듯 — 주기마다 0.8~1.2초 동안 평소의 3배, 나머지는 평소", () => {
  const jet = { period: 3, on: 1, offset: 0 };
  assert.equal(pulseLevel(jet, 0.5), 3);
  assert.equal(pulseLevel(jet, 2), 1);
  assert.equal(pulseLevel(jet, 3.5), 3, "다음 주기");
  assert.ok(pulseLevel(jet, 0.05) > 1 && pulseLevel(jet, 0.05) < 3, "부드럽게 올라간다");
  assert.ok(meanPulse(jet) > 1 && meanPulse(jet) < 3);
});

test("연무: 개수는 PC 300 · 휴대폰 170 을 넘지 않고, 세 가지가 모두 있다", () => {
  for (const max of [FUMES.maxDesktop, FUMES.maxMobile]) {
    const rand = seededRandom(7);
    const state = createFumes(LINES, rand);
    let most = 0;
    for (let i = 0; i < 30 * 12; i++) {
      stepFumes(state, 1 / 30, max, rand, 6);
      most = Math.max(most, state.list.length);
    }
    assert.ok(most <= max, `${most} > ${max}`);
    assert.ok(state.list.length >= max * 0.5, `평소 ${state.list.length}`);
    const n = kinds(state.list);
    assert.ok(n.core > 0 && n.body > 0 && n.haze > 0, JSON.stringify(n));
  }
});

test("연무: 속 줄기는 틈에서 빠르게 튀어나온 뒤 느려지고, 굵어지며 옅어진다", () => {
  const rand = seededRandom(11);
  const [jet] = fumeJets([LINES[0]], rand).slice(0, 1);
  for (let k = 0; k < 40; k++) {
    const f = spawnFume("core", jet, 1, rand, 6);
    const K = FUMES.kinds.core;
    assert.ok(Math.abs(f.y - jet.y) < 0.02, `틈 가까이 ${f.y} / ${jet.y}`);
    assert.ok(f.life >= K.lifeMin && f.life <= K.lifeMax);
    const v0 = Math.abs(f.vy);
    assert.ok(v0 >= K.speedMin * 0.9 && v0 <= K.speedMax * FUMES.pulseSpeed, `빠르기 ${v0}`);
    const first = fumeLook(f);
    assert.ok(first);
    assert.equal(first.alpha, 0, "처음에는 보이지 않는다(점처럼 튀지 않게)");
    const y0 = f.y;
    let peak = 0;
    let peakY = 0;
    let lastR = first.r;
    let v1 = v0;
    while (f.age + 0.02 < f.life) {
      stepFume(f, 0.02, f.age);
      if (f.age < 0.21) v1 = Math.abs(f.vy);
      const l = fumeLook(f);
      if (!l) break;
      if (l.alpha > peak) {
        peak = l.alpha;
        peakY = l.y;
      }
      assert.ok(l.r >= lastR - 1e-12, "굵어진다");
      lastR = l.r;
    }
    assert.ok(v1 < v0 * 0.75, `느려진다 ${v0} → ${v1}`);
    assert.ok(f.y < y0 - 0.02, "올라간다");
    assert.ok(peak > 0 && peak <= f.peak + 1e-9);
    assert.ok(y0 - peakY < (y0 - f.y) / 2, "가장 짙은 곳은 틈 가까이");
    const end = fumeLook({ ...f, age: f.life - 1e-6 });
    assert.ok(end && end.alpha < 0.01, "끝에는 옅어진다");
  }
});

test("연무: 안개는 위 35% 안에서 생긴다", () => {
  const rand = seededRandom(13);
  const jets = fumeJets(LINES, rand);
  for (let k = 0; k < 60; k++) {
    const f = spawnFume("haze", jets[k % jets.length], 1, rand, 6);
    assert.ok(f.y >= FUMES.hazeTop - 0.003 && f.y <= FUMES.hazeBottom + 0.003, `y ${f.y}`);
  }
});

test("연무: 세로 틈은 양옆으로 나오고, 속 줄기는 움직이는 쪽으로 눕는다", () => {
  const rand = seededRandom(3);
  const door = fumeJets([LINES[2]], rand)[0];
  assert.ok(door.vertical);
  const sides = new Set<number>();
  for (let k = 0; k < 40; k++) {
    const f = spawnFume("core", door, 1, rand, 6);
    sides.add(Math.sign(f.vx));
    f.age = f.life * 0.1;
    const l = fumeLook(f);
    assert.ok(l && Math.abs(Math.abs(l.rot) - 0) > 0.2, "옆으로 기운다");
    assert.ok(l && l.stretch > 1.5, "길쭉하다");
  }
  assert.ok(sides.has(1) && sides.has(-1));
});

test("연무: 세게 뿜는 동안 새로 나오는 개수가 늘어난다", () => {
  const count = (offset: number) => {
    const rand = seededRandom(17);
    const state = createFumes([LINES[3]], rand);
    state.jets[0].period = 3;
    state.jets[0].on = 1;
    state.jets[0].offset = offset;
    for (let i = 0; i < 24; i++) stepFumes(state, 1 / 30, 1000, rand, 6);
    return state.list.filter((f) => f.kind !== "haze").length;
  };
  // offset 0: 처음 0.8초가 세게 · offset 1.5: 처음 0.8초가 평소
  assert.ok(count(0) > count(1.5) * 2, `${count(0)} vs ${count(1.5)}`);
});

test("연무: 같은 시드면 같은 장면(움직임 줄이기의 한 장면이 늘 같다)", () => {
  const scene = () => {
    const rand = seededRandom(20261205);
    const state = createFumes(LINES, rand);
    prewarmFumes(state, 2, FUMES.maxDesktop, rand, 6);
    return state.list.map((f) => `${f.kind}${f.x.toFixed(5)},${f.y.toFixed(5)}`).join("|");
  };
  assert.equal(scene(), scene());
});

test("연무 첫 움직임: 1.2초 연기 가득(100) → 1.4초 쓸어 2.6초에 0 → 3.4초에 50", () => {
  assert.equal(FUMES_INTRO_MS, 3400);
  const at = (ms: number) => fumesIntroPosition(ms / FUMES_INTRO_MS);
  assert.equal(at(0), 100);
  assert.equal(at(1200), 100);
  assert.ok(at(1900) < 100 && at(1900) > 0);
  assert.ok(Math.abs(at(2600)) < 1e-9);
  assert.ok(at(3000) > 0 && at(3000) < 50);
  assert.equal(at(3400), 50);
});
