import { getAdminCredentials } from "@/lib/env";
import { dialogUrl, readMetaApp, redirectUri } from "@/lib/instagram/config";
import { checkConnectLink } from "@/lib/instagram/link";
import { expiredPage, isKakaoInApp, kakaoPage, readyPage, unconfiguredPage } from "@/lib/instagram/link-page";
import { NO_STORE_HEADERS } from "@/lib/instagram/page";
import { missingConfig } from "@/lib/instagram/service";
import { createState } from "@/lib/instagram/state";
import { browserKind } from "@/lib/instagram/attempts";
import { insertState, recordAttempt } from "@/lib/instagram/store";
import { formatDateTimeYMDHM } from "@/lib/time";

/**
 * 인스타그램 연결 링크(Phase 4e) — 대표님이 카카오톡으로 받은 링크. 관리자 로그인 없이 되는 일은 '메타 로그인 화면으로 보내기' 하나뿐이다.
 * GET: 링크를 확인해 화면을 보인다(쓰지 않는다). 카카오톡 안이면 바깥 브라우저로 다시 열기를 시도하고 안내를 둔다.
 *      카카오톡의 링크 미리보기가 이 주소를 열어도 아무것도 바뀌지 않는다.
 * POST: [인스타그램 연결하기] — 링크를 다시 확인하고, 관리자 단추와 같은 일회용 표시(15분)와 서명한 state 를 만들어 메타 로그인 화면으로 보낸다.
 *       표시에 링크 해시를 적어 두고, 돌아오는 곳(/api/instagram/callback)이 연결에 성공하면 그 링크를 '씀'으로 바꾼다.
 * 링크 값(주소)은 기록하지 않는다. 검색에 잡히지 않게, 캐시하지 않게, 다른 곳으로 주소를 넘기지 않게 한다.
 * 연결 시도 기록(Phase 4g): 링크를 연 때(카카오톡 · 브라우저 · 미리보기 묶음만), 끝난 링크를 연 때, 메타로 보낸 때 한 줄씩.
 *   모르는 링크 값은 남기지 않는다(아무나 줄을 늘리지 못하게). 기록은 링크 상태를 바꾸지 않는다.
 */
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ token: string }> };

export async function GET(request: Request, { params }: Ctx) {
  const { token } = await params;
  let check;
  try {
    check = await checkConnectLink(token);
  } catch (e) {
    console.warn(`[instagram] link check: ${e instanceof Error ? e.message.slice(0, 20) : "unknown"}`);
    return expiredPage();
  }
  if (!check.ok) {
    if (check.reason === "used" || check.reason === "expired") await recordAttempt("link_closed", { via: "link", detail: check.reason });
    return expiredPage();
  }
  if (!readMetaApp() || missingConfig().length) {
    await recordAttempt("unconfigured", { via: "link" });
    return unconfiguredPage();
  }
  const ua = request.headers.get("user-agent");
  await recordAttempt("link_open", { via: "link", detail: browserKind(ua) });
  if (isKakaoInApp(ua)) return kakaoPage(request.url);
  return readyPage(formatDateTimeYMDHM(check.expiresAt));
}

export async function POST(request: Request, { params }: Ctx) {
  const { token } = await params;
  let check;
  try {
    check = await checkConnectLink(token);
  } catch (e) {
    console.warn(`[instagram] link check: ${e instanceof Error ? e.message.slice(0, 20) : "unknown"}`);
    return expiredPage();
  }
  if (!check.ok) {
    if (check.reason === "used" || check.reason === "expired") await recordAttempt("link_closed", { via: "link", detail: check.reason });
    return expiredPage();
  }
  const app = readMetaApp();
  if (!app || missingConfig().length) {
    await recordAttempt("unconfigured", { via: "link" });
    return unconfiguredPage();
  }
  const { state, nonce, expiresAt: stateExp } = createState(getAdminCredentials().secret);
  await insertState(nonce, stateExp, check.hash);
  await recordAttempt("start", { via: "link" });
  const location = dialogUrl(app, redirectUri(new URL(request.url).origin), state);
  return new Response(null, { status: 303, headers: { Location: location, ...NO_STORE_HEADERS } });
}
