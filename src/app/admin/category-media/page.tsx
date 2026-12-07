import Link from "next/link";
import { assertAdmin } from "@/lib/auth";
import { CATEGORIES, isCategorySlug } from "@/content/categories";
import { resolveHeroMedia } from "@/lib/category-media";
import { applyMediaOverrides, listMediaSlots } from "@/lib/category-media-overrides";
import { applyTextOverrides } from "@/lib/category-text";
import { getCategoryMediaOverrides, getCategoryTextOverrides, getServices, siteMediaBase } from "@/lib/site-content";
import { CategoryMediaManager, type SlotView } from "./CategoryMediaManager";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ c?: string }> };

export default async function AdminCategoryMediaPage({ searchParams }: Props) {
  await assertAdmin();
  const { c } = await searchParams;
  const services = await getServices();
  const slug = c && isCategorySlug(c) ? c : services[0].key;
  const [textOv, media] = await Promise.all([getCategoryTextOverrides(slug), getCategoryMediaOverrides(slug)]);
  // 지금 화면과 같은 내용(문구 고친 것 + 올린 사진)
  const effective = applyMediaOverrides(applyTextOverrides(CATEGORIES[slug], textOv), media, siteMediaBase());
  const slots: SlotView[] = listMediaSlots(effective).map((s) => {
    let current = s.base ? { src: s.base.src, alt: s.base.alt, kind: s.base.kind } : null;
    if (s.group === "hero") {
      const h = resolveHeroMedia(effective.hero, services);
      current = h.type === "image" ? { src: h.src, alt: h.alt, kind: h.kind } : null;
    }
    return {
      path: s.path,
      group: s.group,
      label: s.label,
      crop: s.crop,
      realOnly: s.realOnly,
      status: media[s.path] ? "uploaded" : s.base ? "default" : "icon",
      current,
    };
  });

  return (
    <>
      <header>
        <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">카테고리 사진</h1>
        <p className="mt-1 text-sm text-slate-600">카테고리 화면의 사진을 바꿉니다. 저장하면 1분 안에 화면에 반영됩니다. [처음 사진으로]를 누르면 처음 사진으로 돌아갑니다.</p>
      </header>

      <div role="note" className="mt-4 grid gap-1 rounded-xl border-2 border-brand-600 bg-brand-50 px-4 py-3 text-[15px] font-extrabold text-brand-900">
        <p>얼굴, 차량 번호, 동·호수, 택배 송장, 서류가 보이지 않는 사진만 올려 주세요.</p>
        <p>작업 과정과 청소 범위에는 실제 현장 사진만 올립니다. 작업 과정은 한 집에서 순서대로 찍은 사진으로 맞춰 주세요.</p>
      </div>

      <nav aria-label="카테고리" className="mt-6 flex flex-wrap gap-2">
        {services.map((s) => (
          <Link
            key={s.key}
            href={`/admin/category-media?c=${s.key}`}
            aria-current={s.key === slug ? "page" : undefined}
            className={`rounded-full border px-4 py-2 text-sm font-bold max-md:inline-flex max-md:min-h-11 max-md:items-center ${s.key === slug ? "border-brand-600 bg-brand-600 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"}`}
          >
            {s.name}
          </Link>
        ))}
      </nav>

      <div className="mt-6">
        <CategoryMediaManager key={slug} slug={slug} slots={slots} />
      </div>
    </>
  );
}
