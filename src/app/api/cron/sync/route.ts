import { after, NextResponse } from "next/server";
import { syncPending } from "@/lib/sync";
import { morningDigest } from "@/lib/push/notify";
import { dailyInstagram } from "@/lib/instagram/service";

/**
 * 하루 1번(Vercel Cron, Hobby 한도) 시트·메일 다시 시도.
 * Vercel 은 `Authorization: Bearer <CRON_SECRET>` 을 보낸다. 값이 없거나 다르면 거부한다.
 * Phase 4c: 그 앞에 '연락 전 견적' 아침 요약 알림을 따로 보낸다(실패해도 시트·메일은 그대로 간다).
 * 일정은 vercel.json 의 "0 0 * * *"(UTC) = 한국 시각 9시 – 9시 59분 사이(Hobby 는 그 시간 안 어느 때).
 * Phase 5: 인스타그램 새로 가져오기(토큰 상태 확인 포함)를 응답 뒤(after)에 따로 한다.
 * 아침 요약 · 시트 · 메일과 서로 기다리지 않고, 어느 쪽이 실패해도 다른 쪽은 그대로 간다.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  after(async () => {
    try {
      console.info(`[cron] instagram: ${await dailyInstagram()}`);
    } catch (e) {
      console.warn("[cron] instagram:", e instanceof Error ? e.name : "unknown");
    }
  });
  let digest: string;
  try {
    const d = await morningDigest();
    digest = d.ok ? `sent:${d.accepted}/${d.sent}` : d.why;
  } catch (e) {
    digest = "error";
    console.warn("[cron] digest:", e instanceof Error ? e.name : "unknown");
  }
  const r = await syncPending();
  return NextResponse.json({ ok: true, processed: r.processed, digest });
}
