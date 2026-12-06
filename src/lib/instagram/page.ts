/**
 * 인스타그램 연결 주소(/api/instagram/connect · callback)가 돌려주는 짧은 안내 화면(Phase 5).
 * 관리자 자료를 보여 주지 않는다. 색은 theme-tokens(인라인 스타일만 되는 곳용)에서 가져온다. 검색에 잡히지 않게 하고(noindex), 캐시하지 않고, 다른 곳으로 주소를 넘기지 않는다.
 */
import { MAIL_COLORS } from "@/lib/theme-tokens";

const C = MAIL_COLORS;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
} as const;

export type NoticeKind = "connected" | "cancelled" | "other_account" | "invalid" | "failed" | "info" | "login" | "unconfigured";

export function noticePage(opts: { title: string; lines: string[]; kind: NoticeKind; status?: number; button?: { href: string; label: string } }): Response {
  const body = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><title>${esc(opts.title)} · 워너비홈케어</title>
<style>body{margin:0;word-break:keep-all;overflow-wrap:anywhere;font-family:system-ui,-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;background:${C.bg};color:${C.ink}}
main{max-width:28rem;margin:12vh auto;padding:1.5rem}h1{font-size:1.35rem;margin:0 0 .75rem}p{line-height:1.6;margin:.25rem 0;color:${C.text}}
a.btn{display:inline-block;margin-top:1.25rem;background:${C.brand};color:${C.white};font-weight:700;text-decoration:none;padding:.75rem 1.25rem;border-radius:.75rem}</style></head>
<body><main data-instagram-notice="${opts.kind}"><h1>${esc(opts.title)}</h1>${opts.lines.map((l) => `<p>${esc(l)}</p>`).join("")}${
    opts.button ? `<a class="btn" href="${esc(opts.button.href)}">${esc(opts.button.label)}</a>` : ""
  }</main></body></html>`;
  return new Response(body, { status: opts.status ?? 200, headers: { "Content-Type": "text/html; charset=utf-8", ...NO_STORE_HEADERS } });
}
