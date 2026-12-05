"use client";

import { useEffect, useRef } from "react";
import { createFumes, FUMES, fumeLook, prewarmFumes, seededRandom, seepLines, stepFumes, type Fume, type FumeKind, type FumeLook, type FumeState } from "@/lib/fumes";
import { FUMES_COLOR } from "@/lib/theme-tokens";
import type { BeforeAfterPoint } from "@/types/database";

const SPRITE_PX = 128;
/** 입자 하나가 고를 수 있는 무늬 가짓수(종류마다 이 안에서 나눠 쓴다) */
const SPRITE_SLOTS = 6;

const tone = (() => {
  const n = parseInt(FUMES_COLOR.slice(1), 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
})();
const color = (a: number) => `rgba(${tone},${a})`;

type Shape = "puff" | "wisp" | "mist";

/**
 * 연기 무늬 하나. 가운데가 가장 짙고(0.9) 가장자리는 0 으로 사라진다(네모 자국 · 점이 남지 않게).
 * - puff: 둥근 덩어리, 가장자리가 조금 울퉁불퉁
 * - wisp: 세로로 조금 길쭉한 줄기(가로 폭 70%)
 * - mist: 아주 부드러운 둥근 안개
 */
function makeSprite(seed: number, shape: Shape): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = SPRITE_PX;
  const g = c.getContext("2d");
  if (!g) return c;
  const rand = seededRandom(seed * 7919 + 13);
  const half = SPRITE_PX / 2;
  const sx = shape === "wisp" ? 0.7 : 1;
  g.translate(half, half);
  g.scale(sx, 1);
  const base = g.createRadialGradient(0, 0, 0, 0, 0, half);
  const stops: [number, number][] =
    shape === "mist"
      ? [
          [0, 0.9],
          [0.3, 0.6],
          [0.62, 0.22],
          [1, 0],
        ]
      : [
          [0, 0.9],
          [0.22, 0.74],
          [0.5, 0.36],
          [0.8, 0.08],
          [1, 0],
        ];
  for (const [o, a] of stops) base.addColorStop(o, color(a));
  g.fillStyle = base;
  g.fillRect(-half / sx, -half, SPRITE_PX / sx, SPRITE_PX);
  if (shape !== "mist") {
    // 가장자리 쪽에 옅은 덩어리 몇 개(둥근 공처럼 보이지 않게)
    for (let i = 0; i < 6; i++) {
      const a = rand() * Math.PI * 2;
      const d = half * (0.25 + rand() * 0.3);
      const cx = Math.cos(a) * d;
      const cy = Math.sin(a) * d;
      const rad = half * (0.2 + rand() * 0.18);
      const lump = g.createRadialGradient(cx, cy, 0, cx, cy, rad);
      lump.addColorStop(0, color(0.3));
      lump.addColorStop(1, color(0));
      g.fillStyle = lump;
      g.fillRect(-half / sx, -half, SPRITE_PX / sx, SPRITE_PX);
    }
  }
  // 바깥 가장자리는 늘 0(같은 비율의 타원으로 잘라 낸다)
  g.globalCompositeOperation = "destination-in";
  const mask = g.createRadialGradient(0, 0, half * 0.55, 0, 0, half);
  mask.addColorStop(0, color(1));
  mask.addColorStop(1, color(0));
  g.fillStyle = mask;
  g.fillRect(-half / sx, -half, SPRITE_PX / sx, SPRITE_PX);
  return c;
}

/** 전 사진 층의 가장자리를 살짝 어둡게(연출). 색은 토큰 FUMES_COLOR */
export function FumesVignette() {
  return (
    <div
      aria-hidden
      data-fumes-vignette
      className="pointer-events-none absolute inset-0"
      style={{ background: `radial-gradient(ellipse 72% 68% at 50% 46%, ${color(0)} 52%, ${color(0.42)} 100%)` }}
    />
  );
}

const DRAW_ORDER: readonly FumeKind[] = ["haze", "body", "core"];

/**
 * 새집증후군 전·후의 연무(연출). 겹쳐 보기의 '전' 층 위에 얹어 전 사진과 함께 잘린다(손잡이 왼쪽에서만 보인다).
 * - 틈(points)의 분출구에서 검은 연기가 숨 쉬듯 뿜어져 나와 굽이치며 올라가고, 천장 쪽에 옅게 고인다(계산은 src/lib/fumes.ts)
 * - 그리는 순서: 틈 선(가늘고 가장 짙음, 세게 뿜을 때 더 짙게) → 옅은 안개 → 몸통 → 속 줄기
 * - 약 30fps, PC 300개 · 휴대폰 170개까지, 화면 픽셀 배율 최대 1.5
 * - 화면에 가까워질 때(위아래 600px 안) 무늬를 만들고 미리 흘려 둔다 — 처음 화면을 여는 데 시간을 쓰지 않게
 * - 화면에 보일 때만 그리고, 화면 밖이거나 탭이 숨으면 멈춘다
 * - 움직임 줄이기: 미리 흘려 둔 한 장면만 그린다
 */
export function FumesCanvas({ points, aspect = 4 / 3 }: { points: BeforeAfterPoint[]; aspect?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || points.length === 0) return;
    let sets: Record<FumeKind, HTMLCanvasElement[]> | null = null;
    let state: FumeState | null = null;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mobile = window.matchMedia("(max-width: 767px)").matches;
    const max = mobile ? FUMES.maxMobile : FUMES.maxDesktop;
    // 휴대폰은 입자가 적으니 하나하나를 조금 크고 짙게(전체 짙기를 PC 와 비슷하게)
    const sizeScale = mobile ? FUMES.mobileScale : 1;
    const alphaScale = mobile ? FUMES.mobileAlpha : 1;
    const rand = seededRandom(20261205);
    const look: FumeLook = { x: 0, y: 0, r: 0, alpha: 0, rot: 0, stretch: 1 };
    let W = 0;
    let H = 0;
    let dpr = 1;

    const drawOne = (f: Fume, sets: Record<FumeKind, HTMLCanvasElement[]>) => {
      const l = fumeLook(f, aspect, look);
      if (!l || l.alpha < 0.004) return;
      const set = sets[f.kind];
      const pr = l.r * W * dpr * sizeScale;
      const c = Math.cos(l.rot);
      const s = Math.sin(l.rot);
      ctx.globalAlpha = Math.min(1, l.alpha * alphaScale);
      // 무늬를 돌리고 크기 · 길쭉함을 한 번에(가로 pr, 세로 pr × stretch)
      ctx.setTransform(c * pr, s * pr, -s * pr * l.stretch, c * pr * l.stretch, l.x * W * dpr, l.y * H * dpr);
      ctx.drawImage(set[f.sprite % set.length], -1, -1, 2, 2);
    };
    // 처음부터 연무가 차 있게 미리 흘려 둔다(화면에 가까워질 때 한 번)
    const prepare = () => {
      if (state) return;
      sets = {
        core: [makeSprite(1, "wisp"), makeSprite(2, "wisp"), makeSprite(3, "wisp")],
        body: [makeSprite(4, "puff"), makeSprite(5, "puff"), makeSprite(6, "puff")],
        haze: [makeSprite(8, "mist"), makeSprite(9, "mist")],
      };
      state = createFumes(points, rand, aspect);
      prewarmFumes(state, FUMES.prewarm, max, rand, SPRITE_SLOTS, aspect);
    };
    // 틈 선: 선을 따라 짙기가 바뀌는 그러데이션(양 끝 0), 넓고 옅은 테두리 + 가는 선
    const drawSeeps = (s: FumeState) => {
      const S = FUMES.seep;
      ctx.lineCap = "round";
      for (const l of seepLines(points, s.jets, s.time)) {
        const x1 = l.x1 * W * dpr;
        const y1 = l.y1 * H * dpr;
        const x2 = l.x2 * W * dpr;
        const y2 = l.y2 * H * dpr;
        const g = ctx.createLinearGradient(x1, y1, x2, y2);
        for (const st of l.stops) g.addColorStop(st.t, color(Math.min(1, st.a * alphaScale)));
        ctx.strokeStyle = g;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.globalAlpha = S.haloAlpha;
        ctx.lineWidth = S.halo * W * dpr;
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.lineWidth = Math.max(1.2 * dpr, S.width * W * dpr);
        ctx.stroke();
      }
    };
    const draw = () => {
      if (!state || !sets) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawSeeps(state);
      for (const kind of DRAW_ORDER) for (const f of state.list) if (f.kind === kind) drawOne(f, sets);
      ctx.globalAlpha = 1;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    };

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      W = r.width;
      H = r.height;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      draw();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const near = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        near.disconnect();
        prepare();
        draw();
      },
      { rootMargin: "600px 0px" },
    );
    near.observe(canvas);
    if (reduced)
      return () => {
        near.disconnect();
        ro.disconnect();
      };

    let raf = 0;
    let last = 0;
    let visible = false;
    const loop = (ts: number) => {
      raf = requestAnimationFrame(loop);
      if (!last) {
        last = ts;
        return;
      }
      const elapsed = ts - last;
      if (elapsed < FUMES.frameMs - 2) return;
      last = ts;
      if (!state) prepare();
      if (state) stepFumes(state, Math.min(elapsed, 100) / 1000, max, rand, SPRITE_SLOTS, aspect);
      draw();
    };
    const start = () => {
      if (raf || !visible || document.hidden) return;
      last = 0;
      raf = requestAnimationFrame(loop);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
    const io = new IntersectionObserver((entries) => {
      visible = entries.some((e) => e.isIntersecting);
      if (visible) start();
      else stop();
    });
    io.observe(canvas);
    const onVisibility = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      io.disconnect();
      near.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [points, aspect]);

  return <canvas ref={ref} aria-hidden data-fumes className="pointer-events-none absolute inset-0 size-full" />;
}
