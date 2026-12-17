import { getBoardData } from "@/lib/board";

/**
 * 공개 견적 현황 값(Phase 7c): { rows: 목록 줄(가린 이름 · 시/구 · 서비스 · 상태 · 시각만, 7일 안 · 최대 8), total: 홈페이지 견적 수 }.
 * 화면이 60초마다 다시 읽는다.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const data = await getBoardData();
  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
}
