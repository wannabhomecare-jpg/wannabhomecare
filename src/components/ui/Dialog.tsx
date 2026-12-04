"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "@/components/icons";

/**
 * 네이티브 <dialog> 창. showModal 로 열어 바깥을 비활성(포커스가 창 안에 머문다)으로 만든다.
 * Esc·닫기 버튼·바깥 누르기로 닫고, 닫으면 연 버튼으로 포커스를 돌려준다.
 * size: default 는 최대 720px(후기 크게 보기 등), photo 는 내용(사진) 크기에 맞추고 최대 94vw, 바탕을 더 어둡게(사진 크게 보기).
 */
const SIZE = {
  default: "w-[min(92vw,720px)] backdrop:bg-brand-950/80",
  photo: "w-fit max-w-[94vw] backdrop:bg-brand-950/95",
} as const;

/**
 * 열려 있는 동안 뒤 화면이 스크롤되지 않게. html 에 overflow-x: clip 이 있어 body 의 overflow 가 화면(viewport)으로 넘어가지 않으므로
 * html 에도 건다. 스크롤바 자리는 남겨 두어(scrollbar-gutter) 화면이 옆으로 밀리지 않게 한다.
 */
function lockScroll(on: boolean) {
  const html = document.documentElement.style;
  html.overflow = on ? "hidden" : "";
  html.scrollbarGutter = on ? "stable" : "";
  document.body.style.overflow = on ? "hidden" : "";
}

export function Dialog({
  open,
  onClose,
  label,
  size = "default",
  className = "",
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  size?: keyof typeof SIZE;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      opener.current = document.activeElement as HTMLElement | null;
      d.showModal();
      lockScroll(true);
    } else if (!open && d.open) {
      d.close();
    }
  }, [open]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const onDialogClose = () => {
      lockScroll(false);
      opener.current?.focus?.();
      onClose();
    };
    d.addEventListener("close", onDialogClose);
    return () => d.removeEventListener("close", onDialogClose);
  }, [onClose]);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      onClick={(e) => {
        if (e.target === ref.current) ref.current?.close();
      }}
      className={`m-auto max-h-[92vh] overflow-visible bg-transparent p-0 backdrop:backdrop-blur-sm ${SIZE[size]} ${className}`}
    >
      {open && (
        <div className="relative">
          <button
            type="button"
            onClick={() => ref.current?.close()}
            aria-label="닫기"
            className="absolute -top-12 right-0 inline-flex size-10 items-center justify-center rounded-full bg-white text-brand-900 shadow-lg hover:bg-brand-50"
          >
            <X aria-hidden className="size-5" strokeWidth={2.5} />
          </button>
          {children}
        </div>
      )}
    </dialog>
  );
}
