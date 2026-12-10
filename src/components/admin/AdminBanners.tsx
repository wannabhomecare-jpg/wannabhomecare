"use client";

import Link from "next/link";
import { BellOff } from "@/components/icons";
import { InstagramGlyph } from "@/components/icons/BrandLogos";
import { MAIL_BROKEN_TEXT } from "@/lib/sync/mail-health-text";
import type { AdminBannerState } from "@/lib/admin-banner-state";

const BAR = "flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-live px-4 py-3 text-white shadow-sm";
const BUTTON = "inline-flex min-h-11 shrink-0 items-center rounded-lg bg-white px-4 text-sm font-bold text-live hover:bg-slate-100";

/**
 * 관리자 모든 화면 맨 위의 빨간 띠(Phase 4h). 값은 레이아웃(서버)이 읽어 넘긴다 — src/lib/admin-banners.ts
 * 그 설정 화면에 이미 있으면 [~ 설정으로] 단추는 두지 않는다.
 */
export function AdminBanners({ state, pathname }: { state: AdminBannerState; pathname: string }) {
  if (!state.push && !state.instagram && !state.mail) return null;
  return (
    <div className="mb-6 space-y-3" data-admin-banners>
      {state.push && (
        <section data-push-banner className={BAR} aria-label="휴대폰 알림">
          <BellOff size={20} className="shrink-0" aria-hidden />
          <p className="min-w-0 flex-1 text-sm font-bold">지금은 견적이 들어와도 알림이 가지 않습니다. 휴대폰 알림을 켜 주세요.</p>
          {pathname !== "/admin/alerts" && (
            <Link href="/admin/alerts" className={BUTTON}>
              알림 설정으로
            </Link>
          )}
        </section>
      )}
      {state.mail && (
        <section data-mail-banner className={BAR} aria-label="메일 연결">
          <p className="min-w-0 flex-1 text-sm font-bold">{MAIL_BROKEN_TEXT}</p>
        </section>
      )}
      {state.instagram && (
        <section data-instagram-banner={state.instagram} className={BAR} aria-label="인스타그램 연결">
          <InstagramGlyph aria-hidden className="size-5 shrink-0" />
          <p className="min-w-0 flex-1 text-sm font-bold">
            {state.instagram === "expiring"
              ? "인스타그램 연결이 곧 끊깁니다. 연결 링크를 만들어 대표님께 보내 주세요."
              : "인스타그램 연결이 끊겼습니다. 연결 링크를 만들어 대표님께 보내 주세요."}
          </p>
          {pathname !== "/admin/instagram" && (
            <Link href="/admin/instagram" className={BUTTON}>
              인스타그램 설정으로
            </Link>
          )}
        </section>
      )}
    </div>
  );
}
