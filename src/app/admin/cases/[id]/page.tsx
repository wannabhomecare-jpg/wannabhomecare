import Link from "next/link";
import { notFound } from "next/navigation";
import { assertAdmin } from "@/lib/auth";
import { getAdminCase } from "@/lib/cases-store";
import { casePhotoUrl } from "@/lib/cases-view";
import { getServices } from "@/lib/site-content";
import { CaseEditor } from "../CaseEditor";

export const dynamic = "force-dynamic";

/** 작업 사례 고치기 · 공개 · 비공개 · 지우기 */
export default async function EditCasePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  await assertAdmin();
  const [{ id }, { saved }] = await Promise.all([params, searchParams]);
  const [c, services] = await Promise.all([getAdminCase(id), getServices()]);
  if (!c) notFound();
  return (
    <>
      <header>
        <Link href="/admin/cases" className="text-sm font-semibold text-brand-700 hover:underline max-md:inline-flex max-md:min-h-11 max-md:items-center">
          ← 작업 사례
        </Link>
        <h1 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">작업 사례 고치기</h1>
      </header>
      <CaseEditor
        initial={{
          id: c.id,
          no: c.no,
          published: c.published,
          service: c.service,
          sido: c.sido,
          sigungu: c.sigungu,
          areaLabel: c.area_label ?? "",
          building: c.building ?? "",
          workMonth: c.work_month ?? "",
          title: c.title,
          body: c.body ?? "",
          photos: c.photos.map((p) => ({ path: p.path, width: p.width, height: p.height, kind: p.kind, url: casePhotoUrl(p.path) })),
        }}
        services={services.map((s) => ({ key: s.key, name: s.name }))}
        savedNotice={saved === "published" || saved === "draft" ? saved : null}
      />
    </>
  );
}
