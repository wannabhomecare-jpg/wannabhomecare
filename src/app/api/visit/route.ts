import { after } from "next/server";
import { COOKIE_NAME } from "@/lib/auth";
import { hit } from "@/lib/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  VISIT_BODY_MAX,
  VISIT_RATE_LIMIT,
  VISIT_RATE_WINDOW_MS,
  kstDay,
  parseVisitBody,
  visitSkipReason,
} from "@/lib/visit-stats";

/**
 * 방문 통계 받는 곳. 본문 { p, k }(300바이트 이하). 답은 늘 204(본문 없음).
 * 세지 않는 경우(조용히 204): 단계가 production 이 아님 · Origin 이 사이트 주소와 다름 · 봇/자동화 도구 ·
 * 관리자 세션 쿠키 있음 · 같은 IP 1분 60번 초과(IP 는 메모리에서 비교만, 저장하지 않음) · 본문이 틀림.
 * 저장하는 것은 (한국 날짜, 경로, 종류)의 숫자 하나뿐이다. 쿠키를 만들지 않는다.
 */
export const dynamic = "force-dynamic";

const NO_CONTENT = () =>
  new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  try {
    const h = request.headers;
    const skip = visitSkipReason({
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
    const day = kstDay();
    after(async () => {
      await createSupabaseAdminClient().rpc("bump_page_stat", {
        day,
        path: body.path,
        kind: body.kind,
      });
    });
  } catch {
    // 통계는 화면에 영향을 주지 않는다
  }
  return NO_CONTENT();
}
