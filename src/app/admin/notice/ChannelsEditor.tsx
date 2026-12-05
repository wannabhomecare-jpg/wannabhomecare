"use client";

import { useId, useState } from "react";
import { CHANNEL_FIELDS, type ChannelKey, type Channels } from "@/lib/notice";
import { saveChannels } from "./actions";
import { useSaving } from "@/components/admin/useSaving";

const btn =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50";

/** 채널 주소 4칸(네이버 플레이스 · 네이버 블로그 · 유튜브 · 당근). 그 서비스의 주소만 받는다 */
export function ChannelsEditor({ initial }: { initial: Channels }) {
  const id = useId();
  const [values, setValues] = useState<Record<ChannelKey, string>>(
    Object.fromEntries(CHANNEL_FIELDS.map((f) => [f.key, initial[f.key] ?? ""])) as Record<ChannelKey, string>,
  );
  const [errors, setErrors] = useState<Partial<Record<ChannelKey, string>>>({});
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [saves, setSaves] = useState(0);
  const [pending, run] = useSaving();

  const save = () => {
    setMessage(null);
    void run(async () => {
      const r = await saveChannels(values);
      if (r.ok) {
        setSaves((n) => n + 1);
        setErrors({});
        setValues(Object.fromEntries(CHANNEL_FIELDS.map((f) => [f.key, r.saved[f.key] ?? ""])) as Record<ChannelKey, string>);
        setMessage({ tone: "ok", text: "저장했습니다. 푸터와 검색 정보에 바로 반영됩니다." });
      } else {
        setErrors(r.errors);
        setMessage({ tone: "error", text: r.error ?? "고칠 칸이 있습니다. 칸 아래 안내를 봐 주세요." });
      }
    });
  };

  return (
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby={`${id}-h`} data-channels-editor data-channels-saves={saves}>
      <h2 id={`${id}-h`} className="text-base font-extrabold text-slate-900">
        채널 주소
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        넣은 주소는 푸터의 인스타그램 옆과 검색 엔진용 정보(sameAs)에 들어갑니다. 빈 칸은 나오지 않습니다.
      </p>
      <div className="mt-4 space-y-4">
        {CHANNEL_FIELDS.map((f) => {
          const inputId = `${id}-${f.key}`;
          const err = errors[f.key];
          return (
            <div key={f.key} data-channel-field={f.key}>
              <label htmlFor={inputId} className="text-xs font-semibold text-slate-600">
                {f.label}
              </label>
              <input
                id={inputId}
                type="url"
                inputMode="url"
                autoComplete="off"
                value={values[f.key]}
                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                placeholder="https://"
                aria-invalid={err ? true : undefined}
                aria-describedby={`${inputId}-hint`}
                className={`mt-1 block min-h-11 w-full rounded-lg border bg-white px-3 text-base text-slate-900 sm:text-sm ${err ? "border-live" : "border-input-border"}`}
              />
              <p id={`${inputId}-hint`} className={`mt-1 text-xs ${err ? "font-semibold text-live" : "text-slate-600"}`}>
                {err ?? `받는 주소: ${f.hosts.join(" · ")}`}
              </p>
            </div>
          );
        })}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" className={`${btn} bg-brand-600 text-white hover:bg-brand-700`} disabled={pending} onClick={save} data-channels-save>
          채널 주소 저장
        </button>
        <p role="status" aria-live="polite" className="min-h-5 text-sm font-semibold">
          {message && <span className={message.tone === "ok" ? "text-success" : "text-live"}>{message.text}</span>}
        </p>
      </div>
    </section>
  );
}
