import Link from "next/link";
import { assertAdmin } from "@/lib/auth";
import { CATEGORIES, isCategorySlug } from "@/content/categories";
import { listTextFields } from "@/lib/category-text";
import { getCategoryTextOverrides, getServices } from "@/lib/site-content";
import { CategoryTextEditor } from "./CategoryTextEditor";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ c?: string }> };

export default async function AdminCategoriesPage({ searchParams }: Props) {
  await assertAdmin();
  const { c } = await searchParams;
  const services = await getServices();
  const slug = c && isCategorySlug(c) ? c : services[0].key;
  const overrides = await getCategoryTextOverrides(slug);
  const fields = listTextFields(CATEGORIES[slug]);
  const name = services.find((s) => s.key === slug)?.name ?? CATEGORIES[slug].name;

  return (
    <>
      <header>
        <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">카테고리 문구</h1>
        <p className="mt-1 text-sm text-slate-600">
          카테고리 화면의 글자를 고칩니다. 비우거나 [처음 문구로]를 누르면 처음 문구로 돌아갑니다.
          저장하면 화면에 바로 반영됩니다.
        </p>
      </header>

      <nav aria-label="카테고리" className="mt-6 flex flex-wrap gap-2">
        {services.map((s) => (
          <Link
            key={s.key}
            href={`/admin/categories?c=${s.key}`}
            aria-current={s.key === slug ? "page" : undefined}
            className={`rounded-full border px-4 py-2 text-sm font-bold max-md:inline-flex max-md:min-h-11 max-md:items-center ${s.key === slug ? "border-brand-600 bg-brand-600 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"}`}
          >
            {s.name}
          </Link>
        ))}
      </nav>

      <div className="mt-6">
        <CategoryTextEditor
          key={slug}
          slug={slug}
          name={name}
          fields={fields}
          overrides={overrides}
        />
      </div>
    </>
  );
}
