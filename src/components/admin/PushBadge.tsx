import { PUSH_STATUS_LABEL, type PushStatus } from "@/lib/push/config";

const STYLE: Record<PushStatus, string> = {
  sent: "border-transparent bg-success-bg text-success",
  "not-sent": "border-slate-300 bg-white text-slate-700",
  "no-devices": "border-slate-300 bg-white text-slate-700",
  unconfigured: "border-dashed border-slate-300 bg-slate-50 text-slate-600",
};

/** 휴대폰 알림 상태(글자가 함께 있어 색만으로 구분하지 않는다) */
export function PushBadge({ status }: { status: PushStatus }) {
  return (
    <span
      data-push-badge={status}
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${STYLE[status]}`}
    >
      휴대폰 {PUSH_STATUS_LABEL[status]}
    </span>
  );
}
