import Link from "next/link";
import { messagePreview } from "@/lib/quote";

/** 견적 목록 줄의 요약(Phase 4i): 함께 알아보는 견적 칩 · 사진 장수 · 요청사항 첫 30자. 있는 것만 보인다 */
export function RequestSummary({
  extras,
  photos,
  message,
}: {
  extras: readonly string[] | null | undefined;
  photos: number;
  message: string | null | undefined;
}) {
  const preview = messagePreview(message, 30);
  const list = (extras ?? []).filter(Boolean);
  if (list.length === 0 && photos === 0 && !preview) return null;
  return (
    <div className="mt-2 space-y-1.5" data-request-summary>
      {(list.length > 0 || photos > 0) && (
        <p className="flex flex-wrap items-center gap-1.5 text-xs">
          {list.length > 0 && (
            <span className="rounded-full bg-brand-50 px-2 py-0.5 font-semibold text-brand-800" data-chip="together">
              함께: {list.join(" · ")}
            </span>
          )}
          {photos > 0 && (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-700" data-chip="photos">
              사진 {photos}장
            </span>
          )}
        </p>
      )}
      {preview && (
        <p className="text-xs text-slate-600" data-preview>
          {preview}
        </p>
      )}
    </div>
  );
}

/** 줄 오른쪽 '자세히 ›' — 누르는 곳 40px 이상 */
export function DetailLink({ id }: { id: string }) {
  return (
    <Link
      href={`/admin/requests/${id}`}
      className="inline-flex min-h-11 min-w-11 items-center justify-center whitespace-nowrap rounded-lg px-2 text-sm font-semibold text-brand-700 hover:bg-brand-50 hover:underline"
      data-detail-link
    >
      자세히 ›
    </Link>
  );
}
