"use client";

import Image from "next/image";
import { useRef } from "react";
import { baAlt, isPortrait, sideKindLabels, sideSizes } from "@/lib/before-after-view";
import type { BeforeAfterItem } from "@/types/database";
import { KindTag } from "./BeforeAfterSlider";

/**
 * 나란히 보기 한 짝. 같은 부품이지만 각도가 달라 겹치지 않는 사진을 전 · 후 두 칸에 놓는다.
 * - 묶음 최대 880px, 가운데. 세로 사진은 휴대폰·PC 모두 2칸, 가로 사진은 휴대폰 1칸(위아래)·PC 2칸
 * - 두 칸의 비율은 '후' 사진 비율, object-cover
 * - onOpen 을 주면 사진이 버튼이 된다(크게 보기)
 */
export function BeforeAfterSide({
  item,
  badges,
  onReady,
  onOpen,
}: {
  item: BeforeAfterItem;
  badges: [string, string];
  onReady?: () => void;
  onOpen?: (index: 0 | 1) => void;
}) {
  const loaded = useRef(0);
  const portrait = isPortrait(item.after);
  const labels = sideKindLabels(item);
  const ratio = `${item.after.width} / ${item.after.height}`;
  const sizes = sideSizes(item.after);
  const imgLoaded = () => {
    loaded.current += 1;
    if (loaded.current >= 2) onReady?.();
  };

  return (
    <div data-ba-side className="mx-auto max-w-[880px]">
      <div className={`grid gap-3 sm:gap-4 ${portrait ? "grid-cols-2" : "grid-cols-1 sm:grid-cols-2"}`}>
        {(["before", "after"] as const).map((which, i) => {
          const alt = baAlt(item, which, badges);
          const photo = <Image src={item[which].url} alt={alt} fill sizes={sizes} className="object-cover" onLoad={imgLoaded} />;
          return (
            <figure key={which} data-ba-side-photo={which} className="relative overflow-hidden rounded-2xl bg-brand-100" style={{ aspectRatio: ratio }}>
              {onOpen ? (
                <button
                  type="button"
                  onClick={() => onOpen(i as 0 | 1)}
                  aria-label={`${alt} 크게 보기`}
                  className="absolute inset-0 block cursor-zoom-in focus-visible:outline-3 focus-visible:outline-offset-[-3px] focus-visible:outline-brand-600"
                >
                  {photo}
                </button>
              ) : (
                photo
              )}
              {/* 전/후 배지와 사진 종류 표시는 버튼 밖에 둔다(버튼 이름과 보이는 글자가 섞이지 않게). 누르면 아래 버튼으로 간다 */}
              <span
                className={`pointer-events-none absolute top-2.5 left-2.5 z-10 rounded-full px-3 py-1 text-[13px] font-bold text-white sm:top-3 sm:left-3 ${i === 0 ? "bg-brand-950/85" : "bg-brand-600"}`}
              >
                {badges[i]}
              </span>
              <KindTag>{labels[i]}</KindTag>
            </figure>
          );
        })}
      </div>
      {onOpen && <p className="mt-3 text-center text-[14px] text-slate-600">사진을 누르면 크게 보입니다</p>}
    </div>
  );
}
