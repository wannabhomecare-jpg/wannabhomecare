"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "@/components/icons";
import { Dialog } from "./Dialog";

export type LightboxPhoto = {
  src: string;
  alt: string;
  /** 사진 아래 설명(예: "1 보양", "송풍팬 · 세척 전") */
  caption: string;
  /** 사진 위 왼쪽 아래 종류 표시. 연출 이미지는 꼭 넣는다 */
  tag?: string;
  /** 설명 아래 안내 문장. 연출 이미지는 꼭 넣는다 */
  note?: string;
  /** 알면 넣는다(틀 비율). 모르면 사진을 불러온 뒤 맞춘다 */
  width?: number;
  height?: number;
};

const SWIPE_MIN = 40;

/**
 * 사진 크게 보기. Dialog(네이티브 <dialog>) 위에 사진 한 장을 화면에 다 들어오게 보여 준다.
 * - 사진 틀은 사진 비율 그대로, 최대 94vw × 82svh(위 닫기 버튼 · 아래 설명 자리를 남김)
 * - 이전 · 다음 버튼, 키보드 ←/→, 휴대폰은 옆으로 밀기. 사진이 한 장이면 버튼을 숨긴다
 * - 아래에 설명과 '2 / 5'
 * - 닫기 버튼 · Esc · 바깥 누르기로 닫고, 연 버튼으로 포커스가 돌아간다(Dialog)
 * start 가 null 이면 닫힌 상태.
 */
export function Lightbox({ photos, start, onClose }: { photos: LightboxPhoto[]; start: number | null; onClose: () => void }) {
  const n = photos.length;
  const open = start !== null && n > 0;
  const [cur, setCur] = useState(start ?? 0);
  const [prevStart, setPrevStart] = useState(start);
  if (start !== prevStart) {
    setPrevStart(start);
    if (start !== null) setCur(start);
  }
  // 사진마다 실제 비율(불러온 뒤 안다)
  const [ratios, setRatios] = useState<Record<string, number>>({});
  const go = useCallback((d: number) => setCur((c) => (c + d + n) % n), [n]);

  useEffect(() => {
    if (!open || n < 2) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        go(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        go(1);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, n, go]);

  const down = useRef<{ x: number; y: number; id: number } | null>(null);

  const p = open ? photos[Math.min(cur, n - 1)] : undefined;
  const hint = p?.width && p?.height ? p.width / p.height : 4 / 3;
  const ratio = Math.round((p ? (ratios[p.src] ?? hint) : hint) * 10000) / 10000;

  return (
    <Dialog open={open} onClose={onClose} label="사진 크게 보기" size="photo">
      {p && (
        <figure className="flex flex-col items-center" data-lightbox>
          <div
            className="relative touch-pan-y touch-pinch-zoom overflow-hidden rounded-xl bg-brand-950 select-none"
            style={{ aspectRatio: String(ratio), width: `min(94vw, calc(min(82svh, 100svh - 13rem) * ${ratio}))` }}
            onPointerDown={(e) => {
              if (n > 1) down.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
            }}
            onPointerUp={(e) => {
              const d = down.current;
              down.current = null;
              if (!d || d.id !== e.pointerId) return;
              const dx = e.clientX - d.x;
              const dy = e.clientY - d.y;
              if (Math.abs(dx) > SWIPE_MIN && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
            }}
            onPointerCancel={() => {
              down.current = null;
            }}
          >
            <Image
              key={p.src}
              src={p.src}
              alt={p.alt}
              fill
              sizes="94vw"
              draggable={false}
              className="object-contain"
              onLoad={(e) => {
                const img = e.currentTarget;
                if (img.naturalWidth && img.naturalHeight) {
                  const r = img.naturalWidth / img.naturalHeight;
                  setRatios((m) => (m[p.src] === r ? m : { ...m, [p.src]: r }));
                }
              }}
            />
            {p.tag && (
              <span
                data-lightbox-tag
                className="pointer-events-none absolute bottom-2.5 left-2.5 z-10 rounded-md bg-brand-950/75 px-2 py-1 text-[12px] leading-tight font-bold text-white sm:bottom-3 sm:left-3 sm:text-[13px]"
              >
                {p.tag}
              </span>
            )}
            {n > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => go(-1)}
                  aria-label="이전 사진"
                  className="absolute top-1/2 left-2 z-10 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-brand-900 shadow-lg hover:bg-white sm:left-3"
                >
                  <ChevronLeft aria-hidden className="size-6" strokeWidth={2.5} />
                </button>
                <button
                  type="button"
                  onClick={() => go(1)}
                  aria-label="다음 사진"
                  className="absolute top-1/2 right-2 z-10 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-brand-900 shadow-lg hover:bg-white sm:right-3"
                >
                  <ChevronRight aria-hidden className="size-6" strokeWidth={2.5} />
                </button>
              </>
            )}
          </div>
          <figcaption className="mt-3 max-w-[94vw] px-2 text-center text-white" aria-live="polite">
            <span className="block text-[15px] font-bold break-keep">{p.caption}</span>
            {p.note && <span className="mt-1 block text-[13px] leading-5 break-keep text-brand-100">{p.note}</span>}
            {n > 1 && (
              <span className="mt-1 block text-[13px] font-bold text-brand-200" data-lightbox-count>
                {Math.min(cur, n - 1) + 1} / {n}
              </span>
            )}
          </figcaption>
        </figure>
      )}
    </Dialog>
  );
}
