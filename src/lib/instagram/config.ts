/**
 * 인스타그램 연결 설정(Phase 5) — 서버 전용.
 *
 * 메타 공식 'Instagram API with Unified Login'(호스트 graph.facebook.com, 권한 instagram_basic).
 * 근거(2026-12-06 에 읽은 문서): docs/reports/phase-5.md '공식 문서 근거'.
 *
 * 메타 서버 주소는 상수다. 격리된 로컬 e2e 서버(SITE_CONTENT_NS=e2e)에서만 INSTAGRAM_FAKE_META 로
 * 시험용 가짜 서버 주소로 바꿀 수 있고, Vercel 에서는 무시한다(content-ns 와 같은 규칙).
 */
import { contentNamespace } from "@/lib/content-ns";

/** 문서가 쓰는 Graph API 버전(Graph API changelog: v27.0, 2026-11-04) */
export const GRAPH_VERSION = "v27.0";
export const GRAPH_HOST = "https://graph.facebook.com";
/** 로그인 화면(Get started 의 주소는 버전 없이 쓴다) */
export const DIALOG_URL = "https://www.facebook.com/dialog/oauth";
/** 연결할 수 있는 계정은 이것 하나다 */
export const ALLOWED_USERNAME = "wannab.homecare";
/** 메타 앱에 저장한 리디렉션 URL(실제 주소) */
export const SITE_REDIRECT_URI = "https://wannabhomecare.com/api/instagram/callback";

type Env = Record<string, string | undefined>;

export type MetaHosts = { graph: string; dialog: string; fake: boolean };

/** 메타 주소. 격리 서버에서 INSTAGRAM_FAKE_META 가 있으면 가짜 서버(시험)로 */
export function metaHosts(env: Env = process.env): MetaHosts {
  const fake = contentNamespace(env) ? env.INSTAGRAM_FAKE_META?.trim() : undefined;
  if (fake && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(fake)) {
    return { graph: `${fake}/graph`, dialog: `${fake}/dialog/oauth`, fake: true };
  }
  return { graph: GRAPH_HOST, dialog: DIALOG_URL, fake: false };
}

/** 격리 서버가 가짜 메타 서버를 쓸 때 그 origin(사진 주소 허용용). 실제 배포 · 평소에는 null */
export function fakeMetaOrigin(env: Env = process.env): string | null {
  const h = metaHosts(env);
  return h.fake ? new URL(h.graph).origin : null;
}

export type MetaApp = { appId: string; appSecret: string; configId: string };

/** 메타 앱 값 3개. 하나라도 없으면 null('설정 전') */
export function readMetaApp(env: Env = process.env): MetaApp | null {
  const appId = env.META_APP_ID?.trim();
  const appSecret = env.META_APP_SECRET?.trim();
  const configId = env.META_LOGIN_CONFIG_ID?.trim();
  if (!appId || !appSecret || !configId) return null;
  if (!/^\d{5,20}$/.test(appId) || !/^\d{5,20}$/.test(configId)) return null;
  return { appId, appSecret, configId };
}

/**
 * 메타가 돌려보낼 주소. 실제 배포는 메타 앱에 저장한 실제 주소 그대로다.
 * 격리 서버(시험)만 그 서버의 주소를 쓴다(가짜 메타 서버가 그리로 돌려보낸다).
 */
export function redirectUri(requestOrigin: string, env: Env = process.env): string {
  if (contentNamespace(env)) return `${requestOrigin.replace(/\/$/, "")}/api/instagram/callback`;
  return SITE_REDIRECT_URI;
}

/** 지금 서버가 시험 줄(is_test=true)을 쓰는가 */
export function isTestRows(env: Env = process.env): boolean {
  return contentNamespace(env) !== null;
}

/** 옮겨 둔 사진의 저장 경로(site-media 버킷). 시험은 e2e/ 아래 */
export function postImagePath(id: string, env: Env = process.env): string {
  return `${isTestRows(env) ? "e2e/" : ""}instagram/${id}.webp`;
}

/** 로그인 화면 주소. 인자는 Get started · Facebook Login for Business 문서대로 */
export function dialogUrl(app: MetaApp, redirect: string, state: string, env: Env = process.env): string {
  const u = new URL(metaHosts(env).dialog);
  u.searchParams.set("client_id", app.appId);
  u.searchParams.set("config_id", app.configId);
  u.searchParams.set("redirect_uri", redirect);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("override_default_response_type", "true");
  u.searchParams.set("state", state);
  return u.toString();
}
