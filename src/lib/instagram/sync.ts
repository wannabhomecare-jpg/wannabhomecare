/**
 * 인스타그램 가져오기(Phase 5) — 서버 전용.
 *
 * 1. 연결 줄을 읽고 토큰을 푼다(열쇠: INSTAGRAM_TOKEN_KEY)
 * 2. (하루 한 번만) 토큰 상태 확인(debug_token) — 무효면 '다시 연결 필요'
 * 3. 최신 목록을 받아 9개를 고른다(pick.ts). 새 게시물만 사진을 내려받아 옮겨 둔다
 * 4. 9개에서 빠진 게시물은 줄과 사진을 지운다
 * 5. 메인 화면을 새로 만든다(revalidatePath("/"))
 *
 * 실패해도 이미 옮겨 둔 게시물은 그대로 둔다(구역이 갑자기 사라지지 않는다).
 * 메타가 토큰 만료 · 권한 오류를 주면 상태를 needs_reconnect 로 바꾼다. 다음에 성공하면 connected 로 돌아온다.
 * 기록에는 오류 종류 이름과 메타 오류 코드만 남긴다.
 *
 * Phase 7b: 연결 줄을 읽은 뒤의 실패는 모두 last_error 에 남긴다(열쇠 'key' · 메타 오류 이름 · 그 밖의 예외 'run').
 * 토큰 상태 확인만 실패하고 가져오기는 된 날은 'check' 를 남긴다. 연결 줄이 없거나 DB 를 읽지 못하면 남길 곳이 없어
 * 부르는 쪽(Cron 기록 cron_runs)이 결과 낱말로 남긴다.
 */
import { decryptToken, parseTokenKey } from "./crypto";
import { fakeMetaOrigin, postImagePath, readMetaApp, type MetaApp } from "./config";
import { MetaError, needsReconnect } from "./errors";
import { debugToken, fetchMedia, type GraphDeps } from "./graph";
import { downloadImage, toSquareWebp } from "./image";
import { MAX_POSTS, pickPosts } from "./pick";
import type { InstagramFiles, InstagramStore, PostInput } from "./store";

/** 새 사진 옮기기에 쓰는 시간 상한(하루 한 번 Cron 이 시트 · 메일 일을 할 시간을 남긴다). 못 옮긴 것은 다음에 */
export const DOWNLOAD_BUDGET_MS = 25_000;

export type SyncResult =
  | { ok: true; count: number; added: number; removed: number; skipped: number }
  | { ok: false; why: "not-connected" | "unconfigured" | "reconnect" | "error"; error?: string };

export type SyncDeps = {
  store: InstagramStore;
  files: InstagramFiles;
  graph?: GraphDeps;
  app?: MetaApp | null;
  /** 토큰 상태도 확인할까(하루 한 번 Cron) */
  checkToken?: boolean;
  download?: (url: string) => Promise<Buffer>;
  convert?: (buf: Buffer) => Promise<Buffer>;
  revalidate?: () => void;
  now?: () => Date;
  log?: (line: string) => void;
  tokenKey?: string;
};

export async function syncInstagram(deps: SyncDeps): Promise<SyncResult> {
  const { store } = deps;
  const log = deps.log ?? ((l: string) => console.warn(l));
  const conn = await store.readConnection();
  if (!conn) return { ok: false, why: "not-connected" };

  /** 실패 흔적(last_error). 이것마저 실패하면 로그 한 줄만 */
  const note = async (label: string) => {
    try {
      await store.updateConnection({ last_error: label });
    } catch (e) {
      log(`[instagram] note: ${e instanceof Error ? e.message.slice(0, 20) : "unknown"}`);
    }
  };

  let token: string;
  try {
    token = decryptToken(conn.token_ciphertext, parseTokenKey(deps.tokenKey ?? process.env.INSTAGRAM_TOKEN_KEY));
  } catch (e) {
    log(`[instagram] key: ${e instanceof Error ? e.name : "unknown"}`);
    await note("key");
    return { ok: false, why: "unconfigured", error: "key" };
  }

  try {
    return await fetchAndStore(deps, conn, token, log);
  } catch (e) {
    log(`[instagram] run: ${e instanceof Error ? e.message.slice(0, 20) : "unknown"}`);
    await note("run");
    return { ok: false, why: "error", error: "run" };
  }
}

async function fetchAndStore(deps: SyncDeps, conn: { ig_user_id: string }, token: string, log: (line: string) => void): Promise<SyncResult> {
  const { store, files } = deps;
  const now = deps.now ?? (() => new Date());

  const fail = async (e: unknown): Promise<SyncResult> => {
    const err = e instanceof MetaError ? e : new MetaError("other");
    const reconnect = needsReconnect(err);
    log(`[instagram] sync: ${err.label}`);
    await store.updateConnection({ last_error: err.label, ...(reconnect ? { status: "needs_reconnect" as const } : {}) });
    return { ok: false, why: reconnect ? "reconnect" : "error", error: err.label };
  };

  const app = deps.app === undefined ? readMetaApp() : deps.app;
  let checkFailed = false;
  if (deps.checkToken && app) {
    let st;
    try {
      st = await debugToken(app, token, deps.graph);
    } catch (e) {
      if (needsReconnect(e)) return fail(e);
      // 상태 확인만 실패한 것(네트워크 등)은 가져오기를 막지 않는다(가져오기가 되면 last_error 'check')
      log(`[instagram] check: ${e instanceof MetaError ? e.label : "other"}`);
      checkFailed = true;
    }
    if (st) {
      await store.updateConnection({ checked_at: now().toISOString(), token_expires_at: st.expiresAt?.toISOString() ?? null });
      if (!st.valid) return fail(new MetaError("token", st.errorCode ?? 190));
    }
  }

  let media;
  try {
    media = await fetchMedia(token, conn.ig_user_id, deps.graph);
  } catch (e) {
    return fail(e);
  }

  const download = deps.download ?? ((url: string) => downloadImage(url, { fetchImpl: deps.graph?.fetchImpl, env: deps.graph?.env }));
  const convert = deps.convert ?? toSquareWebp;
  const existing = new Map((await store.readPosts()).map((p) => [p.id, p]));
  const candidates = pickPosts(media, 25, fakeMetaOrigin(deps.graph?.env ?? process.env));
  const chosen: PostInput[] = [];
  let added = 0;
  let skipped = 0;
  const started = Date.now();
  for (const c of candidates) {
    if (chosen.length >= MAX_POSTS) break;
    const old = existing.get(c.id);
    let imagePath = old?.image_path;
    if (!imagePath) {
      if (Date.now() - started > DOWNLOAD_BUDGET_MS) {
        skipped += 1;
        continue;
      }
      try {
        const path = postImagePath(c.id);
        await files.put(path, await convert(await download(c.imageUrl)));
        imagePath = path;
        added += 1;
      } catch (e) {
        // 그 게시물만 건너뛰고 다음 것으로 채운다(다음 가져오기 때 다시 해 본다)
        log(`[instagram] image: ${e instanceof Error ? e.name : "unknown"}`);
        skipped += 1;
        continue;
      }
    }
    chosen.push({
      id: c.id,
      permalink: c.permalink,
      media_type: c.mediaType,
      caption: c.caption,
      posted_at: c.postedAt,
      image_path: imagePath,
      position: chosen.length,
    });
  }

  const keep = new Set(chosen.map((p) => p.id));
  const gone = [...existing.values()].filter((p) => !keep.has(p.id));
  await store.upsertPosts(chosen);
  if (gone.length) {
    await store.deletePosts(gone.map((p) => p.id));
    await files.remove(gone.map((p) => p.image_path));
  }
  await store.updateConnection({ synced_at: now().toISOString(), status: "connected", last_error: checkFailed ? "check" : null });
  try {
    deps.revalidate?.();
  } catch (e) {
    // 메인을 새로 그리지 못해도 가져오기는 끝났다(다음 다시 그릴 때 보인다)
    log(`[instagram] revalidate: ${e instanceof Error ? e.name : "unknown"}`);
  }
  return { ok: true, count: chosen.length, added, removed: gone.length, skipped };
}
