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
import { SITE_STAGE } from "@/lib/env";
import { BOARD_ROWS, MIN_REAL_ROWS, planBoard } from "@/lib/live-board";
import { LiveBoardToggle } from "./LiveBoardToggle";
import { BoardShootToggle } from "./BoardShootToggle";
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
  // 지금 메인에 보이는 줄(오픈 단계 규칙으로 센다)
  const plan = planBoard({ stage: "production", enabled: true, fillDemo: settings.fillDemo, real: boardItems, now });
  const shownReal = plan.mode === "list" ? plan.rows.filter((r) => !r.demo).length : 0;
  const shownDemo = plan.mode === "list" ? plan.rows.filter((r) => r.demo).length : 0;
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
        <LiveBoardToggle initial={settings.enabled} kind="enabled" />
        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-slate-700">
          <li>지금 단계: {SITE_STAGE === "preview" ? "미리보기 — 예시 행을 '예시' 표시와 함께 보여 줍니다." : "오픈 — 실제 접수를 맨 위에 보여 줍니다."}</li>
          <li>목록에는 가린 이름과 시/구, 서비스, 상태, 접수 시각만 보입니다.</li>
        </ul>
        <p className="mt-4 text-sm">
          <Link href="/admin/live-board/demo" className="font-bold text-brand-700 underline max-md:inline-flex max-md:min-h-11 max-md:items-center" data-board-demo-link>
            시연 화면 보기
          </Link>
          <span className="text-slate-600"> — 실제 견적이 이어서 들어올 때의 모습(관리자만 봅니다)</span>
        </p>
      </section>

      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="board-fill-title">
        <h2 id="board-fill-title" className="sr-only">
          예시 줄
        </h2>
        <LiveBoardToggle initial={settings.fillDemo} kind="fillDemo" />
        <p className="mt-3 text-sm text-slate-700">
          실제 접수가 {BOARD_ROWS}건보다 적을 때 빈 칸을 &apos;예시&apos; 표시 줄로 채웁니다. 끄면 실제 접수가 {MIN_REAL_ROWS}건 이상일 때만 목록이 보입니다.
        </p>
        <p className="mt-2 text-sm font-bold text-slate-900" data-board-counts={`${shownReal}/${shownDemo}`}>
          지금 실제 {shownReal}건 · 예시 {shownDemo}줄
          {plan.mode === "start" && <span className="ml-1 font-normal text-slate-600">(목록 대신 &apos;견적 시작 카드&apos;)</span>}
        </p>
        <p className="mt-1 text-xs text-slate-600">
          예시 줄은 시각 대신 &apos;예시&apos;로 보이고, NEW · 상태 바뀜 없이 실제 접수 아래에 놓입니다. 바꾸면 1분 안에 메인에 반영됩니다. (노출로 표시한 실제 요청 {visibleCount}건)
        </p>
      </section>

      {/* 실제 접수 직접 넣기(Phase 4h 3단계): 전화 · 카카오톡 등으로 실제로 받은 문의를 한 줄씩 */}
      <section id="manual" className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="board-manual-title">
        <h2 id="board-manual-title" className="text-base font-extrabold text-slate-900">
          실제 접수 직접 넣기
        </h2>
        <div className="mt-3">
          <ManualEntries initial={manualRows} siteCount={sources.site.length} fillDemo={settings.fillDemo} nowIso={now.toISOString()} />
        </div>
      </section>

      {/* 촬영용 보기(2026-12-07 · 잠깐 기능): 이 브라우저에서만 메인 목록의 '예시' 표시를 숨긴다. 서버 값은 바꾸지 않는다 — src/lib/board-shoot.ts */}
      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="board-shoot-title">
        <h2 id="board-shoot-title" className="sr-only">
          촬영용 보기
        </h2>
        <BoardShootToggle />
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
