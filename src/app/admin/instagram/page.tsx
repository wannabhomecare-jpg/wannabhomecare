import type { Metadata } from "next";
import { assertAdmin } from "@/lib/auth";
import { readLastAutoSync } from "@/lib/cron/record";
import { attemptLines, lastAttempt } from "@/lib/instagram/attempts";
import { getInstagramAdmin } from "@/lib/instagram/service";
import { readAttempts } from "@/lib/instagram/store";
import { getManualAdmin } from "@/lib/instagram/manual-service";
import { InstagramPanel } from "./InstagramPanel";
import { ManualPosts } from "./ManualPosts";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "인스타그램" };

/**
 * 사이트 설정 › 인스타그램(Phase 5). 토큰은 화면에 보내지 않는다(상태 · 계정 이름 · 시각 · 게시물 미리보기만).
 * Phase 4g: 마지막 연결 시도(쉬운 말) · 최근 기록, [게시물 직접 올리기](메타 연결이 늦어질 때).
 * Phase 7b: 마지막 자동 가져오기(매일 아침 Cron) 시각 · 결과 한 줄.
 */
export default async function AdminInstagramPage() {
  await assertAdmin();
  const [state, rows, manual, auto] = await Promise.all([getInstagramAdmin(), readAttempts(20), getManualAdmin(), readLastAutoSync()]);
  const attempts = { last: lastAttempt(rows), recent: attemptLines(rows, 8) };
  return (
    <>
      <header>
        <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">인스타그램</h1>
        <p className="mt-1 text-sm text-slate-600">메인 화면에 @wannab.homecare 의 최신 게시물 9개를 보여 줍니다. 하루 한 번 새로 가져옵니다.</p>
      </header>
      <InstagramPanel initial={state} attempts={attempts} auto={auto} />
      <ManualPosts initial={manual} />
    </>
  );
}
