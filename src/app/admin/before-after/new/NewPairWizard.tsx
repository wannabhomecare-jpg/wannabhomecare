"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { AlignEditor, ALIGN_HELP } from "@/components/admin/AlignEditor";
import { CAMERA_UNAVAILABLE, CameraCapture, openRearCamera, stopStream } from "@/components/admin/CameraCapture";
import { PhotoThumb } from "@/components/admin/PhotoThumb";
import { ArrowLeft, Camera, ImageIcon } from "@/components/icons";
import { FRAMES, OUTPUT_MAX_BYTES, anyGap, fillLayer, type FrameRatio, type Layer } from "@/lib/align";
import { encodePhoto, loadPhoto, renderLayer, type AlignPhoto } from "@/lib/align-render";
import type { ServiceKey } from "@/lib/services";
import type { BeforeAfterDisplay, BeforeAfterKind } from "@/types/database";
import { DisplayKindFields } from "../BeforeAfterManager";
import { addBeforeAfter } from "../../media/actions";

type Svc = { key: ServiceKey; name: string };

const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm";
const lbl = "block text-xs font-bold text-slate-700";
const card = "rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5";
const h2 = "text-base font-extrabold text-slate-900";
const pickBtn =
  "inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-bold text-white focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-brand-600 hover:bg-brand-700";
const ACCEPT = "image/jpeg,image/png,image/webp";
const RATIOS: [FrameRatio, string][] = [
  ["4:3", "가로 4:3"],
  ["1:1", "정사각형 1:1"],
  ["3:4", "세로 3:4"],
];
/** 실제 작업 후 사진까지 세 장을 보낼 때는 한 장 1.4MB 이하(서버 요청 한도 4.4MB) */
const BUDGET_WITH_PROOF = 1.4 * 1024 * 1024;

/**
 * 새 짝 만들기: 1 이름 · 설명 → 2 전 사진 → 3 후 사진(고르기 · 겹쳐서 찍기) → 4 맞추기 → 5 보기 방식 · 종류 → 저장.
 * 두 장을 틀 크기(4:3 1600×1200 · 1:1 1400×1400 · 3:4 1200×1600) WebP 로 다시 그려 보낸다. 원본 파일은 보내지 않는다.
 */
export function NewPairWizard({ services }: { services: Svc[] }) {
  const router = useRouter();
  const [service, setService] = useState<ServiceKey>(services[0].key);
  const [label, setLabel] = useState("");
  const [caption, setCaption] = useState("");
  // 전 · 후 사진과 층 위치는 한 번에 바꾼다(두 사진을 거의 동시에 골라도 층이 어긋나지 않게)
  const [pair, setPair] = useState<{ before: AlignPhoto | null; after: AlignPhoto | null; layers: Layer[] }>({ before: null, after: null, layers: [] });
  const { before, after, layers } = pair;
  const [ratio, setRatio] = useState<FrameRatio>("4:3");
  const [display, setDisplay] = useState<BeforeAfterDisplay>("slider");
  const [kind, setKind] = useState<BeforeAfterKind>("real");
  const [proof, setProof] = useState<File | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [camErr, setCamErr] = useState<string | null>(null);
  const [camBusy, setCamBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const frame = FRAMES[ratio];
  const photos = useMemo(() => (before && after ? [before, after] : null), [before, after]);
  const ready = !!photos && layers.length === 2;
  const gap = ready ? anyGap(photos.map((p) => p.size), frame, layers) : false;
  const canSave = ready && label.trim().length > 0 && !gap && !busy && !pending;

  /** 한 장을 넣고, 두 장이 모두 있으면 둘 다 틀에 꽉 차게 가운데로 */
  const put = (which: "before" | "after", p: AlignPhoto) =>
    setPair((prev) => {
      const next = { ...prev, [which]: p };
      return { ...next, layers: next.before && next.after ? [fillLayer(next.before.size, frame), fillLayer(next.after.size, frame)] : [] };
    });
  const setLayers = (ls: Layer[]) => setPair((prev) => ({ ...prev, layers: ls }));

  async function pick(file: File | undefined, which: "before" | "after") {
    setErr(null);
    if (!file) return;
    setBusy("사진 준비 중…");
    try {
      put(which, await loadPhoto(file));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "사진을 준비하지 못했어요.");
    } finally {
      setBusy(null);
    }
  }

  async function openCamera() {
    setCamErr(null);
    setCamBusy(true);
    const s = await openRearCamera();
    setCamBusy(false);
    if (!s) return setCamErr(CAMERA_UNAVAILABLE);
    setStream(s);
  }

  const closeCamera = () => {
    stopStream(stream);
    setStream(null);
  };

  async function pickProof(file: File | undefined) {
    setErr(null);
    if (!file) return setProof(null);
    try {
      const p = await loadPhoto(file, 1600);
      setProof(await encodePhoto(p.canvas, "proof", BUDGET_WITH_PROOF));
    } catch (e) {
      setProof(null);
      setErr(e instanceof Error ? e.message : "사진을 준비하지 못했어요.");
    }
  }

  async function save() {
    if (!photos || !ready || !canSave) return;
    setErr(null);
    setBusy("사진 만드는 중…");
    let files: File[];
    try {
      const budget = kind === "staged" && proof ? BUDGET_WITH_PROOF : OUTPUT_MAX_BYTES;
      files = await Promise.all(photos.map((p, i) => encodePhoto(renderLayer(p, layers[i], frame), i === 0 ? "before" : "after", budget)));
    } catch (e) {
      setBusy(null);
      setErr(e instanceof Error ? e.message : "사진을 만들지 못했어요.");
      return;
    }
    setBusy(null);
    const fd = new FormData();
    fd.set("service", service);
    fd.set("label", label);
    fd.set("caption", caption);
    fd.set("before", files[0]);
    fd.set("after", files[1]);
    fd.set("display", display);
    fd.set("kind", kind);
    if (kind === "staged" && proof) fd.set("proof", proof);
    start(async () => {
      const r = await addBeforeAfter(fd);
      if (!r.ok) return setErr(r.error);
      router.push(`/admin/before-after?saved=${service}#ba-${service}`);
    });
  }

  return (
    <div className="mt-5 grid gap-4" data-ba-wizard>
      <section className={card} aria-labelledby="w-1">
        <h2 id="w-1" className={h2}>
          1. 이름과 설명
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <label>
            <span className={lbl}>서비스</span>
            <select className={input} value={service} onChange={(e) => setService(e.target.value as ServiceKey)}>
              {services.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className={lbl}>이름(탭에 보임, 예: 창틀)</span>
            <input className={input} value={label} maxLength={30} onChange={(e) => setLabel(e.target.value)} />
          </label>
          <label>
            <span className={lbl}>설명(선택, 예: 입주청소)</span>
            <input className={input} value={caption} maxLength={60} onChange={(e) => setCaption(e.target.value)} />
          </label>
        </div>
      </section>

      <section className={card} aria-labelledby="w-2">
        <h2 id="w-2" className={h2}>
          2. 전 사진
        </h2>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <label className={pickBtn}>
            <ImageIcon aria-hidden className="size-4" />
            {before ? "다른 사진 고르기" : "사진 고르기"}
            <input type="file" accept={ACCEPT} aria-label="전 사진 고르기" className="sr-only" onChange={(e) => pick(e.target.files?.[0], "before")} />
          </label>
          {before && <PhotoThumb photo={before} label="고른 전 사진" />}
        </div>
      </section>

      <section className={card} aria-labelledby="w-3">
        <h2 id="w-3" className={h2}>
          3. 후 사진
        </h2>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <label className={pickBtn}>
            <ImageIcon aria-hidden className="size-4" />
            {after ? "다른 사진 고르기" : "사진 고르기"}
            <input type="file" accept={ACCEPT} aria-label="후 사진 고르기" className="sr-only" onChange={(e) => pick(e.target.files?.[0], "after")} />
          </label>
          <button
            type="button"
            disabled={!before || camBusy}
            onClick={openCamera}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg bg-brand-900 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
          >
            <Camera aria-hidden className="size-4" />
            {camBusy ? "카메라 켜는 중…" : "전 사진에 겹쳐서 찍기"}
          </button>
          {after && <PhotoThumb photo={after} label="고른 후 사진" />}
        </div>
        {!before && <p className="mt-2 text-xs text-slate-600">겹쳐서 찍기는 전 사진을 고른 뒤에 쓸 수 있어요.</p>}
        {camErr && (
          <p role="alert" className="mt-2 text-sm font-bold text-live" data-camera-error>
            {camErr}
          </p>
        )}
      </section>

      {photos && ready && (
        <section className={card} aria-labelledby="w-4">
          <h2 id="w-4" className={h2}>
            4. 맞추기
          </h2>
          <p className="mt-1 text-sm text-slate-700">{ALIGN_HELP}</p>
          <div className="mt-3 grid grid-cols-3 gap-2" role="group" aria-label="틀 비율">
            {RATIOS.map(([r, t]) => (
              <button
                key={r}
                type="button"
                aria-pressed={ratio === r}
                onClick={() => setRatio(r)}
                className={`min-h-10 rounded-lg px-2 text-sm font-bold ${ratio === r ? "bg-brand-900 text-white" : "bg-slate-100 text-slate-800"}`}
              >
                {t}
              </button>
            ))}
          </div>
          <p className="mt-1 text-xs text-slate-600">
            저장 크기 {frame.w}×{frame.h} · 두 장 같은 크기
          </p>
          <div className="mt-3">
            <AlignEditor photos={photos} names={["전 사진", "후 사진"]} frame={frame} layers={layers} onLayers={setLayers} label="전·후 사진 맞추는 틀" />
          </div>
        </section>
      )}

      <section className={card} aria-labelledby="w-5">
        <h2 id="w-5" className={h2}>
          5. 보기 방식과 사진 종류
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <DisplayKindFields display={display} kind={kind} onDisplay={setDisplay} onKind={setKind} idPrefix="ba-new" />
          {kind === "staged" && (
            <label>
              <span className={lbl}>실제 작업 후 사진(선택)</span>
              <input type="file" accept={ACCEPT} className={input} onChange={(e) => pickProof(e.target.files?.[0])} />
              <span className="mt-1 block text-xs text-slate-600">화면의 &apos;실제 … 후 사진 보기&apos; 버튼으로 보여 줍니다.</span>
            </label>
          )}
        </div>
      </section>

      <div className="grid gap-2">
        <button
          type="button"
          disabled={!canSave}
          onClick={save}
          className="min-h-12 w-full rounded-lg bg-brand-600 px-5 py-3 text-base font-extrabold text-white hover:bg-brand-700 disabled:opacity-50"
        >
          {busy ?? (pending ? "저장 중…" : "저장")}
        </button>
        <p className="text-xs text-slate-600" data-save-hint>
          {!ready
            ? "전 사진과 후 사진을 골라 주세요."
            : !label.trim()
              ? "이름을 적어 주세요."
              : gap
                ? "틀에 빈 곳이 없어야 저장할 수 있어요."
                : "새 짝은 '숨김'으로 저장됩니다. 목록에서 확인한 뒤 공개를 켜 주세요."}
        </p>
        {err && (
          <p role="alert" className="text-sm font-bold text-live">
            {err}
          </p>
        )}
        <Link href="/admin/before-after" className="inline-flex items-center gap-1 text-sm font-bold text-slate-700 underline-offset-2 hover:underline">
          <ArrowLeft aria-hidden className="size-4" />
          목록으로
        </Link>
      </div>

      {stream && before && (
        <CameraCapture
          stream={stream}
          before={before}
          onClose={closeCamera}
          onUse={(p) => {
            closeCamera();
            put("after", p);
          }}
        />
      )}
    </div>
  );
}
