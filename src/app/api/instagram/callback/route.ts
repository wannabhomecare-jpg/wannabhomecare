import { after } from "next/server";
import { getAdminCredentials } from "@/lib/env";
import { readMetaApp, redirectUri } from "@/lib/instagram/config";
import { MetaError } from "@/lib/instagram/errors";
import { exchangeCode } from "@/lib/instagram/graph";
import { noticePage } from "@/lib/instagram/page";
import { runSync, saveToken } from "@/lib/instagram/service";
import { acceptState } from "@/lib/instagram/state";
import { consumeState } from "@/lib/instagram/store";

/**
 * 메타 로그인 화면이 돌려보내는 주소(Phase 5). 메타 앱에 저장한 리디렉션 URL 이다.
 *
 * - 관리자 쿠키에 기대지 않는다(아이폰 홈 화면 앱에서 시작하면 메타 화면이 다른 창에서 열려 쿠키가 없을 수 있다).
 *   대신 state 의 서명 · 만료와 DB 의 한 번만 쓰는 표시로 확인한다.
 * - code 를 토큰으로 바꾸고 → 토큰의 인스타그램 계정이 wannab.homecare 인지 보고 → 암호화해 저장 → after() 로 첫 가져오기.
 * - 결과 화면에는 관리자 자료를 보여 주지 않는다. 검색에 잡히지 않게 한다. 요청 주소(code 포함)는 기록하지 않는다.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const AGAIN = "다시 하려면 관리자 › 사이트 설정 › 인스타그램에서 '인스타그램 연결하기'를 눌러 주세요.";
const back = { href: "/admin/instagram", label: "관리자로 가기" };

export async function GET(request: Request) {
  const url = new URL(request.url);
  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  const error = url.searchParams.get("error");

  if (!state || (!code && !error)) {
    return noticePage({ kind: "info", title: "인스타그램 연결", lines: ["인스타그램 연결 설정용 주소입니다."] });
  }
  const check = await acceptState(state, getAdminCredentials().secret, (nonce) => consumeState(nonce));
  if (!check.ok) {
    return noticePage({ kind: "invalid", status: 400, title: "연결 정보가 맞지 않습니다", lines: ["이미 쓴 연결이거나 시간이 지났습니다.", AGAIN], button: back });
  }
  if (error) {
    return noticePage({ kind: "cancelled", title: "연결을 취소했습니다", lines: [AGAIN], button: back });
  }
  const app = readMetaApp();
  if (!app || !code) {
    return noticePage({ kind: "unconfigured", status: 503, title: "아직 설정 전입니다", lines: ["메타 앱 값이 아직 없어 연결할 수 없습니다."], button: back });
  }

  let token: { token: string; expiresAt: Date | null };
  try {
    token = await exchangeCode(app, code, redirectUri(url.origin));
  } catch (e) {
    const label = e instanceof MetaError ? e.label : "other";
    console.warn(`[instagram] exchange: ${label}`);
    return noticePage({ kind: "failed", status: 502, title: "연결하지 못했습니다", lines: [`메타가 연결을 받아 주지 않았습니다(${label}).`, AGAIN], button: back });
  }
  const saved = await saveToken(token.token, "owner", { expiresAt: token.expiresAt });
  if (!saved.ok) {
    if (saved.why === "other_account" || saved.why === "no_account") {
      return noticePage({
        kind: "other_account",
        status: 403,
        title: "다른 계정입니다",
        lines: ["@wannab.homecare 계정만 연결할 수 있습니다.", "이 계정은 저장하지 않았습니다.", "인스타그램에서 @wannab.homecare 로 로그인한 뒤 다시 눌러 주세요."],
        button: back,
      });
    }
    return noticePage({ kind: "failed", status: 502, title: "연결하지 못했습니다", lines: [`계정을 확인하지 못했습니다(${saved.error ?? saved.why}).`, AGAIN], button: back });
  }
  // 첫 가져오기는 응답 뒤에(화면은 바로 보인다)
  after(async () => {
    const r = await runSync();
    console.info(`[instagram] first sync: ${r.ok ? `ok:${r.count}` : r.why}`);
  });
  return noticePage({ kind: "connected", title: "연결됐습니다", lines: [], button: back });
}
