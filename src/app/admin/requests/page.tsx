import Link from "next/link";
import { headers } from "next/headers";
import { after } from "next/server";
import { ContactButtons } from "@/components/admin/ContactButtons";
import { ElapsedBadge } from "@/components/admin/ElapsedBadge";
import { fillTemplate, platformFromUA, replyVars } from "@/lib/leads";
import { getReplyTemplates } from "@/lib/site-content";
import { SyncBadge } from "@/components/admin/SyncBadge";
import { PushBadge } from "@/components/admin/PushBadge";
import { ClearAppBadge } from "@/components/admin/ClearAppBadge";
import { pushStatus } from "@/lib/push/config";
import { pushOverview } from "@/lib/push/notify";
import { ResyncButton } from "@/components/admin/ResyncButton";
import { readSyncConfig } from "@/lib/sync/config";
import { channelState } from "@/lib/sync/core";
import { syncPending } from "@/lib/sync";
import { assertAdmin } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { RequestFilters } from "@/components/admin/RequestFilters";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { BoardVisibilityToggle } from "@/components/admin/BoardVisibilityToggle";
import { formatDateYMD } from "@/lib/time";
import { isTestPhone, serviceAreaLine, TEST_QUOTE_PHONE } from "@/lib/quote";
import { DetailLink, RequestSummary } from "@/components/admin/RequestSummary";
import { TestBadge } from "@/components/admin/TestBadge";
import { NotRealBadge } from "@/components/admin/NotRealBadge";
import { NotRealToggle } from "@/components/admin/NotRealToggle";
import { STATUS_ORDER, type RequestStatus } from "@/types/database";

export const dynamic = "force-dynamic";

const PER_PAGE = 50;

type Search = { [key: string]: string | string[] | undefined };

function firstString(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

function parseStatus(v: string | undefined): RequestStatus | null {
  if (!v) return null;
  return (STATUS_ORDER as readonly string[]).includes(v) ? (v as RequestStatus) : null;
}


export default async function AdminRequestsPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  await assertAdmin();
  after(() => syncPending().catch(() => undefined));
  const cfg = readSyncConfig();
  const sp = await searchParams;
  const status = parseStatus(firstString(sp.status));
  const order: "latest" | "oldest" =
    firstString(sp.order) === "oldest" ? "oldest" : "latest";
  // 시험 번호(010-0000-0000)의 접수는 기본으로 숨기고, '시험 접수 보기'를 누르면 그것만 보인다(Phase 4h)
  const testOnly = firstString(sp.test) === "1";

  const supabase = createSupabaseAdminClient();
  let query = supabase
    .from("quote_requests")
    .select("id, customer_name, phone, sido, sigungu, service, clean_type, area, preferred_date, status, visible_on_board, not_real, extra_services, aircon_units, image_paths, message, created_at, sheet_synced_at, notified_at, sync_attempts, last_sync_error, push_sent_at")
    .order("created_at", { ascending: order === "oldest" })
    .limit(PER_PAGE);
  query = testOnly ? query.eq("phone", TEST_QUOTE_PHONE) : query.neq("phone", TEST_QUOTE_PHONE);
  if (status) query = query.eq("status", status);
  const [{ data: rows, error }, testCountRes] = await Promise.all([
    query,
    supabase.from("quote_requests").select("id", { count: "exact", head: true }).eq("phone", TEST_QUOTE_PHONE),
  ]);
  const testCount = testCountRes.count ?? 0;
  if (error) console.warn("[admin/requests] list:", error.message);
  const items = rows ?? [];
  const [push, { templates }, ua] = await Promise.all([
    pushOverview(),
    getReplyTemplates(),
    headers().then((h) => h.get("user-agent") ?? ""),
  ]);
  // 휴대폰 카드의 [문자]에는 첫 번째 답장 문구를 채운다
  const platform = platformFromUA(ua);
  const firstTemplate = templates[0]?.body ?? "";
  const now = new Date();

  return (
    <>
      <ClearAppBadge />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">견적 신청</h1>
          <p className="mt-1 text-sm text-slate-600">최근 {PER_PAGE}건까지 표시됩니다.</p>
        </div>
      </header>

      <div className="mt-5">
        <RequestFilters active={status} order={order} testOnly={testOnly} testCount={testCount} />
        {testOnly && (
          <p className="mt-3 text-sm text-slate-700" data-test-only-note>
            시험 번호(010-0000-0000)로 들어온 접수만 보고 있습니다. 이 접수는 홈페이지 목록 · 통계 · 알림에서 빠집니다.
          </p>
        )}
      </div>

      {/* Desktop: table */}
      <div className="mt-6 hidden overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm md:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
              <th className="px-4 py-3">시간</th>
              <th className="px-4 py-3">이름</th>
              <th className="px-4 py-3">연락처</th>
              <th className="px-4 py-3">지역</th>
              <th className="px-4 py-3">서비스</th>
              <th className="px-4 py-3">상태</th>
              <th className="px-4 py-3">보드</th>
              <th className="px-4 py-3">시트 · 메일</th>
              <th className="px-4 py-3"><span className="sr-only">자세히</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {items.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-10 text-center text-slate-600">
                  {testOnly ? "시험 접수가 없습니다." : "해당 조건의 신청이 없습니다."}
                </td>
              </tr>
            ) : (
              items.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50" data-request-row={r.id}>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {formatDateYMD(r.created_at)}
                    {r.status === "pending" && (
                      <span className="mt-1 block">
                        <ElapsedBadge createdAt={r.created_at} now={now} />
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/admin/requests/${r.id}`}
                      className="font-semibold text-slate-900 hover:text-brand-700 hover:underline"
                    >
                      {r.customer_name}
                    </Link>
                    {isTestPhone(r.phone) && (
                      <span className="ml-1.5">
                        <TestBadge />
                      </span>
                    )}
                    {r.not_real && (
                      <span className="ml-1.5">
                        <NotRealBadge />
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-700">{r.phone}</td>
                  <td className="px-4 py-3 text-slate-700">{r.sido} {r.sigungu}</td>
                  <td className="px-4 py-3 text-slate-700">
                    {serviceAreaLine(r.service, r.clean_type, r.area, r.aircon_units)}
                    <RequestSummary extras={r.extra_services} photos={r.image_paths?.length ?? 0} message={r.message} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={r.status as RequestStatus} />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-col items-start gap-1.5">
                      <BoardVisibilityToggle id={r.id} initial={r.visible_on_board} test={isTestPhone(r.phone)} notReal={r.not_real} />
                      <NotRealToggle id={r.id} initial={r.not_real} test={isTestPhone(r.phone)} />
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <SyncCell r={r} sheets={!!cfg.sheets} mail={!!cfg.mail} push={push} />
                  </td>
                  <td className="px-2 py-3 text-right">
                    <DetailLink id={r.id} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile: cards */}
      <ul className="mt-6 space-y-3 md:hidden">
        {items.length === 0 ? (
          <li className="rounded-xl border border-dashed border-slate-300 bg-white py-8 text-center text-sm text-slate-600">
            {testOnly ? "시험 접수가 없습니다." : "해당 조건의 신청이 없습니다."}
          </li>
        ) : (
          items.map((r) => (
            <li key={r.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" data-request-row={r.id}>
              <div className="flex items-start justify-between gap-2">
                <Link
                  href={`/admin/requests/${r.id}`}
                  className="min-w-0 flex-1 text-base font-bold text-slate-900 hover:text-brand-700 max-md:inline-flex max-md:min-h-11 max-md:items-center"
                >
                  {r.customer_name}
                </Link>
                {isTestPhone(r.phone) && <TestBadge />}
                {r.not_real && <NotRealBadge />}
                <StatusBadge status={r.status as RequestStatus} />
              </div>
              <p className="mt-1 text-xs text-slate-600">
                {formatDateYMD(r.created_at)} · {r.phone}
                {` · ${r.sido} ${r.sigungu}`}
              </p>
              <div className="mt-2 flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-slate-700">{serviceAreaLine(r.service, r.clean_type, r.area, r.aircon_units)}</p>
                  <RequestSummary extras={r.extra_services} photos={r.image_paths?.length ?? 0} message={r.message} />
                </div>
                <DetailLink id={r.id} />
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                {r.status === "pending" ? <ElapsedBadge createdAt={r.created_at} now={now} /> : <span />}
                <ContactButtons
                  id={r.id}
                  phone={r.phone}
                  smsBody={fillTemplate(firstTemplate, replyVars(r))}
                  platform={platform}
                  name={`${r.customer_name}님`}
                />
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <SyncCell r={r} sheets={!!cfg.sheets} mail={!!cfg.mail} push={push} />
                <span className="flex flex-wrap items-center gap-2">
                  <NotRealToggle id={r.id} initial={r.not_real} test={isTestPhone(r.phone)} />
                  <BoardVisibilityToggle id={r.id} initial={r.visible_on_board} test={isTestPhone(r.phone)} notReal={r.not_real} />
                </span>
              </div>
            </li>
          ))
        )}
      </ul>
    </>
  );
}

type SyncFields = {
  id: string;
  sheet_synced_at: string | null;
  notified_at: string | null;
  sync_attempts: number;
  last_sync_error: string | null;
  push_sent_at: string | null;
};

function SyncCell({
  r,
  sheets,
  mail,
  push,
}: {
  r: SyncFields;
  sheets: boolean;
  mail: boolean;
  push: { configured: boolean; devices: number };
}) {
  const s = channelState(r, "sheet", sheets);
  const m = channelState(r, "mail", mail);
  return (
    <div className="flex flex-wrap items-center gap-1">
      <SyncBadge label="시트" state={s} />
      <SyncBadge label="메일" state={m} />
      <PushBadge status={pushStatus(r, push.configured, push.devices)} />
      {(s === "failed" || m === "failed") && <ResyncButton id={r.id} />}
    </div>
  );
}
