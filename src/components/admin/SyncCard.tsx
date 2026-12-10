import { getSyncOverview } from "@/lib/sync";
import { MAIL_BROKEN_TEXT } from "@/lib/sync/mail-health-text";
import { SyncTestButton } from "@/components/admin/SyncTestButton";

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "short" }) : "아직 없음";

const ERR: Record<string, string> = {
  sheet_not_shared: "아직 공유되지 않음",
  sheet_not_found: "시트를 찾을 수 없음",
};

/** 관리자 첫 화면 '알림·시트' 카드 */
export async function SyncCard() {
  let o: Awaited<ReturnType<typeof getSyncOverview>>;
  try {
    o = await getSyncOverview();
  } catch {
    return null;
  }
  return (
    <section data-sync-card className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-extrabold text-slate-900">알림 · 시트</h2>
          <p className="mt-1 text-sm text-slate-600">견적 문의가 들어오면 구글 시트에 한 줄을 넣고 알림 메일을 보냅니다.</p>
        </div>
        <SyncTestButton />
      </div>
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
        <div className="rounded-xl bg-slate-50 p-3">
          <dt className="text-xs font-semibold text-slate-600">구글 시트</dt>
          <dd className="mt-1 text-slate-900">
            {!o.sheets.configured ? (
              <span>설정 전</span>
            ) : o.sheets.error ? (
              <span className="font-semibold text-live">{ERR[o.sheets.error] ?? `연결 오류(${o.sheets.error})`}</span>
            ) : (
              <span className="font-semibold">{o.sheets.title ?? "이름 없음"}</span>
            )}
            <span className="mt-1 block text-xs text-slate-600">마지막 성공: {when(o.sheets.lastSuccess)}</span>
          </dd>
        </div>
        <div className="rounded-xl bg-slate-50 p-3">
          <dt className="text-xs font-semibold text-slate-600">알림 메일</dt>
          <dd className="mt-1 text-slate-900" data-mail-mode={o.mail.mode}>
            {o.mail.mode === "off" ? (
              <span>메일 안 씀</span>
            ) : o.mail.mode === "self" ? (
              <span className="font-semibold text-live">보내는 계정과 받는 주소가 같습니다. 다른 구글 계정으로 바꿔 주세요</span>
            ) : o.mail.mode === "partial" ? (
              <span className="font-semibold text-live">설정이 덜 끝났습니다(팀장님께 알려 주세요)</span>
            ) : o.mail.broken ? (
              <span className="font-semibold text-live" data-mail-broken>{MAIL_BROKEN_TEXT}</span>
            ) : (
              <span className="font-semibold">구글 계정(Gmail)으로 보냄</span>
            )}
            {o.mail.mode === "on" && <span className="mt-1 block text-xs text-slate-600">받는 주소 {o.mail.recipients}개</span>}
            <span className="mt-1 block text-xs text-slate-600">마지막 성공: {when(o.mail.lastSuccess)}</span>
          </dd>
        </div>
        <div className="rounded-xl bg-slate-50 p-3">
          <dt className="text-xs font-semibold text-slate-600">실패</dt>
          <dd className={`mt-1 text-2xl font-black ${o.failed ? "text-live" : "text-brand-900"}`}>{o.failed}건</dd>
          <dd className="text-xs text-slate-600">견적 목록에서 [다시 보내기]를 누를 수 있습니다. 하루 1번 자동으로도 다시 보냅니다.</dd>
        </div>
      </dl>
    </section>
  );
}
