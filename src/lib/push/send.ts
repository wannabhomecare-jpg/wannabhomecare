/**
 * 휴대폰 알림 보내기(Phase 4c) — 기기 목록과 보낼 도구를 받아 보낸다(DB 는 모른다. 시험에서 바꿔 끼운다).
 *
 * - 요청은 web-push 의 generateRequestDetails(암호화 aes128gcm · VAPID 서명)로 만들고 fetch 로 보낸다.
 *   기기마다 5초 안에 끝내고(AbortSignal.timeout) 서로 기다리지 않는다(Promise.all).
 * - 유효 시간(TTL) 24시간, 긴급도 high, Topic 은 문의마다(같은 문의의 안 간 알림은 하나로).
 * - 201 · 2xx 는 받아들여짐, 404 · 410 은 없어진 기기(지운다), 그 밖은 실패(fail_count + 1).
 * - 기록에는 응답 코드와 푸시 서비스 종류만 남긴다. endpoint 전체 · 키 · 본문은 남기지 않는다.
 */
import { generateRequestDetails } from "web-push";
import type { PushMessage } from "./content";
import { pushTopic } from "./content";
import { DEFAULT_POLICY, endpointService, SERVICE_NAME, type EndpointPolicy, type PushService } from "./endpoint";

export const PUSH_TTL_SECONDS = 24 * 60 * 60;
export const PUSH_TIMEOUT_MS = 5000;

export type PushDevice = { id: string; endpoint: string; p256dh: string; auth: string; fail_count?: number };

export type DeviceOutcome = "accepted" | "gone" | "failed" | "skipped";
export type DeviceResult = { id: string; outcome: DeviceOutcome; status: number | null; service: PushService | null };

export type SendDeps = {
  vapid: { subject: string; publicKey: string; privateKey: string };
  policy?: EndpointPolicy;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  log?: (line: string) => void;
};

export function outcomeOf(status: number): DeviceOutcome {
  if (status >= 200 && status < 300) return "accepted";
  if (status === 404 || status === 410) return "gone";
  return "failed";
}

export async function sendToDevices(devices: PushDevice[], message: PushMessage, deps: SendDeps): Promise<DeviceResult[]> {
  const policy = deps.policy ?? DEFAULT_POLICY;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const timeoutMs = deps.timeoutMs ?? PUSH_TIMEOUT_MS;
  const log = deps.log ?? ((line: string) => console.info(line));
  const payload = JSON.stringify(message);

  return Promise.all(
    devices.map(async (d): Promise<DeviceResult> => {
      const service = endpointService(d.endpoint, policy);
      if (!service) return { id: d.id, outcome: "skipped", status: null, service: null };
      const name = SERVICE_NAME[service];
      try {
        const req = generateRequestDetails({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }, payload, {
          vapidDetails: deps.vapid,
          TTL: PUSH_TTL_SECONDS,
          urgency: "high",
          topic: pushTopic(message.tag),
        });
        const headers: Record<string, string> = {};
        for (const [k, v] of Object.entries(req.headers ?? {})) {
          if (k.toLowerCase() !== "content-length") headers[k] = String(v);
        }
        const res = await fetchImpl(req.endpoint, {
          method: "POST",
          headers,
          body: req.body ? new Uint8Array(req.body) : undefined,
          signal: AbortSignal.timeout(timeoutMs),
        });
        await res.arrayBuffer().catch(() => undefined);
        log(`[push] ${name} ${res.status}`);
        return { id: d.id, outcome: outcomeOf(res.status), status: res.status, service };
      } catch (e) {
        const timeout = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
        log(`[push] ${name} ${timeout ? "시간 초과" : "오류"}`);
        return { id: d.id, outcome: "failed", status: null, service };
      }
    }),
  );
}

/** 결과 요약(화면 · 기록용, 숫자만) */
export function summarize(results: DeviceResult[]) {
  const n = (o: DeviceOutcome) => results.filter((r) => r.outcome === o).length;
  return { sent: results.length, accepted: n("accepted"), gone: n("gone"), failed: n("failed"), skipped: n("skipped") };
}
