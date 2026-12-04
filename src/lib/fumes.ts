/**
 * 새집증후군 전·후의 연무 효과(연출) — 입자 계산만 하는 순수 함수(브라우저 · 테스트 공통).
 *
 * - 좌표는 틀 기준 0~1(x 는 너비, y 는 높이에 대한 비율). 반지름은 틀 너비에 대한 비율
 * - 나오는 곳(sources): 선(x,y → x2,y2) 또는 점. 문틈 같은 세로선은 양옆으로, 걸레받이 · 창틀 같은 가로선은 위로 퍼진다
 * - 입자 하나: 틈에서 나와 올라가며 퍼지고(크기 0.6 → 1.8), 3~5초 동안 천천히 짙어졌다 옅어진다. 좌우로 조금 흔들린다
 * - 한꺼번에 PC 140개 · 휴대폰 80개까지
 */
import type { BeforeAfterPoint } from "@/types/database";

export const FUMES = {
  maxDesktop: 140,
  maxMobile: 80,
  /** 휴대폰에서 입자 하나의 불투명도 배율(입자가 적은 만큼) */
  mobileAlpha: 1.3,
  lifeMin: 3,
  lifeMax: 5,
  scaleFrom: 0.6,
  scaleTo: 1.8,
  /** 입자 하나의 가장 진한 불투명도(겹쳐서 짙어진다) */
  peakMin: 0.2,
  peakMax: 0.32,
  /** 처음 반지름(틀 너비 비율) */
  radiusMin: 0.04,
  radiusMax: 0.074,
  /** 그리기 간격(약 30fps) */
  frameMs: 1000 / 30,
  /** 시작할 때 미리 흘려 둘 시간(초) — 처음부터 연무가 차 있게 */
  prewarm: 4.5,
} as const;

export type FumeSource = { x: number; y: number; dx: number; dy: number; vertical: boolean; weight: number };

export type Fume = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 처음 반지름(틀 너비 비율) */
  r: number;
  age: number;
  life: number;
  peak: number;
  /** 흔들림 위상 · 빠르기 */
  phase: number;
  sway: number;
  rot: number;
  spin: number;
  sprite: number;
};

/** aspect = 틀 너비 / 높이 (선 길이를 실제 비율로 재서 긴 선에서 더 많이 나오게) */
export function fumeSources(points: BeforeAfterPoint[], aspect = 4 / 3): FumeSource[] {
  return points.map((p) => {
    const dx = (p.x2 ?? p.x) - p.x;
    const dy = (p.y2 ?? p.y) - p.y;
    const len = Math.hypot(dx * aspect, dy);
    return { x: p.x, y: p.y, dx, dy, vertical: Math.abs(dy) > Math.abs(dx * aspect), weight: len + 0.04 };
  });
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const smooth = (e0: number, e1: number, v: number) => {
  const t = clamp((v - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

/** 무게(선 길이)에 따라 나오는 곳 하나를 고른다 */
export function pickSource(sources: FumeSource[], rand: () => number): FumeSource {
  const total = sources.reduce((s, x) => s + x.weight, 0);
  let k = rand() * total;
  for (const s of sources) {
    k -= s.weight;
    if (k <= 0) return s;
  }
  return sources[sources.length - 1];
}

/** 새 입자 하나(sprites: 무늬 가짓수) */
export function spawnFume(src: FumeSource, rand: () => number, sprites = 4): Fume {
  const t = rand();
  const x = src.x + src.dx * t + (rand() - 0.5) * 0.006;
  const y = src.y + src.dy * t + (rand() - 0.5) * 0.006;
  // 멀리(위쪽) 있는 곳은 작게, 가까이(아래쪽) 있는 곳은 크게
  const depth = clamp(0.75 + (y - 0.45) * 1.5, 0.7, 1.25);
  const side = rand() < 0.5 ? -1 : 1;
  return {
    x,
    y,
    // 세로선(문틈)은 양옆으로 나오고, 가로선은 옆으로 조금만 퍼진다
    vx: src.vertical ? side * lerp(0.012, 0.028, rand()) : (rand() - 0.5) * 0.02,
    // 위로(화면 y 감소) 올라간다
    vy: -lerp(0.03, 0.065, rand()),
    r: lerp(FUMES.radiusMin, FUMES.radiusMax, rand()) * depth,
    age: 0,
    life: lerp(FUMES.lifeMin, FUMES.lifeMax, rand()),
    peak: lerp(FUMES.peakMin, FUMES.peakMax, rand()),
    phase: rand() * Math.PI * 2,
    sway: lerp(0.6, 1.4, rand()),
    rot: rand() * Math.PI * 2,
    spin: (rand() - 0.5) * 0.4,
    sprite: Math.floor(rand() * sprites) % sprites,
  };
}

/** 입자의 지금 모양: 화면 위치(흔들림 포함) · 반지름 · 불투명도. 수명이 끝나면 null */
export function fumeLook(f: Fume): { x: number; y: number; r: number; alpha: number; rot: number } | null {
  const u = f.age / f.life;
  if (u >= 1) return null;
  // 크기는 처음에 빨리, 나중에 천천히 커진다
  const grow = 1 - Math.pow(1 - u, 2);
  const scale = lerp(FUMES.scaleFrom, FUMES.scaleTo, grow);
  // 갓 나온 작은 입자는 옅게(점처럼 보이지 않게) — 수명의 35%까지 천천히 짙어지고, 60%부터 옅어진다
  const fadeIn = smooth(0, 0.35, u);
  const fadeOut = 1 - smooth(0.6, 1, u);
  return {
    x: f.x + Math.sin(f.age * f.sway + f.phase) * 0.006,
    y: f.y,
    r: f.r * scale,
    alpha: f.peak * fadeIn * fadeOut,
    rot: f.rot,
  };
}

/** dt(초)만큼 움직인다. 올라갈수록 조금 빨라지고, 옆으로 퍼지는 힘은 줄어든다 */
export function stepFume(f: Fume, dt: number): void {
  f.age += dt;
  f.x += f.vx * dt;
  f.y += f.vy * dt;
  f.vx *= Math.pow(0.6, dt);
  f.vy *= Math.pow(1.12, dt);
  f.rot += f.spin * dt;
}

/** 입자 무리 한 걸음: 움직이고, 끝난 것은 빼고, 모자란 만큼 새로 만든다(최대 max 개) */
export function stepFumes(list: Fume[], sources: FumeSource[], dt: number, max: number, debt: number, rand: () => number, sprites = 4): number {
  for (const f of list) stepFume(f, dt);
  for (let i = list.length - 1; i >= 0; i--) if (list[i].age >= list[i].life) list.splice(i, 1);
  if (sources.length === 0) return 0;
  // 평균 수명(4초) 동안 max 개가 차도록
  let d = debt + (max / ((FUMES.lifeMin + FUMES.lifeMax) / 2)) * dt;
  while (d >= 1 && list.length < max) {
    list.push(spawnFume(pickSource(sources, rand), rand, sprites));
    d -= 1;
  }
  return Math.min(d, 2);
}

/** 시드가 있는 난수(같은 시드면 같은 연무 — 시험 · 움직임 줄이기의 한 장면) */
export function seededRandom(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 1_000_000) / 1_000_000;
  };
}
