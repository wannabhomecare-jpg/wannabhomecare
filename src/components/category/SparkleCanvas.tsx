"use client";

import { useEffect, useRef } from "react";
import { seededRandom } from "@/lib/fumes";
import { createSparkles, SPARKLE, sparkleAlpha, sparkleDrawSize, stepSparkles, stillSparkles, type Sparkle, type SparkleState } from "@/lib/sparkle";
import { SPARKLE_COLORS } from "@/lib/theme-tokens";
import type { BeforeAfterPoint } from "@/types/database";

/** 흰색 → 옅은 금색 사이를 몇 단계로 미리 그려 둔다 */
const WARM_STEPS = 3;

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function tint(t: number): [number, number, number] {
  const a = rgb(SPARKLE_COLORS.white);
  const b = rgb(SPARKLE_COLORS.pearlGold);
  return [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)) as [number, number, number];
}

/** 빛 점: 가운데가 밝고 가장자리가 부드럽게 사라진다 */
function dotSprite([r, g, b]: [number, number, number]): HTMLCanvasElement {
  const n = 32;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const x = c.getContext("2d");
  if (!x) return c;
  const grad = x.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  const col = (a: number) => `rgba(${r},${g},${b},${a})`;
  grad.addColorStop(0, col(1));
  grad.addColorStop(0.3, col(0.95));
  grad.addColorStop(0.55, col(0.6));
  grad.addColorStop(0.8, col(0.18));
  grad.addColorStop(1, col(0));
  x.fillStyle = grad;
  x.fillRect(0, 0, n, n);
  return c;
}

/** 가는 십자 빛: 가운데에서 끝으로 갈수록 옅어진다 */
function crossSprite([r, g, b]: [number, number, number]): HTMLCanvasElement {
  const n = 64;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const x = c.getContext("2d");
  if (!x) return c;
  const col = (a: number) => `rgba(${r},${g},${b},${a})`;
  for (const horizontal of [true, false]) {
    const grad = horizontal ? x.createLinearGradient(0, 0, n, 0) : x.createLinearGradient(0, 0, 0, n);
    grad.addColorStop(0, col(0));
    grad.addColorStop(0.5, col(0.9));
    grad.addColorStop(1, col(0));
    x.fillStyle = grad;
    if (horizontal) x.fillRect(0, n / 2 - 1, n, 2);
    else x.fillRect(n / 2 - 1, 0, 2, n);
  }
  return c;
}

/**
 * 줄눈 '시공 후' 펄 반짝임(연출). 후 사진 위에 얹는 캔버스(aria-hidden).
 * - 바닥 줄눈 선(points) 위에만 작은 빛 점이 잠깐씩 켜진다
 * - 손잡이(pos, 0 – 100)보다 오른쪽 — 후 사진이 보이는 곳 — 에만 그린다. 손잡이 100% 면 하나도 그리지 않는다
 * - 화면에 보일 때만 그리고, 화면 밖이거나 탭이 숨으면 멈춘다. 화면에 가까워지면 미리 준비한다
 * - 움직임 줄이기: 멈춘 빛 점 13개만
 */
export function SparkleCanvas({ points, aspect = 4 / 3, pos }: { points: BeforeAfterPoint[]; aspect?: number; pos: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const posRef = useRef(pos);
  const drawRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    posRef.current = pos;
    drawRef.current?.();
  }, [pos]);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || points.length === 0) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mobile = window.matchMedia("(max-width: 767px)").matches;
    const rand = seededRandom(20261205);
    let dots: HTMLCanvasElement[] | null = null;
    let crosses: HTMLCanvasElement[] | null = null;
    let state: SparkleState | null = null;
    let still: Sparkle[] | null = null;

    const prepare = () => {
      if (dots) return;
      const tints = Array.from({ length: WARM_STEPS }, (_, i) => tint(i / (WARM_STEPS - 1)));
      dots = tints.map(dotSprite);
      crosses = tints.map(crossSprite);
      if (reduced) still = stillSparkles(points, seededRandom(1205), aspect);
      else state = createSparkles(points, rand, aspect, mobile ? SPARKLE.slotsMobile : SPARKLE.slotsDesktop);
    };

    const draw = () => {
      const list = reduced ? still : state?.list;
      if (!dots || !crosses || !list) return;
      const cw = canvas.width;
      const ch = canvas.height;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cw, ch);
      const clipX = Math.round((Math.min(100, Math.max(0, posRef.current)) / 100) * cw);
      if (clipX >= cw) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(clipX, 0, cw - clipX, ch);
      ctx.clip();
      for (const sp of list) {
        const a = reduced ? sp.peak : sparkleAlpha(sp);
        if (a < 0.01) continue;
        const d = (reduced ? sp.d : sparkleDrawSize(sp)) * cw;
        const x = sp.x * cw;
        const y = sp.y * ch;
        const reach = sp.cross ? d * 1.25 : d / 2;
        if (x + reach < clipX) continue;
        const k = Math.min(WARM_STEPS - 1, Math.floor(sp.warm * WARM_STEPS));
        ctx.globalAlpha = Math.min(1, a);
        ctx.drawImage(dots[k], x - d / 2, y - d / 2, d, d);
        if (sp.cross) {
          ctx.globalAlpha = Math.min(1, a * 0.7);
          ctx.drawImage(crosses[k], x - reach, y - reach, reach * 2, reach * 2);
        }
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    };
    drawRef.current = draw;

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(r.width * dpr);
      canvas.height = Math.round(r.height * dpr);
      ctx.imageSmoothingQuality = "high";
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
        drawRef.current = null;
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
      if (elapsed < SPARKLE.frameMs - 2) return;
      last = ts;
      if (!state) prepare();
      if (state) stepSparkles(state, Math.min(elapsed, 100) / 1000, rand);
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
      drawRef.current = null;
      stop();
      io.disconnect();
      near.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [points, aspect]);

  return <canvas ref={ref} aria-hidden data-sparkle className="pointer-events-none absolute inset-0 size-full" />;
}
