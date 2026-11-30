"use client";

import { useState, useTransition } from "react";
import { sendTestAction } from "@/app/admin/requests/actions";
import type { TestResult } from "@/lib/sync";

const STATE = { done: "성공", skipped: "설정 전", failed: "실패" } as const;

/** [시험 보내기] — 시트에 '시험' 줄을 넣었다 지우고, 메일 한 통을 보낸다 */
export function SyncTestButton() {
  const [result, setResult] = useState<TestResult | null>(null);
  const [pending, start] = useTransition();
  return (
    <div>
      <button
        type="button"
        data-sync-test
        disabled={pending}
        onClick={() =>
          start(async () => {
            setResult(null);
            const r = await sendTestAction();
            setResult(r.result);
          })
        }
        className="rounded-lg bg-brand-600 px-3 py-2 text-sm font-bold text-white hover:bg-brand-700 disabled:opacity-60"
      >
        {pending ? "보내는 중…" : "시험 보내기"}
      </button>
      {result && (
        <ul role="status" data-sync-test-result className="mt-2 space-y-1 text-xs text-slate-700">
          <li>
            시트: <b>{STATE[result.sheet.state]}</b> — {result.sheet.detail}
          </li>
          <li>
            메일: <b>{STATE[result.mail.state]}</b> — {result.mail.detail}
          </li>
        </ul>
      )}
    </div>
  );
}
