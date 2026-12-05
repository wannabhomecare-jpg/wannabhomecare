"use client";

import { useState } from "react";
import { ClipboardCopy, Copy, MessageCircle, Phone } from "@/components/icons";
import { markContacted, updateRequestStatus } from "@/app/admin/requests/actions";
import { REQUEST_STATUS_EVENT, type RequestStatusEventDetail } from "@/components/admin/RequestStatusSelect";
import { useSaving } from "@/components/admin/useSaving";
import { fillTemplate, smsHref, telHref, type Platform, type ReplyTemplate, type ReplyVars } from "@/lib/leads";
import type { RequestStatus } from "@/types/database";

const btn = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-4 text-sm font-bold transition-colors";

/**
 * 견적 상세의 '빠른 연락': [전화 걸기] [문자 보내기](고른 문구가 채워짐) [내용 복사](답한 내용을 여러 줄 글로).
 * PC 에서는 문자 앱이 없어 [문자 보내기] 대신 [문구 복사](고른 문구)를 둔다.
 * 전화 · 문자를 누르면 첫 연락 시각을 적는다(비어 있을 때만). 누른 동작을 막거나 늦추지 않는다.
 * 연락했는데 아직 견적접수면 '상담진행'으로 바꾸라고 알린다. [바꾸기]는 상태 저장 함수를 그대로 쓴다.
 * 저장되면 위의 상태 칸을 신호로 바로 맞춘다. 저장 함수가 함께 보낸 새 화면을 브라우저가 적용하지 않고
 * 기다리기만 하는 때가 있어서다(useSaving 설명 참고).
 */
export function QuickContact({
  id,
  phone,
  vars,
  templates,
  platform,
  status,
  contacted,
  answers,
}: {
  id: string;
  phone: string;
  vars: ReplyVars;
  templates: ReplyTemplate[];
  platform: Platform;
  status: RequestStatus;
  contacted: boolean;
  /** [내용 복사]에 넣을 여러 줄 글(답한 내용) */
  answers: string;
}) {
  const [selected, setSelected] = useState(templates[0]?.id ?? "");
  const [didContact, setDidContact] = useState(contacted);
  // [바꾸기]를 누른 뒤에는 안내를 바로 숨긴다. 화면이 새 상태로 다시 그려지면(상태 칸에서 되돌린 경우 포함) 다시 상태를 따른다
  const [changed, setChanged] = useState(false);
  const [seenStatus, setSeenStatus] = useState(status);
  if (seenStatus !== status) {
    setSeenStatus(status);
    setChanged(false);
  }
  const [copied, setCopied] = useState<"template" | "answers" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, run] = useSaving();

  const template = templates.find((t) => t.id === selected);
  const text = template ? fillTemplate(template.body, vars) : "";
  const mark = () => {
    setDidContact(true);
    void markContacted(id).catch(() => undefined);
  };
  const copy = async (what: "template" | "answers") => {
    setError(null);
    try {
      await navigator.clipboard.writeText(what === "template" ? text : answers);
      setCopied(what);
    } catch {
      setCopied(null);
      setError(
        what === "template"
          ? "복사하지 못했습니다. 미리보기 글을 길게 눌러 복사해 주세요."
          : "복사하지 못했습니다. 아래 '답한 내용'을 길게 눌러 복사해 주세요.",
      );
    }
  };

  return (
    <div className="space-y-3">
      <a href={telHref(phone)} onClick={mark} className={`${btn} w-full bg-brand-600 text-white hover:bg-brand-700 sm:w-auto`}>
        <Phone size={16} aria-hidden />
        전화 걸기
      </a>

      {templates.length > 0 && (
        <div>
          <label htmlFor="reply-template" className="text-xs font-semibold text-slate-600">
            문자 문구
          </label>
          <select
            id="reply-template"
            value={selected}
            onChange={(e) => {
              setSelected(e.target.value);
              setCopied(null);
            }}
            className="mt-1 block min-h-11 w-full rounded-lg border border-input-border bg-white px-3 text-base text-slate-900 sm:text-sm"
          >
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <p className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-800" data-sms-preview>
            {text}
          </p>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {platform === "pc" ? (
          <button
            type="button"
            onClick={() => copy("template")}
            className={`${btn} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}
            disabled={!text}
          >
            <Copy size={16} aria-hidden />
            {copied === "template" ? "복사했습니다" : "문구 복사"}
          </button>
        ) : (
          <a
            href={smsHref(phone, text, platform)}
            onClick={mark}
            className={`${btn} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}
            data-sms-link
          >
            <MessageCircle size={16} aria-hidden />
            문자 보내기
          </a>
        )}
        <button
          type="button"
          onClick={() => copy("answers")}
          className={`${btn} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}
          data-copy-answers
        >
          <ClipboardCopy size={16} aria-hidden />
          {copied === "answers" ? "복사했습니다" : "내용 복사"}
        </button>
      </div>

      {didContact && status === "pending" && !changed && (
        <div className="rounded-lg border border-brand-200 bg-brand-50 px-3 py-2" data-contact-nudge>
          <p className="text-sm font-semibold text-slate-900">연락하셨으면 상태를 &apos;상담진행&apos;으로 바꿔 주세요.</p>
          <button
            type="button"
            className={`${btn} mt-2 bg-brand-600 text-white hover:bg-brand-700`}
            disabled={saving}
            onClick={() =>
              void run(async () => {
                setError(null);
                const r = await updateRequestStatus(id, "quote").catch(() => ({ ok: false as const, error: "상태 변경 실패" }));
                if (!r.ok) {
                  setError(r.error);
                  return;
                }
                setChanged(true);
                const detail: RequestStatusEventDetail = { id, status: "quote" };
                window.dispatchEvent(new CustomEvent(REQUEST_STATUS_EVENT, { detail }));
              })
            }
          >
            바꾸기
          </button>
        </div>
      )}
      {error && <p className="text-sm font-semibold text-live">{error}</p>}
    </div>
  );
}
