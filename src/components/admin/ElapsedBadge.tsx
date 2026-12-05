import { Clock } from "@/components/icons";
import { elapsed } from "@/lib/leads";

/**
 * 견적접수(연락 전) 문의의 '접수 후 12분 · 3시간 · 2일'.
 * 30분부터 파란 바탕, 3시간부터 빨간 바탕으로 더 눈에 띄게 한다. 서버에서 그린 시각 기준이다.
 */
export function ElapsedBadge({ createdAt, now }: { createdAt: string; now?: Date }) {
  const { label, urgency } = elapsed(createdAt, now);
  const tone =
    urgency === "late"
      ? "rounded-full bg-live px-2 py-0.5 font-bold text-white"
      : urgency === "soon"
        ? "rounded-full bg-brand-100 px-2 py-0.5 font-bold text-brand-900"
        : "text-slate-600";
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap text-xs ${tone}`} data-elapsed={urgency}>
      {urgency !== "normal" && <Clock size={12} aria-hidden />}
      {label}
    </span>
  );
}
