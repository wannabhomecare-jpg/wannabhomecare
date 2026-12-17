import Link from "next/link";
import { headers } from "next/headers";
import { QuickContact } from "@/components/admin/QuickContact";
import { ElapsedBadge } from "@/components/admin/ElapsedBadge";
import { answersText, durationLabel, platformFromUA, replyVars, requestAnswers } from "@/lib/leads";
import { getReplyTemplates } from "@/lib/site-content";
import { SyncBadge } from "@/components/admin/SyncBadge";
import { PushBadge } from "@/components/admin/PushBadge";
import { pushStatus } from "@/lib/push/config";
import { pushOverview } from "@/lib/push/notify";
import { ResyncButton } from "@/components/admin/ResyncButton";
import { readSyncConfig } from "@/lib/sync/config";
import { channelState } from "@/lib/sync/core";
import { notFound } from "next/navigation";
import { assertAdmin } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { RequestStatusSelect } from "@/components/admin/RequestStatusSelect";
import { BoardVisibilityToggle } from "@/components/admin/BoardVisibilityToggle";
import { TestBadge } from "@/components/admin/TestBadge";
import { NotRealBadge } from "@/components/admin/NotRealBadge";
import { NotRealToggle } from "@/components/admin/NotRealToggle";
import { isTestPhone } from "@/lib/quote";
import { AdminMemoField } from "@/components/admin/AdminMemoField";
import { ConfirmButton } from "@/components/admin/ConfirmButton";
import { deleteRequest } from "@/app/admin/requests/actions";
import { formatDateTimeYMDHM, formatScrollTime } from "@/lib/time";
import type { QuoteRequest, RequestStatus } from "@/types/database";

export const dynamic = "force-dynamic";

/** 요청 사진은 비공개 저장소에 있다. 관리자 화면에서만 10분짜리 주소로 본다. */
const SIGNED_URL_SECONDS = 600;

export default async function AdminRequestDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await assertAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.from("quote_requests").select("*").eq("id", id).maybeSingle();
  if (error) console.warn("[admin/requests/:id]", error.message);
  if (!data) notFound();
  const row = data as QuoteRequest;

  let photos: string[] = [];
  if (row.image_paths.length > 0) {
    const { data: signed } = await supabase.storage
      .from("request-images")
      .createSignedUrls(row.image_paths, SIGNED_URL_SECONDS);
    photos = (signed ?? []).map((s) => s.signedUrl).filter((u): u is string => !!u);
  }

  async function handleDelete() {
    "use server";
    return await deleteRequest(id);
  }

  const answers = requestAnswers(row);

  const created = new Date(row.created_at);
  const [{ templates }, ua] = await Promise.all([getReplyTemplates(), headers().then((h) => h.get("user-agent") ?? "")]);
  const firstContactMinutes = row.first_contact_at
    ? Math.max(0, Math.round((new Date(row.first_contact_at).getTime() - created.getTime()) / 60_000))
    : null;
  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <Link href="/admin/requests" className="text-sm font-semibold text-brand-700 hover:underline max-md:inline-flex max-md:min-h-11 max-md:items-center">
            ← 견적 목록
          </Link>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">{row.customer_name}님의 견적</h1>
          {isTestPhone(row.phone) && (
            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-700" data-test-note>
              <TestBadge />
              시험 번호(010-0000-0000)로 들어온 접수입니다. 홈페이지 목록 · 통계 · 알림에서 빠집니다.
            </p>
          )}
          {row.not_real && (
            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-700" data-not-real-note>
              <NotRealBadge />
              홈페이지 숫자 · 목록 · 대시보드 숫자에서 빠집니다.
            </p>
          )}
          <p className="mt-1 text-sm text-slate-600">
            접수 {created.toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })} ({formatScrollTime(created)})
          </p>
        </div>
        <ConfirmButton
          label="이 신청 삭제"
          confirmMessage="정말 삭제하시겠습니까? 되돌릴 수 없습니다."
          onAction={handleDelete}
          redirectTo="/admin/requests"
        />
      </header>

      <section className="mt-6 grid gap-4 lg:grid-cols-3">
        {/* 휴대폰에서는 빠른 연락이 맨 위 */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-2 lg:row-span-2" data-quick-contact>
          <p className="text-xs font-semibold text-slate-600">빠른 연락</p>
          <div className="mt-2">
            <QuickContact
              id={row.id}
              phone={row.phone}
              vars={replyVars(row)}
              templates={templates}
              platform={platformFromUA(ua)}
              status={row.status as RequestStatus}
              contacted={!!row.first_contact_at}
              answers={answersText(answers, row.created_at)}
            />
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-600">상태</p>
          <div className="mt-2">
            {/* 화면이 새 상태로 다시 그려지면 새 값으로 다시 연다. [바꾸기]는 신호로 바로 맞춘다 */}
            <RequestStatusSelect key={row.status} id={row.id} initial={row.status as RequestStatus} size="md" />
          </div>
          {row.first_contact_at ? (
            <p className="mt-2 text-xs text-slate-600" data-first-contact-at>
              첫 연락 {formatDateTimeYMDHM(row.first_contact_at)} · 접수 후 {durationLabel(firstContactMinutes ?? 0)}
            </p>
          ) : (
            row.status === "pending" && (
              <p className="mt-2">
                <ElapsedBadge createdAt={row.created_at} />
              </p>
            )
          )}
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-600">공개 목록 노출(가린 이름 · 시/구)</p>
          <div className="mt-2">
            <BoardVisibilityToggle id={row.id} initial={row.visible_on_board} test={isTestPhone(row.phone)} notReal={row.not_real} />
          </div>
          {!isTestPhone(row.phone) && (
            <div className="mt-4 border-t border-slate-100 pt-3" data-not-real-card>
              <NotRealToggle id={row.id} initial={row.not_real} />
              <p className="mt-2 text-xs text-slate-600">장난 · 잘못 누른 접수처럼 실제 문의가 아니면 켜 주세요. 홈페이지 숫자 · 목록 · 대시보드 숫자에서 빠집니다. 견적은 지우지 않습니다.</p>
            </div>
          )}
        </div>
      </section>

      <SyncPanel row={row} push={await pushOverview()} />

      <section className="mt-6 grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
          <h2 className="text-base font-extrabold text-slate-900">답한 내용</h2>
          <dl className="mt-3 divide-y divide-slate-100 text-sm">
            {answers.map(([k, v]) => (
              <div key={k} className="grid grid-cols-[9rem_1fr] gap-3 py-2">
                <dt className="font-semibold text-slate-600">{k}</dt>
                <dd className="whitespace-pre-wrap text-slate-900">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        <aside className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-extrabold text-slate-900">첨부 사진</h2>
          {photos.length === 0 ? (
            <p className="mt-3 text-sm text-slate-600">없음</p>
          ) : (
            <>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {photos.map((url, i) => (
                  <a key={i} href={url} target="_blank" rel="noopener noreferrer" className="block">
                    {/* eslint-disable-next-line @next/next/no-img-element -- 기한이 있는 주소라 최적화하지 않는다 */}
                    <img src={url} alt={`첨부 사진 ${i + 1}`} className="aspect-square w-full rounded-md border border-slate-200 object-cover" />
                  </a>
                ))}
              </div>
              <p className="mt-2 text-xs text-slate-600">사진 주소는 10분 동안만 열립니다.</p>
            </>
          )}
        </aside>
      </section>

      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <AdminMemoField id={row.id} initial={row.admin_memo ?? ""} />
      </section>
    </>
  );
}

function SyncPanel({ row, push }: { row: QuoteRequest; push: { configured: boolean; devices: number } }) {
  const cfg = readSyncConfig();
  const s = channelState(row, "sheet", !!cfg.sheets);
  const m = channelState(row, "mail", !!cfg.mail);
  const t = (iso: string | null) => (iso ? new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" }) : "");
  return (
    <section className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-semibold text-slate-600">구글 시트 · 알림 메일 · 휴대폰 알림</p>
      <SyncBadge label="시트" state={s} />
      {row.sheet_synced_at && <span className="text-xs text-slate-600">{t(row.sheet_synced_at)}</span>}
      <SyncBadge label="메일" state={m} />
      {row.notified_at && <span className="text-xs text-slate-600">{t(row.notified_at)}</span>}
      <PushBadge status={pushStatus(row, push.configured, push.devices)} />
      {row.push_sent_at && <span className="text-xs text-slate-600">{t(row.push_sent_at)}</span>}
      {(s === "failed" || m === "failed") && (
        <>
          <span className="text-xs text-slate-600">
            시도 {row.sync_attempts}번 · {row.last_sync_error}
          </span>
          <ResyncButton id={row.id} />
        </>
      )}
    </section>
  );
}
