import Image from "next/image";
import Link from "next/link";
import { Plus } from "@/components/icons";
import { assertAdmin } from "@/lib/auth";
import { caseMetaLine } from "@/lib/cases";
import { getAdminCases } from "@/lib/cases-store";
import { casePhotoUrl } from "@/lib/cases-view";
import { getServices } from "@/lib/site-content";

export const dynamic = "force-dynamic";

const kstDate = (iso: string) => {
  const d = new Date(new Date(iso).getTime() + 9 * 60 * 60 * 1000);
  return `${d.getUTCFullYear()}. ${d.getUTCMonth() + 1}. ${d.getUTCDate()}.`;
};

/** 사이트 설정 › 작업 사례(Phase 4c 5단계): 목록 · 새 작업 사례 */
export default async function AdminCasesPage({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  await assertAdmin();
  const [{ deleted }, cases, services] = await Promise.all([searchParams, getAdminCases(), getServices()]);
  const nameOf = (key: string) => services.find((s) => s.key === key)?.name ?? key;
  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">작업 사례</h1>
          <p className="mt-1 text-sm text-slate-600">실제 작업 사진 몇 장으로 글 하나를 만듭니다. 공개한 사례만 홈페이지에 보입니다.</p>
        </div>
        <Link
          href="/admin/cases/new"
          className="inline-flex min-h-12 items-center gap-1.5 rounded-xl bg-brand-600 px-5 text-[15px] font-bold text-white hover:bg-brand-700"
          data-case-new
        >
          <Plus aria-hidden size={18} /> 새 작업 사례
        </Link>
      </header>
      {deleted && (
        <p role="status" className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-sm font-semibold text-success">
          지웠습니다.
        </p>
      )}
      {cases.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-10 text-center text-sm text-slate-600" data-case-empty>
          아직 작업 사례가 없습니다. &lsquo;새 작업 사례&rsquo;를 눌러 첫 사례를 올려 보세요.
        </p>
      ) : (
        <ul className="mt-6 grid gap-3" data-case-admin-list>
          {cases.map((c) => (
            <li key={c.id}>
              <Link
                href={`/admin/cases/${c.id}`}
                className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm hover:bg-slate-50"
                data-case-row={c.no}
                data-case-row-state={c.published ? "published" : "draft"}
              >
                <div className="relative aspect-[4/3] w-24 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                  {c.photos[0] && <Image src={casePhotoUrl(c.photos[0].path)} alt="" fill sizes="96px" className="object-cover" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-extrabold text-slate-900">{c.title}</p>
                  <p className="mt-0.5 text-[13px] text-slate-600">
                    {nameOf(c.service)} · {caseMetaLine(c)}
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-[13px]">
                    <span
                      className={`rounded-full px-2 py-0.5 font-bold ${c.published ? "bg-brand-600 text-white" : "bg-slate-200 text-slate-800"}`}
                    >
                      {c.published ? "공개" : "임시 저장"}
                    </span>
                    <span className="text-slate-600">
                      {c.published && c.published_at ? `공개 ${kstDate(c.published_at)}` : `고침 ${kstDate(c.updated_at)}`} · 사진 {c.photos.length}장
                    </span>
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
