import { after } from "next/server";
import { getAdminCredentials } from "@/lib/env";
import { readMetaApp, redirectUri } from "@/lib/instagram/config";
import { MetaError } from "@/lib/instagram/errors";
import { exchangeCode } from "@/lib/instagram/graph";
import { noticePage } from "@/lib/instagram/page";
import { runSync, saveToken } from "@/lib/instagram/service";
import { acceptState } from "@/lib/instagram/state";
import { consumeState, recordAttempt } from "@/lib/instagram/store";
import { markLinkUsed } from "@/lib/instagram/link";

/**
 * 메타 로그인 화면이 돌려보내는 주소(Phase 5). 메타 앱에 저장한 리디렉션 URL 이다.
 *
 * - 관리자 쿠키에 기대지 않는다(아이폰 홈 화면 앱에서 시작하면 메타 화면이 다른 창에서 열려 쿠키가 없을 수 있다).
 *   대신 state 의 서명 · 만료와 DB 의 한 번만 쓰는 표시로 확인한다.
 * - code 를 토큰으로 바꾸고 → 토큰의 인스타그램 계정이 wannab.homecare 인지 보고 → 암호화해 저장 → after() 로 첫 가져오기.
 * - 결과 화면에는 관리자 자료를 보여 주지 않는다. 검색에 잡히지 않게 한다. 요청 주소(code 포함)는 기록하지 않는다.
 * - 연결 링크(Phase 4e)에서 시작했으면: 성공할 때만 그 링크를 '씀'으로 바꾼다. 결과 화면에는 '관리자로 가기' 대신 링크 안내를 둔다.
 * - 연결 시도 기록(Phase 4g): 돌아온 결과마다 한 줄(단계 · 오류 종류 · 관리자 · 링크만). 코드 · state · 토큰은 남기지 않는다.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const AGAIN = "다시 하려면 관리자 › 사이트 설정 › 인스타그램에서 '인스타그램 연결하기'를 눌러 주세요.";
const back = { href: "/admin/instagram", label: "관리자로 가기" };
// 연결 링크(Phase 4e)로 온 사람(대표님)은 관리자에 들어가지 않는다 — 받은 링크를 다시 열면 된다(끝 시각 전, 연결 전까지)
const AGAIN_LINK = "다시 하려면 카카오톡으로 받은 링크를 다시 열어 주세요.";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  const error = url.searchParams.get("error");

  if (!state || (!code && !error)) {
    return noticePage({ kind: "info", title: "인스타그램 연결", lines: ["인스타그램 연결 설정용 주소입니다."] });
  }
  // 연결 링크(Phase 4e)에서 시작했으면 그 링크 해시. 연결이 성공할 때만 링크를 '씀'으로 바꾼다
  const from: { linkHash: string | null } = { linkHash: null };
  const check = await acceptState(state, getAdminCredentials().secret, async (nonce) => {
    const r = await consumeState(nonce);
    from.linkHash = r.linkHash;
    return r.ok;
  });
  const viaLink = from.linkHash !== null;
  const via = viaLink ? "link" : "admin";
  const again = viaLink ? AGAIN_LINK : AGAIN;
  const button = viaLink ? undefined : back;
  if (!check.ok) {
    // 우리가 서명한 state 가 시간이 지났거나 두 번 온 때만 남긴다. 위조 · 틀린 꼴은 남기지 않는다(아무나 줄을 늘리지 못하게 · 실제 주소 읽기 시험은 위조 state 를 쓴다)
    if (check.reason === "expired" || check.reason === "used") await recordAttempt("bad_state");
    return noticePage({ kind: "invalid", status: 400, title: "연결 정보가 맞지 않습니다", lines: ["이미 쓴 연결이거나 시간이 지났습니다.", AGAIN], button: back });
  }
  if (error) {
    await recordAttempt("cancelled", { via });
    return noticePage({ kind: "cancelled", title: "연결을 취소했습니다", lines: [again], button });
  }
  const app = readMetaApp();
  if (!app || !code) {
    await recordAttempt("unconfigured", { via });
    return noticePage({ kind: "unconfigured", status: 503, title: "아직 설정 전입니다", lines: ["메타 앱 값이 아직 없어 연결할 수 없습니다."], button });
  }

  let token: { token: string; expiresAt: Date | null };
  try {
    token = await exchangeCode(app, code, redirectUri(url.origin));
  } catch (e) {
    const label = e instanceof MetaError ? e.label : "other";
    console.warn(`[instagram] exchange: ${label}`);
    await recordAttempt("exchange_failed", { via, detail: label });
    return noticePage({ kind: "failed", status: 502, title: "연결하지 못했습니다", lines: [`메타가 연결을 받아 주지 않았습니다(${label}).`, again], button });
  }
  const saved = await saveToken(token.token, "owner", { expiresAt: token.expiresAt });
  if (!saved.ok) {
    await recordAttempt(saved.why === "meta" ? "account_failed" : saved.why, { via, detail: saved.error ?? null });
    if (saved.why === "other_account" || saved.why === "no_account") {
      return noticePage({
        kind: "other_account",
        status: 403,
        title: "다른 계정입니다",
        lines: [
          "@wannab.homecare 계정만 연결할 수 있습니다.",
          "이 계정은 저장하지 않았습니다.",
          viaLink ? "인스타그램에서 @wannab.homecare 로 로그인한 뒤 받은 링크를 다시 열어 주세요." : "인스타그램에서 @wannab.homecare 로 로그인한 뒤 다시 눌러 주세요.",
        ],
        button,
      });
    }
    return noticePage({ kind: "failed", status: 502, title: "연결하지 못했습니다", lines: [`계정을 확인하지 못했습니다(${saved.error ?? saved.why}).`, again], button });
  }
  if (from.linkHash) {
    try {
      await markLinkUsed(from.linkHash);
    } catch (e) {
      console.warn(`[instagram] link used: ${e instanceof Error ? e.message.slice(0, 20) : "unknown"}`);
    }
  }
  await recordAttempt("connected", { via });
  // 첫 가져오기는 응답 뒤에(화면은 바로 보인다)
  after(async () => {
    const r = await runSync();
    console.info(`[instagram] first sync: ${r.ok ? `ok:${r.count}` : r.why}`);
  });
  return noticePage({ kind: "connected", title: "연결됐습니다", lines: viaLink ? ["이제 이 창을 닫으셔도 됩니다."] : [], button });
}
