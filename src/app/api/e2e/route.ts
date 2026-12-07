import { revalidatePath } from "next/cache";
import { contentNamespace } from "@/lib/content-ns";
import { e2eAlerts } from "@/lib/push/notify";

/**
 * 시험 격리 확인: 격리된 로컬 e2e 서버(SITE_CONTENT_NS=e2e, Vercel 아님)에서만 { ns: "e2e" }, 그 밖에는 404.
 * 값을 쓰는 시험은 시작할 때 이 답을 보고, 격리 서버가 아니면 멈춘다(tests/e2e/lib/isolation.mjs).
 */
export const dynamic = "force-dynamic";

export function GET() {
  const ns = contentNamespace();
  if (!ns) return new Response(null, { status: 404 });
  // alerts: 이 격리 서버가 '보냈을' 새 견적 알림 수(Phase 4h · 실제로는 보내지 않음). 글자는 내보내지 않는다
  return Response.json({ ns, alerts: e2eAlerts().length }, { headers: { "Cache-Control": "no-store" } });
}

/**
 * 격리 서버에서만: 모든 공개 화면의 캐시를 비운다(Phase 4c 0-1).
 * 빌드할 때 만든 화면은 실제 키로 그린 것이라, 시험 시작 때 비워 두면 다음 방문부터 'e2e:' 값으로 새로 그린다.
 * tests/e2e/run-isolated.mjs 가 서버를 띄운 뒤 한 번 부른다. 실제 배포 · 프리뷰에서는 404.
 */
export function POST() {
  const ns = contentNamespace();
  if (!ns) return new Response(null, { status: 404 });
  revalidatePath("/", "layout");
  return Response.json({ ns, revalidated: true }, { headers: { "Cache-Control": "no-store" } });
}
