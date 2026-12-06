import { assertAdmin } from "@/lib/auth";
import { getMetaPixelSettings } from "@/lib/site-content";
import { PixelForm } from "./PixelForm";

export const dynamic = "force-dynamic";

/** 사이트 설정 › 광고 픽셀(Phase 4e). 숫자 ID 와 켜기 · 끄기만 둔다 */
export default async function AdminPixelPage() {
  await assertAdmin();
  const settings = await getMetaPixelSettings();
  return (
    <>
      <header>
        <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">광고 픽셀</h1>
        <p className="mt-1 text-sm text-slate-600">메타(페이스북 · 인스타그램) 광고의 성과를 재는 메타 픽셀을 켜고 끕니다. 숫자 ID만 넣습니다.</p>
      </header>
      <PixelForm initial={settings} />
      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-700 shadow-sm" aria-labelledby="pixel-info">
        <h2 id="pixel-info" className="text-base font-extrabold text-slate-900">
          이렇게 움직입니다
        </h2>
        <ul className="mt-2 list-disc space-y-1 pl-5" data-pixel-info>
          <li>공개 화면에서만 불러옵니다. 관리자 화면 · 미리보기 · 자동화 도구 · 검색 로봇에서는 불러오지 않습니다.</li>
          <li>보내는 것은 화면 보기(PageView)와 견적 접수 완료(Lead)입니다. Lead 에는 고르신 서비스 이름만 넣습니다.</li>
          <li>성함 · 연락처 · 주소 · 평수 · 요청 내용 · 사진은 보내지 않습니다.</li>
          <li>메타 이벤트 관리자의 &apos;테스트 이벤트&apos;에서 들어오는지 볼 수 있습니다.</li>
        </ul>
      </section>
    </>
  );
}
