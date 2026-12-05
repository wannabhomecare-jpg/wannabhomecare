"use client";

import { useCallback, useEffect, useState } from "react";
import { ZoomIn } from "@/components/icons";
import { Lightbox, type LightboxPhoto } from "@/components/ui/Lightbox";
import { baAlt, FUMES_INTRO_MS, fumesIntroPosition, isStagedPhoto, kindNote, proofButtonLabel, sideKindLabels } from "@/lib/before-after-view";
import type { BeforeAfterItem } from "@/types/database";
import { BeforeAfterSide } from "./BeforeAfterSide";
import { BeforeAfterSlider } from "./BeforeAfterSlider";
import { FumesCanvas, FumesVignette } from "./FumesCanvas";
import { SparkleCanvas } from "./SparkleCanvas";

const FUMES_INTRO = { ms: FUMES_INTRO_MS, at: fumesIntroPosition };
/** 새집증후군 전 사진의 톤(연출): 저장된 전 사진 위에 조금 더 어둡고 탁하게 */
const FUMES_BEFORE_TONE = "brightness-88 saturate-93";

/**
 * 전·후 사진: 탭(라벨)으로 짝을 고르고, 고른 짝의 보기 방식(겹쳐 보기 / 나란히 보기)으로 그린다.
 * 짝을 바꿀 때 새 사진을 보이지 않게 먼저 불러온 뒤 한 번에 바꾼다(빈 틀이 깜빡이지 않게).
 * 틀 아래 안내 문장은 사진 종류에 따라 코드에 고정된 문장이다(real 만 카테고리 문구).
 * 새집증후군 연무(effect: fumes): 전 사진을 조금 더 어둡고 탁하게(밝기 88% · 채도 93% — 저장된 전 사진(밝기 0.66 · 채도 0.7)과 곱해 약 0.58 · 0.65)
 *   + 가장자리 어둡게 + 연무 캔버스, 후 쪽에 손잡이를 따라가는 밝은 띠. 처음 보일 때 연기 가득한 전 → 밝은 후 → 가운데로 한 번 움직인다.
 * 줄눈 펄 반짝임(effect: sparkle): 후 사진의 바닥 줄눈 선 위에 작은 빛 점(후 사진이 보이는 곳에만). 사진 · 표시 · 안내 문장은 그대로.
 * 크게 보기: 나란히 보기는 사진을 누르면 전 · 후 두 장, staged 에 실제 후 사진(proof)이 있으면 '실제 … 사진 보기' 버튼으로 실제 전 · 후 두 장.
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
  const [zoom, setZoom] = useState<{ photos: LightboxPhoto[]; start: number } | null>(null);
  const closeZoom = useCallback(() => setZoom(null), []);

  const item = items[shown] ?? items[0];
  if (!item) return null;

  // 나란히 보기 두 장: 사진마다 종류 표시, 연출인 사진은 안내 문장도
  const sidePhotos = (it: BeforeAfterItem): LightboxPhoto[] => {
    const tags = sideKindLabels(it);
    return (["before", "after"] as const).map((w, i) => ({
      src: it[w].url,
      alt: baAlt(it, w, badges),
      caption: `${it.label} · ${badges[i]}`,
      tag: tags[i],
      note: isStagedPhoto(it, w) ? kindNote(it, realNote) : undefined,
      width: it[w].width,
      height: it[w].height,
    }));
  };
  // staged 의 실제 사진 두 장(전 + 실제 후). 전 사진을 잘라 겹쳐 보기에 썼으면 자르지 않은 원래 것(proofBefore)
  const proofPhotos = (it: BeforeAfterItem): LightboxPhoto[] => {
    if (!it.proof) return [];
    const before = it.proofBefore ?? it.before;
    return [
      { src: before.url, alt: `${it.label} ${badges[0]} 실제 사진`, caption: `${it.label} · ${badges[0]} (실제 사진)`, tag: "실제 현장 사진", width: before.width, height: before.height },
      { src: it.proof.url, alt: `${it.label} ${badges[1]} 실제 사진`, caption: `${it.label} · ${badges[1]} (실제 사진)`, tag: "실제 현장 사진", width: it.proof.width, height: it.proof.height },
    ];
  };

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
                <BeforeAfterSide item={it} badges={badges} onReady={ready} onOpen={visible ? (k) => setZoom({ photos: sidePhotos(it), start: k }) : undefined} />
              ) : (
                <BeforeAfterSlider
                  item={it}
                  badges={badges}
                  hint={visible && !hintUsed}
                  onHintUsed={markHint}
                  onReady={ready}
                  {...(it.effect === "fumes"
                    ? {
                        beforeLayer: (
                          <>
                            <FumesVignette />
                            <FumesCanvas points={it.points ?? []} aspect={it.after.width / it.after.height} />
                          </>
                        ),
                        beforeClassName: FUMES_BEFORE_TONE,
                        afterGlow: true,
                        intro: visible && !hintUsed ? FUMES_INTRO : undefined,
                      }
                    : it.effect === "sparkle"
                      ? { afterLayer: (pos: number) => <SparkleCanvas points={it.points ?? []} aspect={it.after.width / it.after.height} pos={pos} /> }
                      : {})}
                />
              )}
            </div>
          );
        })}
      </div>

      <p className="mx-auto mt-4 max-w-2xl text-center text-[14px] leading-6 text-slate-600" data-ba-note>
        {kindNote(item, realNote)}
      </p>
      {item.caption && <p className="mt-2 text-center text-[15px] font-bold text-brand-900">{item.caption}</p>}
      {item.kind === "staged" && item.proof && (
        <div className="mt-4 flex justify-center">
          <button
            type="button"
            data-ba-proof
            onClick={() => setZoom({ photos: proofPhotos(item), start: 0 })}
            className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-[15px] font-bold text-brand-900 ring-1 ring-brand-300 transition hover:ring-brand-500"
          >
            <ZoomIn aria-hidden className="size-4" strokeWidth={2.5} />
            {proofButtonLabel(badges)}
          </button>
        </div>
      )}
      <Lightbox photos={zoom?.photos ?? []} start={zoom?.start ?? null} onClose={closeZoom} />
    </div>
  );
}
