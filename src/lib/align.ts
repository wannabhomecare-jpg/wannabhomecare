/**
 * 전·후 맞추기 · 카테고리 사진 자르기 — 사진 층의 위치 계산(순수 함수, 테스트로 고정).
 *
 * 좌표: 틀(결과 사진)의 가운데가 원점, x 는 오른쪽 · y 는 아래, 단위는 결과 사진 픽셀.
 * 층(사진 한 장): 사진 가운데를 (x, y) 에 두고 scale 배로 키우고 rotation 도(시계 방향 +)만큼 돌린다.
 * 사진 안의 점 q(사진 가운데 기준, 사진 픽셀) → 틀의 점 p = (x, y) + scale · R(rotation) · q
 *
 * 하는 일은 옮기기 · 크기 · 돌리기 · 자르기뿐이다(밝기 · 색 · 지우기 · 합성 없음).
 */

export type Size = { w: number; h: number };
export type Layer = { x: number; y: number; scale: number; rotation: number };

/** 틀 비율과 결과 크기: 4:3 → 1600×1200, 1:1 → 1400×1400, 3:4 → 1200×1600 */
export const FRAMES = {
  "4:3": { w: 1600, h: 1200 },
  "1:1": { w: 1400, h: 1400 },
  "3:4": { w: 1200, h: 1600 },
} as const satisfies Record<string, Size>;
export type FrameRatio = keyof typeof FRAMES;

export const ROTATE_LIMIT = 15;
/** 불러올 때 긴 변을 이 크기로 줄인다 */
export const LOAD_MAX_EDGE = 2400;
/** 결과 사진 한 장의 최대 용량 */
export const OUTPUT_MAX_BYTES = 2 * 1024 * 1024;
/** 확대 비율(처음 크기 기준 %) 범위 */
export const ZOOM_MIN = 50;
export const ZOOM_MAX = 400;

const rad = (deg: number) => (deg * Math.PI) / 180;
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 처음으로: 돌리지 않고, 가운데에서 틀을 꼭 채우는 크기 */
export function fillLayer(img: Size, frame: Size): Layer {
  return { x: 0, y: 0, scale: Math.max(frame.w / img.w, frame.h / img.h), rotation: 0 };
}

/** 틀을 사진 축(돌린 각도)으로 봤을 때의 반폭 U · 반높이 V */
function frameExtent(frame: Size, deg: number) {
  const c = Math.abs(Math.cos(rad(deg)));
  const s = Math.abs(Math.sin(rad(deg)));
  return { U: (frame.w / 2) * c + (frame.h / 2) * s, V: (frame.w / 2) * s + (frame.h / 2) * c };
}

/** 틀 가운데가 사진 가운데에서 떨어진 정도(사진 축, 결과 픽셀): e = R(−θ)·(−x, −y) */
function offsetInImageAxes(l: Layer) {
  const t = rad(l.rotation);
  const c = Math.cos(t);
  const s = Math.sin(t);
  return { u: -(c * l.x + s * l.y), v: -(-s * l.x + c * l.y) };
}

/**
 * 사진이 틀을 다 덮는지(빈 곳이 없는지). eps 는 반올림 여유(결과 픽셀).
 * 사진 축으로 보면 사진은 똑바른 네모라서, 틀의 네 모서리가 들어가는지 = 틀을 감싼 네모가 들어가는지.
 */
export function covers(img: Size, frame: Size, l: Layer, eps = 0.5): boolean {
  const { U, V } = frameExtent(frame, l.rotation);
  const { u, v } = offsetInImageAxes(l);
  return Math.abs(u) + U <= (l.scale * img.w) / 2 + eps && Math.abs(v) + V <= (l.scale * img.h) / 2 + eps;
}

/** 꽉 채우기: 각도는 그대로, 모자랄 때만 모자란 만큼 키우고, 빈 곳이 없어질 만큼만 옮긴다 */
export function fillFrame(img: Size, frame: Size, l: Layer): Layer {
  const { U, V } = frameExtent(frame, l.rotation);
  const need = Math.max((2 * U) / img.w, (2 * V) / img.h);
  const scale = Math.max(l.scale, need);
  const { u, v } = offsetInImageAxes(l);
  const mu = Math.max(0, (scale * img.w) / 2 - U);
  const mv = Math.max(0, (scale * img.h) / 2 - V);
  const cu = clamp(u, -mu, mu);
  const cv = clamp(v, -mv, mv);
  const t = rad(l.rotation);
  const c = Math.cos(t);
  const s = Math.sin(t);
  // (x, y) = −R(θ)·(cu, cv)
  return { x: -(c * cu - s * cv), y: -(s * cu + c * cv), scale, rotation: l.rotation };
}

/** 틀의 한 점(cx, cy)을 그대로 둔 채 크기를 factor 배로(휠 · 두 손가락) */
export function zoomAt(l: Layer, factor: number, cx = 0, cy = 0): Layer {
  return { ...l, scale: l.scale * factor, x: cx + (l.x - cx) * factor, y: cy + (l.y - cy) * factor };
}

/** 틀의 한 점(cx, cy)을 중심으로 돌린다. 각도는 ±15° 안 */
export function rotateAt(l: Layer, deltaDeg: number, cx = 0, cy = 0): Layer {
  const next = clamp(l.rotation + deltaDeg, -ROTATE_LIMIT, ROTATE_LIMIT);
  const d = rad(next - l.rotation);
  const c = Math.cos(d);
  const s = Math.sin(d);
  const dx = l.x - cx;
  const dy = l.y - cy;
  return { ...l, rotation: next, x: cx + c * dx - s * dy, y: cy + s * dx + c * dy };
}

/** 확대 비율(%) — '처음으로' 크기 기준 */
export function zoomPercent(img: Size, frame: Size, l: Layer): number {
  return (l.scale / fillLayer(img, frame).scale) * 100;
}

/** 확대 비율(%)을 정한다(틀 가운데 기준, 50~400%) */
export function setZoomPercent(img: Size, frame: Size, l: Layer, pct: number): Layer {
  const target = (fillLayer(img, frame).scale * clamp(pct, ZOOM_MIN, ZOOM_MAX)) / 100;
  return zoomAt(l, target / l.scale);
}

/** 크기를 허용 범위(처음 크기의 50~400%) 안으로 */
export function clampZoom(img: Size, frame: Size, l: Layer, cx = 0, cy = 0): Layer {
  const pct = zoomPercent(img, frame, l);
  if (pct >= ZOOM_MIN && pct <= ZOOM_MAX) return l;
  return zoomAt(l, clamp(pct, ZOOM_MIN, ZOOM_MAX) / pct, cx, cy);
}

/** 각도를 정한다(틀 가운데 기준, ±15°, 0.1° 단위) */
export function setRotation(l: Layer, deg: number): Layer {
  return rotateAt(l, Math.round(clamp(deg, -ROTATE_LIMIT, ROTATE_LIMIT) * 10) / 10 - l.rotation);
}

/**
 * 캔버스에 그릴 변환(setTransform 인자). 사진은 (−w/2, −h/2) 에 그린다.
 * k: 결과 크기 대비 캔버스 배율(결과 그대로면 1)
 */
export function canvasMatrix(frame: Size, l: Layer, k = 1): [number, number, number, number, number, number] {
  const t = rad(l.rotation);
  const c = Math.cos(t) * l.scale * k;
  const s = Math.sin(t) * l.scale * k;
  return [c, s, -s, c, k * (frame.w / 2 + l.x), k * (frame.h / 2 + l.y)];
}

/** 불러올 때 긴 변을 max 로 줄인 크기 */
export function loadSize(w: number, h: number, max = LOAD_MAX_EDGE): Size {
  const s = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
}

/** object-cover 로 box 에 보이는 src 의 범위(가운데 기준) — 카메라로 찍을 때 화면에 보인 범위만 자른다 */
export function coverCrop(src: Size, box: Size): { sx: number; sy: number; sw: number; sh: number } {
  const s = Math.max(box.w / src.w, box.h / src.h);
  const sw = box.w / s;
  const sh = box.h / s;
  return { sx: (src.w - sw) / 2, sy: (src.h - sh) / 2, sw, sh };
}

type Pt = { x: number; y: number };
const MIN_HALF = 1e-6;
const cross = (ax: number, ay: number, bx: number, by: number) => ax * by - ay * bx;

/**
 * 층 하나에서, 틀을 1/f 크기로 줄인 똑바른 네모의 가운데가 놓일 수 있는 곳(돌린 네모의 네 꼭짓점).
 * 그런 곳이 없으면(사진이 그 네모보다 작으면) null.
 */
function centerRegion(img: Size, frame: Size, l: Layer, f: number): Pt[] | null {
  const { U, V } = frameExtent(frame, l.rotation);
  const A = (l.scale * img.w) / 2 - U / f;
  const B = (l.scale * img.h) / 2 - V / f;
  // 넓이가 0 인 곳(점 · 선)은 자르기 계산이 틀어지므로 아주 작은 여유를 두고 없는 것으로 본다
  if (A < MIN_HALF || B < MIN_HALF) return null;
  const t = rad(l.rotation);
  const c = Math.cos(t);
  const s = Math.sin(t);
  return [
    [-A, -B],
    [A, -B],
    [A, B],
    [-A, B],
  ].map(([u, v]) => ({ x: l.x + c * u - s * v, y: l.y + s * u + c * v }));
}

const signedArea = (p: Pt[]) => p.reduce((n, a, i) => n + cross(a.x, a.y, p[(i + 1) % p.length].x, p[(i + 1) % p.length].y), 0) / 2;

/** 볼록 다각형 subject 를 볼록 다각형 clip 안쪽만 남긴다(Sutherland–Hodgman) */
function clipConvex(subject: Pt[], clip: Pt[]): Pt[] {
  const sign = signedArea(clip) >= 0 ? 1 : -1;
  let out = subject;
  for (let i = 0; i < clip.length && out.length > 0; i++) {
    const a = clip[i];
    const b = clip[(i + 1) % clip.length];
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const side = (p: Pt) => sign * cross(ex, ey, p.x - a.x, p.y - a.y);
    const input = out;
    out = [];
    for (let j = 0; j < input.length; j++) {
      const p = input[j];
      const q = input[(j + 1) % input.length];
      const sp = side(p);
      const sq = side(q);
      if (sp >= -1e-9) out.push(p);
      if ((sp >= -1e-9) !== (sq >= -1e-9)) {
        const t = sp / (sp - sq);
        out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
      }
    }
  }
  return out;
}

/** 볼록 다각형에서 원점에 가장 가까운 점 */
function closestToOrigin(poly: Pt[]): Pt {
  if (poly.length >= 3) {
    const sign = signedArea(poly) >= 0 ? 1 : -1;
    const inside = poly.every((a, i) => {
      const b = poly[(i + 1) % poly.length];
      return sign * cross(b.x - a.x, b.y - a.y, -a.x, -a.y) >= -1e-9;
    });
    if (inside) return { x: 0, y: 0 };
  }
  let best = poly[0];
  let bestD = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = dx * dx + dy * dy;
    const t = len > 0 ? clamp(-(a.x * dx + a.y * dy) / len, 0, 1) : 0;
    const p = { x: a.x + dx * t, y: a.y + dy * t };
    const d = p.x * p.x + p.y * p.y;
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

/** 크기 f 에서 모든 층이 함께 덮는 곳(틀 가운데가 놓일 수 있는 곳). 없으면 null */
function commonRegion(imgs: Size[], frame: Size, layers: Layer[], f: number): Pt[] | null {
  let region: Pt[] | null = null;
  for (let i = 0; i < layers.length; i++) {
    const r = centerRegion(imgs[i], frame, layers[i], f);
    if (!r) return null;
    region = region ? clipConvex(region, r) : r;
    if (region.length === 0) return null;
  }
  return region;
}

/**
 * 꽉 채우기(맞춘 상태 그대로): 모든 층을 같은 만큼 키우고 옮겨서 틀에 빈 곳이 없게 한다.
 * - 키우는 배율은 가장 작게, 옮기는 거리도 가장 짧게(지금 보이는 가운데에서 가장 가까운 곳).
 * - 두 층에 똑같이 하므로 전·후 사진을 맞춘 관계는 그대로다(한 장만 키우면 맞춘 것이 어긋난다).
 * - 두 사진이 겹치는 곳이 없으면 null(그때는 층마다 fillFrame).
 */
export function fillTogether(imgs: Size[], frame: Size, layers: Layer[]): Layer[] | null {
  if (layers.length === 0) return [];
  if (!anyGap(imgs, frame, layers)) return layers.map((l) => ({ ...l }));
  const feasible = (f: number) => commonRegion(imgs, frame, layers, f);
  let f = 1;
  if (!feasible(1)) {
    let lo = 1;
    let hi = 2;
    while (!feasible(hi)) {
      lo = hi;
      hi *= 2;
      if (hi > 4096) return null;
    }
    for (let i = 0; i < 48; i++) {
      const mid = (lo + hi) / 2;
      if (feasible(mid)) hi = mid;
      else lo = mid;
    }
    f = hi;
  }
  for (let attempt = 0; attempt < 6; attempt++) {
    const region = feasible(f);
    if (region) {
      const c = closestToOrigin(region);
      const out = layers.map((l) => ({ x: f * (l.x - c.x), y: f * (l.y - c.y), scale: f * l.scale, rotation: l.rotation }));
      if (out.every((l, i) => covers(imgs[i], frame, l))) return out;
    }
    f *= 1.0005;
  }
  return null;
}

/** 빈 곳이 있는 층이 하나라도 있는지 */
export function anyGap(imgs: Size[], frame: Size, layers: Layer[]): boolean {
  return layers.some((l, i) => !covers(imgs[i], frame, l));
}
