"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { VISIT_SESSION_KEY } from "@/lib/visit-stats";

/**
 * 방문 통계 보내기(숫자만). 루트 레이아웃에 하나만 둔다. /admin 아래에서는 보내지 않는다.
 * - 화면이 열리거나 주소가 바뀌면 view, 이번 탭에서 처음이면 visit 도(sessionStorage 표시 '1' 하나만 둔다).
 * - 전화 · 카톡 · 견적 버튼(data-track="tel|kakao|quote")은 문서 전체 클릭을 한 번만 듣고 보낸다.
 * - navigator.sendBeacon(없으면 fetch keepalive). 화면 그리기를 막지 않게 한가할 때 보내고,
 *   그 전에 화면을 떠나면(pagehide · 탭 숨김) 그때 바로 보낸다. 버튼 누름은 바로 보낸다.
 * 자동화 도구로 띄운 브라우저(navigator.webdriver)는 보내지 않는다.
 * 쿠키를 만들지 않는다. 서버(/api/visit)가 단계 · 주소 · 봇 · 관리자 · 횟수를 다시 확인한다.
 */
function send(p: string, k: string) {
  // 자동화 도구(Playwright · Selenium 등)로 띄운 브라우저는 보내지 않는다(시험이 실제 숫자를 올리지 않게)
  if (navigator.webdriver) return;
  const body = JSON.stringify({ p, k });
  try {
    if (navigator.sendBeacon?.("/api/visit", new Blob([body], { type: "text/plain" }))) return;
  } catch {
    // 아래로
  }
  fetch("/api/visit", {
    method: "POST",
    body,
    keepalive: true,
    headers: { "content-type": "text/plain" },
  }).catch(() => {});
}

/** 화면 조회는 모아 두었다가 한가할 때 보낸다. 그 전에 화면을 떠나면(pagehide · 숨김) 바로 보낸다 */
const queue: { p: string; k: string }[] = [];
let scheduled = false;
function flush() {
  scheduled = false;
  for (const e of queue.splice(0)) send(e.p, e.k);
}
function later(p: string, k: string) {
  queue.push({ p, k });
  if (scheduled) return;
  scheduled = true;
  if ("requestIdleCallback" in window) window.requestIdleCallback(flush, { timeout: 3000 });
  else setTimeout(flush, 1500);
}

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
    later(pathname, "view");
    if (first) later(pathname, "visit");
  }, [pathname]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, []);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (isAdmin(location.pathname)) return;
      const el = e.target instanceof Element ? e.target.closest("[data-track]") : null;
      const k = el?.getAttribute("data-track");
      if (k === "tel" || k === "kakao" || k === "quote") send(location.pathname, k);
    };
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, []);

  return null;
}
