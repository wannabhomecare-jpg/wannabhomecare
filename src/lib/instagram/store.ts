/**
 * 인스타그램 DB · 사진 저장소(Phase 5) — 서버 전용(서버 키).
 *
 * 실제 배포는 is_test = false 줄만, 격리된 로컬 e2e 서버(SITE_CONTENT_NS=e2e)는 is_test = true 줄만 읽고 쓴다.
 * 사진은 site-media 버킷의 instagram/<게시물 ID>.webp(시험은 e2e/instagram/…)에만 두고 지운다.
 */
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { SITE_MEDIA_BUCKET } from "@/lib/media-items";
import type { InstagramConnectionRow, InstagramPostRow } from "@/types/database";
import { cleanDetail, KEEP_DAYS, type AttemptRow, type AttemptStage, type AttemptVia } from "./attempts";
import { isTestRows } from "./config";

export type ConnectionPatch = Partial<Omit<InstagramConnectionRow, "is_test" | "updated_at">>;
export type PostInput = Omit<InstagramPostRow, "is_test" | "created_at">;

/** 시험 줄인가(격리 서버) */
const T = () => isTestRows();
const db = () => createSupabaseAdminClient();

export interface InstagramStore {
  readConnection(): Promise<InstagramConnectionRow | null>;
  saveConnection(row: Omit<InstagramConnectionRow, "is_test" | "updated_at">): Promise<void>;
  updateConnection(patch: ConnectionPatch): Promise<void>;
  deleteConnection(): Promise<void>;
  readPosts(): Promise<InstagramPostRow[]>;
  upsertPosts(rows: PostInput[]): Promise<void>;
  deletePosts(ids: string[]): Promise<void>;
}

export interface InstagramFiles {
  put(path: string, body: Buffer): Promise<void>;
  remove(paths: string[]): Promise<void>;
  /** 이 서버(실제 · 시험)의 사진 폴더에 있는 파일 경로 */
  list(): Promise<string[]>;
}

export function dbStore(): InstagramStore {
  return {
    async readConnection() {
      const { data, error } = await db().from("instagram_connection").select("*").eq("is_test", T()).maybeSingle();
      if (error) throw new Error(`db:${error.code}`);
      return data;
    },
    async saveConnection(row) {
      const { error } = await db().from("instagram_connection").upsert({ ...row, is_test: T() }, { onConflict: "is_test" });
      if (error) throw new Error(`db:${error.code}`);
    },
    async updateConnection(patch) {
      const { error } = await db().from("instagram_connection").update(patch).eq("is_test", T());
      if (error) throw new Error(`db:${error.code}`);
    },
    async deleteConnection() {
      const { error } = await db().from("instagram_connection").delete().eq("is_test", T());
      if (error) throw new Error(`db:${error.code}`);
    },
    async readPosts() {
      const { data, error } = await db()
        .from("instagram_posts")
        .select("*")
        .eq("is_test", T())
        .order("position", { ascending: true })
        .order("posted_at", { ascending: false });
      if (error) throw new Error(`db:${error.code}`);
      return data ?? [];
    },
    async upsertPosts(rows) {
      if (rows.length === 0) return;
      const { error } = await db()
        .from("instagram_posts")
        .upsert(
          rows.map((r) => ({ ...r, is_test: T() })),
          { onConflict: "is_test,id" },
        );
      if (error) throw new Error(`db:${error.code}`);
    },
    async deletePosts(ids) {
      if (ids.length === 0) return;
      const { error } = await db().from("instagram_posts").delete().eq("is_test", T()).in("id", ids);
      if (error) throw new Error(`db:${error.code}`);
    },
  };
}

/** 이 서버의 사진 폴더: 실제 instagram/, 시험 e2e/instagram/ */
export function imageFolder(): string {
  return T() ? "e2e/instagram" : "instagram";
}

/** 지울 수 있는 경로인가: 이 서버의 폴더 안의 <ID>.webp 만 */
export function ownImagePath(path: string): boolean {
  const folder = imageFolder();
  return path.startsWith(`${folder}/`) && /^[0-9A-Za-z_]{1,64}\.webp$/.test(path.slice(folder.length + 1));
}

export function storageFiles(): InstagramFiles {
  const bucket = () => db().storage.from(SITE_MEDIA_BUCKET);
  return {
    async put(path, body) {
      if (!ownImagePath(path)) throw new Error("path");
      const { error } = await bucket().upload(path, body, { contentType: "image/webp", upsert: true, cacheControl: "31536000" });
      if (error) throw new Error("storage:upload");
    },
    async remove(paths) {
      const safe = paths.filter(ownImagePath);
      if (safe.length === 0) return;
      const { error } = await bucket().remove(safe);
      if (error) throw new Error("storage:remove");
    },
    async list() {
      const folder = imageFolder();
      const { data, error } = await bucket().list(folder, { limit: 1000 });
      if (error) throw new Error("storage:list");
      return (data ?? []).filter((f) => f.id).map((f) => `${folder}/${f.name}`);
    },
  };
}

/**
 * 한 번만 쓰는 연결 표시를 넣는다(15분). 하루 지난 표시는 함께 지운다.
 * linkHash: 연결 링크(Phase 4e)에서 시작했으면 그 링크의 해시 — 연결이 성공하면 그 링크를 '씀'으로 바꾼다.
 */
export async function insertState(nonce: string, expiresAt: Date, linkHash: string | null = null): Promise<void> {
  const sb = db();
  await sb.from("instagram_oauth_states").delete().lt("expires_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
  const { error } = await sb
    .from("instagram_oauth_states")
    .insert({ value: nonce, is_test: T(), expires_at: expiresAt.toISOString(), link_hash: linkHash });
  if (error) throw new Error(`db:${error.code}`);
}

/**
 * 표시를 한 번 쓴다: 아직 쓰지 않았고 만료 전일 때만 ok(동시에 두 번 와도 하나만 ok).
 * 그 표시가 연결 링크에서 왔으면 링크 해시도 돌려준다.
 */
export async function consumeState(nonce: string, now = new Date()): Promise<{ ok: boolean; linkHash: string | null }> {
  const { data, error } = await db()
    .from("instagram_oauth_states")
    .update({ used_at: now.toISOString() })
    .eq("value", nonce)
    .eq("is_test", T())
    .is("used_at", null)
    .gt("expires_at", now.toISOString())
    .select("value, link_hash");
  if (error) throw new Error(`db:${error.code}`);
  const rows = data ?? [];
  return { ok: rows.length === 1, linkHash: rows.length === 1 ? (rows[0].link_hash ?? null) : null };
}

/**
 * 연결 시도 한 줄을 남긴다(Phase 4g). 실패해도 연결 흐름을 막지 않는다(경고 한 줄만, 값 없이).
 * 90일 지난 줄은 함께 지운다.
 */
export async function recordAttempt(stage: AttemptStage, opts: { via?: AttemptVia | null; detail?: string | null } = {}): Promise<void> {
  try {
    const sb = db();
    await sb
      .from("instagram_connect_events")
      .delete()
      .eq("is_test", T())
      .lt("created_at", new Date(Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000).toISOString());
    const { error } = await sb
      .from("instagram_connect_events")
      .insert({ is_test: T(), stage, via: opts.via ?? null, detail: cleanDetail(opts.detail) });
    if (error) throw new Error(`db:${error.code}`);
  } catch (e) {
    console.warn(`[instagram] attempt log: ${e instanceof Error ? e.message.slice(0, 20) : "unknown"}`);
  }
}

/** 최근 연결 시도(새것부터). 읽지 못하면 빈 목록 */
export async function readAttempts(limit = 20): Promise<AttemptRow[]> {
  try {
    const { data, error } = await db()
      .from("instagram_connect_events")
      .select("created_at, stage, via, detail")
      .eq("is_test", T())
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw new Error(`db:${error.code}`);
    return (data ?? []) as AttemptRow[];
  } catch (e) {
    console.warn(`[instagram] attempt read: ${e instanceof Error ? e.message.slice(0, 20) : "unknown"}`);
    return [];
  }
}
