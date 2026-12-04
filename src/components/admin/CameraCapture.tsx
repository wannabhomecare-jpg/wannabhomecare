"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Camera, X } from "@/components/icons";
import { coverCrop } from "@/lib/align";
import { toPhoto, type AlignPhoto } from "@/lib/align-render";

export const CAMERA_HELP = "전 사진과 겹치게 휴대폰을 맞춘 뒤 찍어 주세요.";
export const CAMERA_UNAVAILABLE = "카메라를 쓸 수 없어요. '사진 고르기'로 올려 주세요.";

/** 뒤쪽 카메라를 우선해서 켠다(소리 없음). 쓸 수 없으면 null */
export async function openRearCamera(): Promise<MediaStream | null> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) return null;
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1440 } },
      audio: false,
    });
  } catch {
    return null;
  }
}

export const stopStream = (s: MediaStream | null) => s?.getTracks().forEach((t) => t.stop());

/**
 * 전 사진에 겹쳐서 찍기(화면 가득). 전 사진이 반투명하게 카메라 화면 위에 겹쳐 보인다.
 * [찍기] → 찍은 사진 확인 → [다시 찍기] / [이 사진 쓰기]. 닫히면(언마운트) 카메라를 반드시 끈다.
 * 찍을 때는 화면에 보인 범위(전 사진 비율의 틀)만 영상 한 장에서 잘라 캔버스에 그린다.
 */
export function CameraCapture({ stream, before, onUse, onClose }: { stream: MediaStream; before: AlignPhoto; onUse: (p: AlignPhoto) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const shotRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [transparency, setTransparency] = useState(45);
  const [shot, setShot] = useState<AlignPhoto | null>(null);
  const [ready, setReady] = useState(false);
  const ratio = before.size.w / before.size.h;
  const close = useEffectEvent(() => onClose());

  // 영상 연결 · 닫힐 때 카메라 끄기 · 뒤 화면 스크롤 막기 · Esc 로 닫기
  useEffect(() => {
    const v = videoRef.current;
    if (v) {
      v.srcObject = stream;
      v.play().catch(() => {});
    }
    const html = document.documentElement.style;
    const prev = html.overflow;
    html.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    return () => {
      stopStream(stream);
      if (v) v.srcObject = null;
      html.overflow = prev;
      document.removeEventListener("keydown", onKey);
    };
  }, [stream]);

  // 전 사진 겹치기 그림(틀 크기에 맞춰 한 번)
  useEffect(() => {
    const box = boxRef.current;
    const c = overlayRef.current;
    if (!box || !c) return;
    const draw = () => {
      const r = box.getBoundingClientRect();
      if (r.width === 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      c.width = Math.round(r.width * dpr);
      c.height = Math.round(r.height * dpr);
      const ctx = c.getContext("2d");
      ctx?.drawImage(before.canvas, 0, 0, c.width, c.height);
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(box);
    return () => ro.disconnect();
  }, [before]);

  // 찍은 사진 보여 주기
  useEffect(() => {
    const c = shotRef.current;
    if (!c || !shot) return;
    c.width = shot.size.w;
    c.height = shot.size.h;
    c.getContext("2d")?.drawImage(shot.canvas, 0, 0);
  }, [shot]);

  const take = () => {
    const v = videoRef.current;
    const box = boxRef.current;
    if (!v || !box || !v.videoWidth) return;
    const r = box.getBoundingClientRect();
    const crop = coverCrop({ w: v.videoWidth, h: v.videoHeight }, { w: r.width, h: r.height });
    const c = document.createElement("canvas");
    c.width = Math.round(crop.sw);
    c.height = Math.round(crop.sh);
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(v, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, c.width, c.height);
    setShot(toPhoto(c, c.width, c.height));
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="전 사진에 겹쳐서 찍기" className="fixed inset-0 z-[70] flex flex-col bg-brand-950 text-white" data-camera>
      <div className="flex items-center gap-2 px-3 py-2">
        <p className="flex-1 text-sm font-bold">{shot ? "찍은 사진을 확인해 주세요." : CAMERA_HELP}</p>
        <button type="button" onClick={onClose} aria-label="카메라 닫기" className="inline-flex size-11 items-center justify-center rounded-full bg-white/15">
          <X aria-hidden className="size-6" />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center px-2">
        <div
          ref={boxRef}
          className="relative overflow-hidden rounded-lg bg-black"
          style={{ aspectRatio: `${before.size.w} / ${before.size.h}`, width: `min(100%, calc((100svh - 11rem) * ${ratio}))` }}
        >
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            onLoadedData={() => setReady(true)}
            className={`absolute inset-0 size-full object-cover ${shot ? "invisible" : ""}`}
          />
          <canvas ref={overlayRef} aria-hidden className={`pointer-events-none absolute inset-0 size-full ${shot ? "hidden" : ""}`} style={{ opacity: (100 - transparency) / 100 }} />
          {shot && <canvas ref={shotRef} aria-label="찍은 사진" className="absolute inset-0 size-full" data-camera-shot />}
        </div>
      </div>
      <div className="grid gap-2 px-4 pt-2 pb-[max(env(safe-area-inset-bottom),1rem)]">
        {!shot ? (
          <>
            <label className="flex items-center gap-2 text-xs font-bold">
              <span className="shrink-0">전 사진 투명도</span>
              <input type="range" min={20} max={70} step={1} value={transparency} onChange={(e) => setTransparency(Number(e.target.value))} className="h-10 min-w-0 flex-1 accent-white" />
              <output className="w-10 text-right tabular-nums">{transparency}%</output>
            </label>
            <button
              type="button"
              onClick={take}
              disabled={!ready}
              className="mx-auto inline-flex min-h-14 items-center gap-2 rounded-full bg-white px-8 text-base font-extrabold text-brand-950 disabled:opacity-50"
            >
              <Camera aria-hidden className="size-6" />
              찍기
            </button>
          </>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setShot(null)} className="min-h-12 rounded-lg bg-white/15 px-4 text-base font-bold">
              다시 찍기
            </button>
            <button type="button" onClick={() => onUse(shot)} className="min-h-12 rounded-lg bg-white px-4 text-base font-extrabold text-brand-950">
              이 사진 쓰기
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
