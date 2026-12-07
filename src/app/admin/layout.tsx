import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/AdminShell";
import { adminBanners } from "@/lib/admin-banners";

export const metadata: Metadata = {
  title: "관리자",
  robots: { index: false, follow: false },
  // Phase 4c: 관리자 화면만 홈 화면 앱(알림용)으로 추가할 수 있다. 공개 화면에는 manifest 를 넣지 않는다.
  manifest: "/admin.webmanifest",
  appleWebApp: { capable: true, title: "워너비 관리자", statusBarStyle: "default" },
};

/**
 * 관리자 영역 레이아웃.
 * 인증은 proxy(미들웨어)가 보호하므로 여기선 별도 체크 안 함.
 * 단, /admin/login은 이 레이아웃의 children이지만 AdminShell 안에 들어가면 어색하므로
 * login 페이지는 자체 레이아웃을 가지도록 별도 처리할 수도 있다.
 * 일단 단순화: 로그인 페이지에서도 shell이 노출되어도 큰 문제 없음 (네비는 무용해도 OK).
 * 더 깔끔하게 가려면 (admin)/login 라우트 그룹으로 분리.
 */
export default async function AdminRootLayout({ children }: { children: React.ReactNode }) {
  // Phase 4h: 모든 관리자 화면 맨 위의 빨간 띠(휴대폰 알림 · 인스타그램). 로그인 전에는 읽지 않는다.
  // 레이아웃은 화면을 옮길 때 다시 그려지지 않는다 — 알림을 켜고 끈 화면이 router.refresh() 로 새로 받는다
  const banners = await adminBanners();
  return <AdminShell banners={banners}>{children}</AdminShell>;
}
