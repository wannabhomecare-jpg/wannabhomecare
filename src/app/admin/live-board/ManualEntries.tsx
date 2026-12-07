"use client";

import { useId, useState } from "react";
import { useSaving } from "@/components/admin/useSaving";
import { RegionStepPicker } from "@/components/landing/RegionStepPicker";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { boardServiceLabel, CLEAN_TYPES, QUOTE_SERVICE_LABEL, QUOTE_SERVICES } from "@/lib/quote";
import { boardCountsLine } from "@/lib/live-board";
import {
  checkManualEntry,
  inBoardWindow,
  isoToKstLocal,
  MANUAL_CHANNEL_LABEL,
  MANUAL_CHANNELS,
  MANUAL_GUIDE,
  manualWhenText,
  receivedBounds,
  type ManualChannel,
  type ManualEntryRow,
  type ManualErrors,
  type ManualField,
} from "@/lib/board-manual";
import { STATUS_LABEL, STATUS_ORDER, type RequestStatus } from "@/types/database";
import { deleteManualEntry, saveManualEntry } from "./manual-actions";

type Form = { service: string; cleanType: string; sido: string; sigungu: string; surname: string; receivedAt: string; status: string; channel: string };
const EMPTY: Form = { service: "", cleanType: "", sido: "", sigungu: "", surname: "", receivedAt: "", status: "", channel: "" };

const lbl = "text-[13px] font-semibold text-slate-700";
const fieldBase = "mt-1 block min-h-12 w-full rounded-xl border bg-white px-3 text-base text-slate-900";
const btn = "inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl px-5 py-2 text-[15px] font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50";
const smallBtn = "inline-flex min-h-11 items-center justify-center rounded-lg px-3 text-sm font-bold transition-colors disabled:opacity-50";

const byNewest = (a: ManualEntryRow, b: ManualEntryRow) => Date.parse(b.received_at) - Date.parse(a.received_at);

/**
 * 실제 접수 직접 넣기(Phase 4h 3단계) — 한 줄씩 넣기 · 고치기 · 지우기.
 * 한 번에 한 줄씩만 넣는다(묶어 넣거나 대신 채우는 단추가 없다). 받은 시각은 기본값 없이 직접 고른다.
 * 저장은 useSaving 으로 — 저장 함수가 답하면 바로 풀리고, 목록은 저장 함수가 돌려준 줄로 바꾼다.
 */
export function ManualEntries({ initial, siteCount, fillDemo, nowIso }: { initial: ManualEntryRow[]; siteCount: number; fillDemo: boolean; nowIso: string }) {
  const uid = useId();
  const [rows, setRows] = useState<ManualEntryRow[]>(() => [...initial].sort(byNewest));
  const [form, setForm] = useState<Form>(EMPTY);
  const [editing, setEditing] = useState<string | null>(null);
  const [errors, setErrors] = useState<ManualErrors>({});
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [bounds, setBounds] = useState(() => receivedBounds(new Date(nowIso)));
  const [saving, run] = useSaving();

  const now = new Date(nowIso);
  const manualCount = rows.filter((r) => inBoardWindow(r.received_at, now)).length;
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));
  const fieldCls = (k: ManualField) => `${fieldBase} ${errors[k] ? "border-live" : "border-slate-300"}`;
  const errId = (k: ManualField) => (errors[k] ? `${uid}-${k}-err` : undefined);
  const err = (k: ManualField) =>
    errors[k] ? (
      <p id={`${uid}-${k}-err`} className="mt-1 text-[13px] font-semibold text-live" data-manual-error={k}>
        {errors[k]}
      </p>
    ) : null;

  function reset() {
    setForm(EMPTY);
    setEditing(null);
    setErrors({});
  }

  function startEdit(r: ManualEntryRow) {
    setEditing(r.id);
    setErrors({});
    setMessage(null);
    setForm({
      service: r.service,
      cleanType: r.clean_type ?? "",
      sido: r.sido,
      sigungu: r.sigungu,
      surname: r.surname,
      receivedAt: isoToKstLocal(r.received_at),
      status: r.status,
      channel: r.channel,
    });
  }

  function submit() {
    setMessage(null);
    const input = { ...form, cleanType: form.service === "clean" ? form.cleanType : "" };
    // 화면에서 먼저 확인(서버도 같은 규칙으로 다시 확인한다)
    const checked = checkManualEntry(input, new Date());
    if (!checked.ok) {
      setErrors(checked.errors);
      return;
    }
    setErrors({});
    const id = editing;
    void run(async () => {
      const r = await saveManualEntry(id, input).catch(() => ({ ok: false as const, error: "저장하지 못했습니다. 잠시 뒤 다시 해 주세요." }));
      if (!r.ok) {
        if ("errors" in r && r.errors) setErrors(r.errors);
        setMessage({ tone: "error", text: ("error" in r && r.error) || "칸을 다시 확인해 주세요." });
        return;
      }
      setRows((prev) => [...prev.filter((x) => x.id !== r.row.id), r.row].sort(byNewest));
      reset();
      setMessage({ tone: "ok", text: id ? "고친 내용을 저장했습니다. 메인 목록에 곧 반영됩니다." : "넣었습니다. 메인 목록에 곧 보입니다." });
    });
  }

  function remove(r: ManualEntryRow) {
    if (!window.confirm(`${manualWhenText(r.received_at)} ${r.surname}○○ 줄을 지울까요? 메인 목록에서도 빠집니다.`)) return;
    setMessage(null);
    void run(async () => {
      const res = await deleteManualEntry(r.id).catch(() => ({ ok: false, error: "지우지 못했습니다. 잠시 뒤 다시 해 주세요." }));
      if (!res.ok) {
        setMessage({ tone: "error", text: res.error ?? "지우지 못했습니다. 잠시 뒤 다시 해 주세요." });
        return;
      }
      setRows((prev) => prev.filter((x) => x.id !== r.id));
      if (editing === r.id) reset();
      setMessage({ tone: "ok", text: "지웠습니다." });
    });
  }

  return (
    <div data-manual-entries>
      <p className="rounded-xl bg-brand-50 px-4 py-3 text-sm font-bold text-brand-900" data-manual-guide>
        {MANUAL_GUIDE}
      </p>
      <p className="mt-3 text-sm font-bold text-slate-900" data-board-real-counts={`${siteCount}/${manualCount}`}>
        {boardCountsLine({ site: siteCount, manual: manualCount, fillDemo })}
      </p>
      <p className="mt-1 text-xs text-slate-600">최근 60일 안의 접수만 셉니다. 메인 목록에는 가린 이름(예: 김○○) · 시/구 · 서비스 · 상태 · 받은 시각만 보입니다.</p>

      <form
        className="mt-5 grid gap-4 rounded-2xl border border-slate-200 p-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        data-manual-form={editing ? "edit" : "new"}
      >
        <p className="text-base font-extrabold text-slate-900">{editing ? "고치기" : "새로 넣기"}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={`${uid}-service`} className={lbl}>
              서비스
            </label>
            <select
              id={`${uid}-service`}
              value={form.service}
              onChange={(e) => set({ service: e.target.value, cleanType: e.target.value === "clean" ? form.cleanType : "" })}
              className={fieldCls("service")}
              aria-invalid={errors.service ? true : undefined}
              aria-describedby={errId("service")}
              data-manual-service
            >
              <option value="">골라 주세요</option>
              {QUOTE_SERVICES.map((s) => (
                <option key={s} value={s}>
                  {QUOTE_SERVICE_LABEL[s]}
                </option>
              ))}
            </select>
            {err("service")}
          </div>
          {form.service === "clean" && (
            <div>
              <label htmlFor={`${uid}-clean`} className={lbl}>
                청소 형태(고르지 않으면 &apos;청소&apos;)
              </label>
              <select
                id={`${uid}-clean`}
                value={form.cleanType}
                onChange={(e) => set({ cleanType: e.target.value })}
                className={fieldCls("cleanType")}
                aria-invalid={errors.cleanType ? true : undefined}
                aria-describedby={errId("cleanType")}
                data-manual-clean-type
              >
                <option value="">고르지 않음</option>
                {CLEAN_TYPES.map((c) => (
                  <option key={c.label} value={c.label}>
                    {c.label}
                  </option>
                ))}
              </select>
              {err("cleanType")}
            </div>
          )}
        </div>

        <div>
          <p className={lbl} id={`${uid}-region`}>
            지역(시/도 · 시/군/구)
          </p>
          <div className="mt-1 max-md:[&_button]:min-h-11" role="group" aria-labelledby={`${uid}-region`} data-manual-region>
            <RegionStepPicker
              sido={form.sido}
              sigungu={form.sigungu}
              onChange={(v) => set({ sido: v.sido ?? "", sigungu: v.sigungu ?? "" })}
              invalid={Boolean(errors.region)}
              errorId={errId("region")}
            />
          </div>
          {err("region")}
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor={`${uid}-surname`} className={lbl}>
              성(한 글자)
            </label>
            <input
              id={`${uid}-surname`}
              type="text"
              autoComplete="off"
              maxLength={2}
              placeholder="예: 김"
              value={form.surname}
              onChange={(e) => set({ surname: e.target.value })}
              className={fieldCls("surname")}
              aria-invalid={errors.surname ? true : undefined}
              aria-describedby={errId("surname") ?? `${uid}-surname-hint`}
              data-manual-surname
            />
            {err("surname") ?? (
              <p id={`${uid}-surname-hint`} className="mt-1 text-[13px] text-slate-600">
                목록에는 &apos;김○○&apos;처럼 보입니다.
              </p>
            )}
          </div>
          <div>
            <label htmlFor={`${uid}-received`} className={lbl}>
              받은 날짜와 시각
            </label>
            <input
              id={`${uid}-received`}
              type="datetime-local"
              min={bounds.min}
              max={bounds.max}
              value={form.receivedAt}
              onFocus={() => setBounds(receivedBounds(new Date()))}
              onChange={(e) => set({ receivedAt: e.target.value })}
              className={fieldCls("receivedAt")}
              aria-invalid={errors.receivedAt ? true : undefined}
              aria-describedby={errId("receivedAt")}
              data-manual-received
            />
            {err("receivedAt")}
          </div>
          <div>
            <label htmlFor={`${uid}-status`} className={lbl}>
              상태
            </label>
            <select
              id={`${uid}-status`}
              value={form.status}
              onChange={(e) => set({ status: e.target.value })}
              className={fieldCls("status")}
              aria-invalid={errors.status ? true : undefined}
              aria-describedby={errId("status")}
              data-manual-status
            >
              <option value="">골라 주세요</option>
              {STATUS_ORDER.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
            {err("status")}
          </div>
        </div>

        <div className="sm:max-w-xs">
          <label htmlFor={`${uid}-channel`} className={lbl}>
            받은 경로(관리자만 봅니다)
          </label>
          <select
            id={`${uid}-channel`}
            value={form.channel}
            onChange={(e) => set({ channel: e.target.value })}
            className={fieldCls("channel")}
            aria-invalid={errors.channel ? true : undefined}
            aria-describedby={errId("channel")}
            data-manual-channel
          >
            <option value="">골라 주세요</option>
            {MANUAL_CHANNELS.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          {err("channel")}
        </div>

        <div className="grid gap-2 sm:flex sm:flex-wrap">
          <button type="submit" className={`${btn} bg-brand-600 text-white hover:bg-brand-700`} disabled={saving} data-manual-save>
            {editing ? "고친 내용 저장" : "넣기"}
          </button>
          {editing && (
            <button type="button" className={`${btn} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`} disabled={saving} onClick={reset} data-manual-cancel>
              고치기 그만두기
            </button>
          )}
        </div>
        <p role="status" aria-live="polite" className="min-h-5 text-sm font-semibold" data-manual-message>
          {saving ? <span className="text-slate-700">저장하는 중…</span> : message && <span className={message.tone === "ok" ? "text-success" : "text-live"}>{message.text}</span>}
        </p>
      </form>

      <h3 className="mt-6 text-base font-extrabold text-slate-900">직접 넣은 접수 {rows.length}건</h3>
      {rows.length === 0 ? (
        <p className="mt-2 rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-600" data-manual-empty>
          아직 직접 넣은 접수가 없습니다.
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-slate-100 rounded-2xl border border-slate-200" data-manual-list>
          {rows.map((r) => {
            const shown = inBoardWindow(r.received_at, now);
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-sm" data-manual-row={r.id} data-manual-shown={shown ? "true" : "false"}>
                <span className="text-slate-600">{manualWhenText(r.received_at)}</span>
                <span className="font-bold text-slate-900">{r.surname}○○</span>
                <span className="text-slate-700">
                  {r.sido} {r.sigungu}
                </span>
                <span className="text-slate-700">{boardServiceLabel(r.service, r.clean_type)}</span>
                <StatusBadge status={r.status as RequestStatus} />
                <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700" title="받은 경로(관리자만 봅니다)">
                  {MANUAL_CHANNEL_LABEL[r.channel as ManualChannel] ?? "기타"}
                </span>
                {!shown && <span className="text-xs text-slate-600">60일이 지나 메인 목록에서 빠졌습니다</span>}
                <span className="ml-auto flex gap-2">
                  <button type="button" className={`${smallBtn} bg-slate-100 text-slate-800 hover:bg-slate-200`} disabled={saving} onClick={() => startEdit(r)} data-manual-edit>
                    고치기
                  </button>
                  <button type="button" className={`${smallBtn} bg-slate-100 text-live hover:bg-slate-200`} disabled={saving} onClick={() => remove(r)} data-manual-delete>
                    지우기
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
