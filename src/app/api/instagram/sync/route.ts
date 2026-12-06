import { NextResponse } from "next/server";
import { runSync } from "@/lib/instagram/service";

/**
 * 인스타그램 새로 가져오기(Phase 5) — CRON_SECRET 으로 보호한다. 토큰 옮기기 스크립트(scripts/instagram-seed.mjs)가 부른다.
 * 응답에는 게시물 수와 상태만 담는다(토큰 · 주소 · 캡션 없음).
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const r = await runSync();
  const body = r.ok ? { ok: true, count: r.count, added: r.added, removed: r.removed, skipped: r.skipped } : { ok: false, why: r.why, error: r.error ?? null };
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}
