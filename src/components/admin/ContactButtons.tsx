"use client";

import { useState } from "react";
import { MessageCircle, Phone } from "@/components/icons";
import { markContacted } from "@/app/admin/requests/actions";
import { smsHref, telHref, type Platform } from "@/lib/leads";

const base =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg px-3 text-sm font-bold transition-colors";

/**
 * 견적 목록 · 대시보드의 [전화] [문자](PC 는 [문구 복사]).
 * 누르면 첫 연락 시각을 적되(비어 있을 때만), 전화 · 문자 앱이 열리는 것을 기다리게 하지 않는다.
 */
export function ContactButtons({
  id,
  phone,
  smsBody,
  platform,
  name,
}: {
  id: string;
  phone: string;
  smsBody: string;
  platform: Platform;
  /** 화면 읽기 프로그램용(가린 이름 또는 '이 문의') */
  name: string;
}) {
  const [copied, setCopied] = useState(false);
  const mark = () => {
    void markContacted(id).catch(() => undefined);
  };
  return (
    <div className="flex shrink-0 gap-2" data-contact-buttons>
      <a href={telHref(phone)} onClick={mark} className={`${base} bg-brand-600 text-white hover:bg-brand-700`} aria-label={`${name} 전화`}>
        <Phone size={15} aria-hidden />
        전화
      </a>
      {platform === "pc" ? (
        <button
          type="button"
          className={`${base} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}
          onClick={async () => {
            await navigator.clipboard?.writeText(smsBody).catch(() => undefined);
            setCopied(true);
          }}
          aria-label={`${name} 문구 복사`}
        >
          {copied ? "복사함" : "문구 복사"}
        </button>
      ) : (
        <a
          href={smsHref(phone, smsBody, platform)}
          onClick={mark}
          className={`${base} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}
          aria-label={`${name} 문자`}
        >
          <MessageCircle size={15} aria-hidden />
          문자
        </a>
      )}
    </div>
  );
}
