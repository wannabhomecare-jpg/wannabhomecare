/** '실제 문의 아님'으로 표시한 견적(Phase 7c). 글자가 있어 색만으로 구분하지 않는다 */
export function NotRealBadge() {
  return (
    <span
      data-not-real-badge
      className="inline-flex items-center rounded-full border border-slate-400 bg-slate-100 px-2 py-0.5 text-[11px] font-bold whitespace-nowrap text-slate-700"
    >
      실제 문의 아님
    </span>
  );
}
