"use client";

import { useState } from "react";
import { useSaving } from "@/components/admin/useSaving";
import { saveLiveBoardEnabled, saveLiveBoardFillDemo } from "./actions";

type Kind = "enabled" | "fillDemo";

const SAVE: Record<Kind, (v: boolean) => Promise<{ ok: boolean; value: boolean }>> = {
  enabled: saveLiveBoardEnabled,
  fillDemo: saveLiveBoardFillDemo,
};

const TEXT: Record<Kind, { name: string; on: string; off: string }> = {
  enabled: { name: "실시간 목록 보이기", on: "메인에 목록을 보여 줍니다", off: "목록 대신 '견적 시작 카드'를 보여 줍니다" },
  fillDemo: { name: "예시 줄 함께 보이기", on: "예시 줄 함께 보이기 — 켜짐", off: "예시 줄 함께 보이기 — 꺼짐" },
};

/**
 * 실시간 목록 스위치(Phase 4e: 두 개). 4c 보완 1 처럼 useSaving 으로 저장한다 —
 * 저장 함수가 답하면 바로 풀리고, 화면에는 저장 함수가 돌려준 값을 쓴다(라우터가 새 화면을 늦게 적용해도 멈추지 않게).
 */
export function LiveBoardToggle({ initial, kind = "enabled" }: { initial: boolean; kind?: Kind }) {
  const [on, setOn] = useState(initial);
  const [saving, run] = useSaving();
  const [error, setError] = useState<string | null>(null);
  const t = TEXT[kind];
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        disabled={saving}
        data-board-switch={kind}
        onClick={() => {
          const next = !on;
          setOn(next);
          setError(null);
          void run(async () => {
            const r = await SAVE[kind](next);
            setOn(r.ok ? r.value : !next);
            if (!r.ok) setError("저장하지 못했습니다.");
          });
        }}
        className={`relative h-8 w-14 shrink-0 rounded-full transition max-md:before:absolute max-md:before:-inset-x-1 max-md:before:-inset-y-1.5 ${on ? "bg-brand-600" : "bg-slate-300"}`}
      >
        <span className={`absolute top-1 size-6 rounded-full bg-white shadow transition-all ${on ? "left-7" : "left-1"}`} />
        <span className="sr-only">{t.name}</span>
      </button>
      <span className="text-sm font-semibold text-slate-800">{on ? t.on : t.off}</span>
      {saving && <span className="text-xs text-slate-500">저장 중…</span>}
      {error && <span className="text-sm font-semibold text-live">{error}</span>}
    </div>
  );
}
