/**
 * 줄눈 '시공 후' 펄 반짝임(effect: sparkle) — 계산만 한다(그리기는 SparkleCanvas).
 *
 * 바닥 줄눈 선(0 – 1 비율 좌표의 x · y → x2 · y2) 위 아무 데에 작은 빛 점이 잠깐 켜졌다 꺼진다.
 * - 자리(slot)마다: 켜짐(0.5 – 1.4초, 서서히 밝아졌다 서서히 꺼짐) → 잠깐 쉼 → 다른 곳에서 다시. 그래서 켜진 수가 거의 일정하다
 * - 크기: 지름이 틀 너비의 0.5 – 1.2%, 아래쪽(가까운 곳)이 조금 크다
 * - 자리: 선 위 아무 데, 선에서 틀 너비의 0.4% 안으로만 벗어난다. 다른 빛 점과는 조금 떨어진다
 * - 큰 점 4개 중 1개 정도에 가는 십자 빛
 * - 움직임 줄이기: 멈춘 빛 점 13개(서로 떨어지게)
 * 거리 · 크기는 모두 틀 너비를 1 로 잰다(세로 좌표는 aspect = 너비/높이 로 바꿔 잰다).
 */
import type { BeforeAfterPoint } from "@/types/database";

export const SPARKLE = {
  /** 동시에 돌리는 자리 수 — 쉬는 자리 · 막 켜지거나 꺼지는 자리가 있어 또렷한 것은 절반 남짓 */
  slotsDesktop: 24,
  slotsMobile: 18,
  /** 한 번 켜졌다 꺼지는 시간(초) */
  life: [0.5, 1.4],
  /** 꺼진 뒤 다음 빛 점까지 쉬는 시간(초) */
  rest: [0.05, 0.5],
  /** 가장 밝을 때 불투명도 */
  peak: [0.55, 0.95],
  /** 지름(틀 너비 비율): 맨 위 → 맨 아래, 점마다 ±15% */
  sizeTop: 0.0088,
  sizeBottom: 0.0115,
  sizeSpread: 0.12,
  sizeMin: 0.005,
  sizeMax: 0.012,
  /** 선에서 벗어나는 정도(틀 너비 비율, 선에 수직으로) */
  jitter: 0.004,
  /** 선 양 끝은 조금 비운다(틀 가장자리 · 둥근 모서리) */
  endMargin: 0.04,
  /** 이 지름 이상이 '큰 점', 그중 이 몫에 십자 빛 */
  big: 0.0105,
  crossShare: 0.25,
  /** 켜져 있는 다른 빛 점과 떨어지는 거리(틀 너비 비율) */
  spacing: 0.035,
  /** 움직임 줄이기: 멈춘 빛 점 수 · 서로 떨어지는 거리 · 불투명도 */
  still: 13,
  stillSpacing: 0.07,
  stillPeak: [0.75, 0.92],
  /** 한 장면 간격(ms) — 초당 30장면 */
  frameMs: 33,
} as const;

/** 반짝임을 놓을 선(점은 쓰지 않는다) */
export type SparkleLine = { x: number; y: number; x2: number; y2: number; len: number };

export type Sparkle = {
  x: number;
  y: number;
  /** 지름(틀 너비 비율) */
  d: number;
  peak: number;
  /** 0 = 흰색 · 1 = 옅은 금색 */
  warm: number;
  cross: boolean;
  age: number;
  life: number;
  /** 꺼진 뒤 남은 쉬는 시간(초) */
  rest: number;
  on: boolean;
};

export type SparkleState = { lines: SparkleLine[]; total: number; aspect: number; list: Sparkle[] };

type Rand = () => number;
const between = (r: Rand, [a, b]: readonly [number, number] | readonly number[]) => a + (b - a) * r();

/** 선만 골라 길이(틀 너비 단위)를 붙인다 */
export function sparkleLines(points: BeforeAfterPoint[], aspect = 4 / 3): SparkleLine[] {
  const out: SparkleLine[] = [];
  for (const p of points) {
    if (p.x2 === undefined || p.y2 === undefined) continue;
    const len = Math.hypot(p.x2 - p.x, (p.y2 - p.y) / aspect);
    if (len > 0.01) out.push({ x: p.x, y: p.y, x2: p.x2, y2: p.y2, len });
  }
  return out;
}

/** 지름(틀 너비 비율): 아래쪽이 조금 크다 */
export function sparkleSize(y: number, r: Rand): number {
  const S = SPARKLE;
  const base = S.sizeTop + (S.sizeBottom - S.sizeTop) * Math.min(1, Math.max(0, y));
  return Math.min(S.sizeMax, Math.max(S.sizeMin, base * (1 + S.sizeSpread * (2 * r() - 1))));
}

/** 선 위 한 자리(길이에 비례해 선을 고르고, 선에 수직으로 jitter 안에서 벗어난다) */
export function pointOnLines(lines: SparkleLine[], total: number, aspect: number, r: Rand): { x: number; y: number } {
  let k = r() * total;
  let l = lines[lines.length - 1];
  for (const c of lines) {
    if (k < c.len) {
      l = c;
      break;
    }
    k -= c.len;
  }
  const t = SPARKLE.endMargin + (1 - 2 * SPARKLE.endMargin) * r();
  // 틀 너비 단위 좌표(세로는 aspect 로 나눈다)에서 수직 방향
  const dx = l.x2 - l.x;
  const dy = (l.y2 - l.y) / aspect;
  const n = Math.hypot(dx, dy) || 1;
  const off = SPARKLE.jitter * (2 * r() - 1);
  return { x: l.x + dx * t + (-dy / n) * off, y: l.y + (l.y2 - l.y) * t + (dx / n) * off * aspect };
}

/** 두 자리 사이 거리(틀 너비 단위) */
export const sparkleGap = (a: { x: number; y: number }, b: { x: number; y: number }, aspect: number) => Math.hypot(a.x - b.x, (a.y - b.y) / aspect);

/** 다른 빛 점과 떨어진 자리(몇 번 해 보고 안 되면 마지막 것) */
function freeSpot(s: SparkleState, r: Rand, others: { x: number; y: number }[], gap: number) {
  let p = pointOnLines(s.lines, s.total, s.aspect, r);
  for (let i = 0; i < 8 && others.some((o) => sparkleGap(o, p, s.aspect) < gap); i++) p = pointOnLines(s.lines, s.total, s.aspect, r);
  return p;
}

/** 새 빛 점(자리 · 크기 · 밝기 · 색 · 십자 · 수명) */
function light(s: SparkleState, r: Rand, sp: Sparkle) {
  const others = s.list.filter((o) => o !== sp && o.on);
  const p = freeSpot(s, r, others, SPARKLE.spacing);
  sp.x = p.x;
  sp.y = p.y;
  sp.d = sparkleSize(p.y, r);
  sp.peak = between(r, SPARKLE.peak);
  sp.warm = r();
  sp.cross = sp.d >= SPARKLE.big && r() < SPARKLE.crossShare;
  sp.life = between(r, SPARKLE.life);
  sp.age = 0;
  sp.on = true;
}

/** 자리 수만큼 만들고, 처음부터 고르게 섞여 있게 수명 중 아무 데서 시작한다 */
export function createSparkles(points: BeforeAfterPoint[], r: Rand, aspect = 4 / 3, slots: number = SPARKLE.slotsDesktop): SparkleState {
  const lines = sparkleLines(points, aspect);
  const s: SparkleState = { lines, total: lines.reduce((a, l) => a + l.len, 0), aspect, list: [] };
  if (!lines.length) return s;
  for (let i = 0; i < slots; i++) {
    const sp: Sparkle = { x: 0, y: 0, d: 0, peak: 0, warm: 0, cross: false, age: 0, life: 1, rest: 0, on: false };
    s.list.push(sp);
    light(s, r, sp);
    const cycle = sp.life + between(r, SPARKLE.rest);
    const at = r() * cycle;
    if (at < sp.life) sp.age = at;
    else {
      sp.on = false;
      sp.rest = cycle - at;
    }
  }
  return s;
}

/** dt 초만큼: 켜진 것은 나이를 먹고, 다 된 것은 쉬고, 다 쉰 것은 다른 곳에서 켜진다 */
export function stepSparkles(s: SparkleState, dt: number, r: Rand): void {
  for (const sp of s.list) {
    if (sp.on) {
      sp.age += dt;
      if (sp.age >= sp.life) {
        sp.on = false;
        sp.rest = between(r, SPARKLE.rest);
      }
    } else {
      sp.rest -= dt;
      if (sp.rest <= 0) light(s, r, sp);
    }
  }
}

/** 밝기 곡선의 모양(1 보다 작으면 가운데가 조금 더 오래 밝다) */
export const SPARKLE_CURVE = 0.7;

/** 지금 불투명도: 서서히 밝아졌다 서서히 꺼진다(가운데에서 peak) */
export function sparkleAlpha(sp: Sparkle): number {
  if (!sp.on) return 0;
  const t = Math.min(1, Math.max(0, sp.age / sp.life));
  return sp.peak * Math.sin(Math.PI * t) ** SPARKLE_CURVE;
}

/** 지금 지름: 켜질 때 조금 커지고 꺼질 때 조금 작아진다(85 – 100%) */
export function sparkleDrawSize(sp: Sparkle): number {
  if (!sp.on) return 0;
  const t = Math.min(1, Math.max(0, sp.age / sp.life));
  return sp.d * (0.85 + 0.15 * Math.sin(Math.PI * t));
}

/** 움직임 줄이기: 멈춘 빛 점(서로 떨어지게, 불투명도는 그대로) */
export function stillSparkles(points: BeforeAfterPoint[], r: Rand, aspect = 4 / 3, n: number = SPARKLE.still): Sparkle[] {
  const lines = sparkleLines(points, aspect);
  if (!lines.length) return [];
  const s: SparkleState = { lines, total: lines.reduce((a, l) => a + l.len, 0), aspect, list: [] };
  const out: Sparkle[] = [];
  for (let i = 0; i < n; i++) {
    const p = freeSpot(s, r, out, SPARKLE.stillSpacing);
    const d = sparkleSize(p.y, r);
    out.push({ x: p.x, y: p.y, d, peak: between(r, SPARKLE.stillPeak), warm: r(), cross: d >= SPARKLE.big && r() < SPARKLE.crossShare, age: 0.5, life: 1, rest: 0, on: true });
  }
  return out;
}
