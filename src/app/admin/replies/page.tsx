import type { Metadata } from "next";
import { assertAdmin } from "@/lib/auth";
import { getReplyTemplates } from "@/lib/site-content";
import { RepliesEditor } from "./RepliesEditor";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "답장 문구" };

export default async function AdminRepliesPage() {
  await assertAdmin();
  const { templates, customized } = await getReplyTemplates();
  return (
    <>
      <header>
        <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">답장 문구</h1>
        <p className="mt-1 text-sm text-slate-600">견적 상세에서 &apos;문자 보내기&apos;를 누르면 고른 문구가 문자 앱에 채워집니다.</p>
      </header>
      <RepliesEditor initial={templates} customized={customized} />
    </>
  );
}
