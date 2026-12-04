import { assertAdmin } from "@/lib/auth";
import { getServices } from "@/lib/site-content";
import { NewPairWizard } from "./NewPairWizard";

export const dynamic = "force-dynamic";

export default async function AdminBeforeAfterNewPage() {
  await assertAdmin();
  const services = await getServices();
  return (
    <>
      <header>
        <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">새 짝 만들기</h1>
        <p className="mt-1 text-sm text-slate-600">전 사진과 후 사진을 같은 틀에 맞춰 같은 크기로 저장합니다. 옮기기 · 확대 · 돌리기만 합니다.</p>
      </header>
      <p role="note" className="mt-4 rounded-xl border-2 border-brand-600 bg-brand-50 px-4 py-3 text-[15px] font-extrabold text-brand-900">
        같은 자리·같은 각도에서, 휴대폰을 가로로 들고 찍은 전·후 사진이 가장 좋습니다.
      </p>
      <NewPairWizard services={services.map((s) => ({ key: s.key, name: s.name }))} />
    </>
  );
}
