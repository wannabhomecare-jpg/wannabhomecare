/**
 * 관리자 모든 화면 맨 위의 빨간 띠(Phase 4h) — 서버 전용. 레이아웃이 한 번 읽어 AdminShell 에 넘긴다.
 * - 휴대폰 알림: 알림 받는 휴대폰이 0대이고 메일 알림도 설정 전이면(= 견적이 들어와도 아무 데도 알리지 않음)
 * - 메일(Phase 4i): 보내다 인증 실패(앱 비밀번호 취소 등)가 났을 때
 * - 인스타그램: 연결이 끊겼거나(연결 전 · 다시 연결 필요) 토큰 만료가 7일 안이면
 * 로그인 전(로그인 화면)에는 아무것도 읽지 않는다. 읽다가 실패하면 그 띠는 두지 않는다(화면을 막지 않는다).
 */
import { readAdminSession } from "@/lib/auth";
import { alertsMode, readPushConfig } from "@/lib/push/config";
import { readSyncConfig } from "@/lib/sync/config";
import { mailBroken } from "@/lib/sync/mail-health";
import { NO_BANNERS, pushBannerOn, type AdminBannerState } from "@/lib/admin-banner-state";

export { NO_BANNERS, pushBannerOn, type AdminBannerState };

async function pushBanner(): Promise<boolean> {
  const mode = alertsMode(readPushConfig());
  if (mode === "off") return false;
  const mailConfigured = !!readSyncConfig().mail;
  if (mailConfigured) return false;
  try {
    const { deviceStore } = await import("@/lib/push/store");
    const devices = (await (await deviceStore()).list()).length;
    return pushBannerOn({ mode, mailConfigured, devices });
  } catch {
    return false;
  }
}

export async function adminBanners(): Promise<AdminBannerState> {
  try {
    if (!(await readAdminSession()).ok) return NO_BANNERS;
  } catch {
    return NO_BANNERS;
  }
  const { instagramBannerState } = await import("@/lib/instagram/service");
  const mailOn = !!readSyncConfig().mail;
  const [push, instagram, mail] = await Promise.all([pushBanner(), instagramBannerState(), mailOn ? mailBroken() : Promise.resolve(false)]);
  return { push, instagram, mail };
}
