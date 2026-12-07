"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  Activity,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  X,
  Inbox,
  ImageIcon,
  Images,
  MessageCircle,
  Bell,
  Megaphone,
  GalleryHorizontalEnd,
  MessageSquareText,
  Crosshair,
} from "@/components/icons";
import { InstagramGlyph } from "@/components/icons/BrandLogos";
import { AdminBanners } from "@/components/admin/AdminBanners";
import { NO_BANNERS, type AdminBannerState } from "@/lib/admin-banner-state";

type NavItem = { href: string; label: string; group?: string; icon: ReactNode };

const NAV: NavItem[] = [
  { href: "/admin", label: "대시보드", icon: <LayoutDashboard size={17} /> },
  { href: "/admin/requests", label: "견적 신청", group: "고객 관리", icon: <Inbox size={17} /> },
  {
    href: "/admin/live-board",
    label: "실시간 현황판",
    group: "고객 관리",
    icon: <Activity size={17} />,
  },
  { href: "/admin/alerts", label: "알림 설정", group: "고객 관리", icon: <Bell size={17} /> },
  { href: "/admin/replies", label: "답장 문구", group: "고객 관리", icon: <MessageSquareText size={17} /> },
  {
    href: "/admin/hero",
    label: "첫 화면(히어로)",
    group: "사이트 설정",
    icon: <Settings size={17} />,
  },
  {
    href: "/admin/content",
    label: "약속 · 메뉴",
    group: "사이트 설정",
    icon: <FileText size={17} />,
  },
  {
    href: "/admin/categories",
    label: "카테고리 문구",
    group: "사이트 설정",
    icon: <FileText size={17} />,
  },
  {
    href: "/admin/category-media",
    label: "카테고리 사진",
    group: "사이트 설정",
    icon: <Images size={17} />,
  },
  {
    href: "/admin/before-after",
    label: "전·후 사진",
    group: "사이트 설정",
    icon: <ImageIcon size={17} />,
  },
  {
    href: "/admin/reviews",
    label: "고객 후기",
    group: "사이트 설정",
    icon: <MessageCircle size={17} />,
  },
  {
    href: "/admin/instagram",
    label: "인스타그램",
    group: "사이트 설정",
    icon: <InstagramGlyph aria-hidden className="size-[17px]" />,
  },
  {
    href: "/admin/cases",
    label: "작업 사례",
    group: "사이트 설정",
    icon: <GalleryHorizontalEnd size={17} />,
  },
  {
    href: "/admin/notice",
    label: "안내 띠 · 채널",
    group: "사이트 설정",
    icon: <Megaphone size={17} />,
  },
  {
    href: "/admin/pixel",
    label: "광고 픽셀",
    group: "사이트 설정",
    icon: <Crosshair size={17} />,
  },
];

function isActive(pathname: string, href: string): boolean {
  if (href === "/admin") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AdminShell({ children, banners = NO_BANNERS }: { children: ReactNode; banners?: AdminBannerState }) {
  const pathname = usePathname() ?? "";
  const [mobileOpen, setMobileOpen] = useState(false);

  if (pathname === "/admin/login") return <>{children}</>;

  const navigation = (
    <nav className="px-3 pb-6">
      <ul className="space-y-1">
        {NAV.map((item, index) => {
          const previousGroup = index > 0 ? NAV[index - 1].group : undefined;
          const showGroup = item.group && item.group !== previousGroup;
          const active = isActive(pathname, item.href);
          return (
            <li key={item.href}>
              {showGroup && (
                <p className="text-brand-300 mt-6 mb-2 px-3 text-[11px] font-bold tracking-[0.18em]">
                  {item.group}
                </p>
              )}
              <Link
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition max-md:py-3 ${active ? "bg-brand-600 text-white" : "text-brand-100 hover:bg-white/10 hover:text-white"}`}
              >
                {item.icon}
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900" data-admin-ui>
      <header className="bg-brand-900 sticky top-0 z-40 flex items-center justify-between px-4 py-3 md:hidden">
        <Link href="/admin" className="flex min-h-11 items-center gap-2 font-extrabold text-white">
          <Image
            src="/logo/logo-horizontal-white.svg"
            alt="워너비홈케어"
            width={123}
            height={24}
            unoptimized
          />
          <span className="text-brand-200 text-xs">관리자</span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          aria-label="관리자 메뉴"
          aria-expanded={mobileOpen}
          className="grid size-11 place-items-center rounded-xl border border-white/20 text-white"
        >
          {mobileOpen ? <X size={18} /> : <Menu size={18} />}
        </button>
      </header>
      {mobileOpen && <div className="bg-brand-900 md:hidden">{navigation}</div>}
      <div className="md:flex">
        <aside className="bg-brand-900 hidden min-h-screen w-64 shrink-0 flex-col md:flex">
          <Link href="/admin" className="mx-6 mt-7 block">
            <Image
              src="/logo/logo-horizontal-white.svg"
              alt="워너비홈케어"
              width={164}
              height={32}
              unoptimized
            />
            <small className="text-brand-200 mt-1 block text-xs">관리자</small>
          </Link>
          <div className="mt-6">{navigation}</div>
          <div className="mt-auto border-t border-white/10 p-5">
            {/* 링크(GET)로 두면 미리 불러오기가 쿠키를 지워 저절로 로그아웃된다 → POST 버튼 */}
            <form action="/admin/logout" method="post">
              <button
                type="submit"
                className="text-brand-100 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition hover:bg-white/10"
              >
                <LogOut size={16} />
                로그아웃
              </button>
            </form>
          </div>
        </aside>
        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-9">
          <AdminBanners state={banners} pathname={pathname} />
          {children}
        </main>
      </div>
    </div>
  );
}
