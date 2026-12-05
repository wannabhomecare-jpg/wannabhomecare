"use client";

import { useState } from "react";
import { toggleBoardVisibility } from "@/app/admin/requests/actions";
import { useSaving } from "@/components/admin/useSaving";

export function BoardVisibilityToggle({
  id,
  initial,
}: {
  id: string;
  initial: boolean;
}) {
  const [visible, setVisible] = useState(initial);
  const [saving, run] = useSaving();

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
      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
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
