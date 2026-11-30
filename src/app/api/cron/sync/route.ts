import { NextResponse } from "next/server";
import { syncPending } from "@/lib/sync";

/**
 * 하루 1번(Vercel Cron, Hobby 한도) 시트·메일 다시 시도.
 * Vercel 은 `Authorization: Bearer <CRON_SECRET>` 을 보낸다. 값이 없거나 다르면 거부한다.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const r = await syncPending();
  return NextResponse.json({ ok: true, processed: r.processed });
}
