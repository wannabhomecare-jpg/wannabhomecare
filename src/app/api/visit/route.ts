import { after } from "next/server";
import { COOKIE_NAME } from "@/lib/auth";
import { contentNamespace } from "@/lib/content-ns";
import { hit } from "@/lib/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  VISIT_BODY_MAX,
  VISIT_RATE_LIMIT,
  VISIT_RATE_WINDOW_MS,
  countsBySource,
  normalizeKind,
  parseVisitBody,
  statsDay,
  visitSkipReason,
} from "@/lib/visit-stats";

/**
 * 방문 통계 받는 곳. 본문 { p, k, s }(300바이트 이하). 답은 늘 204(본문 없음).
 * 세지 않는 경우(조용히 204): 단계가 production 이 아님 · Origin 이 사이트 주소와 다름 · 봇/자동화 도구 ·
 * 관리자 세션 쿠키 있음 · 같은 IP 1분 60번 초과(IP 는 메모리에서 비교만, 저장하지 않음) · 본문이 틀림.
 * 저장하는 것은 (한국 날짜, 경로, 종류)의 숫자와, Phase 4c 부터 (한국 날짜, 들어온 곳 묶음 이름, 종류)의 숫자뿐이다.
 * 들어온 곳은 묶음 이름 하나만 받는다(목록 밖 값은 '그 밖'). 쿠키를 만들지 않는다.
 * 격리된 로컬 e2e 서버(SITE_CONTENT_NS)는 숫자를 시험 날짜(TEST_STATS_DAY)에만 올린다.
 */
export const dynamic = "force-dynamic";

const NO_CONTENT = () =>
  new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  try {
    const h = request.headers;
    const isolated = !!contentNamespace();
    const skip = visitSkipReason({
      isolated,
      requestOrigin: isolated ? new URL(request.url).origin : null,
      stage: process.env.NEXT_PUBLIC_SITE_STAGE,
      siteUrl: process.env.NEXT_PUBLIC_SITE_URL,
      origin: h.get("origin"),
      userAgent: h.get("user-agent"),
      hasAdminCookie: new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=`).test(h.get("cookie") ?? ""),
    });
    if (skip) return NO_CONTENT();
    const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
    if (!hit(`visit:${ip}`, VISIT_RATE_LIMIT, VISIT_RATE_WINDOW_MS).allowed) return NO_CONTENT();
    if (Number(h.get("content-length") ?? 0) > VISIT_BODY_MAX) return NO_CONTENT();
    const body = parseVisitBody(await request.text());
    if (!body) return NO_CONTENT();
    const day = statsDay(isolated);
    after(async () => {
      const sb = createSupabaseAdminClient();
      const pageKind = normalizeKind(body.kind);
      await Promise.all([
        pageKind ? sb.rpc("bump_page_stat", { day, path: body.path, kind: pageKind }) : null,
        countsBySource(body.kind) ? sb.rpc("bump_source_stat", { day, source: body.source, kind: body.kind }) : null,
      ]);
    });
  } catch {
    // 통계는 화면에 영향을 주지 않는다
  }
  return NO_CONTENT();
}
