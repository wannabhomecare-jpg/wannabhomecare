import { NextResponse } from "next/server";
import { recordCronRun } from "@/lib/cron/record";
import { runCron } from "@/lib/cron/run";
import { dailyInstagram } from "@/lib/instagram/service";
import { morningDigest } from "@/lib/push/notify";
import { syncPending } from "@/lib/sync";

/**
 * 하루 1번(Vercel Cron, Hobby 한도) — 아침 요약 알림 · 시트 · 메일 다시 시도 · 인스타그램 가져오기.
 * Vercel 은 `Authorization: Bearer <CRON_SECRET>` 을 보낸다. 값이 없거나 다르면 거부한다.
 * 일정은 vercel.json 의 "0 0 * * *"(UTC) = 한국 시각 9시 – 9시 59분 사이(Hobby 는 그 시간 안 어느 때).
 *
 * Phase 7b: 세 단계를 응답 전에 함께 돌린다(src/lib/cron/run.ts). 단계마다 시간 한도가 있고, 어느 단계가 실패해도 다른 단계는 그대로 간다.
 * 예전에는 인스타그램 단계를 응답 뒤(after)에 돌렸는데, 12/08 – 12/16 동안 DB 에 흔적이 하나도 남지 않았다.
 * 실행마다 단계별 결과(시각 · 결과 낱말)를 site_content 'cron_runs' 에 남긴다.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const { run, recorded } = await runCron({
    digest: () => morningDigest(),
    sheets: () => syncPending(),
    instagram: () => dailyInstagram(),
    record: recordCronRun,
  });
  const steps = Object.fromEntries(Object.entries(run.steps).map(([k, s]) => [k, { ok: s.ok, result: s.result }]));
  return NextResponse.json({ ok: true, at: run.at, ms: run.ms, recorded, steps }, { headers: { "Cache-Control": "no-store" } });
}
