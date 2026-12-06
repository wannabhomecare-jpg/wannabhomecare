import type { Metadata } from "next";
import { assertAdmin } from "@/lib/auth";
import { getInstagramAdmin } from "@/lib/instagram/service";
import { InstagramPanel } from "./InstagramPanel";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "인스타그램" };

/** 사이트 설정 › 인스타그램(Phase 5). 토큰은 화면에 보내지 않는다(상태 · 계정 이름 · 시각 · 게시물 미리보기만) */
export default async function AdminInstagramPage() {
  await assertAdmin();
  const state = await getInstagramAdmin();
  return (
    <>
      <header>
        <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">인스타그램</h1>
        <p className="mt-1 text-sm text-slate-600">메인 화면에 @wannab.homecare 의 최신 게시물 9개를 보여 줍니다. 하루 한 번 새로 가져옵니다.</p>
      </header>
      <InstagramPanel initial={state} />
    </>
  );
}
