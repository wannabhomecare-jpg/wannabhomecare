"use client";

import Image from "next/image";
import { useCallback, useState } from "react";
import { ZoomIn } from "@/components/icons";
import { Lightbox } from "@/components/ui/Lightbox";
import type { GalleryItem } from "@/content/categories/types";

/** 작업 과정 사진 줄(휴대폰은 옆으로 넘김, PC 5칸). 사진을 누르면 크게 보기(설명 '1 보양'). */
export function ProcessGallery({ title, items }: { title: string; items: GalleryItem[] }) {
  const [start, setStart] = useState<number | null>(null);
  const close = useCallback(() => setStart(null), []);
  const photos = items.map((g, i) => ({ src: g.image.src, alt: g.image.alt, caption: `${i + 1} ${g.label}`, width: 3, height: 4 }));

  return (
    <>
      <ul
        className="hide-scrollbar -mx-3 mt-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-3 pb-2 sm:mx-0 sm:px-0 lg:grid lg:grid-cols-5 lg:overflow-visible"
        aria-label={title}
      >
        {items.map((g, i) => (
          <li key={g.label} className="w-[62vw] max-w-[260px] shrink-0 snap-start lg:w-auto lg:max-w-none">
            <figure className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <button
                type="button"
                onClick={() => setStart(i)}
                aria-label={`${g.image.alt} 크게 보기`}
                data-zoom="process"
                className="relative block aspect-[3/4] w-full cursor-zoom-in focus-visible:outline-3 focus-visible:outline-offset-[-3px] focus-visible:outline-brand-600"
              >
                <Image src={g.image.src} alt={g.image.alt} fill sizes="(min-width: 1024px) 230px, 62vw" style={{ objectPosition: g.image.focus }} className="object-cover" />
                <span aria-hidden className="absolute right-2 bottom-2 flex size-8 items-center justify-center rounded-full bg-brand-950/70 text-white">
                  <ZoomIn className="size-4" strokeWidth={2.5} />
                </span>
              </button>
              <figcaption className="px-3 py-2.5 text-center text-[15px] font-bold text-brand-900">
                <span className="mr-1.5 text-brand-600">{i + 1}</span>
                {g.label}
              </figcaption>
            </figure>
          </li>
        ))}
      </ul>
      <Lightbox photos={photos} start={start} onClose={close} />
    </>
  );
}
