"use client";

import { useState, useTransition } from "react";
import { resyncRequest } from "@/app/admin/requests/actions";

/** [다시 보내기] — 실패한 시트·메일만 다시 보낸다 */
export function ResyncButton({ id }: { id: string }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        disabled={pending}
        data-resync
        onClick={() =>
          start(async () => {
            setMsg(null);
            const r = await resyncRequest(id);
            setMsg(r.ok ? "보냈습니다" : r.error);
          })
        }
        className="rounded-md border border-brand-600 bg-white px-2.5 py-1 text-xs font-bold text-brand-700 hover:bg-brand-50 disabled:opacity-60"
      >
        {pending ? "보내는 중…" : "다시 보내기"}
      </button>
      {msg && (
        <span role="status" className="text-xs font-semibold text-slate-700">
          {msg}
        </span>
      )}
    </span>
  );
}
