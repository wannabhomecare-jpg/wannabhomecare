/**
 * 푸시 기기 주소(endpoint) 허용 목록(Phase 4c) — 순수 함수.
 *
 * 서버가 아무 주소로나 요청을 보내지 않게, https 이고 아는 푸시 서비스의 호스트일 때만 저장하고 보낸다.
 * 근거(공식 문서, docs/reports/phase-4c.md '허용한 푸시 서비스'):
 *  - 구글 FCM(Chrome · 안드로이드 · 삼성 인터넷): fcm.googleapis.com — Chrome 블로그 "Web Push Interoperability Wins"
 *  - 모질라(Firefox): updates.push.services.mozilla.com — MDN PushSubscription.endpoint · autopush 문서
 *  - 애플(Safari · 아이폰 홈 화면 앱): *.push.apple.com — WebKit 블로그 "Web Push for Web Apps on iOS and iPadOS"
 *  - 마이크로소프트(Edge · WNS): *.notify.windows.com — Microsoft WNS 개요("도메인 notify.windows.com, 하위 도메인은 바뀔 수 있음")
 */

export type PushService = "fcm" | "apple" | "mozilla" | "microsoft";

export type EndpointPolicy = {
  /** 호스트가 이것과 같으면 허용 */
  hosts: Record<string, PushService>;
  /** 호스트가 '.<이것>' 으로 끝나면 허용 */
  suffixes: Record<string, PushService>;
  /** 시험에서만: http 와 포트 번호를 허용 */
  allowHttp?: boolean;
};

export const DEFAULT_POLICY: EndpointPolicy = {
  hosts: {
    "fcm.googleapis.com": "fcm",
    "updates.push.services.mozilla.com": "mozilla",
  },
  suffixes: {
    "push.apple.com": "apple",
    "notify.windows.com": "microsoft",
  },
};

export const ENDPOINT_MAX = 1000;

/** 허용 목록의 푸시 서비스면 그 이름, 아니면 null(저장도 발송도 하지 않는다) */
export function endpointService(endpoint: unknown, policy: EndpointPolicy = DEFAULT_POLICY): PushService | null {
  if (typeof endpoint !== "string" || endpoint.length === 0 || endpoint.length > ENDPOINT_MAX) return null;
  let u: URL;
  try {
    u = new URL(endpoint);
  } catch {
    return null;
  }
  if (u.username || u.password) return null;
  if (u.protocol !== "https:" && !(policy.allowHttp && u.protocol === "http:")) return null;
  if (u.port && !policy.allowHttp) return null;
  const host = u.hostname.toLowerCase();
  if (Object.hasOwn(policy.hosts, host)) return policy.hosts[host];
  for (const [suffix, service] of Object.entries(policy.suffixes)) {
    if (host.endsWith(`.${suffix}`)) return service;
  }
  return null;
}

/** 기록에 남기는 이름(주소 전체는 남기지 않는다) */
export const SERVICE_NAME: Record<PushService, string> = {
  fcm: "구글 FCM",
  apple: "애플",
  mozilla: "모질라",
  microsoft: "마이크로소프트",
};

/** 브라우저가 준 구독 값 확인: 주소 · p256dh · auth 모양 */
export type PushSubscriptionInput = { endpoint: string; keys: { p256dh: string; auth: string } };

const B64URL = /^[A-Za-z0-9_-]+={0,2}$/;

export function parseSubscription(v: unknown, policy: EndpointPolicy = DEFAULT_POLICY): PushSubscriptionInput | null {
  if (!v || typeof v !== "object") return null;
  const o = v as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (!endpointService(o.endpoint, policy)) return null;
  const p256dh = o.keys?.p256dh;
  const auth = o.keys?.auth;
  if (typeof p256dh !== "string" || p256dh.length < 40 || p256dh.length > 200 || !B64URL.test(p256dh)) return null;
  if (typeof auth !== "string" || auth.length < 8 || auth.length > 100 || !B64URL.test(auth)) return null;
  return { endpoint: o.endpoint as string, keys: { p256dh, auth } };
}
