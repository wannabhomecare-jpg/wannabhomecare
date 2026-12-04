import { assertAdmin } from "@/lib/auth";
import { getBeforeAfter, getServices } from "@/lib/site-content";
import { BeforeAfterManager } from "./BeforeAfterManager";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ saved?: string }> };

export default async function AdminBeforeAfterPage({ searchParams }: Props) {
  await assertAdmin();
  const { saved } = await searchParams;
  const [items, services] = await Promise.all([getBeforeAfter(), getServices()]);
  return (
    <>
      <header>
        <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">전·후 사진</h1>
        <p className="mt-1 text-sm text-slate-600">
          카테고리 화면의 &apos;전·후 사진&apos; 블록에 나옵니다. 새 짝은 &apos;숨김&apos;으로 저장되니 확인한 뒤 공개를 켜 주세요.
        </p>
      </header>
      <p role="note" className="mt-4 rounded-xl border-2 border-brand-600 bg-brand-50 px-4 py-3 text-[15px] font-extrabold text-brand-900">
        같은 자리·같은 각도에서, 휴대폰을 가로로 들고 찍은 전·후 사진이 가장 좋습니다.
      </p>
      <BeforeAfterManager initial={items} services={services.map((s) => ({ key: s.key, name: s.name }))} saved={saved} />
    </>
  );
}
