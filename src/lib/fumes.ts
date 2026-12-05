/**
 * 새집증후군 전·후의 연무 효과(연출) — 입자 계산만 하는 순수 함수(브라우저 · 테스트 공통).
 *
 * - 좌표는 틀 기준 0~1(x 는 너비, y 는 높이에 대한 비율). 반지름은 틀 너비에 대한 비율
 * - 나오는 곳(points): 선(x,y → x2,y2) 또는 점. 선마다 분출구(jet)를 몇 개 두고, 분출구마다
 *   2.4~4초 주기로 0.8~1.2초 동안 세게(평소의 3배) 뿜는다. 주기는 분출구마다 어긋난다
 * - 입자 세 가지
 *   - 속 줄기(core): 작고 짙다. 틈에서 빠르게 튀어나온 뒤 느려지고, 올라가며 굵어지고 옅어진다
 *   - 몸통(body): 중간 크기. 줄기를 감싸며 올라가 퍼진다
 *   - 옅은 안개(haze): 크고 아주 옅다. 천장 쪽(위 35%)에 천천히 고인다
 * - 올라가는 길은 좌우로 굽이친다(높이 · 시간에 따라 바뀌는 옆 흐름)
 * - 틈 선(seep): 나오는 곳 선 자체를 가는 검은 선으로 — 가장 짙고 가는 곳. 세게 뿜는 분출구 자리가 더 짙어진다
 * - 세로 틈(문틈 · 바람 구멍)은 길어서 몫을 줄인다(verticalWeight) — 한쪽에만 몰려 뭉치지 않게
 * - 한꺼번에 PC 300개 · 휴대폰 170개까지
 */
import type { BeforeAfterPoint } from "@/types/database";

export type FumeKind = "core" | "body" | "haze";
export const FUME_KINDS: readonly FumeKind[] = ["core", "body", "haze"];

type KindSpec = {
  /** 처음 반지름(틀 너비 비율) */
  rMin: number;
  rMax: number;
  /** 가장 짙을 때 불투명도 */
  peakMin: number;
  peakMax: number;
  /** 수명(초) */
  lifeMin: number;
  lifeMax: number;
  /** 처음 올라가는 빠르기(초당 틀 높이 비율) */
  speedMin: number;
  speedMax: number;
  /** 느려지는 정도(초당, 지수) */
  drag: number;
  /** 위로 받는 힘(초당² 틀 높이 비율) */
  lift: number;
  /** 옆으로 굽이치는 세기(초당 틀 너비 비율) */
  swirl: number;
  /** 끝날 때 반지름 = 처음 × (1 + grow) */
  grow: number;
  /** 수명 비율: 여기까지 짙어지고 */
  fadeIn: number;
  /** 수명 비율: 여기부터 옅어진다 */
  fadeOut: number;
  /** 나이 들수록(올라갈수록) 옅어지는 정도: 불투명도 × (1 − 나이 비율)^thin */
  thin: number;
  /** 몸통이 생기는 높이: 틈에서 이만큼(틀 높이 비율) 위까지 — 틈 바로 위는 가는 속 줄기만 */
  lead: number;
  /** 화면에서 길쭉한 정도(1 = 둥근 모양) */
  stretch: number;
  /** 분출구가 맡은 칸 안에서 나오는 폭(칸 길이 비율, 1 = 칸 전체) — 틈을 따라 끊기지 않게 */
  spread: number;
  /** 평소 차 있는 개수(최대 개수에 대한 비율) — 세게 뿜을 때를 위해 자리를 남긴다 */
  share: number;
};

export const FUMES = {
  maxDesktop: 300,
  maxMobile: 170,
  /** 휴대폰은 입자가 적은 만큼 하나하나를 조금 크고 짙게 */
  mobileScale: 1.25,
  mobileAlpha: 1,
  kinds: {
    core: {
      rMin: 0.012,
      rMax: 0.024,
      peakMin: 0.55,
      peakMax: 0.8,
      lifeMin: 0.9,
      lifeMax: 1.6,
      speedMin: 0.18,
      speedMax: 0.34,
      drag: 3.2,
      lift: 0,
      swirl: 0.06,
      grow: 2.6,
      fadeIn: 0.03,
      fadeOut: 0.12,
      thin: 0.5,
      lead: 0,
      stretch: 1.8,
      spread: 0.35,
      share: 0.32,
    },
    body: {
      rMin: 0.03,
      rMax: 0.06,
      peakMin: 0.28,
      peakMax: 0.45,
      lifeMin: 2.2,
      lifeMax: 3.6,
      speedMin: 0.08,
      speedMax: 0.16,
      drag: 0.9,
      lift: 0.04,
      swirl: 0.14,
      grow: 2.2,
      fadeIn: 0.14,
      fadeOut: 0.6,
      thin: 0.75,
      lead: 0.045,
      stretch: 1,
      spread: 0.9,
      share: 0.32,
    },
    haze: {
      rMin: 0.08,
      rMax: 0.14,
      peakMin: 0.08,
      peakMax: 0.14,
      lifeMin: 5,
      lifeMax: 8,
      speedMin: 0.006,
      speedMax: 0.02,
      drag: 0.2,
      lift: 0,
      swirl: 0.025,
      grow: 0.5,
      fadeIn: 0.3,
      fadeOut: 0.6,
      thin: 0,
      lead: 0,
      stretch: 1,
      spread: 1,
      share: 0.1,
    },
  } satisfies Record<FumeKind, KindSpec>,
  /** 숨 쉬듯: 주기 2.4~4초, 그중 0.8~1.2초 동안 boost 배 */
  pulse: { periodMin: 2.4, periodMax: 4, onMin: 0.8, onMax: 1.2, boost: 3, ramp: 0.18 },
  /** 세게 뿜을 때 속 줄기는 조금 더 빠르게 */
  pulseSpeed: 1.25,
  /** 분출구 사이 간격(선 길이, 틀 높이 비율) — 선 하나에 1~4개. 넓을수록 줄기 하나에 입자가 많아 또렷하다 */
  jetSpacing: 0.13,
  /**
   * 틈 선: 연기가 나오는 틈을 가는 검은 선으로(가장 짙고 가는 곳). 분출구가 세게 뿜을 때 그 자리가 더 짙어진다.
   * width · halo 는 틀 너비 비율, base · pulse 는 불투명도
   */
  seep: { width: 0.0035, halo: 0.011, haloAlpha: 0.35, base: 0.3, pulse: 0.45 },
  /** 세로 틈(문틈 · 바람 구멍)은 길어서 연기를 많이 가져간다 — 길이 몫을 이만큼 줄여 다른 틈과 고르게 */
  verticalWeight: 0.28,
  /** 안개가 고이는 곳(위에서부터 틀 높이 비율) */
  hazeTop: 0.04,
  hazeBottom: 0.35,
  /** 안개가 분출구 둘레로 퍼지는 폭(틀 너비 비율) */
  hazeSpread: 0.12,
  /** 그리기 간격(약 30fps) */
  frameMs: 1000 / 30,
  /** 시작할 때 미리 흘려 둘 시간(초) — 처음부터 연무가 차 있게 */
  prewarm: 6,
};

/** 선 세기(gain)의 범위. 숫자가 아니거나 범위 밖이면 쓰지 않는다(= 1) */
export const POINT_GAIN = { min: 0.25, max: 4 } as const;

/** 선 하나의 세기(분출 몫에 곱한다) */
export function pointGain(p: Pick<BeforeAfterPoint, "gain">): number {
  const g = p.gain;
  return typeof g === "number" && Number.isFinite(g) && g >= POINT_GAIN.min && g <= POINT_GAIN.max ? g : 1;
}

export type FumeJet = {
  /** 선 위 분출구 자리 */
  x: number;
  y: number;
  /** 이 분출구가 맡은 칸(선을 n 칸으로 나눈 한 칸의 방향과 길이) */
  sx: number;
  sy: number;
  /** 선 길이 몫(선이 길수록 많이 나온다. 세로 틈은 verticalWeight 배, 선의 gain 배) */
  weight: number;
  /** 세로선(에어컨 바람 구멍 · 문틈)은 양옆으로 퍼진다 */
  vertical: boolean;
  period: number;
  on: number;
  offset: number;
  /** 굽이침 위상 */
  phase: number;
  /** 기울기: 가로 틈의 줄기가 곧게 서지 않고 조금 비스듬히 뿜어진다(속도에 대한 옆 비율) */
  lean: number;
  /** 어느 선(points 의 순서)의 몇 % 자리인지 — 틈 선을 그릴 때 */
  line: number;
  t: number;
};

export type Fume = {
  kind: FumeKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  age: number;
  life: number;
  peak: number;
  phase: number;
  rot: number;
  spin: number;
  sprite: number;
};

export type FumeState = {
  jets: FumeJet[];
  list: Fume[];
  /** 분출구 × 입자 종류마다 모자란 개수(소수) */
  debt: number[];
  time: number;
  totalWeight: number;
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const smoothstep = (e0: number, e1: number, v: number) => {
  const t = clamp((v - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * 나오는 곳 → 분출구. aspect = 틀 너비 / 높이(선 길이를 실제 비율로 잰다).
 * 분출구마다 주기 · 세게 뿜는 시간 · 어긋남을 난수로 정한다(같은 시드면 같다).
 */
export function fumeJets(points: BeforeAfterPoint[], rand: () => number, aspect = 4 / 3): FumeJet[] {
  const P = FUMES.pulse;
  const jets: FumeJet[] = [];
  points.forEach((p, line) => {
    const dx = (p.x2 ?? p.x) - p.x;
    const dy = (p.y2 ?? p.y) - p.y;
    const len = Math.hypot(dx * aspect, dy);
    const vertical = Math.abs(dy) > Math.abs(dx * aspect);
    const n = clamp(Math.round(len / FUMES.jetSpacing), 1, 4);
    const gain = pointGain(p);
    for (let i = 0; i < n; i++) {
      // 선을 n 칸으로 나눈 칸마다 하나, 칸 안에서 조금 비켜서
      const t = n === 1 ? 0.5 : (i + 0.5 + (rand() - 0.5) * 0.5) / n;
      const period = lerp(P.periodMin, P.periodMax, rand());
      jets.push({
        x: p.x + dx * t,
        y: p.y + dy * t,
        sx: dx / n,
        sy: dy / n,
        weight: (len / n + 0.03) * (vertical ? FUMES.verticalWeight : 1) * gain,
        vertical,
        period,
        on: lerp(P.onMin, P.onMax, rand()),
        offset: rand() * period,
        phase: rand() * Math.PI * 2,
        lean: (rand() - 0.5) * 0.9,
        line,
        t,
      });
    }
  });
  return jets;
}

/**
 * 연기 몫: 분출구 몫(weight)을, 그 분출구가 맡은 칸(선 위 구간)이 x0 – x1 에 걸친 만큼 나눠 더한 비율(0 – 1).
 * 손잡이가 50% 에 멈췄을 때 전 사진이 보이는 왼쪽 절반(0 – 0.5)의 몫을 확인할 때 쓴다
 */
export function emissionShare(jets: FumeJet[], x0: number, x1: number): number {
  let inside = 0;
  let total = 0;
  for (const j of jets) {
    total += j.weight;
    const a = j.x - Math.abs(j.sx) / 2;
    const b = j.x + Math.abs(j.sx) / 2;
    const frac = b - a < 1e-6 ? (j.x >= x0 && j.x < x1 ? 1 : 0) : Math.max(0, Math.min(b, x1) - Math.max(a, x0)) / (b - a);
    inside += j.weight * frac;
  }
  return total > 0 ? inside / total : 0;
}

/** 분출구의 지금 세기(1 = 평소, boost = 세게). 앞뒤를 ramp 초 동안 부드럽게 잇는다 */
export function pulseLevel(jet: Pick<FumeJet, "period" | "on" | "offset">, time: number): number {
  const P = FUMES.pulse;
  const t = (((time + jet.offset) % jet.period) + jet.period) % jet.period;
  const up = smoothstep(0, P.ramp, t);
  const down = 1 - smoothstep(jet.on - P.ramp, jet.on, t);
  return 1 + (P.boost - 1) * Math.max(0, Math.min(up, down));
}

/** 분출구 하나의 평균 세기(주기 동안) — 평균 개수를 맞추는 데 쓴다 */
export function meanPulse(jet: Pick<FumeJet, "period" | "on">): number {
  const P = FUMES.pulse;
  return 1 + ((P.boost - 1) * (jet.on - P.ramp)) / jet.period;
}

export type SeepLine = { x1: number; y1: number; x2: number; y2: number; stops: { t: number; a: number }[] };

/**
 * 틈 선(그릴 것): 선마다 양 끝은 0, 분출구 자리마다 지금 세기에 따른 불투명도.
 * 선을 따라 부드럽게 이어 그리므로 점 · 계단이 생기지 않는다. 점(x2 없음)은 그리지 않는다.
 */
export function seepLines(points: BeforeAfterPoint[], jets: FumeJet[], time: number): SeepLine[] {
  const S = FUMES.seep;
  const out: SeepLine[] = [];
  points.forEach((p, line) => {
    if (p.x2 === undefined || p.y2 === undefined) return;
    const mine = jets.filter((j) => j.line === line).sort((a, b) => a.t - b.t);
    const stops = [{ t: 0, a: 0 }];
    for (const j of mine) {
      const strong = (pulseLevel(j, time) - 1) / (FUMES.pulse.boost - 1);
      stops.push({ t: clamp(j.t, 0.04, 0.96), a: S.base + S.pulse * strong });
    }
    stops.push({ t: 1, a: 0 });
    out.push({ x1: p.x, y1: p.y, x2: p.x2, y2: p.y2, stops });
  });
  return out;
}

/** 옆으로 굽이치는 흐름(초당 틀 너비 비율): 높이와 시간에 따라 바뀌어 줄기가 S 자로 굽는다 */
export function swirlAt(y: number, time: number, phase: number, amp: number): number {
  return amp * (Math.sin(y * 18 + time * 1.6 + phase) + 0.5 * Math.sin(y * 37 - time * 2.3 + phase * 2));
}

/** 새 입자 하나 */
export function spawnFume(kind: FumeKind, jet: FumeJet, level: number, rand: () => number, sprites: number, aspect = 4 / 3): Fume {
  const k = FUMES.kinds[kind];
  // 맡은 칸 안 아무 데서나(속 줄기는 칸 가운데 쪽, 몸통은 칸 전체) — 틈을 따라 끊기지 않는 띠가 된다
  // 세로 틈의 속 줄기는 틈 전체에서(틈이 가는 검은 선으로 보이게)
  const along = (rand() - 0.5) * (jet.vertical && kind === "core" ? 1 : k.spread);
  let x = jet.x + jet.sx * along + (rand() - 0.5) * 0.004;
  let y = jet.y + jet.sy * along + (rand() - 0.5) * 0.004;
  // 몸통은 속 줄기가 지나는 길(틈 위 lead 안)에서 생긴다. 세로 틈은 옆으로
  const lead = rand() * k.lead;
  if (jet.vertical) x += (rand() < 0.5 ? -1 : 1) * lead / aspect;
  else y -= lead;
  if (kind === "haze") {
    x = jet.x + jet.sx * along + (rand() - 0.5) * 2 * FUMES.hazeSpread;
    y = lerp(FUMES.hazeTop, FUMES.hazeBottom, rand());
  }
  // 멀리(위쪽) 있는 곳은 작게, 가까이(아래쪽) 있는 곳은 크게
  const depth = kind === "haze" ? 1 : clamp(0.8 + (jet.y - 0.45) * 1.2, 0.72, 1.25);
  const boosted = kind === "core" ? 1 + (FUMES.pulseSpeed - 1) * ((level - 1) / (FUMES.pulse.boost - 1)) : 1;
  const speed = lerp(k.speedMin, k.speedMax, rand()) * boosted;
  const side = rand() < 0.5 ? -1 : 1;
  // 세로선(문틈 · 바람 구멍)은 양옆으로 조금 새어 나와 올라가고, 가로선은 거의 곧게 위로(분출구마다 조금 기울어)
  const fan = kind === "core" ? 0.3 : 1.6;
  const vx = jet.vertical ? (side * speed * lerp(0.18, 0.42, rand())) / aspect : ((jet.lean + (rand() - 0.5) * fan) * speed) / aspect;
  const vy = -speed * (jet.vertical ? 0.85 : 1);
  return {
    kind,
    x: clamp(x, 0, 1),
    y: clamp(y, 0, 1),
    vx,
    vy,
    r: lerp(k.rMin, k.rMax, rand()) * depth,
    age: 0,
    life: lerp(k.lifeMin, k.lifeMax, rand()),
    peak: lerp(k.peakMin, k.peakMax, rand()),
    phase: kind === "haze" ? rand() * Math.PI * 2 : jet.phase + (rand() - 0.5) * 0.5,
    rot: rand() * Math.PI * 2,
    spin: (rand() - 0.5) * 0.5,
    sprite: Math.floor(rand() * sprites) % sprites,
  };
}

export type FumeLook = { x: number; y: number; r: number; alpha: number; rot: number; stretch: number };

/**
 * 입자의 지금 모양. 속 줄기는 움직이는 쪽으로 길쭉하게 눕는다(aspect 로 화면 방향을 맞춘다).
 * out 을 주면 그 객체에 써서 돌려준다(그리기 때 새 객체를 만들지 않게). 수명이 끝나면 null.
 */
export function fumeLook(f: Fume, aspect = 4 / 3, out?: FumeLook): FumeLook | null {
  const k = FUMES.kinds[f.kind];
  const u = f.age / f.life;
  if (u >= 1) return null;
  // 처음에 빨리, 나중에 천천히 커진다
  const grow = 1 - Math.pow(1 - u, 2);
  const fade = smoothstep(0, k.fadeIn, u) * (1 - smoothstep(k.fadeOut, 1, u)) * Math.pow(1 - u, k.thin);
  const o = out ?? { x: 0, y: 0, r: 0, alpha: 0, rot: 0, stretch: 1 };
  o.x = f.x;
  o.y = f.y;
  o.r = f.r * (1 + k.grow * grow);
  o.alpha = f.peak * fade;
  if (f.kind === "core") {
    // 화면에서 움직이는 방향(세로가 0)으로 눕히고, 느려질수록 덜 길쭉하게
    o.rot = Math.atan2(f.vx * aspect, -f.vy);
    o.stretch = 1 + (k.stretch - 1) * (1 - smoothstep(0.3, 1, u));
  } else {
    o.rot = f.rot;
    o.stretch = k.stretch;
  }
  return o;
}

/** dt(초)만큼 움직인다: 느려지고(drag), 위로 받는 힘(lift), 옆으로 굽이침(swirl — 오래될수록, 곧 높이 올라갈수록 크게) */
export function stepFume(f: Fume, dt: number, time: number): void {
  const k = FUMES.kinds[f.kind];
  f.age += dt;
  const keep = Math.exp(-k.drag * dt);
  f.vx *= keep;
  f.vy = f.vy * keep - k.lift * dt;
  const bend = 0.35 + 1.3 * Math.min(1, f.age / f.life);
  f.x += (f.vx + swirlAt(f.y, time, f.phase, k.swirl * bend)) * dt;
  f.y += f.vy * dt;
  f.rot += f.spin * dt;
}

/** 처음 상태(분출구만 정하고 입자는 비어 있음) */
export function createFumes(points: BeforeAfterPoint[], rand: () => number, aspect = 4 / 3): FumeState {
  const jets = fumeJets(points, rand, aspect);
  return {
    jets,
    list: [],
    debt: new Array(jets.length * FUME_KINDS.length).fill(0),
    time: 0,
    totalWeight: jets.reduce((s, j) => s + j.weight, 0),
  };
}

/**
 * 한 걸음: 움직이고, 끝난 것은 빼고, 분출구마다 지금 세기만큼 새로 만든다(최대 max 개).
 * 평균 개수 = max × share(종류마다). 세게 뿜는 동안은 그보다 많아진다.
 */
export function stepFumes(state: FumeState, dt: number, max: number, rand: () => number, sprites = 4, aspect = 4 / 3): void {
  state.time += dt;
  const { list, jets, debt } = state;
  for (const f of list) stepFume(f, dt, state.time);
  for (let i = list.length - 1; i >= 0; i--) {
    const f = list[i];
    if (f.age >= f.life || f.y < -0.3 || f.x < -0.3 || f.x > 1.3) list.splice(i, 1);
  }
  if (!jets.length || state.totalWeight <= 0) return;
  FUME_KINDS.forEach((kind, ki) => {
    const k = FUMES.kinds[kind];
    const meanLife = (k.lifeMin + k.lifeMax) / 2;
    const rate = (max * k.share) / meanLife;
    jets.forEach((jet, ji) => {
      const level = kind === "haze" ? 1 : pulseLevel(jet, state.time);
      const norm = kind === "haze" ? 1 : meanPulse(jet);
      const idx = ji * FUME_KINDS.length + ki;
      let d = debt[idx] + rate * (jet.weight / state.totalWeight) * (level / norm) * dt;
      while (d >= 1) {
        if (list.length >= max) {
          d = Math.min(d, 1);
          break;
        }
        list.push(spawnFume(kind, jet, level, rand, sprites, aspect));
        d -= 1;
      }
      debt[idx] = Math.min(d, 2);
    });
  });
}

/**
 * 미리 흘려 둔다(처음부터 연무가 차 있게 · 움직임 줄이기의 한 장면).
 * 보이기 전 한 번만 하므로 걸음을 크게(기본 0.1초) 해 계산을 줄인다 — 느려지는 힘은 지수라 걸음이 커도 같다.
 */
export function prewarmFumes(state: FumeState, seconds: number, max: number, rand: () => number, sprites = 4, aspect = 4 / 3, dt = 0.1): void {
  for (let t = 0; t < seconds; t += dt) stepFumes(state, dt, max, rand, sprites, aspect);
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
