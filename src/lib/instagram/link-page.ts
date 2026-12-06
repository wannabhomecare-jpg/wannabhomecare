/**
 * 인스타그램 연결 링크 화면(Phase 4e) — /instagram/connect/<링크> 가 돌려주는 짧은 화면.
 * 공개 화면의 머리말 · 픽셀 · 방문 통계를 싣지 않는 따로 선 HTML 이다(링크 값이 주소에 있어 다른 곳으로 보내지 않는다).
 * 검색에 잡히지 않게 하고(noindex), 캐시하지 않고, 다른 곳으로 주소를 넘기지 않는다(Referrer-Policy: no-referrer).
 * 색은 theme-tokens(인라인 스타일만 되는 곳용)에서 가져온다.
 */
import { MAIL_COLORS } from "@/lib/theme-tokens";
import { NO_STORE_HEADERS } from "./page";

const C = MAIL_COLORS;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export type LinkPageKind = "ready" | "kakao" | "expired" | "unconfigured";

/** 카카오톡 안에서 바깥 브라우저로 다시 열기(카카오톡 인앱 브라우저가 받는 주소 꼴) */
export function kakaoExternalUrl(pageUrl: string): string {
  return `kakaotalk://web/openExternal?url=${encodeURIComponent(pageUrl)}`;
}

/** 카카오톡 인앱 브라우저인가(UA 에 KAKAOTALK) */
export function isKakaoInApp(userAgent: string | null | undefined): boolean {
  return /KAKAOTALK/i.test(userAgent ?? "");
}

function shell(kind: LinkPageKind, title: string, body: string, script = ""): string {
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><title>${esc(title)} · 워너비홈케어</title>
<style>body{margin:0;word-break:keep-all;overflow-wrap:anywhere;font-family:system-ui,-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;background:${C.bg};color:${C.ink}}
main{max-width:28rem;margin:10vh auto;padding:1.5rem}h1{font-size:1.4rem;margin:0 0 .75rem}p,li{line-height:1.65;margin:.3rem 0;color:${C.text}}
ul{padding-left:1.1rem;margin:.75rem 0}.muted{color:${C.muted};font-size:.9rem}
.btn{display:block;width:100%;box-sizing:border-box;margin-top:1.25rem;border:0;cursor:pointer;background:${C.brand};color:${C.white};font:inherit;font-size:1.15rem;font-weight:800;text-align:center;text-decoration:none;padding:1rem 1.25rem;border-radius:.9rem}
.btn2{display:inline-block;margin-top:.75rem;border:1px solid ${C.line};background:${C.white};color:${C.ink};font:inherit;font-weight:700;text-decoration:none;padding:.65rem 1rem;border-radius:.75rem;cursor:pointer}</style></head>
<body><main data-instagram-link="${kind}">${body}</main>${script}</body></html>`;
}

function respond(html: string, status: number): Response {
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", ...NO_STORE_HEADERS } });
}

/** 보통 브라우저: 큰 단추 하나(누르면 이 주소로 POST → 서버가 링크를 다시 확인하고 메타 로그인 화면으로) */
export function readyPage(expiresLabel: string): Response {
  const body = `<h1>인스타그램 연결</h1>
<p>@wannab.homecare 계정을 홈페이지에 연결합니다.</p>
<p>아래 단추를 누르면 메타 로그인 화면으로 갑니다. 로그인한 뒤 '허용'을 눌러 주세요.</p>
<form method="post"><button type="submit" class="btn" data-instagram-link-go>인스타그램 연결하기</button></form>
<p class="muted">이 링크는 ${esc(expiresLabel)}까지 쓸 수 있습니다.</p>`;
  return respond(shell("ready", "인스타그램 연결", body), 200);
}

/**
 * 카카오톡 안: 바깥 브라우저로 다시 열기를 바로 시도하고, 넘어가지 않으면 보이는 안내를 둔다.
 * 단추 이름은 카카오톡 공식 안내에서 확인하지 못해 '공유 단추' · '⋮' 까지만 쓴다(리포트 참고).
 */
export function kakaoPage(pageUrl: string): Response {
  const ext = kakaoExternalUrl(pageUrl);
  const body = `<h1>사파리나 크롬에서 열어 주세요</h1>
<p>카카오톡 안에서 열렸습니다. 바깥 브라우저로 여는 중입니다.</p>
<p>넘어가지 않으면 이렇게 열어 주세요.</p>
<ul data-instagram-link-guide>
<li>아이폰: 화면의 공유 단추를 누른 뒤 Safari로 열어 주세요.</li>
<li>안드로이드: 오른쪽 위의 ⋮ 단추를 누른 뒤 다른 브라우저로 열어 주세요.</li>
</ul>
<a class="btn" href="${esc(ext)}" data-instagram-link-external>바깥 브라우저로 열기</a>
<button type="button" class="btn2" id="copy" data-instagram-link-copy>주소 복사</button>
<p class="muted" id="copied" role="status" aria-live="polite">복사한 주소를 사파리나 크롬 주소창에 붙여 넣어도 됩니다.</p>`;
  const script = `<script>(function(){var u=location.href;try{location.href=${JSON.stringify("kakaotalk://web/openExternal?url=")}+encodeURIComponent(u)}catch(e){}
var b=document.getElementById("copy"),m=document.getElementById("copied");b&&b.addEventListener("click",function(){function done(){m.textContent="복사했습니다. 사파리나 크롬 주소창에 붙여 넣어 주세요."}
if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(u).then(done,function(){m.textContent="주소창의 주소를 길게 눌러 복사해 주세요."})}else{m.textContent="주소창의 주소를 길게 눌러 복사해 주세요."}})})();</script>`;
  return respond(shell("kakao", "사파리나 크롬에서 열어 주세요", body, script), 200);
}

/** 틀린 · 끝난 · 쓴 링크(404 화면이 아니라 쉬운 안내) */
export function expiredPage(): Response {
  const body = `<h1>링크가 끝났습니다.</h1>
<p>팀장님께 새 링크를 받아 주세요.</p>`;
  return respond(shell("expired", "링크가 끝났습니다", body), 410);
}

export function unconfiguredPage(): Response {
  const body = `<h1>아직 설정 전입니다</h1>
<p>메타 앱 값이 아직 없어 연결할 수 없습니다. 팀장님께 알려 주세요.</p>`;
  return respond(shell("unconfigured", "아직 설정 전입니다", body), 503);
}
