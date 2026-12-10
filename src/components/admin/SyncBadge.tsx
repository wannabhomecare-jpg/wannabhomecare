import { CHANNEL_STATE_LABEL, type ChannelState } from "@/lib/sync/core";

const STYLE: Record<ChannelState, string> = {
  done: "border-transparent bg-success-bg text-success",
  failed: "border-live text-live bg-white",
  pending: "border-slate-300 bg-white text-slate-700",
  unconfigured: "border-dashed border-slate-300 bg-slate-50 text-slate-600",
  skipped: "border-dashed border-slate-300 bg-slate-50 text-slate-600",
};

/** 시트·메일 상태(글자가 함께 있어 색만으로 구분하지 않는다) */
export function SyncBadge({ label, state }: { label: string; state: ChannelState }) {
  return (
    <span
      data-sync-badge={`${label}:${state}`}
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${STYLE[state]}`}
    >
      {label} {CHANNEL_STATE_LABEL[state]}
    </span>
  );
}
