"use client";

import { useEffect, useRef } from "react";
import type { AlignPhoto } from "@/lib/align-render";

/** 고른 사진(캔버스)의 작은 미리보기 */
export function PhotoThumb({ photo, label, className = "h-24" }: { photo: AlignPhoto; label: string; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const h = 192;
    c.height = h;
    c.width = Math.round((h * photo.size.w) / photo.size.h);
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(photo.canvas, 0, 0, c.width, c.height);
  }, [photo]);
  return <canvas ref={ref} role="img" aria-label={label} className={`w-auto max-w-full rounded-lg bg-slate-100 ${className}`} />;
}
