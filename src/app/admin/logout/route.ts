import { NextResponse, type NextRequest } from "next/server";
import { adminSessionCookieOptions, COOKIE_NAME } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * POST /admin/logout — 쿠키를 바로 만료하고 /admin/login 으로 보낸다(관리자 메뉴의 [로그아웃] 버튼).
 * GET 은 쿠키를 지우지 않는다: 링크 미리 불러오기나 다른 사이트의 링크로 로그아웃되지 않게.
 */
export function POST(request: NextRequest) {
  const res = NextResponse.redirect(new URL("/admin/login", request.url), 303);
  res.cookies.set(COOKIE_NAME, "", {
    ...adminSessionCookieOptions(0),
  });
  return res;
}

export function GET(request: NextRequest) {
  return NextResponse.redirect(new URL("/admin", request.url), 303);
}
