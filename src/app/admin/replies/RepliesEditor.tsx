"use client";

import { useState } from "react";
import { Plus, Trash2, Undo2 } from "@/components/icons";
import {
  EXAMPLE_VARS,
  fillTemplate,
  MAX_TEMPLATES,
  PLACEHOLDERS,
  TEMPLATE_BODY_MAX,
  TEMPLATE_NAME_MAX,
  templatesError,
  type ReplyTemplate,
} from "@/lib/leads";
import { resetReplyTemplates, saveReplyTemplates } from "./actions";
import { useSaving } from "@/components/admin/useSaving";

const btn =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50";

function newId(list: ReplyTemplate[]) {
  for (let i = 1; ; i++) {
    const id = `t${i}`;
    if (!list.some((t) => t.id === id)) return id;
  }
}

export function RepliesEditor({ initial, customized }: { initial: ReplyTemplate[]; customized: boolean }) {
  const [list, setList] = useState(initial);
  const [isDefault, setIsDefault] = useState(!customized);
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [pending, run] = useSaving();

  const update = (i: number, patch: Partial<ReplyTemplate>) => {
    setList((l) => l.map((t, j) => (j === i ? { ...t, ...patch } : t)));
    setDirty(true);
    setMessage(null);
  };

  const save = () => {
    const err = templatesError(list);
    if (err) {
      setMessage({ tone: "error", text: err });
      return;
    }
    void run(async () => {
      const r = await saveReplyTemplates(list);
      if (!r.ok) setMessage({ tone: "error", text: r.error });
      else {
        setList(r.templates);
        setIsDefault(false);
        setDirty(false);
        setMessage({ tone: "ok", text: "저장했습니다. 견적 상세의 '문자 보내기'에 바로 쓰입니다." });
      }
    });
  };

  const reset = () => {
    if (!window.confirm("기본 문구 3개로 되돌릴까요? 지금 문구는 사라집니다.")) return;
    void run(async () => {
      const r = await resetReplyTemplates();
      if (r.ok) {
        setList(r.templates);
        setIsDefault(true);
        setDirty(false);
        setMessage({ tone: "ok", text: "기본 문구로 되돌렸습니다." });
      }
    });
  };

  return (
    <div className="mt-6 space-y-4">
      {isDefault && (
        <p className="rounded-xl bg-brand-50 px-4 py-3 text-sm font-semibold text-brand-900" data-default-note>
          기본 문구입니다. 대표님 말투로 고쳐 쓰세요.
        </p>
      )}
      <p className="text-sm text-slate-600">
        넣을 수 있는 자리: {PLACEHOLDERS.join(" ")} — 문자를 보낼 때 그 문의의 값으로 바뀝니다.
      </p>
      <p className="text-sm text-slate-600" data-area-placeholder-note>
        에어컨청소 · 줄눈 · 탄성코트 문의에는 평수가 없습니다. 그때는 {"{평수}"} 자리를 빼고 보냅니다.
      </p>

      <ol className="space-y-4">
        {list.map((t, i) => {
          const nameId = `tpl-name-${t.id}`;
          const bodyId = `tpl-body-${t.id}`;
          return (
            <li key={t.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" data-template={t.id}>
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-0 flex-1">
                  <label htmlFor={nameId} className="text-xs font-semibold text-slate-600">
                    문구 이름
                  </label>
                  <input
                    id={nameId}
                    value={t.name}
                    maxLength={TEMPLATE_NAME_MAX}
                    onChange={(e) => update(i, { name: e.target.value })}
                    className="mt-1 block min-h-11 w-full rounded-lg border border-input-border px-3 text-base font-bold text-slate-900 sm:text-sm"
                  />
                </div>
                <button
                  type="button"
                  className={`${btn} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}
                  onClick={() => {
                    if (!window.confirm(`'${t.name || "이름 없는 문구"}'를 지울까요?`)) return;
                    setList((l) => l.filter((_, j) => j !== i));
                    setDirty(true);
                  }}
                  disabled={pending}
                >
                  <Trash2 size={15} aria-hidden />
                  지우기
                </button>
              </div>
              <label htmlFor={bodyId} className="mt-3 block text-xs font-semibold text-slate-600">
                내용 <span className="font-normal">({t.body.length}/{TEMPLATE_BODY_MAX}자)</span>
              </label>
              <textarea
                id={bodyId}
                value={t.body}
                rows={4}
                maxLength={TEMPLATE_BODY_MAX}
                onChange={(e) => update(i, { body: e.target.value })}
                className="mt-1 block w-full rounded-lg border border-input-border px-3 py-2 text-base leading-relaxed text-slate-900 sm:text-sm"
              />
              <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2">
                <p className="text-xs font-semibold text-slate-600">미리보기(예시 값)</p>
                <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800" data-preview>
                  {fillTemplate(t.body, EXAMPLE_VARS)}
                </p>
              </div>
            </li>
          );
        })}
      </ol>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={`${btn} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}
          disabled={pending || list.length >= MAX_TEMPLATES}
          onClick={() => {
            setList((l) => [...l, { id: newId(l), name: "", body: "" }]);
            setDirty(true);
          }}
        >
          <Plus size={15} aria-hidden />
          문구 더하기({list.length}/{MAX_TEMPLATES})
        </button>
        <button type="button" className={`${btn} bg-brand-600 text-white hover:bg-brand-700`} disabled={pending || !dirty} onClick={save}>
          저장
        </button>
        <button type="button" className={`${btn} text-slate-700 hover:bg-slate-100`} disabled={pending || isDefault} onClick={reset}>
          <Undo2 size={15} aria-hidden />
          기본 문구로 되돌리기
        </button>
      </div>
      <p role="status" aria-live="polite" className="min-h-5 text-sm font-semibold">
        {message && <span className={message.tone === "ok" ? "text-success" : "text-live"}>{message.text}</span>}
      </p>

      <p className="border-t border-slate-200 pt-4 text-sm text-slate-600">
        할인 · 이벤트 안내처럼 광고가 되는 문자는 받는 분의 수신 동의가 있어야 합니다. 이 문구는 문의 · 작업 안내에만 써 주세요.
      </p>
    </div>
  );
}
