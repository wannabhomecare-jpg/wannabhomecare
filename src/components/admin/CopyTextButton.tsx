"use client";

import { useState } from "react";
import { Copy } from "@/components/icons";

/** 글자 하나를 복사하는 작은 버튼(관리자 화면) */
export function CopyTextButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<"idle" | "done" | "fail">("idle");
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setState("done");
        } catch {
          setState("fail");
        }
      }}
      className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-bold text-slate-800 hover:bg-slate-50"
      aria-label={`${label} 주소 복사`}
    >
      <Copy size={15} aria-hidden />
      {state === "done" ? "복사함" : state === "fail" ? "길게 눌러 복사" : "복사"}
    </button>
  );
}
