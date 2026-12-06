/**
 * 메타 Graph API 오류 분류(Phase 5) — 순수 함수.
 * 기록에는 종류 이름과 메타 오류 코드만 남긴다(토큰 · 요청 주소 · 오류 문장은 남기지 않는다).
 */
export type MetaErrorKind = "token" | "permission" | "rate" | "account" | "network" | "invalid" | "other";

export class MetaError extends Error {
  name = "MetaError";
  constructor(
    readonly kind: MetaErrorKind,
    readonly code: number | null = null,
    readonly subcode: number | null = null,
    readonly status: number | null = null,
  ) {
    super(`${kind}${code !== null ? `:${code}${subcode !== null ? `/${subcode}` : ""}` : ""}`);
  }
  /** DB · 로그에 남기는 짧은 이름(예: 'token:190/463') */
  get label(): string {
    return this.message.slice(0, 60);
  }
}

/** 다시 연결해야 하는 오류인가(토큰이 무효 · 만료 · 권한이 빠짐) */
export function needsReconnect(e: unknown): boolean {
  return e instanceof MetaError && (e.kind === "token" || e.kind === "permission");
}

/**
 * 메타 오류 본문({ error: { code, error_subcode, type } })을 종류로 나눈다.
 * - 190(OAuthException): 토큰이 무효 · 만료 · 해지됨 → token
 * - 10, 200 – 299: 권한 없음 → permission
 * - 4, 17, 32, 613, 80002(Instagram BUC) : 호출 한도 → rate
 */
export function classifyMetaError(status: number, body: unknown): MetaError {
  const err = (body as { error?: { code?: unknown; error_subcode?: unknown; type?: unknown } } | null)?.error;
  const code = typeof err?.code === "number" ? err.code : null;
  const sub = typeof err?.error_subcode === "number" ? err.error_subcode : null;
  if (code === 190 || (code === null && err?.type === "OAuthException" && status === 401)) return new MetaError("token", code, sub, status);
  if (code === 10 || (code !== null && code >= 200 && code <= 299)) return new MetaError("permission", code, sub, status);
  if (code === 4 || code === 17 || code === 32 || code === 613 || code === 80002) return new MetaError("rate", code, sub, status);
  return new MetaError("other", code, sub, status);
}
