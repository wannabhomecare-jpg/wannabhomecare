/**
 * 인스타그램 연결 링크(Phase 4e) — 서버 전용.
 *
 * 팀장님이 관리자 › 인스타그램에서 [연결 링크 만들기]를 누르면 48시간짜리 링크를 하나 만들어 한 번만 보여 준다.
 * 대표님은 카카오톡으로 받은 그 링크를 열고 [인스타그램 연결하기] 한 번으로 메타 로그인 화면에 간다(관리자 로그인 없이).
 * - 링크 값: 32바이트 무작위(base64url 43자). DB 에는 SHA-256 해시만 둔다. 값은 로그 · 리포트에 남기지 않는다.
 * - 새로 만들면 전 링크는 끝난다(끝 시각을 지금으로).
 * - 연결이 성공하면 그 링크를 '씀'으로 바꾼다. 실패하면 그대로 둔다(끝 시각 전까지 다시 시도할 수 있게).
 * - 링크로 되는 일은 '메타 로그인 화면으로 보내기' 하나뿐이다. 토큰 · 계정 정보 · 게시물 관리는 보여 주지 않는다.
 */
import { createHash, randomBytes } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isTestRows } from "./config";

export const LINK_TTL_MS = 48 * 60 * 60 * 1000;
export const LINK_PATH = "/instagram/connect";
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

/** 링크 값의 모양이 맞는가(DB 를 부르기 전에 거른다) */
export function isLinkToken(token: string | null | undefined): token is string {
  return typeof token === "string" && TOKEN_RE.test(token);
}

export function hashLinkToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function newLinkToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashLinkToken(token) };
}

/** 링크 줄의 상태(순수 함수) */
export type LinkRow = { token_hash: string; expires_at: string; used_at: string | null };
export type LinkCheck = { ok: true; hash: string; expiresAt: string } | { ok: false; reason: "malformed" | "unknown" | "used" | "expired" };

export function judgeLink(token: string | null | undefined, row: LinkRow | null, now = new Date()): LinkCheck {
  if (!isLinkToken(token)) return { ok: false, reason: "malformed" };
  if (!row || row.token_hash !== hashLinkToken(token)) return { ok: false, reason: "unknown" };
  if (row.used_at) return { ok: false, reason: "used" };
  if (new Date(row.expires_at).getTime() <= now.getTime()) return { ok: false, reason: "expired" };
  return { ok: true, hash: row.token_hash, expiresAt: row.expires_at };
}

/** 링크 저장소(시험에서 바꿔 끼운다) */
export interface LinkStore {
  /** 아직 안 쓰고 끝나지 않은 링크를 모두 끝내고, 새 링크를 넣는다 */
  replace(hash: string, expiresAt: Date, now: Date): Promise<void>;
  read(hash: string): Promise<LinkRow | null>;
  /** 아직 안 쓴 링크만 '씀'으로(동시에 두 번 와도 하나만 true) */
  markUsed(hash: string, now: Date): Promise<boolean>;
}

const db = () => createSupabaseAdminClient();

export function dbLinkStore(): LinkStore {
  const T = isTestRows();
  return {
    async replace(hash, expiresAt, now) {
      const sb = db();
      const { error: e1 } = await sb
        .from("instagram_connect_links")
        .update({ expires_at: now.toISOString() })
        .eq("is_test", T)
        .is("used_at", null)
        .gt("expires_at", now.toISOString());
      if (e1) throw new Error(`db:${e1.code}`);
      const { error } = await sb.from("instagram_connect_links").insert({ token_hash: hash, is_test: T, expires_at: expiresAt.toISOString() });
      if (error) throw new Error(`db:${error.code}`);
    },
    async read(hash) {
      const { data, error } = await db()
        .from("instagram_connect_links")
        .select("token_hash, expires_at, used_at")
        .eq("token_hash", hash)
        .eq("is_test", T)
        .maybeSingle();
      if (error) throw new Error(`db:${error.code}`);
      return data;
    },
    async markUsed(hash, now) {
      const { data, error } = await db()
        .from("instagram_connect_links")
        .update({ used_at: now.toISOString() })
        .eq("token_hash", hash)
        .eq("is_test", T)
        .is("used_at", null)
        .select("token_hash");
      if (error) throw new Error(`db:${error.code}`);
      return (data ?? []).length === 1;
    },
  };
}

/** 새 링크 만들기: 전 링크는 끝나고, 값은 이번에 한 번만 돌려준다 */
export async function createConnectLink(store: LinkStore = dbLinkStore(), now = new Date()): Promise<{ token: string; expiresAt: Date }> {
  const { token, hash } = newLinkToken();
  const expiresAt = new Date(now.getTime() + LINK_TTL_MS);
  await store.replace(hash, expiresAt, now);
  return { token, expiresAt };
}

/** 링크를 확인한다(쓰지는 않는다) */
export async function checkConnectLink(token: string | null | undefined, store: LinkStore = dbLinkStore(), now = new Date()): Promise<LinkCheck> {
  if (!isLinkToken(token)) return { ok: false, reason: "malformed" };
  return judgeLink(token, await store.read(hashLinkToken(token)), now);
}

/** 연결 성공 뒤: 그 링크를 '씀'으로 */
export async function markLinkUsed(hash: string, store: LinkStore = dbLinkStore(), now = new Date()): Promise<boolean> {
  return store.markUsed(hash, now);
}

/** 대표님께 보낼 카카오톡 문장(그대로) + 줄바꿈 + 링크 */
export const KAKAO_MESSAGE =
  "대표님, 아래 링크를 눌러 메타 로그인 후 '허용'을 눌러 주시면 홈페이지에 인스타그램이 연결됩니다. 카카오톡 안에서 열리면 사파리나 크롬으로 열어 주세요.";
export function kakaoMessage(url: string): string {
  return `${KAKAO_MESSAGE}\n${url}`;
}
