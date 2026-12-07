/**
 * 휴대폰 알림을 보낼 수 있는지(Phase 4c) — 순수 함수.
 *
 * 알림은 Vercel 의 Production 배포에서만 보낸다. 로컬 · 프리뷰에서는 `.env.local` 에 키가 있어도 보내지 않는다
 * (등록된 기기는 대표님의 실제 휴대폰이다 — 로컬에서 시험 견적을 넣었다고 울리면 안 된다).
 * SYNC_DISABLED=1 이거나 격리된 e2e 서버(SITE_CONTENT_NS=e2e)여도 보내지 않는다.
 */
import { contentNamespace } from "@/lib/content-ns";

type Env = Record<string, string | undefined>;

export type PushOff = "not-production" | "sync-disabled" | "isolated" | "no-keys" | "no-site-url";

export type PushConfig =
  | { ok: true; publicKey: string; privateKey: string; subject: string }
  | { ok: false; why: PushOff; publicKey: string | null };

const clean = (v: string | undefined) => {
  const t = v?.trim().replace(/^["']|["']$/g, "");
  return t ? t : null;
};

export function readPushConfig(env: Env = process.env): PushConfig {
  const publicKey = clean(env.WEB_PUSH_PUBLIC_KEY);
  const privateKey = clean(env.WEB_PUSH_PRIVATE_KEY);
  if (contentNamespace(env)) return { ok: false, why: "isolated", publicKey };
  if (env.SYNC_DISABLED === "1") return { ok: false, why: "sync-disabled", publicKey: null };
  if (env.VERCEL_ENV !== "production") return { ok: false, why: "not-production", publicKey: null };
  if (!publicKey || !privateKey) return { ok: false, why: "no-keys", publicKey: null };
  // VAPID 연락처(subject)는 사이트 주소(https). 메일 주소를 넣지 않는다
  const site = clean(env.NEXT_PUBLIC_SITE_URL);
  if (!site || !/^https:\/\//.test(site)) return { ok: false, why: "no-site-url", publicKey: null };
  return { ok: true, publicKey, privateKey, subject: site.replace(/\/+$/, "") };
}

/**
 * '알림 설정' 화면의 상태
 * - live: 실제 배포 — 버튼이 켜지고 알림을 보낸다
 * - e2e: 격리된 e2e 서버 — 화면 상태를 찍을 수 있게 버튼은 켜되, 보내지 않고 기기는 서버 메모리에만 둔다
 * - off: 프리뷰 · 로컬 — "이 주소에서는 알림을 쓸 수 없습니다(설정 전)."
 */
export type AlertsMode = "live" | "e2e" | "off";

export function alertsMode(cfg: PushConfig): AlertsMode {
  if (cfg.ok) return "live";
  return cfg.why === "isolated" ? "e2e" : "off";
}

/**
 * 견적 목록 · 상세의 '휴대폰' 표시: 보냄 · 설정 전 · 알림 받은 휴대폰 없음(Phase 4h 에 '기기 없음'에서 바꿈).
 * 설정과 기기가 있는데 보낸 기록이 없으면(이 기능 전에 들어온 문의, 모든 기기가 받지 않음) '안 보냄'.
 */
export type PushStatus = "sent" | "unconfigured" | "no-devices" | "not-sent";
export const PUSH_BADGE_TEXT: Record<PushStatus, string> = {
  sent: "휴대폰 보냄",
  unconfigured: "휴대폰 설정 전",
  "no-devices": "알림 받은 휴대폰 없음",
  "not-sent": "휴대폰 안 보냄",
};

export function pushStatus(r: { push_sent_at: string | null }, configured: boolean, devices: number): PushStatus {
  if (r.push_sent_at) return "sent";
  if (!configured) return "unconfigured";
  if (devices === 0) return "no-devices";
  return "not-sent";
}
