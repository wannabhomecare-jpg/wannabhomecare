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
import { BOARD_ROWS, newestRows, shownCountsLine } from "@/lib/live-board";
import { LiveStatusTableClient } from "@/components/landing/v2/LiveStatusTableClient";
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
  // 메인이 지금 보이는 줄: 최신순 8줄(홈페이지 접수 + 직접 넣은 실제 문의). 만든 줄은 없다
  const shown = newestRows(boardItems);
  const siteIds = new Set(sources.site.map((r) => r.id));
  const shownSite = shown.filter((r) => siteIds.has(r.id)).length;
  const shownManual = shown.length - shownSite;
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
        <p className="mt-1 text-sm text-slate-600">메인 첫 화면 오른쪽의 최근 견적 접수 목록을 봅니다.</p>
      </header>

      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <LiveBoardToggle initial={settings.enabled} />
        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-slate-700">
          <li>목록에는 실제로 들어온 견적만 보입니다. 접수 시각 그대로 “방금”, “분 전”, “시간 전”, “어제”, “일 전”으로 보입니다.</li>
          <li>목록에는 가린 이름과 시/구, 서비스, 상태, 접수 시각만 보입니다.</li>
          <li>보이는 줄이 하나도 없으면 목록 대신 “견적 시작 카드”가 보입니다.</li>
        </ul>
      </section>

      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="board-counts-title">
        <h2 id="board-counts-title" className="text-base font-extrabold text-slate-900">
          공개 목록 미리보기
        </h2>
        <p className="mt-1 text-sm font-bold text-slate-900" data-board-counts={`${shownSite}/${shownManual}`}>
          {shownCountsLine({ site: shownSite, manual: shownManual })}
          {!settings.enabled && <span className="ml-1 font-normal text-slate-600">(목록을 꺼 두어 메인에는 견적 시작 카드가 보입니다)</span>}
        </p>
        <p className="mt-1 text-xs text-slate-600">
          메인 첫 화면에 보이는 줄입니다(최신순 최대 {BOARD_ROWS}줄, 노출중인 견적 {visibleCount}건). 새 접수는 1분마다 맨 위에 붙습니다.
        </p>
        {shown.length > 0 ? (
          <div className="mx-auto mt-4 h-[36rem] w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:h-[26rem]" data-board-preview>
            <LiveStatusTableClient initial={shown} serverNow={now.getTime()} poll={false} />
          </div>
        ) : (
          <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-700" data-board-preview-empty>
            지금 보이는 줄이 없습니다. 아래 “요청별 노출”에서 켜거나 “실제 접수 직접 넣기”로 넣으면 보입니다.
          </p>
        )}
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
