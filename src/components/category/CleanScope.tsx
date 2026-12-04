"use client";

import Image from "next/image";
import { useCallback, useState } from "react";
import { Check, ZoomIn } from "@/components/icons";
import { Lightbox } from "@/components/ui/Lightbox";
import type { CategoryContent } from "@/content/categories/types";

type Scope = NonNullable<CategoryContent["scope"]>;

/** 청소 범위: 방 탭 → 왼쪽 사진, 오른쪽 'N개 항목' + 체크 칩. 사진을 누르면 여섯 공간을 크게 넘겨 본다 */
export function CleanScope({ scope }: { scope: Scope }) {
  const [i, setI] = useState(0);
  const [zoom, setZoom] = useState<number | null>(null);
  const close = useCallback(() => setZoom(null), []);
  const room = scope.rooms[i];
  const photos = scope.rooms.map((r) => ({ src: r.image.src, alt: r.image.alt, caption: r.name, tag: "실제 현장 사진", width: 4, height: 3 }));
  return (
    <div>
      <div className="flex flex-wrap justify-center gap-2" role="tablist" aria-label="공간 고르기">
        {scope.rooms.map((r, k) => (
          <button
            key={r.name}
            type="button"
            role="tab"
            id={`scope-tab-${k}`}
            aria-selected={k === i}
            aria-controls="scope-panel"
            onClick={() => setI(k)}
            className={`rounded-full px-4 py-2 text-[15px] font-bold ring-1 transition sm:px-5 ${k === i ? "bg-brand-900 text-white ring-brand-900" : "bg-white text-brand-900 ring-slate-300 hover:ring-brand-400"}`}
          >
            {r.name}
          </button>
        ))}
      </div>
      <div id="scope-panel" role="tabpanel" aria-labelledby={`scope-tab-${i}`} className="mt-6 grid gap-6 lg:grid-cols-[1.15fr_1fr] lg:items-center lg:gap-10">
        <div className="relative">
          <button
            type="button"
            onClick={() => setZoom(i)}
            aria-label={`${room.image.alt} 크게 보기`}
            data-zoom="scope"
            className="relative block aspect-[4/3] w-full cursor-zoom-in overflow-hidden rounded-3xl bg-brand-100 focus-visible:outline-3 focus-visible:outline-offset-[-3px] focus-visible:outline-brand-600"
          >
            <Image key={room.image.src} src={room.image.src} alt={room.image.alt} fill sizes="(min-width: 1024px) 620px, 100vw" style={{ objectPosition: room.image.focus }} className="object-cover" />
            <span aria-hidden className="absolute right-3 bottom-3 flex size-9 items-center justify-center rounded-full bg-brand-950/70 text-white">
              <ZoomIn className="size-5" strokeWidth={2.5} />
            </span>
          </button>
          {/* 사진 종류 표시는 버튼 밖에 둔다(버튼 이름과 보이는 글자가 섞이지 않게). 누르면 아래 버튼으로 간다 */}
          <span className="pointer-events-none absolute top-3 right-3 rounded-full bg-brand-950/70 px-2.5 py-1 text-[11px] font-bold text-white">실제 현장 사진</span>
        </div>
        <div>
          <p className="text-[15px] font-extrabold text-brand-600">{room.items.length}개 항목</p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {room.items.map((it) => (
              <li key={it} className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-[15px] font-bold text-brand-900 ring-1 ring-brand-200">
                <Check aria-hidden className="size-4 text-brand-600" strokeWidth={3} />
                {it}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <Lightbox photos={photos} start={zoom} onClose={close} />
    </div>
  );
}
