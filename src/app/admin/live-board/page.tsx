import Link from "next/link";
import { assertAdmin } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getLiveBoardSettings } from "@/lib/site-content";
import { getBoardSources } from "@/lib/board";
import { mergeBoardItems, type ManualEntryRow } from "@/lib/board-manual";
import { contentNamespace } from "@/lib/content-ns";
import { BoardVisibilityToggle } from "@/components/admin/BoardVisibilityToggle";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { boardServiceLabel, isTestPhone } from "@/lib/quote";
import { TestBadge } from "@/components/admin/TestBadge";
import { formatDateYMD } from "@/lib/time";
import { BOARD_ROWS, planBoard, ROW_INTERVAL_MS } from "@/lib/live-board";
import { LiveBoardToggle } from "./LiveBoardToggle";
import { ManualEntries } from "./ManualEntries";
import type { RequestStatus } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminLiveBoardPage() {
  await assertAdmin();
  const now = new Date();
  const supabase = createSupabaseAdminClient();
  const [settings, sources, manualRes] = await Promise.all([
    getLiveBoardSettings(),
    getBoardSources(40, now),
    // 직접 넣은 접수(Phase 4h): 실제 배포는 실제 줄만, 격리 서버는 시험 줄만
    supabase
      .from("board_manual_entries")
      .select("id, service, clean_type, sido, sigungu, surname, received_at, status, channel")
      .eq("is_test", !!contentNamespace())
      .order("received_at", { ascending: false })
      .limit(200),
  ]);
  const boardItems = mergeBoardItems([sources.site, sources.manual], { now, limit: 40 });
  const manualRows: ManualEntryRow[] = manualRes.data ?? [];
  // 메인을 새로 열었을 때 처음 보이는 8줄을 센다. 티커 줄(화면용으로 만든 줄)도 demo=false 라서 demo 표시로는 실제 줄과 나뉘지 않는다 —
  // 실제 줄은 plan.reals(실제 접수만 담긴 목록)로 세고, 나머지를 티커 줄로 센다
  const plan = planBoard({ stage: "production", enabled: true, real: boardItems, now });
  const shownReal = plan.mode === "list" ? Math.min(plan.reals.length, BOARD_ROWS) : 0;
  const shownTicker = plan.mode === "list" ? Math.min(plan.rows.length, BOARD_ROWS) - shownReal : 0;
  const { data } = await supabase
    .from("quote_requests")
    .select("id, masked_name, sido, sigungu, service, clean_type, status, visible_on_board, created_at, phone")
    .order("created_at", { ascending: false })
    .limit(50);
  // 연락처는 시험 번호인지 보는 데만 쓰고 화면에 내보내지 않는다
  const rows = (data ?? []).map(({ phone, ...r }) => ({ ...r, test: isTestPhone(phone) }));
  const visibleCount = rows.filter((r) => r.visible_on_board && !r.test).length;

  return (
    <>
      <header>
        <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">실시간 현황판</h1>
        <p className="mt-1 text-sm text-slate-600">메인 첫 화면 오른쪽의 견적 접수 목록을 켜고 끕니다.</p>
      </header>

      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <LiveBoardToggle initial={settings.enabled} />
        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-slate-700">
          <li>목록에는 실제 접수와 티커 줄(화면용으로 만든 줄)이 함께 움직입니다.</li>
          <li>목록에는 가린 이름과 시/구, 서비스, 상태, 접수 시각만 보입니다.</li>
        </ul>
        <p className="mt-4 text-sm">
          <Link href="/admin/live-board/demo" className="font-bold text-brand-700 underline max-md:inline-flex max-md:min-h-11 max-md:items-center" data-board-demo-link>
            시연 화면 보기
          </Link>
          <span className="text-slate-600"> — 실제 견적이 이어서 들어올 때의 모습(관리자만 봅니다)</span>
        </p>
      </section>

      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="board-counts-title">
        <h2 id="board-counts-title" className="sr-only">
          목록 구성
        </h2>
        <p className="text-sm font-bold text-slate-900" data-board-counts={`${shownReal}/${shownTicker}`}>
          지금 실제 {shownReal}건 · 티커 {shownTicker}줄
          {plan.mode === "start" && <span className="ml-1 font-normal text-slate-600">(목록 대신 &apos;견적 시작 카드&apos;)</span>}
        </p>
        <p className="mt-1 text-xs text-slate-600">
          티커 줄은 실제 접수가 아니라 화면용으로 만든 줄이고, {ROW_INTERVAL_MS / 1000}초마다 맨 위로 들어옵니다. 위 숫자는 메인을 새로 열었을 때 처음 보이는 {BOARD_ROWS}줄입니다. (노출로 표시한 실제 요청 {visibleCount}건)
        </p>
      </section>

      {/* 실제 접수 직접 넣기(Phase 4h 3단계): 전화 · 카카오톡 등으로 실제로 받은 문의를 한 줄씩 */}
      <section id="manual" className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="board-manual-title">
        <h2 id="board-manual-title" className="text-base font-extrabold text-slate-900">
          실제 접수 직접 넣기
        </h2>
        <div className="mt-3">
          <ManualEntries initial={manualRows} siteCount={sources.site.length} nowIso={now.toISOString()} />
        </div>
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
                <span className="w-28 text-slate-700">
                  {r.sido} {r.sigungu}
                </span>
                <span className="w-28 text-slate-700">{boardServiceLabel(r.service, r.clean_type)}</span>
                <StatusBadge status={r.status as RequestStatus} />
                <span className="ml-auto">
                  <BoardVisibilityToggle id={r.id} initial={r.visible_on_board} test={r.test} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
