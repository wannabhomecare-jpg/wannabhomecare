/**
 * 메타 Graph API 호출(Phase 5) — 서버 전용. 부르는 곳은 아래 넷뿐이다(로그인 화면은 config 의 dialogUrl).
 *  1. 코드 교환     GET /oauth/access_token
 *  2. 계정 확인     GET /me/assigned_instagram_accounts?fields=id,username
 *  3. 게시물 목록   GET /<IG 계정 ID>/media?fields=…
 *  4. 토큰 상태     GET /debug_token
 * 메시지 · 댓글 · 게시 · 광고 · 통계 쪽은 부르지 않는다.
 *
 * 토큰 · 코드 · 앱 시크릿이 주소에 들어가는 요청이 있으므로 요청 주소는 어디에도 기록하지 않는다.
 * 실패는 MetaError(종류 · 메타 오류 코드)로만 알린다. 메타가 준 오류 문장도 남기지 않는다.
 */
import { GRAPH_VERSION, metaHosts, type MetaApp } from "./config";
import { classifyMetaError, MetaError } from "./errors";
import type { GraphMedia } from "./pick";

export const META_TIMEOUT_MS = 10_000;
export const MEDIA_FIELDS = "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp";

export type GraphDeps = { fetchImpl?: typeof fetch; env?: Record<string, string | undefined> };

async function getJson(path: string, params: Record<string, string>, deps: GraphDeps = {}): Promise<unknown> {
  const url = new URL(`${metaHosts(deps.env).graph}/${GRAPH_VERSION}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  let res: Response;
  try {
    res = await (deps.fetchImpl ?? fetch)(url, { signal: AbortSignal.timeout(META_TIMEOUT_MS), cache: "no-store", redirect: "error" });
  } catch {
    throw new MetaError("network");
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok || (body as { error?: unknown } | null)?.error) throw classifyMetaError(res.status, body);
  return body;
}

/** 1. 로그인 화면이 돌려준 code 를 시스템 사용자 토큰(Business Integration System User Access Token)으로 바꾼다 */
export async function exchangeCode(app: MetaApp, code: string, redirect: string, deps: GraphDeps = {}): Promise<{ token: string; expiresAt: Date | null }> {
  const body = (await getJson(
    "/oauth/access_token",
    // redirect_uri: Get started 의 예에는 없지만 수동 로그인 흐름 문서는 '로그인 때와 같은 값'을 요구한다 → 같은 값을 보낸다
    { client_id: app.appId, client_secret: app.appSecret, redirect_uri: redirect, code },
    deps,
  )) as { access_token?: unknown; expires_in?: unknown };
  if (typeof body?.access_token !== "string" || !body.access_token) throw new MetaError("invalid");
  const sec = typeof body.expires_in === "number" && body.expires_in > 0 ? body.expires_in : null;
  return { token: body.access_token, expiresAt: sec ? new Date(Date.now() + sec * 1000) : null };
}

export type IgAccount = { id: string; username: string };

/** 2. 토큰에 연결된 인스타그램 계정(이 토큰의 /me 는 시스템 사용자라 assigned_instagram_accounts 를 쓴다) */
export async function fetchAccounts(token: string, deps: GraphDeps = {}): Promise<IgAccount[]> {
  const body = (await getJson("/me/assigned_instagram_accounts", { fields: "id,username", access_token: token }, deps)) as {
    data?: { id?: unknown; username?: unknown }[];
  };
  return (body?.data ?? [])
    .filter((a): a is { id: string; username: string } => typeof a?.id === "string" && typeof a?.username === "string")
    .map((a) => ({ id: a.id, username: a.username }));
}

/** 3. 최신 게시물 목록(최근 것부터). 9개를 채우려고 25개까지 받는다 */
export async function fetchMedia(token: string, igUserId: string, deps: GraphDeps = {}): Promise<GraphMedia[]> {
  if (!/^\d{1,40}$/.test(igUserId)) throw new MetaError("invalid");
  const body = (await getJson(`/${igUserId}/media`, { fields: MEDIA_FIELDS, limit: "25", access_token: token }, deps)) as { data?: GraphMedia[] };
  return Array.isArray(body?.data) ? body.data : [];
}

export type TokenStatus = { valid: boolean; expiresAt: Date | null; dataAccessExpiresAt: Date | null; errorCode: number | null };

/** 4. 토큰 상태(debug_token, 앱 토큰 '앱 ID|앱 시크릿'으로). expires_at 0 은 '만료 없음' */
export async function debugToken(app: MetaApp, token: string, deps: GraphDeps = {}): Promise<TokenStatus> {
  const body = (await getJson("/debug_token", { input_token: token, access_token: `${app.appId}|${app.appSecret}` }, deps)) as {
    data?: { is_valid?: unknown; expires_at?: unknown; data_access_expires_at?: unknown; error?: { code?: unknown } };
  };
  const d = body?.data ?? {};
  const at = (v: unknown) => (typeof v === "number" && v > 0 ? new Date(v * 1000) : null);
  return {
    valid: d.is_valid === true,
    expiresAt: at(d.expires_at),
    dataAccessExpiresAt: at(d.data_access_expires_at),
    errorCode: typeof d.error?.code === "number" ? d.error.code : null,
  };
}
