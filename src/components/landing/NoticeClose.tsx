"use client";

import { useEffect } from "react";
import { X } from "@/components/icons";
import { NOTICE_CLOSED_KEY } from "@/lib/notice";

const OFF = "data-notice-off";

/**
 * 안내 띠 닫기(×): 이번 방문 동안 이 띠를 숨긴다(sessionStorage 에 띠의 저장 시각만 둔다. 쿠키 없음).
 * 처음 불러올 때는 띠 앞의 스크립트가 숨기고, 화면 사이를 옮겨 다닐 때(스크립트가 다시 돌지 않는다)는 여기서 맞춘다.
 */
export function NoticeClose({ id, endMs }: { id: string; endMs: number }) {
  useEffect(() => {
    let closed = false;
    try {
      closed = sessionStorage.getItem(NOTICE_CLOSED_KEY) === id;
    } catch {
      // 저장소를 못 쓰면 닫은 적이 없는 것으로 본다
    }
    const off = closed || (endMs > 0 && Date.now() >= endMs);
    if (off) document.documentElement.setAttribute(OFF, "");
    else document.documentElement.removeAttribute(OFF);
  }, [id, endMs]);
  return (
    <button
      type="button"
      aria-label="안내 닫기"
      data-notice-close
      onClick={() => {
        try {
          sessionStorage.setItem(NOTICE_CLOSED_KEY, id);
        } catch {
          // 저장소를 못 쓰면 이 화면에서만 숨긴다
        }
        document.documentElement.setAttribute(OFF, "");
        // 닫은 뒤 초점은 헤더에서 보이는 첫 링크로(휴대폰에서는 윗줄 전화번호가 숨어 있어 로고)
        Array.from(document.querySelectorAll<HTMLElement>("header a, header button"))
          .find((el) => el.getClientRects().length > 0)
          ?.focus({ preventScroll: true });
      }}
      className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-brand-900/70 hover:bg-brand-100 hover:text-brand-900"
    >
      <X aria-hidden size={18} strokeWidth={2.25} />
    </button>
  );
}
