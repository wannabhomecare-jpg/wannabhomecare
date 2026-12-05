"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ChevronsLeftRight } from "@/components/icons";
import { baAlt, badgeShown, hintPosition, sliderFrameWidth, sliderKindLabel, sliderSizes } from "@/lib/before-after-view";
import type { BeforeAfterItem } from "@/types/database";

const HINT_MS = 1200;
const REDUCE = "(prefers-reduced-motion: reduce)";
const subscribeMotion = (cb: () => void) => {
  const mq = window.matchMedia(REDUCE);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

/** 사진 위 작은 종류 표시(어두운 반투명 바탕, 흰 글자 12px 이상). 끄는 설정이 없다 */
export function KindTag({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <span
      data-ba-kind
      className={`pointer-events-none absolute bottom-2.5 left-2.5 z-20 rounded-md bg-brand-950/75 px-2 py-1 text-[12px] leading-tight font-bold text-white sm:bottom-3 sm:left-3 sm:text-[13px] ${className}`}
    >
      {children}
    </span>
  );
}

/**
 * 겹쳐 보기(손잡이) 한 짝. 손잡이를 끌거나(마우스·터치) 키보드 ←/→(10%)·Home/End 로 전·후를 바꾼다.
 * - 틀 너비: 가로 사진 min(100%, 920px, 72svh × 비율), 세로 사진 min(100%, 480px, 72svh × 비율)
 * - hint 가 참이면 처음 보일 때 손잡이가 한 번 좌우로 움직인다(만지면 멈춤, 움직임 줄이기면 안 함)
 * - beforeLayer: 전 사진 층 위에 얹을 것(효과). 전 사진과 함께 잘려 손잡이 왼쪽에서만 보인다
 * - beforeClassName: 전 사진에 줄 클래스(효과의 톤 — 새집증후군은 조금 더 어둡고 탁하게)
 * - afterGlow: 손잡이 오른쪽(후 사진)에 손잡이를 따라가는 얇은 밝은 띠. 움직임 줄이기면 없다
 */
export function BeforeAfterSlider({
  item,
  badges,
  hint = false,
  onHintUsed,
  onReady,
  beforeLayer,
  beforeClassName = "",
  afterLayer,
  afterGlow = false,
  intro,
}: {
  item: BeforeAfterItem;
  badges: [string, string];
  hint?: boolean;
  onHintUsed?: () => void;
  onReady?: () => void;
  beforeLayer?: ReactNode;
  beforeClassName?: string;
  /** 후 사진 위에 얹는 층. 함수면 손잡이 위치(0 – 100)를 받아 그린다(반짝임처럼 후 쪽에만 그리는 것) */
  afterLayer?: ReactNode | ((pos: number) => ReactNode);
  afterGlow?: boolean;
  /** 처음 보일 때 안내 대신 쓸 움직임(효과용). t(0~1) → 손잡이 위치, ms 는 걸리는 시간 */
  intro?: { ms: number; at: (t: number) => number };
}) {
  const [pos, setPos] = useState(50);
  const frame = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const touched = useRef(false);
  const loaded = useRef(0);
  // 서버에서는 움직임 줄이기로 본다(밝은 띠 없음)
  const reduced = useSyncExternalStore(subscribeMotion, () => window.matchMedia(REDUCE).matches, () => true);

  const fromClientX = useCallback((x: number) => {
    const r = frame.current?.getBoundingClientRect();
    if (!r || r.width === 0) return;
    setPos(Math.round(Math.min(100, Math.max(0, ((x - r.left) / r.width) * 100))));
  }, []);

  const touch = () => {
    touched.current = true;
  };

  // 처음 보일 때 한 번: 손잡이 안내(또는 효과의 intro). 사용자가 만지면 바로 멈춘다
  useEffect(() => {
    if (!hint && !intro) return;
    const el = frame.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onHintUsed?.();
      return;
    }
    const ms = intro?.ms ?? HINT_MS;
    const at = intro?.at ?? hintPosition;
    let raf = 0;
    let timer = 0;
    let stopped = false;
    const run = () => {
      let start = 0;
      const step = (ts: number) => {
        if (stopped || touched.current) return;
        if (!start) start = ts;
        const t = (ts - start) / ms;
        if (t >= 1) {
          setPos(Math.round(at(1)));
          return;
        }
        setPos(at(t));
        raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };
    // 효과의 intro 는 보이기 전에 시작 위치로 옮겨 둔다(보이는 중에 튀지 않게)
    if (intro) raf = requestAnimationFrame(() => setPos(at(0)));
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting && e.intersectionRatio >= 0.6)) return;
        io.disconnect();
        onHintUsed?.();
        timer = window.setTimeout(run, intro ? 0 : 350);
      },
      { threshold: [0, 0.6] },
    );
    io.observe(el);
    return () => {
      stopped = true;
      io.disconnect();
      clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
    // 한 번만 건다(짝이 바뀌면 이 컴포넌트가 새로 그려진다)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const imgLoaded = () => {
    loaded.current += 1;
    if (loaded.current >= 2) onReady?.();
  };

  const ratio = `${item.after.width} / ${item.after.height}`;
  const sizes = sliderSizes(item.after);
  const shown = Math.round(pos);
  const badge = badgeShown(pos);

  return (
    <div>
      <div
        ref={frame}
        data-ba-frame
        data-ba-kind-value={item.kind ?? "real"}
        className="relative mx-auto touch-pan-y overflow-hidden rounded-3xl bg-brand-100 select-none"
        style={{ aspectRatio: ratio, width: sliderFrameWidth(item.after) }}
        onPointerDown={(e) => {
          touch();
          dragging.current = true;
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          fromClientX(e.clientX);
        }}
        onPointerMove={(e) => dragging.current && fromClientX(e.clientX)}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
      >
        <Image
          src={item.after.url}
          alt={baAlt(item, "after", badges)}
          fill
          sizes={sizes}
          className="pointer-events-none object-cover"
          draggable={false}
          onLoad={imgLoaded}
        />
        {typeof afterLayer === "function" ? afterLayer(pos) : afterLayer}
        {afterGlow && !reduced && (
          <div
            aria-hidden
            data-ba-glow
            className="pointer-events-none absolute inset-y-0 w-[5%] bg-gradient-to-r from-white/30 via-white/10 to-transparent"
            style={{ left: `${pos}%` }}
          />
        )}
        <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
          <Image
            src={item.before.url}
            alt={baAlt(item, "before", badges)}
            fill
            sizes={sizes}
            className={`pointer-events-none object-cover ${beforeClassName}`}
            draggable={false}
            onLoad={imgLoaded}
          />
          {beforeLayer}
        </div>
        {/* '전' · '후' 이름표는 그쪽 사진이 거의 안 보이면(8% 아래 · 92% 위) 0.15초 동안 사라진다. 종류 표시는 늘 보인다 */}
        <span
          data-ba-badge="before"
          className={`absolute top-3 left-3 z-20 rounded-full bg-brand-950/85 px-3 py-1 text-[13px] font-bold text-white transition-opacity duration-150 motion-reduce:transition-none ${badge.before ? "opacity-100" : "opacity-0"}`}
        >
          {badges[0]}
        </span>
        <span
          data-ba-badge="after"
          className={`absolute top-3 right-3 z-20 rounded-full bg-brand-600 px-3 py-1 text-[13px] font-bold text-white transition-opacity duration-150 motion-reduce:transition-none ${badge.after ? "opacity-100" : "opacity-0"}`}
        >
          {badges[1]}
        </span>
        <KindTag>{sliderKindLabel(item)}</KindTag>
        <div aria-hidden className="pointer-events-none absolute inset-y-0 z-10 w-0.5 -translate-x-1/2 bg-white shadow" style={{ left: `${pos}%` }} />
        <div
          role="slider"
          tabIndex={0}
          aria-label={`${item.label} ${badges[0]}·${badges[1]} 비교 위치`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={shown}
          aria-valuetext={`${badges[0]} ${shown}%`}
          onKeyDown={(e) => {
            const step = { ArrowLeft: -10, ArrowRight: 10, ArrowDown: -10, ArrowUp: 10 }[e.key];
            if (step) {
              e.preventDefault();
              touch();
              setPos((p) => Math.min(100, Math.max(0, Math.round(p) + step)));
            } else if (e.key === "Home") {
              e.preventDefault();
              touch();
              setPos(0);
            } else if (e.key === "End") {
              e.preventDefault();
              touch();
              setPos(100);
            }
          }}
          className="absolute top-1/2 z-20 flex size-12 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize items-center justify-center rounded-full bg-white text-brand-900 shadow-lg ring-1 ring-slate-200 focus-visible:outline-3 focus-visible:outline-brand-600 lg:size-14"
          style={{ left: `${pos}%` }}
        >
          <ChevronsLeftRight aria-hidden className="size-6 lg:size-7" strokeWidth={2.25} />
        </div>
      </div>
      <p className="mt-3 text-center text-[14px] text-slate-600">손잡이를 좌우로 움직여 보세요</p>
    </div>
  );
}
