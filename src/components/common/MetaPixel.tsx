"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import {
  installPixelQueue,
  loadPixelLibrary,
  PIXEL_LIB_URL,
  pixelAllowedInBrowser,
  pixelReady,
  rememberClickId,
  TEST_PIXEL_LIB_PATH,
  testPixelAllowed,
} from "@/lib/meta-pixel";

/**
 * 메타 픽셀(Phase 4e · 4g). 공개 화면의 푸터가 서버에서 단계 · 격리 서버 · 설정을 확인한 뒤에만 이 부분을 싣는다.
 * 브라우저에서 한 번 더 본다: 자동화 브라우저(navigator.webdriver) · 봇 UA · /admin · /api · 실제 도메인이 아닌 주소면 싣지 않는다.
 *
 * 가벼운 것은 일찍, 무거운 것은 늦게(Phase 4g):
 *  1. 화면이 뜨자마자(하이드레이션) 메타 기본 코드의 대기열(fbq)만 세우고 자동 설정 끄기 · init · PageView 를 넣는다(네트워크 없음).
 *     그 뒤의 fbq 부름(견적 완료 Lead)은 대기열에 쌓였다가 메타 코드가 뜨면 한 번 처리된다 — 늦게 떠도 Lead 가 빠지지 않는다.
 *  2. 메타 광고로 들어온 주소의 fbclid 를 _fbc 쿠키에 남긴다 — 메타 코드가 뜨기 전에 화면을 옮겨도 유입이 남는다.
 *  3. 무거운 메타 코드(fbevents.js)는 화면의 자원을 다 받은 뒤 한가할 때 불러온다(예전 lazyOnload 와 같은 때).
 *     Lead 가 생겼는데 아직 안 떴으면 그때 바로 불러온다.
 *
 * 주소가 바뀔 때(화면 이동) PageView 는 메타 코드가 history 변화를 보고 스스로 보낸다 — 여기서 따로 보내지 않는다(두 번 세지 않게).
 * siteHost 는 서버(푸터)가 넘긴다 — 브라우저 번들에 환경변수 모듈(zod)을 싣지 않으려고 @/lib/env 를 여기서 부르지 않는다.
 * test 는 격리 서버 시험(E2E_PIXEL=1)에서만 서버가 켠다: 시험 브라우저의 표시가 있을 때만, 가짜 라이브러리 주소로(메타 코드 · 메타 주소 0).
 */
export function MetaPixel({ id, siteHost, test = false }: { id: string; siteHost: string; test?: boolean }) {
  const pathname = usePathname();

  useEffect(() => {
    const path = pathname ?? location.pathname;
    const ok = test
      ? testPixelAllowed({ flag: (window as unknown as { __E2E_PIXEL__?: unknown }).__E2E_PIXEL__ === true, pathname: path })
      : pixelAllowedInBrowser({
          webdriver: navigator.webdriver === true,
          userAgent: navigator.userAgent,
          pathname: path,
          hostname: location.hostname,
          siteHost,
        });
    if (!ok) return;

    installPixelQueue(window as never, id);
    rememberClickId(document, location, siteHost, Date.now());
    const load = () => loadPixelLibrary(document, test ? TEST_PIXEL_LIB_PATH : PIXEL_LIB_URL);
    pixelReady(load);

    let cancelled = false;
    const later = () => {
      if (cancelled) return;
      if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(load, { timeout: 4000 });
      else setTimeout(load, 1);
    };
    if (document.readyState === "complete") later();
    else window.addEventListener("load", later, { once: true });
    return () => {
      cancelled = true;
      window.removeEventListener("load", later);
    };
  }, [pathname, siteHost, id, test]);

  return null;
}
