"use client";

import { useCallback, useEffect, useState } from "react";
import { kindNote } from "@/lib/before-after-view";
import type { BeforeAfterItem } from "@/types/database";
import { BeforeAfterSide } from "./BeforeAfterSide";
import { BeforeAfterSlider } from "./BeforeAfterSlider";

/**
 * 전·후 사진: 탭(라벨)으로 짝을 고르고, 고른 짝의 보기 방식(겹쳐 보기 / 나란히 보기)으로 그린다.
 * 짝을 바꿀 때 새 사진을 보이지 않게 먼저 불러온 뒤 한 번에 바꾼다(빈 틀이 깜빡이지 않게).
 * 틀 아래 안내 문장은 사진 종류에 따라 코드에 고정된 문장이다(real 만 카테고리 문구).
 */
export function BeforeAfterViewer({ items, badges, realNote }: { items: BeforeAfterItem[]; badges: [string, string]; realNote: string }) {
  const [active, setActive] = useState(0);
  const [shown, setShown] = useState(0);
  // 손잡이 안내 움직임은 화면당 한 번
  const [hintUsed, setHintUsed] = useState(false);

  // 새 사진이 늦게 오면(느린 망) 2.5초 뒤에는 그냥 바꾼다
  useEffect(() => {
    if (active === shown) return;
    const t = window.setTimeout(() => setShown(active), 2500);
    return () => clearTimeout(t);
  }, [active, shown]);

  const markHint = useCallback(() => setHintUsed(true), []);

  const item = items[shown] ?? items[0];
  if (!item) return null;

  return (
    <div>
      {items.length > 1 && (
        <div className="flex flex-wrap justify-center gap-2" role="tablist" aria-label="전·후 사진 고르기">
          {items.map((it, i) => (
            <button
              key={it.id}
              type="button"
              role="tab"
              aria-selected={i === active}
              onClick={() => setActive(i)}
              className={`rounded-full px-4 py-2 text-[15px] font-bold ring-1 transition sm:px-5 ${i === active ? "bg-brand-900 text-white ring-brand-900" : "bg-white text-brand-900 ring-slate-300 hover:ring-brand-400"}`}
            >
              {it.label}
            </button>
          ))}
        </div>
      )}

      <div className="relative mt-6">
        {items.map((it, i) => {
          if (i !== shown && i !== active) return null;
          const visible = i === shown;
          const ready = visible ? undefined : () => setShown(i);
          return (
            <div
              key={it.id}
              data-ba-pair={it.id}
              aria-hidden={visible ? undefined : true}
              inert={!visible}
              className={visible ? "relative" : "pointer-events-none absolute inset-x-0 top-0 opacity-0"}
            >
              {it.display === "side" ? (
                <BeforeAfterSide item={it} badges={badges} onReady={ready} />
              ) : (
                <BeforeAfterSlider item={it} badges={badges} hint={visible && !hintUsed} onHintUsed={markHint} onReady={ready} />
              )}
            </div>
          );
        })}
      </div>

      <p className="mx-auto mt-4 max-w-2xl text-center text-[14px] leading-6 text-slate-600" data-ba-note>
        {kindNote(item, realNote)}
      </p>
      {item.caption && <p className="mt-2 text-center text-[15px] font-bold text-brand-900">{item.caption}</p>}
    </div>
  );
}
