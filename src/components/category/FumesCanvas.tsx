"use client";

import { useEffect, useRef } from "react";
import { FUMES, fumeLook, fumeSources, seededRandom, stepFumes, type Fume } from "@/lib/fumes";
import { FUMES_COLOR } from "@/lib/theme-tokens";
import type { BeforeAfterPoint } from "@/types/database";

const SPRITES = 4;
const SPRITE_PX = 128;
const STRETCH = 1.35;

const tone = (() => {
  const n = parseInt(FUMES_COLOR.slice(1), 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
})();
const color = (a: number) => `rgba(${tone},${a})`;

/** 연기 덩어리 무늬 하나: 부드러운 원 여러 개를 겹치고, 바깥 가장자리는 0 으로 사라지게(네모 자국 · 점이 남지 않게) */
function makeSprite(seed: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = SPRITE_PX;
  const g = c.getContext("2d");
  if (!g) return c;
  const rand = seededRandom(seed * 7919);
  const half = SPRITE_PX / 2;
  for (let i = 0; i < 9; i++) {
    const a = rand() * Math.PI * 2;
    const d = rand() * half * 0.42;
    const cx = half + Math.cos(a) * d;
    const cy = half + Math.sin(a) * d;
    const rad = half * (0.3 + rand() * 0.3);
    const grad = g.createRadialGradient(cx, cy, 0, cx, cy, rad);
    grad.addColorStop(0, color(0.3));
    grad.addColorStop(0.55, color(0.16));
    grad.addColorStop(1, color(0));
    g.fillStyle = grad;
    g.fillRect(0, 0, SPRITE_PX, SPRITE_PX);
  }
  g.globalCompositeOperation = "destination-in";
  const mask = g.createRadialGradient(half, half, half * 0.3, half, half, half);
  mask.addColorStop(0, color(1));
  mask.addColorStop(1, color(0));
  g.fillStyle = mask;
  g.fillRect(0, 0, SPRITE_PX, SPRITE_PX);
  return c;
}

/**
 * 새집증후군 전·후의 연무(연출). 겹쳐 보기의 '전' 층 위에 얹어 전 사진과 함께 잘린다(손잡이 왼쪽에서만 보인다).
 * - 틈(points)에서 짙은 연기가 나와 올라가며 퍼지고 옅어진다(입자 계산은 src/lib/fumes.ts)
 * - 약 30fps, PC 140개 · 휴대폰 80개까지, 화면 픽셀 배율 최대 1.5
 * - 화면에 보일 때만 그리고, 화면 밖이거나 탭이 숨으면 멈춘다
 * - 움직임 줄이기: 미리 흘려 둔 한 장면만 그린다
 */
export function FumesCanvas({ points }: { points: BeforeAfterPoint[] }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || points.length === 0) return;
    const sprites = Array.from({ length: SPRITES }, (_, i) => makeSprite(i + 1));
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mobile = window.matchMedia("(max-width: 767px)").matches;
    const max = mobile ? FUMES.maxMobile : FUMES.maxDesktop;
    // 휴대폰은 입자가 적으니 하나하나를 조금 더 짙게(전체 짙기를 PC 와 비슷하게)
    const alphaScale = mobile ? FUMES.mobileAlpha : 1;
    const rand = seededRandom(20261204);
    const list: Fume[] = [];
    let sources = fumeSources(points);
    let debt = 0;
    let W = 0;
    let H = 0;
    let dpr = 1;
    // 처음부터 연무가 차 있게 미리 흘려 둔다
    for (let t = 0; t < FUMES.prewarm; t += 1 / 30) debt = stepFumes(list, sources, 1 / 30, max, debt, rand, SPRITES);

    const draw = () => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const f of list) {
        const l = fumeLook(f);
        if (!l || l.alpha < 0.003) continue;
        const pr = l.r * W * dpr;
        const c = Math.cos(l.rot);
        const s = Math.sin(l.rot);
        ctx.globalAlpha = Math.min(1, l.alpha * alphaScale);
        // 무늬는 돌리고, 화면에서는 세로로 조금 길게(올라가는 연기처럼)
        ctx.setTransform(c, STRETCH * s, -s, STRETCH * c, l.x * W * dpr, l.y * H * dpr);
        ctx.drawImage(sprites[f.sprite], -pr, -pr, pr * 2, pr * 2);
      }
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
      sources = fumeSources(points, W / H);
      draw();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    if (reduced) return () => ro.disconnect();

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
      debt = stepFumes(list, sources, Math.min(elapsed, 100) / 1000, max, debt, rand, SPRITES);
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
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [points]);

  return <canvas ref={ref} aria-hidden data-fumes className="pointer-events-none absolute inset-0 size-full" />;
}
