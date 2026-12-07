import Link from "next/link";
import { assertAdmin } from "@/lib/auth";
import { getServices } from "@/lib/site-content";
import { CaseEditor } from "../CaseEditor";

export const dynamic = "force-dynamic";

/** 새 작업 사례: 사진 → 서비스 · 지역 → 제목 · 설명 → 확인 → 임시 저장 · 공개하기 */
export default async function NewCasePage() {
  await assertAdmin();
  const services = await getServices();
  return (
    <>
      <header>
        <Link href="/admin/cases" className="text-sm font-semibold text-brand-700 hover:underline max-md:inline-flex max-md:min-h-11 max-md:items-center">
          ← 작업 사례
        </Link>
        <h1 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">새 작업 사례</h1>
      </header>
      <CaseEditor initial={null} services={services.map((s) => ({ key: s.key, name: s.name }))} />
    </>
  );
}
