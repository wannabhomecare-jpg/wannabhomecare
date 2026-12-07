"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useSaving } from "@/components/admin/useSaving";

type Result = { ok: true } | { ok: false; error: string };

export function ConfirmButton({
  label,
  confirmMessage,
  onAction,
  redirectTo,
  variant = "danger",
}: {
  label: string;
  confirmMessage: string;
  onAction: () => Promise<Result>;
  redirectTo?: string;
  variant?: "danger" | "neutral";
}) {
  const [error, setError] = useState<string | null>(null);
  // useTransition 은 화면 이동 뒤에도 '처리 중'이 남을 때가 있어(Phase 4h 연달아 저장 시험 4번 중 1번) useSaving 을 쓴다
  const [pending, run] = useSaving();
  const router = useRouter();

  const base = "inline-flex items-center justify-center rounded-md px-3 py-2 text-sm font-bold transition-colors max-md:min-h-11 disabled:opacity-60";
  const cls =
    variant === "danger"
      ? `${base} bg-live text-white hover:brightness-95`
      : `${base} bg-slate-200 text-slate-800 hover:bg-slate-300`;

  return (
    <div className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending}
        className={cls}
        onClick={() => {
          if (!confirm(confirmMessage)) return;
          setError(null);
          void run(async () => {
            const r = await onAction();
            if (!r.ok) {
              setError(r.error);
              return;
            }
            if (redirectTo) router.push(redirectTo);
            else router.refresh();
          });
        }}
      >
        {pending ? "처리 중..." : label}
      </button>
      {error && <p className="text-xs font-semibold text-live">{error}</p>}
    </div>
  );
}
