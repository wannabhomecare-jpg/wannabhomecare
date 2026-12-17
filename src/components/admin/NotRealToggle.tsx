"use client";

import { useState } from "react";
import { toggleNotReal } from "@/app/admin/requests/actions";
import { useSaving } from "@/components/admin/useSaving";

/**
 * '실제 문의 아님' 켜고 끄기(Phase 7c) — 견적 목록 · 상세.
 * 켜면 홈페이지 숫자 · 공개 목록 · 대시보드 숫자 · '어디서 오셨나'에서 빠진다. 끄면 다시 들어간다. 견적은 지우지 않는다.
 * 시험 번호(010-0000-0000)의 접수는 이미 빠지므로 단추를 두지 않는다.
 */
export function NotRealToggle({ id, initial, test = false }: { id: string; initial: boolean; test?: boolean }) {
  const [on, setOn] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, run] = useSaving();

  if (test) return null;

  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <button
        type="button"
        disabled={saving}
        aria-pressed={on}
        data-not-real={on ? "on" : "off"}
        onClick={() => {
          const next = !on;
          const prev = on;
          setOn(next);
          setError(null);
          void run(async () => {
            const r = await toggleNotReal(id, next).catch(() => ({ ok: false as const, error: "저장하지 못했습니다" }));
            if (!r.ok) {
              setOn(prev);
              setError(r.error);
            }
          });
        }}
        className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors max-md:min-h-11 disabled:opacity-60 ${
          on ? "border-slate-700 bg-slate-700 text-white hover:bg-slate-800" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
        }`}
      >
        <span
          aria-hidden
          className={`inline-flex size-3.5 items-center justify-center rounded-sm border text-[10px] leading-none ${on ? "border-white bg-white text-slate-800" : "border-slate-400"}`}
        >
          {on ? "✓" : ""}
        </span>
        실제 문의 아님
      </button>
      {error && (
        <span role="alert" className="text-xs font-semibold text-live" data-not-real-error>
          {error}
        </span>
      )}
    </span>
  );
}
