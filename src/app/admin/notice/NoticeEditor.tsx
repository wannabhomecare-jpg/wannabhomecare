"use client";

import { useId, useRef, useState } from "react";
import { AlertCircle } from "@/components/icons";
import {
  NOTICE_MAX,
  NOTICE_RISKY_MESSAGE,
  charCount,
  noticeState,
  oneLine,
  type NoticeBar,
  type NoticeLink,
} from "@/lib/notice";
import { saveNoticeBar } from "./actions";
import { useSaving } from "@/components/admin/useSaving";

const btn =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50";
const field = "mt-1 block min-h-11 w-full rounded-lg border border-input-border bg-white px-3 text-base text-slate-900 sm:text-sm";

/** '2026-12-10' → '12월 10일' */
const md = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;

function stateLine(n: NoticeBar | null, today: string): string {
  // 오늘(한국 날짜)은 서버가 준 값으로 정한다(화면을 그릴 때 시계를 읽지 않는다)
  const s = noticeState(n, new Date(`${today}T12:00:00+09:00`));
  if (s === "none") return "아직 저장한 띠가 없습니다. 공개 화면에 아무것도 나오지 않습니다.";
  if (s === "off" || s === "empty") return "꺼져 있습니다. 공개 화면에 나오지 않습니다.";
  if (s === "before") return `${md(n!.start!)}부터 공개 화면에 보입니다.`;
  if (s === "ended") return "끝나는 날이 지나 공개 화면에 보이지 않습니다.";
  return n!.end ? `지금 공개 화면에 보입니다. ${md(n!.end)}까지 보입니다.` : "지금 공개 화면에 보입니다. 끝나는 날이 없습니다.";
}

export function NoticeEditor({
  initial,
  services,
  hasTel,
  hasKakao,
  today,
}: {
  initial: NoticeBar | null;
  services: { slug: string; name: string }[];
  hasTel: boolean;
  hasKakao: boolean;
  today: string;
}) {
  const id = useId();
  const textRef = useRef<HTMLInputElement>(null);
  const [enabled, setEnabled] = useState(initial?.enabled ?? false);
  const [text, setText] = useState(initial?.text ?? "");
  const [link, setLink] = useState<string>(initial?.link ?? "none");
  const [startDay, setStartDay] = useState(initial?.start ?? "");
  const [endDay, setEndDay] = useState(initial?.end ?? "");
  const [saved, setSaved] = useState<NoticeBar | null>(initial);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [confirmWords, setConfirmWords] = useState<string[] | null>(null);
  const [pending, run] = useSaving();
  const count = charCount(oneLine(text));

  const save = (confirmed: boolean) => {
    // 지난 저장의 안내는 누르자마자 지운다(전환 안에서 지우면 저장이 끝날 때까지 남아 있다)
    setMessage(null);
    void run(async () => {
      const input = { enabled, text, link, start: startDay, end: endDay };
      const r = await saveNoticeBar(input, confirmed);
      if (r.ok) {
        setConfirmWords(null);
        setText(oneLine(text));
        setSaved({
          enabled,
          text: oneLine(text),
          link: link as NoticeLink,
          start: startDay || null,
          end: endDay || null,
          updatedAt: r.updatedAt,
        });
        setMessage({ tone: "ok", text: "저장했습니다. 공개 화면에 바로 반영됩니다." });
      } else if ("confirm" in r) {
        setConfirmWords(r.words);
      } else {
        setMessage({ tone: "error", text: r.error });
      }
    });
  };

  return (
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby={`${id}-h`} data-notice-editor data-notice-updated={saved?.updatedAt ?? ""}>
      <h2 id={`${id}-h`} className="text-base font-extrabold text-slate-900">
        안내 띠
      </h2>
      <p className="mt-1 text-sm text-slate-600">공개 화면 맨 위(헤더 위)에 한 줄로 보입니다. 관리자 화면에는 보이지 않습니다.</p>
      <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-800" data-notice-state>
        {stateLine(saved, today)}
      </p>

      <label className="mt-4 flex min-h-11 cursor-pointer items-center gap-3 text-sm font-bold text-slate-900">
        <input
          type="checkbox"
          role="switch"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
          className="size-5 accent-brand-600"
        />
        안내 띠 보이기
      </label>

      <div className="mt-3">
        <label htmlFor={`${id}-text`} className="text-xs font-semibold text-slate-600">
          문구 <span className="font-normal">({count}/{NOTICE_MAX}자)</span>
        </label>
        <input
          ref={textRef}
          id={`${id}-text`}
          type="text"
          value={text}
          maxLength={NOTICE_MAX}
          onChange={(e) => setText(e.target.value)}
          placeholder={`띠에 보일 문구(${NOTICE_MAX}자 이내)`}
          className={field}
          data-notice-input
        />
      </div>

      <div className="mt-3">
        <label htmlFor={`${id}-link`} className="text-xs font-semibold text-slate-600">
          누르면 갈 곳
        </label>
        <select id={`${id}-link`} value={link} onChange={(e) => setLink(e.target.value)} className={field} data-notice-link>
          <option value="none">없음(글자만)</option>
          <option value="quote">30초 무료 견적</option>
          <option value="tel" disabled={!hasTel}>
            전화
          </option>
          <option value="kakao" disabled={!hasKakao}>
            카카오톡
          </option>
          {services.map((s) => (
            <option key={s.slug} value={`cat:${s.slug}`}>
              {s.name} 화면
            </option>
          ))}
        </select>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}-start`} className="text-xs font-semibold text-slate-600">
            시작일(비워 두면 바로)
          </label>
          <input id={`${id}-start`} type="date" value={startDay} onChange={(e) => setStartDay(e.target.value)} className={field} data-notice-start />
        </div>
        <div>
          <label htmlFor={`${id}-end`} className="text-xs font-semibold text-slate-600">
            끝나는 날(비워 두면 끝없이)
          </label>
          <input id={`${id}-end`} type="date" value={endDay} onChange={(e) => setEndDay(e.target.value)} className={field} data-notice-end />
        </div>
      </div>
      <p className="mt-1 text-xs text-slate-600">날짜는 한국 시간입니다. 끝나는 날까지 보이고, 다음 날 0시가 지나면 1시간 안에 내려갑니다.</p>

      <div className="mt-4">
        <p className="text-xs font-semibold text-slate-600">미리보기</p>
        <div className="mt-1 overflow-hidden rounded-lg border border-slate-200" data-notice-preview>
          <div className="border-b border-brand-100 bg-brand-50 px-3 py-1.5 text-center text-[13px] leading-5 font-bold text-brand-900 [overflow-wrap:anywhere]">
            {oneLine(text) || <span className="font-normal text-slate-600">문구를 적으면 여기에 보입니다.</span>}
          </div>
        </div>
      </div>

      {confirmWords && (
        <div
          role="alertdialog"
          aria-labelledby={`${id}-confirm`}
          aria-describedby={`${id}-words`}
          className="mt-4 rounded-xl border border-live/40 bg-live/5 p-4"
          data-notice-confirm
        >
          <p id={`${id}-confirm`} className="flex items-start gap-2 text-sm font-bold text-slate-900">
            <AlertCircle aria-hidden size={18} className="mt-0.5 shrink-0 text-live" />
            {NOTICE_RISKY_MESSAGE}
          </p>
          <p id={`${id}-words`} className="mt-1 pl-6 text-sm text-slate-700">
            찾은 표현: {confirmWords.join(" · ")}
          </p>
          <div className="mt-3 flex flex-wrap gap-2 pl-6">
            <button type="button" className={`${btn} bg-brand-600 text-white hover:bg-brand-700`} disabled={pending} onClick={() => save(true)}>
              그래도 저장
            </button>
            <button
              type="button"
              className={`${btn} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}
              onClick={() => {
                setConfirmWords(null);
                textRef.current?.focus();
              }}
            >
              문구 고치기
            </button>
          </div>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" className={`${btn} bg-brand-600 text-white hover:bg-brand-700`} disabled={pending} onClick={() => save(false)} data-notice-save>
          안내 띠 저장
        </button>
        <p role="status" aria-live="polite" className="min-h-5 text-sm font-semibold">
          {message && <span className={message.tone === "ok" ? "text-success" : "text-live"}>{message.text}</span>}
        </p>
      </div>
    </section>
  );
}
