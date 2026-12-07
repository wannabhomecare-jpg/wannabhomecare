import { readAdminSession } from "@/lib/auth";
import { getAdminCredentials } from "@/lib/env";
import { dialogUrl, readMetaApp, redirectUri } from "@/lib/instagram/config";
import { noticePage, NO_STORE_HEADERS } from "@/lib/instagram/page";
import { missingConfig } from "@/lib/instagram/service";
import { createState } from "@/lib/instagram/state";
import { insertState, recordAttempt } from "@/lib/instagram/store";

/**
 * 관리자 › 인스타그램 › [인스타그램 연결하기](Phase 5).
 * 관리자 로그인을 확인하고, 한 번만 쓰는 연결 표시(15분)를 DB 에 넣은 뒤 서명한 state 를 붙여 메타 로그인 화면으로 보낸다.
 * 로그인 화면 주소의 인자는 문서대로(client_id · config_id · redirect_uri · response_type=code · override_default_response_type=true · state).
 * 연결 시도 기록(Phase 4g): '관리자 화면에서 메타 로그인 화면으로 보냄' 한 줄(값 없이).
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await readAdminSession();
  if (!session.ok) {
    return noticePage({
      kind: "login",
      status: 401,
      title: "관리자 로그인이 필요합니다",
      lines: ["관리자에 로그인한 뒤 인스타그램 화면에서 다시 눌러 주세요."],
      button: { href: "/admin/login?from=/admin/instagram", label: "관리자 로그인" },
    });
  }
  const app = readMetaApp();
  if (!app || missingConfig().length) {
    await recordAttempt("unconfigured", { via: "admin" });
    return noticePage({
      kind: "unconfigured",
      status: 503,
      title: "아직 설정 전입니다",
      lines: ["메타 앱 값이 아직 없어 연결할 수 없습니다."],
      button: { href: "/admin/instagram", label: "관리자로 돌아가기" },
    });
  }
  const { state, nonce, expiresAt } = createState(getAdminCredentials().secret);
  await insertState(nonce, expiresAt);
  await recordAttempt("start", { via: "admin" });
  const location = dialogUrl(app, redirectUri(new URL(request.url).origin), state);
  return new Response(null, { status: 303, headers: { Location: location, ...NO_STORE_HEADERS } });
}
