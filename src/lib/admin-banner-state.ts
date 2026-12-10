/** 관리자 빨간 띠의 상태(Phase 4h) — 서버 · 브라우저가 같이 쓰는 모양만(서버 코드를 끌어오지 않는다) */
import type { InstagramBanner } from "@/lib/instagram/rules";
import type { AlertsMode } from "@/lib/push/config";

export type AdminBannerState = { push: boolean; instagram: InstagramBanner; /** Phase 4i — 메일 연결이 끊김(앱 비밀번호 인증 실패) */ mail?: boolean };

export const NO_BANNERS: AdminBannerState = { push: false, instagram: null, mail: false };

/** 휴대폰 알림 띠를 둘까(순수 함수). 프리뷰 · 로컬(off)은 그 주소에서 알림을 켤 수 없어 두지 않는다 */
export function pushBannerOn(o: { mode: AlertsMode; mailConfigured: boolean; devices: number }): boolean {
  if (o.mode === "off") return false;
  return o.devices === 0 && !o.mailConfigured;
}
