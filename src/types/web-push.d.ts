// web-push 4.0.0 은 타입 파일이 없다. 이 저장소가 쓰는 함수만 적는다(node_modules/web-push/src/web-push-lib.js · vapid-helper.js).
declare module "web-push" {
  export type PushSubscriptionLike = { endpoint: string; keys: { p256dh: string; auth: string } };
  export type VapidDetails = { subject: string; publicKey: string; privateKey: string };
  export type RequestOptions = {
    vapidDetails?: VapidDetails;
    TTL?: number;
    urgency?: "very-low" | "low" | "normal" | "high";
    topic?: string;
    contentEncoding?: "aes128gcm" | "aesgcm";
    headers?: Record<string, string>;
  };
  export type RequestDetails = {
    method: "POST";
    endpoint: string;
    headers: Record<string, string | number>;
    body: Buffer | null;
  };
  export function generateRequestDetails(
    subscription: PushSubscriptionLike,
    payload?: string | Buffer | null,
    options?: RequestOptions,
  ): RequestDetails;
  export function generateVAPIDKeys(): { publicKey: string; privateKey: string };
}
