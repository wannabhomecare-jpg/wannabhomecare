import Link from "next/link";
import { assertAdmin } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getLiveBoardSettings } from "@/lib/site-content";
import { getBoardData } from "@/lib/board";
import { contentNamespace } from "@/lib/content-ns";
import { BoardVisibilityToggle } from "@/components/admin/BoardVisibilityToggle";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { boardServiceLabel, isTestPhone } from "@/lib/quote";
import { TestBadge } from "@/components/admin/TestBadge";
import { NotRealBadge } from "@/components/admin/NotRealBadge";
import { formatDateYMD } from "@/lib/time";
import { BOARD_ROWS, MANUAL_RETIRED, planBoard, shownLine } from "@/lib/live-board";
import { LiveStatusTableClient } from "@/components/landing/v2/LiveStatusTableClient";
import { LiveBoardToggle } from "./LiveBoardToggle";
import type { RequestStatus } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminLiveBoardPage() {
  await assertAdmin();
  const now = new Date();
  const supabase = createSupabaseAdminClient();
  const [settings, board, manualRes, { data }] = await Promise.all([
    getLiveBoardSettings(),
    // 손님이 메인에서 보는 값과 같다(목록 줄 · 홈페이지 견적 수)
    getBoardData(now),
    // 전에 직접 넣은 줄(Phase 4h): 지우지 않고 DB 에 그대로 둔다. 공개 화면에는 나가지 않는다. 수만 센다
    supabase.from("board_manual_entries").select("id", { count: "exact", head: true }).eq("is_test", !!contentNamespace()),
    supabase
      .from("quote_requests")
      .select("id, masked_name, sido, sigungu, service, clean_type, status, visible_on_board, not_real, created_at, phone")
      .order("created_at", { ascending: false })
      .limit(50),
  ]);
  const view = planBoard({ enabled: settings.enabled, data: board, now });
  const manualCount = manualRes.count ?? 0;
  // 연락처는 시험 번호인지 보는 데만 쓰고 화면에 내보내지 않는다
  const rows = (data ?? []).map(({ phone, ...r }) => ({ ...r, test: isTestPhone(phone) }));

  return (
    <>
      <header>
        <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">실시간 현황판</h1>
        <p className="mt-1 text-sm text-slate-600">메인 첫 화면 오른쪽의 견적 숫자와 최근 견적 접수 목록을 봅니다.</p>
      </header>

      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <LiveBoardToggle initial={settings.enabled} />
        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-slate-700" data-board-rules>
          <li>메인에는 “지금까지 홈페이지로 받은 견적 문의 N건”이 보입니다. 홈페이지로 들어온 실제 견적만 셉니다.</li>
          <li>시험 번호(010-0000-0000)와 “실제 문의 아님”으로 표시한 견적은 숫자와 목록에서 빠집니다.</li>
          <li>가장 새 접수가 48시간 안이면 목록과 숫자가 함께 보입니다. 목록에는 최근 7일 접수가 최대 {BOARD_ROWS}줄 보입니다.</li>
          <li>48시간 안 접수가 없으면 숫자 카드만 보입니다.</li>
          <li>목록에는 가린 이름과 시/구, 서비스, 상태, 접수 시각만 보입니다.</li>
          <li>스위치를 끄면 숫자와 목록이 모두 숨고 “견적 시작 카드”가 보입니다.</li>
        </ul>
      </section>

      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="board-preview-title">
        <h2 id="board-preview-title" className="text-base font-extrabold text-slate-900">
          메인 미리보기
        </h2>
        <p className="mt-1 text-sm font-bold text-slate-900" data-board-shown={view.mode}>
          {shownLine(view)}
        </p>
        <p className="mt-1 text-xs text-slate-600">새 접수와 숫자는 메인에서 1분마다 새로 읽습니다.</p>
        {view.mode === "list" || view.mode === "count" ? (
          <div
            className={`mx-auto mt-4 w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm ${view.mode === "list" ? "h-[38rem] lg:h-[28rem]" : "h-72"}`}
            data-board-preview
          >
            <LiveStatusTableClient initial={board} serverNow={now.getTime()} poll={false} />
          </div>
        ) : null}
      </section>

      {/* 실제 접수 직접 넣기(Phase 4h)는 Phase 7c 에서 내렸다 — 입력 칸 없이 안내 한 줄. 전에 넣은 줄은 DB 에 그대로 있다 */}
      <section id="manual" className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="board-manual-title">
        <h2 id="board-manual-title" className="text-base font-extrabold text-slate-900">
          실제 접수 직접 넣기
        </h2>
        <p className="mt-2 text-sm text-slate-700" data-manual-retired>
          {MANUAL_RETIRED}
        </p>
        {manualCount > 0 && (
          <p className="mt-1 text-xs text-slate-600" data-manual-kept={manualCount}>
            전에 넣은 {manualCount}줄은 지우지 않고 그대로 두었습니다. 홈페이지에는 보이지 않습니다.
          </p>
        )}
      </section>

      <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <h2 className="border-b border-slate-200 px-5 py-3 text-base font-extrabold text-slate-900">요청별 노출</h2>
        {rows.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-600">아직 견적 요청이 없습니다.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                <span className="w-24 text-slate-600">{formatDateYMD(r.created_at)}</span>
                <Link href={`/admin/requests/${r.id}`} className="w-16 font-bold text-slate-900 hover:underline max-md:inline-flex max-md:min-h-11 max-md:items-center">
                  {r.masked_name}
                </Link>
                {r.test && <TestBadge />}
                {r.not_real && <NotRealBadge />}
                <span className="w-28 text-slate-700">
                  {r.sido} {r.sigungu}
                </span>
                <span className="w-28 text-slate-700">{boardServiceLabel(r.service, r.clean_type)}</span>
                <StatusBadge status={r.status as RequestStatus} />
                <span className="ml-auto">
                  <BoardVisibilityToggle id={r.id} initial={r.visible_on_board} test={r.test} notReal={r.not_real} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
