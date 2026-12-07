/**
 * 인스타그램 기능 묶음(Phase 5) — 서버 전용. 화면 · 주소 · Cron 은 이 파일만 부른다.
 */
import { revalidatePath } from "next/cache";
import { kstDay } from "@/lib/visit-stats";
import { contentKey } from "@/lib/content-ns";
import { publicMediaUrl } from "@/lib/media-items";
import type { InstagramPostRow } from "@/types/database";
import { encryptToken, parseTokenKey } from "./crypto";
import { MetaError } from "./errors";
import { fetchAccounts, type GraphDeps, type IgAccount } from "./graph";
import { altText } from "./pick";
import { pickFeed } from "./manual";
import { manualViews, readManual } from "./manual-service";
import { dbStore, storageFiles } from "./store";
import { syncInstagram, type SyncResult } from "./sync";
import { chooseAccount, expiringSoon, manualAllowed, missingConfig } from "./rules";

export { missingConfig } from "./rules";

export type ConnectResult = { ok: true; username: string } | { ok: false; why: "no_account" | "other_account" | "unconfigured" | "meta"; error?: string };

/** 토큰을 확인해 암호화해 저장한다(관리자 연결 · 토큰 옮기기 공통). 다른 계정이면 저장하지 않는다 */
export async function saveToken(token: string, via: "owner" | "seed", opts: { expiresAt?: Date | null; graph?: GraphDeps } = {}): Promise<ConnectResult> {
  let key: Buffer;
  try {
    key = parseTokenKey(process.env.INSTAGRAM_TOKEN_KEY);
  } catch {
    return { ok: false, why: "unconfigured" };
  }
  let accounts: IgAccount[];
  try {
    accounts = await fetchAccounts(token, opts.graph);
  } catch (e) {
    const label = e instanceof MetaError ? e.label : "other";
    console.warn(`[instagram] account: ${label}`);
    return { ok: false, why: "meta", error: label };
  }
  const pick = chooseAccount(accounts);
  if (!pick.ok) return pick;
  await dbStore().saveConnection({
    ig_user_id: pick.account.id,
    username: pick.account.username,
    token_ciphertext: encryptToken(token, key),
    token_expires_at: opts.expiresAt?.toISOString() ?? null,
    connected_at: new Date().toISOString(),
    connected_via: via,
    checked_at: null,
    synced_at: null,
    manual_sync_at: null,
    status: "connected",
    last_error: null,
  });
  return { ok: true, username: pick.account.username };
}

/** 가져오기(연결 직후 · Cron · 관리자 단추 · POST /api/instagram/sync) */
export async function runSync(opts: { checkToken?: boolean } = {}): Promise<SyncResult> {
  try {
    const r = await syncInstagram({
      store: dbStore(),
      files: storageFiles(),
      checkToken: opts.checkToken,
      revalidate: () => revalidatePath("/"),
    });
    if (!r.ok && r.why === "reconnect") await alertReconnect().catch(() => {});
    return r;
  } catch (e) {
    console.warn(`[instagram] run: ${e instanceof Error ? e.name : "unknown"}`);
    return { ok: false, why: "error", error: "run" };
  }
}

/** 하루 한 번(Cron): 토큰 상태 확인 + 가져오기. 연결 전이면 아무것도 하지 않는다 */
export async function dailyInstagram(): Promise<string> {
  const r = await runSync({ checkToken: true });
  return r.ok ? `ok:${r.count}` : r.why;
}

export type ManualResult = { ok: true; count: number; posts: AdminPost[] } | { ok: false; message: string };

/** 관리자 [지금 새로 가져오기] — 1분에 한 번까지 */
export async function manualSync(now = new Date()): Promise<ManualResult> {
  const store = dbStore();
  const conn = await store.readConnection();
  if (!conn) return { ok: false, message: "연결된 계정이 없습니다." };
  if (!manualAllowed(conn.manual_sync_at, now)) {
    return { ok: false, message: "방금 가져왔습니다. 1분 뒤에 다시 눌러 주세요." };
  }
  await store.updateConnection({ manual_sync_at: now.toISOString() });
  const r = await runSync();
  if (r.ok) return { ok: true, count: r.count, posts: await adminPosts() };
  if (r.why === "reconnect") return { ok: false, message: "인스타그램 연결이 끊겼습니다. 다시 연결해 주세요." };
  return { ok: false, message: `가져오지 못했습니다. 잠시 뒤 다시 눌러 주세요.${r.error ? ` (${r.error})` : ""}` };
}

/** 연결 끊기: 토큰(연결 줄) · 게시물 줄 · 옮겨 둔 사진을 모두 지운다 */
export async function disconnect(): Promise<{ removedPosts: number; removedFiles: number }> {
  const store = dbStore();
  const files = storageFiles();
  const posts = await store.readPosts();
  await store.deletePosts(posts.map((p) => p.id));
  const listed = await files.list();
  const paths = [...new Set([...posts.map((p) => p.image_path), ...listed])];
  await files.remove(paths);
  await store.deleteConnection();
  revalidatePath("/");
  return { removedPosts: posts.length, removedFiles: paths.length };
}

// ---------- 화면용 ----------

export type FeedPost = { id: string; href: string; src: string; alt: string; kind: InstagramPostRow["media_type"] };

const mediaUrl = (path: string) => publicMediaUrl(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "", path);

export type Feed = { source: "auto" | "manual"; posts: FeedPost[] };

/**
 * 메인 구역(Phase 4g): 연결돼 있고 자동 게시물이 3개 이상이면 자동 게시물,
 * 아니면 직접 올린 게시물(관리자 › 인스타그램 › 게시물 직접 올리기)이 3개 이상이면 그것. 3 · 6 · 9개로 끊는다.
 * 둘 다 아니면 null(구역 머리 + 안내 한 칸).
 */
export async function getInstagramFeed(): Promise<Feed | null> {
  let auto: FeedPost[] | null = null;
  try {
    const store = dbStore();
    if (await store.readConnection()) {
      auto = (await store.readPosts()).map((p, i) => ({ id: p.id, href: p.permalink, src: mediaUrl(p.image_path), alt: altText(p.caption, i), kind: p.media_type }));
    }
  } catch (e) {
    console.warn(`[instagram] feed: ${e instanceof Error ? e.name : "unknown"}`);
  }
  let manual: FeedPost[] = [];
  try {
    manual = manualViews(await readManual()).map((p) => ({ id: p.id, href: p.href, src: p.src, alt: p.alt, kind: "IMAGE" as const }));
  } catch (e) {
    console.warn(`[instagram] manual feed: ${e instanceof Error ? e.name : "unknown"}`);
  }
  return pickFeed(auto, manual);
}

export type AdminPost = { id: string; href: string; src: string; alt: string; kind: InstagramPostRow["media_type"] };
async function adminPosts(): Promise<AdminPost[]> {
  return (await dbStore().readPosts()).map((p, i) => ({ id: p.id, href: p.permalink, src: mediaUrl(p.image_path), alt: altText(p.caption, i), kind: p.media_type }));
}

export type AdminState =
  | { kind: "unconfigured"; missing: string[] }
  | { kind: "disconnected" }
  | {
      kind: "connected" | "reconnect";
      username: string;
      via: "owner" | "seed";
      connectedAt: string;
      syncedAt: string | null;
      checkedAt: string | null;
      expiresAt: string | null;
      expiringSoon: boolean;
      lastError: string | null;
      posts: AdminPost[];
    };

export async function getInstagramAdmin(): Promise<AdminState> {
  const missing = missingConfig();
  if (missing.length) return { kind: "unconfigured", missing };
  const conn = await dbStore().readConnection();
  if (!conn) return { kind: "disconnected" };
  return {
    kind: conn.status === "needs_reconnect" ? "reconnect" : "connected",
    username: conn.username,
    via: conn.connected_via,
    connectedAt: conn.connected_at,
    syncedAt: conn.synced_at,
    checkedAt: conn.checked_at,
    expiresAt: conn.token_expires_at,
    expiringSoon: expiringSoon(conn.token_expires_at),
    lastError: conn.last_error,
    posts: await adminPosts(),
  };
}

/** 대시보드 안내 카드: 다시 연결이 필요하거나 토큰 만료가 14일 안이면 */
export async function instagramNeedsAttention(): Promise<"reconnect" | "expiring" | null> {
  try {
    const conn = await dbStore().readConnection();
    if (!conn) return null;
    if (conn.status === "needs_reconnect") return "reconnect";
    return expiringSoon(conn.token_expires_at) ? "expiring" : null;
  } catch {
    return null;
  }
}

// ---------- 알림 ----------

const ALERT_STATE_KEY = "instagram_alert_state";

/** '다시 연결 필요'를 관리자 휴대폰에 하루 한 번까지 알린다(4c 알림 방식. 실제 배포에서만 보낸다) */
export async function alertReconnect(now = new Date()): Promise<void> {
  const { readPushConfig } = await import("@/lib/push/config");
  const config = readPushConfig();
  if (!config.ok) return;
  const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
  const db = createSupabaseAdminClient();
  const day = kstDay(now);
  const key = contentKey(ALERT_STATE_KEY);
  const { data } = await db.from("site_content").select("value").eq("key", key).maybeSingle();
  if ((data?.value as { day?: string } | null)?.day === day) return;
  await db.from("site_content").upsert({ key, value: { day } as never }, { onConflict: "key" });
  const { deliver } = await import("@/lib/push/notify");
  await deliver({ title: "인스타그램", body: "인스타그램 연결을 다시 해 주세요", url: "/admin/instagram", tag: "instagram" }, { config });
}
