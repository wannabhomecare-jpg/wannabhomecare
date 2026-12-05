"use client";

import Image from "next/image";
import { useState } from "react";
import { ZoomIn } from "@/components/icons";
import { Lightbox, type LightboxPhoto } from "@/components/ui/Lightbox";

export type CasePhotoView = { url: string; width: number; height: number; alt: string; tag: string | null };

const tagClass = "absolute top-2 left-2 rounded-md bg-brand-950/80 px-2 py-0.5 text-[13px] font-bold text-white";
const zoom = (
  <span aria-hidden className="absolute right-2 bottom-2 flex size-8 items-center justify-center rounded-full bg-brand-950/70 text-white">
    <ZoomIn className="size-4" strokeWidth={2.5} />
  </span>
);

/** 글의 사진: 첫 장은 크게, 나머지는 격자. 전 · 후 · 과정 표시. 누르면 크게 보기(2g 의 창) */
export function CasePhotos({ photos }: { photos: CasePhotoView[] }) {
  const [open, setOpen] = useState<number | null>(null);
  if (photos.length === 0) return null;
  const lb: LightboxPhoto[] = photos.map((p, i) => ({
    src: p.url,
    alt: p.alt,
    caption: `사진 ${i + 1} / ${photos.length}`,
    tag: p.tag ?? undefined,
    width: p.width,
    height: p.height,
  }));
  const [first, ...rest] = photos;
  const btn = "relative block w-full cursor-zoom-in overflow-hidden rounded-2xl bg-slate-100 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand-600";
  return (
    <div data-case-photos>
      <button type="button" className={btn} onClick={() => setOpen(0)} aria-label={`${first.alt} 크게 보기`}>
        <Image
          src={first.url}
          alt={first.alt}
          width={first.width}
          height={first.height}
          priority
          sizes="(min-width: 1024px) 896px, 100vw"
          className="mx-auto h-auto max-h-[75vh] w-full object-contain"
        />
        {first.tag && <span className={tagClass}>{first.tag}</span>}
        {zoom}
      </button>
      {rest.length > 0 && (
        <ul className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {rest.map((p, i) => (
            <li key={p.url}>
              <button type="button" className={`${btn} aspect-[4/3]`} onClick={() => setOpen(i + 1)} aria-label={`${p.alt} 크게 보기`}>
                <Image src={p.url} alt={p.alt} fill sizes="(min-width: 640px) 300px, 50vw" className="object-cover" />
                {p.tag && <span className={tagClass}>{p.tag}</span>}
                {zoom}
              </button>
            </li>
          ))}
        </ul>
      )}
      <Lightbox photos={lb} start={open} onClose={() => setOpen(null)} />
    </div>
  );
}
