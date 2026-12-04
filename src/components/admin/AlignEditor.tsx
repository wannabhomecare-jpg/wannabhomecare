"use client";

import { useEffect, useEffectEvent, useId, useMemo, useRef, useState } from "react";
import { ChevronsLeftRight, Minus, Plus } from "@/components/icons";
import {
  ROTATE_LIMIT,
  ZOOM_MAX,
  ZOOM_MIN,
  canvasMatrix,
  clampZoom,
  covers,
  fillFrame,
  fillLayer,
  fillTogether,
  rotateAt,
  setRotation,
  setZoomPercent,
  zoomAt,
  zoomPercent,
  type Layer,
  type Size,
} from "@/lib/align";
import { toPhoto, type AlignPhoto } from "@/lib/align-render";

type View = "overlay" | "toggle" | "handle";

const PREVIEW_EDGE = 1400;
const chip = "inline-flex min-h-10 items-center justify-center gap-1 rounded-lg px-3 py-2 text-sm font-bold transition disabled:opacity-50";
const range = "h-10 w-full min-w-0 flex-1 accent-brand-600";

export const ALIGN_HELP = "전 사진과 후 사진에서 같은 것(타일 줄, 창틀, 모서리)이 겹치게 맞춰 주세요. 각도가 많이 다르면 '나란히 보기'로 저장하세요.";
export const GAP_MESSAGE = "사진이 틀을 다 채우지 못했어요";

/**
 * 맞추기 화면(전·후 두 장) · 자르기 화면(한 장).
 * - 가운데 '틀'이 저장될 영역이다. 층(사진)마다 옮기기 · 확대 · 돌리기만 한다(밝기 · 색 · 지우기 · 합성 없음).
 * - 끌기 = 옮기기, 두 손가락 = 확대·축소와 돌리기, 마우스 휠 = 확대·축소, 방향키 = 1px(Shift 10px).
 * - 틀에 빈 곳이 생기면 테두리가 경고 색으로 바뀌고 알린다. [꽉 채우기] 는 모든 층을 같은 만큼 키우고 옮긴다(맞춘 관계는 그대로).
 * 계산은 src/lib/align.ts(순수 함수), 저장 그림은 src/lib/align-render.ts.
 */
export function AlignEditor({
  photos,
  names,
  badges = ["전", "후"],
  frame,
  layers,
  onLayers,
  label,
}: {
  photos: AlignPhoto[];
  /** 층 이름(움직일 층 고르기 버튼), 예: ["전 사진", "후 사진"] */
  names: string[];
  badges?: [string, string];
  frame: Size;
  layers: Layer[];
  onLayers: (next: Layer[]) => void;
  label: string;
}) {
  const two = photos.length === 2;
  const keysId = useId();
  const [active, setActive] = useState(photos.length - 1);
  const [view, setView] = useState<View>("overlay");
  const [transparency, setTransparency] = useState(50);
  const [split, setSplit] = useState(50);
  const [holding, setHolding] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [stageW, setStageW] = useState(0);
  const sizes = photos.map((p) => p.size);
  const gaps = layers.map((l, i) => (photos[i] ? !covers(photos[i].size, frame, l) : false));
  const hasGap = gaps.some(Boolean);
  const cur = layers[active] ?? fillLayer(photos[active].size, frame);
  const curSize = photos[active].size;

  // 화면용으로 한 번 줄인 사진(그릴 때 가볍게). 저장은 원래 크기(긴 변 2400)로 한다. photos 는 부모가 같은 배열로 넘긴다(useMemo)
  const previews = useMemo(() => photos.map((p) => (Math.max(p.size.w, p.size.h) > PREVIEW_EDGE ? toPhoto(p.canvas, p.size.w, p.size.h, PREVIEW_EDGE) : p)), [photos]);

  const setLayer = (i: number, l: Layer) => onLayers(layers.map((x, j) => (j === i ? l : x)));
  const update = (fn: (l: Layer) => Layer) => setLayer(active, fn(cur));

  // 틀 크기 재기
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setStageW(el.getBoundingClientRect().width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 그리기
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || stageW === 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(stageW * dpr);
    const h = Math.round(((stageW * frame.h) / frame.w) * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const raf = requestAnimationFrame(() => {
      const k = w / frame.w;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      const paint = (i: number, alpha: number) => {
        const p = previews[i];
        const full = photos[i].size;
        ctx.globalAlpha = alpha;
        ctx.setTransform(...canvasMatrix(frame, layers[i], k));
        ctx.drawImage(p.canvas, -full.w / 2, -full.h / 2, full.w, full.h);
      };
      if (!two) paint(0, 1);
      else if (view === "overlay") {
        paint(0, 1);
        paint(1, (100 - transparency) / 100);
      } else if (view === "toggle") paint(holding ? 0 : 1, 1);
      else {
        paint(1, 1);
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.beginPath();
        ctx.rect(0, 0, (w * split) / 100, h);
        ctx.clip();
        paint(0, 1);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    });
    return () => cancelAnimationFrame(raf);
  }, [stageW, frame, layers, previews, photos, two, view, transparency, holding, split]);

  // 화면 좌표 → 틀 좌표(결과 픽셀, 가운데 원점)
  const toFrame = (clientX: number, clientY: number) => {
    const r = stageRef.current!.getBoundingClientRect();
    const k = r.width / frame.w;
    return { x: (clientX - r.left) / k - frame.w / 2, y: (clientY - r.top) / k - frame.h / 2, k };
  };

  // 끌기 · 두 손가락
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ start: Layer; index: number; pts: { x: number; y: number }[] } | null>(null);
  const beginGesture = () => {
    gesture.current = { start: cur, index: active, pts: [...pointers.current.values()].slice(0, 2) };
  };
  const moveGesture = () => {
    const g = gesture.current;
    if (!g) return;
    const now = [...pointers.current.values()].slice(0, 2);
    const k = (stageRef.current?.getBoundingClientRect().width ?? frame.w) / frame.w;
    if (now.length === 1 || g.pts.length === 1) {
      const dx = (now[0].x - g.pts[0].x) / k;
      const dy = (now[0].y - g.pts[0].y) / k;
      setLayer(g.index, { ...g.start, x: g.start.x + dx, y: g.start.y + dy });
      return;
    }
    const [a0, b0] = g.pts;
    const [a1, b1] = now;
    const d0 = Math.hypot(b0.x - a0.x, b0.y - a0.y) || 1;
    const d1 = Math.hypot(b1.x - a1.x, b1.y - a1.y) || 1;
    const ang = ((Math.atan2(b1.y - a1.y, b1.x - a1.x) - Math.atan2(b0.y - a0.y, b0.x - a0.x)) * 180) / Math.PI;
    const m0 = toFrame((a0.x + b0.x) / 2, (a0.y + b0.y) / 2);
    const m1 = toFrame((a1.x + b1.x) / 2, (a1.y + b1.y) / 2);
    let l = { ...g.start, x: g.start.x + (m1.x - m0.x), y: g.start.y + (m1.y - m0.y) };
    l = zoomAt(l, d1 / d0, m1.x, m1.y);
    l = rotateAt(l, ((ang + 540) % 360) - 180, m1.x, m1.y);
    setLayer(g.index, clampZoom(photos[g.index].size, frame, l, m1.x, m1.y));
  };

  const setSplitFrom = (clientX: number) => {
    const r = stageRef.current!.getBoundingClientRect();
    setSplit(Math.round(Math.min(100, Math.max(0, ((clientX - r.left) / r.width) * 100))));
  };

  // 마우스 휠 = 확대·축소(페이지가 함께 내려가지 않게 passive: false)
  const onWheel = useEffectEvent((e: WheelEvent) => {
    if (view === "handle") return;
    e.preventDefault();
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    const p = toFrame(e.clientX, e.clientY);
    update((l) => clampZoom(curSize, frame, zoomAt(l, Math.exp(-dy * 0.0015), p.x, p.y), p.x, p.y));
  });
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const fn = (e: WheelEvent) => onWheel(e);
    el.addEventListener("wheel", fn, { passive: false });
    return () => el.removeEventListener("wheel", fn);
  }, []);

  const fill = () => onLayers(fillTogether(sizes, frame, layers) ?? layers.map((l, i) => fillFrame(sizes[i], frame, l)));
  const pct = Math.round(zoomPercent(curSize, frame, cur));
  const deg = Math.round(cur.rotation * 10) / 10;

  return (
    <div className="grid gap-3" data-align-editor>
      <div
        ref={stageRef}
        tabIndex={0}
        aria-label={label}
        aria-describedby={keysId}
        data-align-stage
        data-gap={hasGap ? "1" : "0"}
        className={`relative mx-auto overflow-hidden rounded-lg bg-slate-300 select-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
          hasGap ? "ring-4 ring-live" : "ring-1 ring-slate-300"
        } ${view === "handle" && two ? "cursor-ew-resize touch-pan-y" : "cursor-move touch-none"}`}
        style={{ aspectRatio: `${frame.w} / ${frame.h}`, width: `min(100%, calc(62svh * ${frame.w / frame.h}))` }}
        onPointerDown={(e) => {
          if (e.pointerType === "mouse" && e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          if (view === "handle" && two) {
            setSplitFrom(e.clientX);
            pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            return;
          }
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          beginGesture();
        }}
        onPointerMove={(e) => {
          if (!pointers.current.has(e.pointerId)) return;
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (view === "handle" && two) setSplitFrom(e.clientX);
          else moveGesture();
        }}
        onPointerUp={(e) => {
          pointers.current.delete(e.pointerId);
          gesture.current = null;
          if (pointers.current.size > 0 && !(view === "handle" && two)) beginGesture();
        }}
        onPointerCancel={(e) => {
          pointers.current.delete(e.pointerId);
          gesture.current = null;
        }}
        onKeyDown={(e) => {
          const s = e.shiftKey ? 10 : 1;
          const d = ({ ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] } as Record<string, [number, number]>)[e.key];
          if (!d) return;
          e.preventDefault();
          if (view === "handle" && two) setSplit((v) => Math.min(100, Math.max(0, v + d[0] * 2)));
          else update((l) => ({ ...l, x: l.x + d[0], y: l.y + d[1] }));
        }}
      >
        <canvas ref={canvasRef} aria-hidden className="pointer-events-none absolute inset-0 size-full" />
        {two && view === "handle" && (
          <>
            <span className="pointer-events-none absolute top-2 left-2 rounded-full bg-brand-950/85 px-2.5 py-0.5 text-[13px] font-bold text-white">{badges[0]}</span>
            <span className="pointer-events-none absolute top-2 right-2 rounded-full bg-brand-600 px-2.5 py-0.5 text-[13px] font-bold text-white">{badges[1]}</span>
            <div aria-hidden className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow" style={{ left: `${split}%` }} />
            <div
              aria-hidden
              className="pointer-events-none absolute top-1/2 flex size-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-brand-900 shadow-lg ring-1 ring-slate-200"
              style={{ left: `${split}%` }}
            >
              <ChevronsLeftRight aria-hidden className="size-6" strokeWidth={2.25} />
            </div>
          </>
        )}
        {two && view === "toggle" && (
          <span className="pointer-events-none absolute top-2 left-2 rounded-full bg-brand-950/85 px-2.5 py-0.5 text-[13px] font-bold text-white" data-align-showing>
            {holding ? names[0] : names[1]}
          </span>
        )}
      </div>
      <p id={keysId} className="sr-only">
        끌어서 옮기고, 두 손가락이나 마우스 휠로 크기를 바꿉니다. 방향키는 1픽셀, Shift 와 함께 누르면 10픽셀씩 옮깁니다.
      </p>

      {hasGap && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border-2 border-live bg-white px-3 py-2" data-align-gap>
          <p className="flex-1 text-sm font-extrabold text-live">{GAP_MESSAGE}</p>
          <button type="button" onClick={fill} className={`${chip} bg-live text-white`}>
            꽉 채우기
          </button>
        </div>
      )}

      {two && (
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="움직일 사진">
          {names.map((n, i) => (
            <button
              key={n}
              type="button"
              aria-pressed={active === i}
              onClick={() => setActive(i)}
              className={`${chip} ${active === i ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-800"}`}
            >
              {n} 움직이기
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        <div className="flex items-center gap-2">
          <span className="w-14 shrink-0 text-xs font-bold text-slate-700">확대</span>
          <button type="button" aria-label="1% 줄이기" className={`${chip} bg-slate-100 px-2 text-slate-800`} onClick={() => update((l) => setZoomPercent(curSize, frame, l, pct - 1))}>
            <Minus aria-hidden className="size-4" />
          </button>
          <input
            type="range"
            aria-label="확대 비율"
            min={ZOOM_MIN}
            max={ZOOM_MAX}
            step={1}
            value={Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, pct))}
            onChange={(e) => update((l) => setZoomPercent(curSize, frame, l, Number(e.target.value)))}
            className={range}
          />
          <button type="button" aria-label="1% 키우기" className={`${chip} bg-slate-100 px-2 text-slate-800`} onClick={() => update((l) => setZoomPercent(curSize, frame, l, pct + 1))}>
            <Plus aria-hidden className="size-4" />
          </button>
          <output className="w-12 shrink-0 text-right text-xs font-bold tabular-nums text-slate-700" data-align-zoom>
            {pct}%
          </output>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-14 shrink-0 text-xs font-bold text-slate-700">돌리기</span>
          <button type="button" aria-label="0.1도 왼쪽으로" className={`${chip} bg-slate-100 px-2 text-slate-800`} onClick={() => update((l) => setRotation(l, deg - 0.1))}>
            <Minus aria-hidden className="size-4" />
          </button>
          <input
            type="range"
            aria-label="돌린 각도"
            min={-ROTATE_LIMIT}
            max={ROTATE_LIMIT}
            step={0.1}
            value={deg}
            onChange={(e) => update((l) => setRotation(l, Number(e.target.value)))}
            className={range}
          />
          <button type="button" aria-label="0.1도 오른쪽으로" className={`${chip} bg-slate-100 px-2 text-slate-800`} onClick={() => update((l) => setRotation(l, deg + 0.1))}>
            <Plus aria-hidden className="size-4" />
          </button>
          <output className="w-12 shrink-0 text-right text-xs font-bold tabular-nums text-slate-700" data-align-rotation>
            {deg.toFixed(1)}°
          </output>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setLayer(active, fillLayer(curSize, frame))} className={`${chip} bg-slate-100 text-slate-800`}>
          처음으로
        </button>
        {!hasGap && (
          <button type="button" onClick={fill} className={`${chip} bg-slate-100 text-slate-800`}>
            꽉 채우기
          </button>
        )}
      </div>

      {two && (
        <fieldset className="grid gap-2 rounded-lg border border-slate-200 p-3">
          <legend className="px-1 text-xs font-bold text-slate-700">보기</legend>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ["overlay", "겹쳐 보기"],
                ["toggle", "번갈아 보기"],
                ["handle", "손잡이로 보기"],
              ] as [View, string][]
            ).map(([v, t]) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={`${chip} px-1 ${view === v ? "bg-brand-900 text-white" : "bg-slate-100 text-slate-800"}`}
              >
                {t}
              </button>
            ))}
          </div>
          {view === "overlay" && (
            <label className="flex items-center gap-2">
              <span className="shrink-0 text-xs font-bold text-slate-700">{names[1]} 투명도</span>
              <input type="range" min={0} max={100} step={1} value={transparency} onChange={(e) => setTransparency(Number(e.target.value))} className={range} />
              <output className="w-12 shrink-0 text-right text-xs font-bold tabular-nums text-slate-700">{transparency}%</output>
            </label>
          )}
          {view === "toggle" && (
            <button
              type="button"
              data-align-hold
              onPointerDown={() => setHolding(true)}
              onPointerUp={() => setHolding(false)}
              onPointerLeave={() => setHolding(false)}
              onPointerCancel={() => setHolding(false)}
              onKeyDown={(e) => {
                if (e.key === " " || e.key === "Enter") {
                  e.preventDefault();
                  setHolding(true);
                }
              }}
              onKeyUp={() => setHolding(false)}
              onBlur={() => setHolding(false)}
              onContextMenu={(e) => e.preventDefault()}
              className={`${chip} min-h-12 touch-none bg-brand-600 text-white select-none`}
            >
              누르고 있으면 {names[0]}, 떼면 {names[1]}
            </button>
          )}
          {view === "handle" && <p className="text-xs text-slate-600">틀 안을 좌우로 끌어 손잡이를 움직여 보세요. 공개 화면과 같은 모양입니다.</p>}
        </fieldset>
      )}
    </div>
  );
}
