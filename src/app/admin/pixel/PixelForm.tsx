"use client";

import { useId, useState } from "react";
import { useSaving } from "@/components/admin/useSaving";
import type { MetaPixelSettings } from "@/lib/meta-pixel";
import { savePixel } from "./actions";

const btn =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50";

/** 메타 픽셀 켜기 · ID · 저장. 저장 중에는 단추를 막는다(useSaving) */
export function PixelForm({ initial }: { initial: MetaPixelSettings }) {
  const id = useId();
  const [enabled, setEnabled] = useState(initial.enabled);
  const [pixelId, setPixelId] = useState(initial.id);
  const [saved, setSaved] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saves, setSaves] = useState(0);
  const [saving, run] = useSaving();

  const save = () => {
    setMessage(null);
    void run(async () => {
      const r = await savePixel({ enabled, id: pixelId });
      if (r.ok) {
        setError(null);
        setSaved(r.saved);
        setEnabled(r.saved.enabled);
        setPixelId(r.saved.id);
        setSaves((n) => n + 1);
        setMessage(r.saved.enabled ? "저장했습니다. 공개 화면에 메타 픽셀을 불러옵니다." : "저장했습니다. 공개 화면에서 메타 픽셀을 불러오지 않습니다.");
      } else {
        setError(r.error);
      }
    });
  };

  return (
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby={`${id}-h`} data-pixel-form data-pixel-saves={saves}>
      <h2 id={`${id}-h`} className="text-base font-extrabold text-slate-900">
        메타 픽셀
      </h2>
      <p className="mt-1 text-sm text-slate-700" data-pixel-now>
        지금: {saved.enabled && saved.id ? `켜짐 · ID ${saved.id}` : "꺼짐"}
      </p>

      <label className="mt-4 flex min-h-11 cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          role="switch"
          checked={enabled}
          aria-checked={enabled}
          disabled={saving}
          onChange={(e) => setEnabled(e.target.checked)}
          className="size-5 accent-brand-600"
          data-pixel-switch
        />
        <span className="text-sm font-bold text-slate-900">메타 픽셀 켜기</span>
      </label>

      <div className="mt-4">
        <label htmlFor={`${id}-id`} className="text-xs font-semibold text-slate-600">
          메타 픽셀 ID
        </label>
        <input
          id={`${id}-id`}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={20}
          value={pixelId}
          onChange={(e) => setPixelId(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-hint`}
          className={`mt-1 block min-h-11 w-full max-w-sm rounded-lg border bg-white px-3 text-base text-slate-900 sm:text-sm ${error ? "border-live" : "border-input-border"}`}
          data-pixel-id
        />
        <p id={`${id}-hint`} className={`mt-1 text-xs ${error ? "font-semibold text-live" : "text-slate-600"}`} data-pixel-hint>
          {error ?? "숫자 15 – 16자리입니다. 메타 이벤트 관리자의 데이터 세트에서 보이는 번호를 넣습니다."}
        </p>
        <p className="mt-1 text-xs font-semibold text-slate-800" data-pixel-dataset-note>
          메타 이벤트 관리자의 데이터 세트 ID 와 같아야 합니다. 다르면 광고에서 &apos;리드&apos;가 보이지 않습니다.
        </p>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" className={`${btn} bg-brand-600 text-white hover:bg-brand-700`} disabled={saving} onClick={save} data-pixel-save>
          {saving ? "저장 중…" : "저장"}
        </button>
        <p role="status" aria-live="polite" className="min-h-5 text-sm font-semibold text-success" data-pixel-message>
          {message}
        </p>
      </div>
    </section>
  );
}
