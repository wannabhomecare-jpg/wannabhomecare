import Link from "next/link";
import { TEST_QUOTE_PHONE } from "@/lib/quote";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { contentNamespace } from "@/lib/content-ns";
import {
  CASES_STAT_PATH,
  CATEGORY_PATHS,
  STAT_RANGES,
  addDays,
  kstDayStartIso,
  rangeDays,
  statsDay,
  summarizeStats,
  type StatRange,
  type StatRow,
} from "@/lib/visit-stats";

const PAGE = 1000;

/** page_stats 를 기간만큼 읽는다(한 번에 1000줄씩) */
async function readStats(from: string, to: string): Promise<StatRow[]> {
  const sb = createSupabaseAdminClient();
  const out: StatRow[] = [];
  for (let offset = 0; offset < 20 * PAGE; offset += PAGE) {
    const { data, error } = await sb
      .from("page_stats")
      .select("day, path, kind, count")
      .gte("day", from)
      .lte("day", to)
      .order("day")
      .order("path")
      .order("kind")
      .range(offset, offset + PAGE - 1);
    if (error || !data) break;
    out.push(...data);
    if (data.length < PAGE) break;
  }
  return out;
}

const fmt = (n: number) => n.toLocaleString("ko-KR");

/**
 * 대시보드 '방문 통계' 카드(서버). 숫자만 센 값을 보여 준다.
 * 기간: 오늘 · 어제 · 최근 7일 · 최근 30일(?range=). 견적 접수는 quote_requests 에서 센다.
 */
export async function VisitStatsCard({
  range,
  services,
}: {
  range: StatRange;
  services: { key: string; name: string }[];
}) {
  // 격리된 로컬 e2e 서버는 시험 날짜(TEST_STATS_DAY)를 '오늘'로 본다. 실제 배포는 한국 날짜 그대로
  const today = statsDay(!!contentNamespace());
  const { from, to } = rangeDays(range, today);
  const chartFrom = addDays(today, -13);
  const sb = createSupabaseAdminClient();
  const [rows, quotes, any] = await Promise.all([
    readStats(from < chartFrom ? from : chartFrom, today),
    // 시험 번호(010-0000-0000)의 접수와 '실제 문의 아님'(Phase 7c)은 세지 않는다(Phase 4h)
    sb
      .from("quote_requests")
      .select("id", { count: "exact", head: true })
      .neq("phone", TEST_QUOTE_PHONE)
      .eq("not_real", false)
      .gte("created_at", kstDayStartIso(from))
      .lt("created_at", kstDayStartIso(addDays(to, 1))),
    sb.from("page_stats").select("day").limit(1),
  ]);
  const empty = (any.data ?? []).length === 0;
  const s = summarizeStats(rows, from, to, chartFrom, today);
  const numbers: [string, number][] = [
    ["방문", s.totals.visit],
    ["화면 조회", s.totals.view],
    ["전화 버튼", s.totals.tel],
    ["카톡 버튼", s.totals.kakao],
    ["견적 버튼", s.totals.quote],
    ["견적 접수", quotes.count ?? 0],
  ];
  const nameOf = (path: string) => services.find((x) => `/${x.key}` === path)?.name ?? path;
  const screens = [
    { path: "/", name: "메인" },
    ...CATEGORY_PATHS.map((p) => ({ path: p, name: nameOf(p) })),
    { path: CASES_STAT_PATH, name: "작업 사례" },
  ].map((x) => ({ ...x, views: s.views.get(x.path) ?? 0 }));
  const maxViews = Math.max(1, ...screens.map((x) => x.views));
  const maxVisits = Math.max(1, ...s.days.map((d) => d.visits));
  const period = from === to ? from : `${from} ~ ${to}`;

  return (
    <section
      className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
      aria-labelledby="visit-stats"
      data-visit-stats
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="visit-stats" className="text-base font-extrabold text-slate-900">
          방문 통계
        </h2>
        <nav aria-label="기간" className="flex flex-wrap gap-1.5">
          {(Object.keys(STAT_RANGES) as StatRange[]).map((r) => (
            <Link
              key={r}
              href={`/admin?range=${r}`}
              scroll={false}
              aria-current={r === range ? "page" : undefined}
              className={`rounded-full px-3 py-1.5 text-xs font-bold max-md:inline-flex max-md:min-h-11 max-md:items-center ${r === range ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
            >
              {STAT_RANGES[r]}
            </Link>
          ))}
        </nav>
      </div>
      <p className="mt-1 text-xs text-slate-600">
        {STAT_RANGES[range]} · {period} (한국 시간)
      </p>

      {empty ? (
        <p
          className="mt-4 rounded-xl bg-slate-50 px-4 py-6 text-center text-sm font-semibold text-slate-700"
          data-visit-empty
        >
          아직 집계된 방문이 없습니다. 오늘부터 셉니다.
        </p>
      ) : (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {numbers.map(([label, value]) => (
              <div
                key={label}
                className="bg-brand-50 rounded-xl px-3 py-3"
                data-visit-number={label}
              >
                <dt className="text-xs font-bold text-slate-700">{label}</dt>
                <dd className="text-brand-900 mt-1 text-2xl font-black tabular-nums">
                  {fmt(value)}
                </dd>
              </div>
            ))}
          </dl>

          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">화면별 조회</h3>
              <table className="mt-2 w-full text-sm">
                <thead className="sr-only">
                  <tr>
                    <th scope="col">화면</th>
                    <th scope="col">조회</th>
                    <th scope="col">비율</th>
                  </tr>
                </thead>
                <tbody>
                  {screens.map((x) => (
                    <tr key={x.path} className="border-b border-slate-100 last:border-0">
                      <th
                        scope="row"
                        className="w-24 py-1.5 pr-2 text-left font-semibold text-slate-800"
                      >
                        {x.name}
                      </th>
                      <td className="w-14 py-1.5 pr-2 text-right font-bold text-slate-900 tabular-nums">
                        {fmt(x.views)}
                      </td>
                      <td className="py-1.5">
                        <span
                          aria-hidden
                          className="bg-brand-50 block h-2.5 w-full overflow-hidden rounded-full"
                        >
                          <span
                            className="bg-brand-600 block h-full rounded-full"
                            style={{ width: `${(x.views / maxViews) * 100}%` }}
                          />
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">날짜별 방문(최근 14일)</h3>
              <ol
                className="mt-2 flex h-36 items-end gap-1"
                aria-label={`${chartFrom} ~ ${today} 날짜별 방문`}
              >
                {s.days.map((d) => (
                  <li
                    key={d.day}
                    className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
                    aria-label={`${Number(d.day.slice(5, 7))}월 ${Number(d.day.slice(8))}일 방문 ${d.visits}`}
                  >
                    <span aria-hidden className="text-[10px] font-bold text-slate-700 tabular-nums">
                      {d.visits > 0 ? d.visits : ""}
                    </span>
                    <span
                      aria-hidden
                      className={`block w-full rounded-t ${d.day === today ? "bg-brand-900" : "bg-brand-600"}`}
                      style={{
                        height:
                          d.visits > 0 ? `${Math.max(4, (d.visits / maxVisits) * 100)}%` : "2px",
                      }}
                    />
                    <span aria-hidden className="text-[10px] text-slate-600 tabular-nums">
                      {Number(d.day.slice(8))}
                    </span>
                  </li>
                ))}
              </ol>
              <p className="mt-1 text-[11px] text-slate-500">
                {chartFrom.slice(5).replace("-", "/")} ~ {today.slice(5).replace("-", "/")} · 진한
                막대가 오늘
              </p>
            </div>
          </div>
        </>
      )}
      <p className="mt-4 text-xs text-slate-600">
        방문자를 구분하는 정보 없이 숫자만 셉니다. 관리자로 로그인한 기기와 검색 로봇은 세지
        않습니다.
      </p>
    </section>
  );
}
