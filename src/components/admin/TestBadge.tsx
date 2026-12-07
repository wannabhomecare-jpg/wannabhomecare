/** 시험 번호(010-0000-0000)로 들어온 접수 표시(Phase 4h). 글자가 있어 색만으로 구분하지 않는다 */
export function TestBadge() {
  return (
    <span
      data-test-badge
      className="inline-flex items-center rounded-full border border-dashed border-slate-400 bg-slate-50 px-2 py-0.5 text-[11px] font-bold whitespace-nowrap text-slate-700"
    >
      시험
    </span>
  );
}
