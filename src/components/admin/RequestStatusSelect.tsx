"use client";

import { useEffect, useState } from "react";
import { updateRequestStatus } from "@/app/admin/requests/actions";
import { useSaving } from "@/components/admin/useSaving";
import { STATUS_LABEL, STATUS_ORDER, type RequestStatus } from "@/types/database";

/** 다른 버튼(빠른 연락의 [바꾸기])이 상태를 저장했을 때 이 칸도 바로 맞추는 신호 */
export const REQUEST_STATUS_EVENT = "wb:request-status";
export type RequestStatusEventDetail = { id: string; status: RequestStatus };

export function RequestStatusSelect({
  id,
  initial,
  size = "sm",
}: {
  id: string;
  initial: RequestStatus;
  size?: "sm" | "md";
}) {
  const [status, setStatus] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, run] = useSaving();

  useEffect(() => {
    const onSaved = (e: Event) => {
      const d = (e as CustomEvent<RequestStatusEventDetail>).detail;
      if (d?.id !== id) return;
      setStatus(d.status);
      setError(null);
    };
    window.addEventListener(REQUEST_STATUS_EVENT, onSaved);
    return () => window.removeEventListener(REQUEST_STATUS_EVENT, onSaved);
  }, [id]);

  const cls =
    size === "md"
      ? "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
      : "rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-900";

  return (
    <div>
      <select
        aria-label="진행 상태"
        value={status}
        disabled={saving}
        className={`${cls} disabled:cursor-not-allowed disabled:opacity-60`}
        onChange={(e) => {
          const next = e.target.value as RequestStatus;
          const prev = status;
          setStatus(next);
          setError(null);
          void run(async () => {
            const r = await updateRequestStatus(id, next).catch(() => ({ ok: false as const, error: "상태 변경 실패" }));
            if (!r.ok) {
              setStatus(prev);
              setError(r.error);
            }
          });
        }}
      >
        {STATUS_ORDER.map((s) => (
          <option key={s} value={s}>
            {STATUS_LABEL[s]}
          </option>
        ))}
      </select>
      {error && <p className="mt-1 text-xs font-semibold text-live">{error}</p>}
    </div>
  );
}
