import type { Metadata } from "next";
import Link from "next/link";
import { assertAdmin } from "@/lib/auth";
import { LiveStatusTableClient } from "@/components/landing/v2/LiveStatusTableClient";
import { BOARD_ROWS, buildDemoRows } from "@/lib/live-board";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "실시간 현황판 시연", robots: { index: false, follow: false } };

/**
 * 실시간 현황판 시연 화면(2026-12-07 팀장님 요청) — 관리자 로그인 뒤에만 보인다.
 * 실제 접수가 이어질 때 메인 첫 화면의 목록이 어떻게 보이는지 대표님께 보여 드리는 화면이다.
 * 줄이 맨 위로 들어오고(NEW · '방금') 상태가 넘어간다. 줄에는 '예시' 글자가 없다.
 * 여기 줄은 실제 접수가 아니고 DB 에 넣지 않는다. 2026-12-09 부터 메인도 같은 티커를 쓴다(목록 부품이 시연 값으로 움직임을 가르지 않는다).
 */
export default async function AdminLiveBoardDemoPage() {
  await assertAdmin();
  const now = new Date();
  const rows = buildDemoRows(now);
  return (
    <>
      <header>
        <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">실시간 현황판 시연</h1>
        <p className="mt-1 text-sm text-slate-600">실제 견적이 이어서 들어올 때 메인 첫 화면의 목록이 이렇게 보입니다.</p>
      </header>

      <p className="mt-4 rounded-xl bg-brand-50 p-4 text-sm text-slate-800" data-board-demo-note>
        관리자만 볼 수 있는 시연 화면입니다. 아래 줄은 실제 접수가 아닙니다. 방문자가 보는 메인 화면은 바뀌지 않습니다.
      </p>

      <section className="mt-6" aria-label="시연 목록">
        <div className="mx-auto h-[36rem] w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:h-[26rem]" data-board-demo>
          <LiveStatusTableClient initial={rows} preview={false} live rows={BOARD_ROWS} showcase serverNow={now.getTime()} />
        </div>
      </section>

      <p className="mt-6 text-sm">
        <Link href="/admin/live-board" className="font-bold text-brand-700 underline max-md:inline-flex max-md:min-h-11 max-md:items-center">
          실시간 현황판으로 돌아가기
        </Link>
      </p>
    </>
  );
}
