import Link from "next/link";
import { headers } from "next/headers";
import { after } from "next/server";
import { ContactButtons } from "@/components/admin/ContactButtons";
import { ElapsedBadge } from "@/components/admin/ElapsedBadge";
import { durationLabel, fillTemplate, medianContactMinutes, platformFromUA, replyVars } from "@/lib/leads";
import { SyncCard } from "@/components/admin/SyncCard";
import { VisitStatsCard } from "@/components/admin/VisitStatsCard";
import { SourceStatsCard } from "@/components/admin/SourceStatsCard";
import { getReplyTemplates, getServices } from "@/lib/site-content";
import { parseRange } from "@/lib/visit-stats";
import { syncPending } from "@/lib/sync";
import { assertAdmin } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { BellOff } from "@/components/icons";
import { pushOverview } from "@/lib/push/notify";
import { instagramNeedsAttention } from "@/lib/instagram/service";
import { InstagramGlyph } from "@/components/icons/BrandLogos";
import { boardServiceLabel } from "@/lib/quote";
import { formatScrollTime } from "@/lib/time";
import { STATUS_LABEL, STATUS_ORDER, type RequestStatus } from "@/types/database";

export const dynamic = "force-dynamic";

const KST = 9 * 60 * 60 * 1000;

function kstTodayStartIso(now = new Date()) {
  const local = now.getTime() + KST;
  return new Date(local - (local % 86_400_000) - KST).toISOString();
}

function daysAgoIso(days: number, now = new Date()) {
  return new Date(now.getTime() - days * 86_400_000).toISOString();
}

/** '먼저 연락할 견적'에 보이는 줄 수 */
const FIRST_CONTACT_ROWS = 5;
/** 첫 연락까지 걸린 시간(중앙값)을 보이는 최소 건수 */
const MEDIAN_MIN = 5;

/**
 * 관리자 대시보드. 순서: (알림 꺼짐 띠) → 요약 → 먼저 연락할 견적 → 시트 · 메일 → 방문 통계
 * → 어디서 오셨나 · 견적 문의 어디까지 가나 · 정확히 세는 주소 → 최근 견적.
 * 방문 통계는 ?range=today|yesterday|7d|30d
 */
export default async function AdminDashboardPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  await assertAdmin();
  const range = parseRange((await searchParams).range);
  // 관리자 화면을 열 때 밀린 시트·메일을 다시 보낸다(응답 뒤)
  after(() => syncPending().catch(() => undefined));
  const supabase = createSupabaseAdminClient();
  const [today, ...byStatus] = await Promise.all([
    supabase.from("quote_requests").select("id", { count: "exact", head: true }).gte("created_at", kstTodayStartIso()),
    ...STATUS_ORDER.map((s) => supabase.from("quote_requests").select("id", { count: "exact", head: true }).eq("status", s)),
  ]);
  const since30 = daysAgoIso(30);
  const [services, push, { templates }, ua, recentRes, waitingRes, contactedRes, instagram] = await Promise.all([
    getServices(),
    pushOverview(),
    getReplyTemplates(),
    headers().then((h) => h.get("user-agent") ?? ""),
    supabase
      .from("quote_requests")
      .select("id, customer_name, sido, sigungu, service, clean_type, status, created_at")
      .order("created_at", { ascending: false })
      .limit(8),
    // 연락 전(견적접수) — 오래된 것부터
    supabase
      .from("quote_requests")
      .select("id, customer_name, phone, sido, sigungu, service, clean_type, area, preferred_date, created_at")
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(FIRST_CONTACT_ROWS),
    // 최근 30일에 들어와 연락한 문의(첫 연락까지 걸린 시간)
    supabase
      .from("quote_requests")
      .select("created_at, first_contact_at")
      .gte("created_at", since30)
      .not("first_contact_at", "is", null)
      .limit(1000),
    // 인스타그램: 다시 연결이 필요하거나 연결이 곧 끝날 때만 안내 카드
    instagramNeedsAttention(),
  ]);
  const recent = recentRes.data;
  const waiting = waitingRes.data ?? [];
  const pendingCount = byStatus[STATUS_ORDER.indexOf("pending")]?.count ?? waiting.length;
  const moreWaiting = Math.max(0, pendingCount - waiting.length);
  const median = medianContactMinutes(contactedRes.data ?? [], MEDIAN_MIN);
  const platform = platformFromUA(ua);
  const firstTemplate = templates[0]?.body ?? "";
  const now = new Date();

  const cards: { label: string; value: number; href: string }[] = [
    { label: "오늘 들어온 견적", value: today.count ?? 0, href: "/admin/requests" },
    ...STATUS_ORDER.map((s, i) => ({
      label: STATUS_LABEL[s],
      value: byStatus[i].count ?? 0,
      href: `/admin/requests?status=${s}`,
    })),
  ];

  return (
    <>
      <header>
        <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">대시보드</h1>
        <p className="mt-1 text-sm text-slate-600">견적 요청과 방문 숫자를 한눈에 봅니다.</p>
      </header>

      {push.devices === 0 && (
        <section
          data-push-banner
          className="mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-live bg-white p-4 shadow-sm"
          aria-label="휴대폰 알림"
        >
          <BellOff size={20} className="shrink-0 text-live" aria-hidden />
          <p className="flex-1 text-sm font-bold text-slate-900">지금은 견적이 들어와도 휴대폰 알림이 가지 않습니다.</p>
          <Link
            href="/admin/alerts"
            className="inline-flex min-h-11 items-center rounded-lg bg-brand-600 px-4 text-sm font-bold text-white hover:bg-brand-700"
          >
            알림 켜기
          </Link>
        </section>
      )}

      {instagram && (
        <section
          data-instagram-banner={instagram}
          className="mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-live bg-white p-4 shadow-sm"
          aria-label="인스타그램"
        >
          <InstagramGlyph aria-hidden className="size-5 shrink-0 text-live" />
          <p className="flex-1 text-sm font-bold text-slate-900">
            {instagram === "reconnect" ? "인스타그램 연결을 다시 해 주세요." : "인스타그램 연결이 곧 끝납니다. 다시 연결해 주세요."}
          </p>
          <Link
            href="/admin/instagram"
            className="inline-flex min-h-11 items-center rounded-lg bg-brand-600 px-4 text-sm font-bold text-white hover:bg-brand-700"
          >
            다시 연결하기
          </Link>
        </section>
      )}

      <section className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-5" data-dash="summary" aria-label="견적 요약">
        {cards.map((c) => (
          <Link key={c.label} href={c.href} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-brand-300">
            <p className="text-xs font-semibold text-slate-600">{c.label}</p>
            <p className="mt-2 text-3xl font-black text-brand-900">{c.value}</p>
          </Link>
        ))}
      </section>

      <section
        className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
        data-dash="first-contact"
        data-first-contact
        aria-labelledby="first-contact-title"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3">
          <h2 id="first-contact-title" className="text-base font-extrabold text-slate-900">
            먼저 연락할 견적 <span className="text-sm font-bold text-slate-600">{pendingCount}건</span>
          </h2>
          <Link href="/admin/requests?status=pending&order=oldest" className="text-sm font-semibold text-brand-700 hover:underline">
            연락 전 견적 모두 보기
          </Link>
        </div>
        {waiting.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-600">연락을 기다리는 문의가 없습니다.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {waiting.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3" data-request-row={r.id}>
                <Link href={`/admin/requests/${r.id}`} className="min-w-0 flex-1 text-sm hover:text-brand-700">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <ElapsedBadge createdAt={r.created_at} now={now} />
                    <span className="font-bold text-slate-900">{r.customer_name}</span>
                    <span className="text-slate-700">
                      {r.sido} {r.sigungu} · {boardServiceLabel(r.service, r.clean_type)}
                    </span>
                  </span>
                </Link>
                <ContactButtons
                  id={r.id}
                  phone={r.phone}
                  smsBody={fillTemplate(firstTemplate, replyVars(r))}
                  platform={platform}
                  name={`${r.customer_name}님`}
                />
              </li>
            ))}
          </ul>
        )}
        {(moreWaiting > 0 || median !== null) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-5 py-3 text-sm">
            {moreWaiting > 0 ? (
              <Link href="/admin/requests?status=pending&order=oldest" className="font-semibold text-brand-700 hover:underline">
                외 {moreWaiting}건
              </Link>
            ) : (
              <span />
            )}
            {median !== null && (
              <p className="text-slate-600" data-contact-median>
                최근 30일, 접수 후 첫 연락까지 보통 {durationLabel(median)}
              </p>
            )}
          </div>
        )}
      </section>

      <div data-dash="sync">
        <SyncCard />
      </div>

      <div data-dash="visits">
        <VisitStatsCard range={range} services={services.map((x) => ({ key: x.slug, name: x.name }))} />
      </div>

      {/* Phase 4c 3단계: 어디서 오셨나 · 견적 문의 어디까지 가나 · 정확히 세는 주소 */}
      <SourceStatsCard range={range} />

      <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" data-dash="recent">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
          <h2 className="text-base font-extrabold text-slate-900">최근 견적</h2>
          <Link href="/admin/requests" className="text-sm font-semibold text-brand-700 hover:underline">
            전체 보기
          </Link>
        </div>
        {(recent ?? []).length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-600">아직 견적 요청이 없습니다.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {(recent ?? []).map((r) => (
              <li key={r.id}>
                <Link href={`/admin/requests/${r.id}`} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm hover:bg-slate-50">
                  <span className="w-20 text-slate-600">{formatScrollTime(r.created_at)}</span>
                  <span className="w-20 font-bold text-slate-900">{r.customer_name}</span>
                  <span className="w-28 text-slate-700">
                    {r.sido} {r.sigungu}
                  </span>
                  <span className="text-slate-700">{boardServiceLabel(r.service, r.clean_type)}</span>
                  <span className="ml-auto">
                    <StatusBadge status={r.status as RequestStatus} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
