"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { flushStats, sendStat, sendStatLater, visitSource } from "@/lib/visit-client";
import { VISIT_SESSION_KEY } from "@/lib/visit-stats";

/**
 * 방문 통계 보내기(숫자만). 루트 레이아웃에 하나만 둔다. /admin 아래에서는 보내지 않는다.
 * - 화면이 열리거나 주소가 바뀌면 view, 이번 탭에서 처음이면 visit 도(sessionStorage 표시 '1' 하나만 둔다).
 * - 이번 방문의 첫 화면에서 들어온 곳을 묶음 이름 하나로 정해 sessionStorage 에 둔다(Phase 4c, src/lib/source.ts).
 *   보낼 때마다 그 묶음 이름만 함께 보낸다. 주소의 값과 들어오기 전 주소는 보내지 않는다.
 * - 전화 · 카톡 · 견적 버튼(data-track="tel|kakao|quote")은 문서 전체 클릭을 한 번만 듣고 보낸다.
 * - navigator.sendBeacon(없으면 fetch keepalive). 화면 그리기를 막지 않게 한가할 때 보내고,
 *   그 전에 화면을 떠나면(pagehide · 탭 숨김) 그때 바로 보낸다. 버튼 누름은 바로 보낸다.
 * 자동화 도구로 띄운 브라우저(navigator.webdriver)는 보내지 않는다.
 * 쿠키를 만들지 않는다. 서버(/api/visit)가 단계 · 주소 · 봇 · 관리자 · 횟수를 다시 확인한다.
 */
const isAdmin = (p: string) => p === "/admin" || p.startsWith("/admin/");

export function VisitBeacon() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname || isAdmin(pathname)) return;
    let first = false;
    try {
      first = sessionStorage.getItem(VISIT_SESSION_KEY) !== "1";
      if (first) sessionStorage.setItem(VISIT_SESSION_KEY, "1");
    } catch {
      // 저장소를 못 쓰면 방문은 세지 않고 조회만 센다
    }
    // 이번 방문의 첫 화면에서 들어온 곳을 정해 둔다(이미 있으면 그대로)
    if (!navigator.webdriver) visitSource();
    sendStatLater(pathname, "view");
    if (first) sendStatLater(pathname, "visit");
  }, [pathname]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") flushStats();
    };
    window.addEventListener("pagehide", flushStats);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", flushStats);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, []);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (isAdmin(location.pathname)) return;
      const el = e.target instanceof Element ? e.target.closest("[data-track]") : null;
      const k = el?.getAttribute("data-track");
      if (k === "tel" || k === "kakao" || k === "quote") sendStat(location.pathname, k);
    };
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, []);

  return null;
}
