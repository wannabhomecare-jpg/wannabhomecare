import { CopyTextButton } from "@/components/admin/CopyTextButton";
import { contentNamespace } from "@/lib/content-ns";
import { LIVE_SITE_URL, SOURCE_LABEL, TRACKING_LINKS, trackingUrl } from "@/lib/source";
import { AREA_NOTE, FUNNEL_MIN, notRealCell, SOURCE_COLUMNS, summarizeFunnel, summarizeSources, withoutNotReal, type SourceStatRow } from "@/lib/source-stats";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { STAT_RANGES, rangeDays, statsDay, type StatRange } from "@/lib/visit-stats";

const PAGE = 1000;
const fmt = (n: number) => n.toLocaleString("ko-KR");

/** source_stats 를 기간만큼 읽는다(한 번에 1000줄씩) */
async function readSourceStats(from: string, to: string): Promise<SourceStatRow[]> {
  const sb = createSupabaseAdminClient();
  const out: SourceStatRow[] = [];
  for (let offset = 0; offset < 20 * PAGE; offset += PAGE) {
    const { data, error } = await sb
      .from("source_stats")
      .select("day, source, kind, count")
      .gte("day", from)
      .lte("day", to)
      .order("day")
      .order("source")
      .order("kind")
      .range(offset, offset + PAGE - 1);
    if (error || !data) break;
    out.push(...data);
    if (data.length < PAGE) break;
  }
  return out;
}

/** 이 기간에 '어디서 오셨나'로 센 접수(stat_day) 가운데 '실제 문의 아님'으로 표시한 수(Phase 7c) */
async function readNotReal(from: string, to: string): Promise<number> {
  const { count, error } = await createSupabaseAdminClient()
    .from("quote_requests")
    .select("id", { count: "exact", head: true })
    .eq("not_real", true)
    .gte("stat_day", from)
    .lte("stat_day", to);
  if (error) console.warn("[source-stats] not real:", error.message);
  return count ?? 0;
}

/**
 * 대시보드 '어디서 오셨나'(Phase 4c 3단계, 서버). 방문 통계와 같은 기간(?range=)을 쓴다.
 * 1) 묶음별 방문 · 전화 · 카톡 · 견적 버튼 · 견적 접수  2) 견적 문의 어디까지 가나  3) 정확히 세는 주소
 * 숫자만 보여 준다. 누가 어디서 왔는지 한 사람씩은 남기지 않는다.
 */
export async function SourceStatsCard({ range }: { range: StatRange }) {
  const today = statsDay(!!contentNamespace());
  const { from, to } = rangeDays(range, today);
  const [rows, notReal] = await Promise.all([readSourceStats(from, to), readNotReal(from, to)]);
  const lines = summarizeSources(rows, from, to);
  // '실제 문의 아님'으로 표시한 견적은 견적 접수에서 뺀다(Phase 7c)
  const funnel = withoutNotReal(summarizeFunnel(rows, from, to), notReal);
  const period = from === to ? from : `${from} ~ ${to}`;
  const maxFunnel = Math.max(1, funnel.first, ...funnel.steps.map((s) => s.count), funnel.submitted);

  return (
    <>
      <section
        className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
        aria-labelledby="source-stats"
        data-dash="sources"
        data-source-stats
      >
        <h2 id="source-stats" className="text-base font-extrabold text-slate-900">
          어디서 오셨나
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          {STAT_RANGES[range]} · {period} (한국 시간) · 기간은 위 방문 통계와 같습니다
        </p>
        {lines.length === 0 ? (
          <p className="mt-4 rounded-xl bg-slate-50 px-4 py-6 text-center text-sm font-semibold text-slate-700" data-source-empty>
            아직 숫자가 없습니다. 오늘부터 셉니다.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs font-semibold text-slate-600">
                  <th scope="col" className="py-2 pr-2 sm:pr-3">
                    들어온 곳
                  </th>
                  {SOURCE_COLUMNS.map((c) => (
                    <th key={c.kind} scope="col" className="px-1 py-2 text-right sm:px-2">
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lines.map((l) => (
                  <tr key={l.source} data-source-row={l.source}>
                    <th scope="row" className="py-2 pr-2 text-left font-bold text-slate-900 sm:pr-3">
                      {SOURCE_LABEL[l.source]}
                    </th>
                    {SOURCE_COLUMNS.map((c) => (
                      <td key={c.kind} className="px-1 py-2 text-right tabular-nums text-slate-800 sm:px-2" data-col={c.kind}>
                        {fmt(l[c.kind])}
                      </td>
                    ))}
                  </tr>
                ))}
                {notReal > 0 && (
                  <tr data-source-row="not_real">
                    <th scope="row" className="py-2 pr-2 text-left font-bold text-slate-600 sm:pr-3">
                      실제 문의 아님
                    </th>
                    {SOURCE_COLUMNS.map((c) => (
                      <td key={c.kind} className="px-1 py-2 text-right tabular-nums text-slate-600 sm:px-2" data-col={c.kind}>
                        {c.kind === "submit" ? notRealCell(notReal) : ""}
                      </td>
                    ))}
                  </tr>
                )}
              </tbody>
            </table>
            {notReal > 0 && (
              <p className="mt-2 text-xs text-slate-600" data-source-not-real-note>
                &lsquo;실제 문의 아님&rsquo;으로 표시한 견적 {notReal.toLocaleString("ko-KR")}건을 견적 접수에서 뺍니다. 들어온 곳은 견적마다 남기지 않아 따로 한 줄로 뺍니다.
              </p>
            )}
          </div>
        )}
      </section>

      <section
        className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
        aria-labelledby="quote-funnel"
        data-dash="funnel"
        data-funnel
      >
        <h2 id="quote-funnel" className="text-base font-extrabold text-slate-900">
          견적 문의 어디까지 가나
        </h2>
        <p className="mt-1 text-xs text-slate-600">30초 무료 견적에서 질문마다 답하고 넘어간 수(방문당 한 번)와 접수 수입니다.</p>
        <p className="mt-0.5 text-xs text-slate-600" data-funnel-area-note>
          {AREA_NOTE}
        </p>
        {!funnel.enough ? (
          <p className="mt-4 rounded-xl bg-slate-50 px-4 py-6 text-center text-sm font-semibold text-slate-700" data-funnel-few>
            아직 숫자가 적습니다. 첫 질문에 답한 수가 {FUNNEL_MIN}이 되면 질문마다 보여 드립니다(지금 {fmt(funnel.first)}).
          </p>
        ) : (
          <ol className="mt-4 space-y-2">
            {[...funnel.steps.map((s) => ({ key: s.step, label: s.label, count: s.count, note: s.cleanOnly ? "일부 서비스만" : "" })), { key: "submit", label: "견적 접수", count: funnel.submitted, note: "" }].map(
              (s) => (
                <li key={s.key} className="grid grid-cols-[8.5rem_1fr_3.5rem] items-center gap-2 text-sm" data-funnel-step={s.key}>
                  <span className="truncate font-semibold text-slate-800">
                    {s.label}
                    {s.note && <span className="ml-1 text-xs font-normal text-slate-600">({s.note})</span>}
                  </span>
                  <span className="h-3 rounded-full bg-slate-100" aria-hidden>
                    <span
                      className={`block h-3 rounded-full ${s.key === "submit" ? "bg-brand-900" : "bg-brand-600"}`}
                      style={{ width: `${Math.round((s.count / maxFunnel) * 100)}%` }}
                    />
                  </span>
                  <span className="text-right tabular-nums text-slate-800">{fmt(s.count)}</span>
                </li>
              ),
            )}
          </ol>
        )}
      </section>

      <section
        className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
        aria-labelledby="tracking-links"
        data-dash="links"
        data-tracking-links
      >
        <h2 id="tracking-links" className="text-base font-extrabold text-slate-900">
          정확히 세는 주소
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          인스타그램 · 당근 · 카카오톡 앱에서 들어오면 어디서 왔는지 알 수 없을 때가 많습니다. 프로필에 이 주소를 넣어 두면 정확히 셉니다.
        </p>
        <ul className="mt-3 divide-y divide-slate-100">
          {TRACKING_LINKS.map((l) => {
            const url = trackingUrl(LIVE_SITE_URL, l.utm);
            return (
              <li
                key={l.utm}
                className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 py-2 sm:grid-cols-[9rem_1fr_auto]"
                data-tracking-link={l.utm}
              >
                <span className="text-sm font-bold text-slate-900">{l.label}</span>
                <code className="col-span-2 row-start-2 text-xs break-all text-slate-700 sm:col-span-1 sm:col-start-2 sm:row-start-1">
                  {url}
                </code>
                <div className="col-start-2 row-start-1 sm:col-start-3">
                  <CopyTextButton text={url} label={l.label} />
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
