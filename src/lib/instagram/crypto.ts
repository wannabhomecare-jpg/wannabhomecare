/**
 * 인스타그램 접근 토큰 암호화(Phase 5) — 서버 전용.
 *
 * AES-256-GCM. 열쇠는 환경변수 INSTAGRAM_TOKEN_KEY(무작위 32바이트, base64). DB 에는 암호문만 둔다.
 * 모양: v1.<iv 12바이트>.<인증 태그 16바이트>.<암호문> (모두 base64url)
 * 추가 인증 데이터(AAD)에 용도 글자를 넣어, 다른 곳의 암호문을 옮겨 붙여도 풀리지 않게 한다.
 * 열쇠가 다르거나 글자가 한 자라도 바뀌면 풀리지 않는다(예외).
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const AAD = Buffer.from("wannabhomecare:instagram-token:v1");
const PREFIX = "v1";

export class TokenKeyError extends Error {
  name = "TokenKeyError";
}

/** base64(표준 · url 모두) 32바이트 열쇠를 읽는다. 없거나 길이가 다르면 예외 */
export function parseTokenKey(raw: string | undefined): Buffer {
  if (!raw) throw new TokenKeyError("INSTAGRAM_TOKEN_KEY 없음");
  const key = Buffer.from(raw.trim().replace(/-/g, "+").replace(/_/g, "/"), "base64");
  if (key.length !== 32) throw new TokenKeyError("INSTAGRAM_TOKEN_KEY 는 32바이트여야 합니다");
  return key;
}

const b64u = (b: Buffer) => b.toString("base64url");

export function encryptToken(token: string, key: Buffer): string {
  if (!token) throw new Error("빈 토큰");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(AAD);
  const ct = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return [PREFIX, b64u(iv), b64u(cipher.getAuthTag()), b64u(ct)].join(".");
}

export function decryptToken(sealed: string, key: Buffer): string {
  const parts = sealed.split(".");
  if (parts.length !== 4 || parts[0] !== PREFIX) throw new Error("암호문 모양이 다름");
  const [, iv, tag, ct] = parts.map((p, i) => (i === 0 ? Buffer.alloc(0) : Buffer.from(p, "base64url")));
  if (iv.length !== 12 || tag.length !== 16 || ct.length === 0) throw new Error("암호문 모양이 다름");
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(AAD);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
}
