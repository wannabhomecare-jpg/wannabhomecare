"use client";

import { useState } from "react";
import { toggleBoardVisibility } from "@/app/admin/requests/actions";
import { useSaving } from "@/components/admin/useSaving";

export function BoardVisibilityToggle({
  id,
  initial,
  test = false,
  notReal = false,
}: {
  id: string;
  initial: boolean;
  /** 시험 번호(010-0000-0000)의 접수: 늘 숨김이라 단추 대신 글자만(Phase 4h) */
  test?: boolean;
  /** '실제 문의 아님'으로 표시한 견적: 공개 목록 뷰가 늘 빼므로 단추 대신 글자만(Phase 7c) */
  notReal?: boolean;
}) {
  const [visible, setVisible] = useState(initial);
  const [saving, run] = useSaving();

  if (test || notReal) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2.5 py-1 text-xs font-semibold whitespace-nowrap text-slate-600" data-board-locked>
        <span aria-hidden className="size-1.5 rounded-full bg-slate-400" />
        {test ? "숨김(시험)" : "숨김(실제 문의 아님)"}
      </span>
    );
  }

  return (
    <button
      type="button"
      disabled={saving}
      aria-pressed={visible}
      onClick={() => {
        const next = !visible;
        const prev = visible;
        setVisible(next);
        void run(async () => {
          const r = await toggleBoardVisibility(id, next).catch(() => ({ ok: false as const }));
          if (!r.ok) setVisible(prev);
        });
      }}
      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors max-md:min-h-11 ${
        visible
          ? "bg-success-bg text-success hover:brightness-95"
          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
      } disabled:opacity-60`}
    >
      <span aria-hidden className={`size-1.5 rounded-full ${visible ? "bg-success" : "bg-slate-400"}`} />
      {visible ? "노출중" : "숨김"}
    </button>
  );
}
