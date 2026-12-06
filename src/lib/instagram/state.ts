/**
 * 인스타그램 연결의 state(Phase 5) — 한 번만 쓰는 연결 표시에 서명을 붙인다.
 *
 * 모양: <표시 22자>.<만료 초>.<서명>. 서명은 HMAC-SHA256(SESSION_SECRET, 용도 글자 | 표시 | 만료).
 * 돌아올 때(callback) 관리자 쿠키에 기대지 않는다: 아이폰 홈 화면 앱에서 시작하면 메타 화면이 다른 창에서 열려
 * 쿠키가 없을 수 있다. 대신 ① 서명 ② 만료 ③ DB 의 표시를 한 번만 쓸 수 있는지로 확인한다(③ 은 store).
 * 표시는 관리자 로그인을 확인한 /api/instagram/connect 만 만든다.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const STATE_TTL_SECONDS = 15 * 60;
const PURPOSE = "wannabhomecare:instagram-oauth-state:v1";

function sign(secret: string, nonce: string, exp: number): string {
  return createHmac("sha256", secret).update(`${PURPOSE}|${nonce}|${exp}`).digest("base64url");
}

export function createState(secret: string, nowSeconds = Math.floor(Date.now() / 1000)): { state: string; nonce: string; expiresAt: Date } {
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET 이 없거나 짧음");
  const nonce = randomBytes(16).toString("base64url");
  const exp = nowSeconds + STATE_TTL_SECONDS;
  return { state: `${nonce}.${exp}.${sign(secret, nonce, exp)}`, nonce, expiresAt: new Date(exp * 1000) };
}

export type StateCheck = { ok: true; nonce: string } | { ok: false; reason: "missing" | "malformed" | "invalid_signature" | "expired" };

/** 서명과 만료만 본다(한 번 사용은 DB 에서 따로 본다) */
export function checkState(state: string | null | undefined, secret: string, nowSeconds = Math.floor(Date.now() / 1000)): StateCheck {
  if (!state) return { ok: false, reason: "missing" };
  const m = /^([A-Za-z0-9_-]{22})\.(\d{9,11})\.([A-Za-z0-9_-]{43})$/.exec(state);
  if (!m) return { ok: false, reason: "malformed" };
  const [, nonce, expStr, sig] = m;
  const exp = Number(expStr);
  const want = Buffer.from(sign(secret, nonce, exp));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return { ok: false, reason: "invalid_signature" };
  if (nowSeconds > exp) return { ok: false, reason: "expired" };
  return { ok: true, nonce };
}

/**
 * state 를 받아들인다: 서명 · 만료를 보고, 한 번만 쓰는 표시를 쓴다(take: DB 에서 아직 안 썼고 만료 전이면 true).
 * 같은 state 가 두 번 오면 두 번째는 'used'.
 */
export async function acceptState(
  state: string | null | undefined,
  secret: string,
  take: (nonce: string) => Promise<boolean>,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<StateCheck | { ok: false; reason: "used" }> {
  const check = checkState(state, secret, nowSeconds);
  if (!check.ok) return check;
  return (await take(check.nonce)) ? check : { ok: false, reason: "used" };
}
