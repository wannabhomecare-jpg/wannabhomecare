import { contentNamespace } from "@/lib/content-ns";

/**
 * 시험 격리 확인: 격리된 로컬 e2e 서버(SITE_CONTENT_NS=e2e, Vercel 아님)에서만 { ns: "e2e" }, 그 밖에는 404.
 * 값을 쓰는 시험은 시작할 때 이 답을 보고, 격리 서버가 아니면 멈춘다(tests/e2e/lib/isolation.mjs).
 */
export const dynamic = "force-dynamic";

export function GET() {
  const ns = contentNamespace();
  if (!ns) return new Response(null, { status: 404 });
  return Response.json({ ns }, { headers: { "Cache-Control": "no-store" } });
}
