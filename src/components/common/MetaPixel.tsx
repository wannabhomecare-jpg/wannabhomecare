"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { siteConfig } from "@/lib/env";
import { pixelAllowedInBrowser, pixelBaseCode } from "@/lib/meta-pixel";

/**
 * 메타 픽셀 기본 코드(Phase 4e). 공개 화면의 푸터가 서버에서 단계 · 격리 서버 · 설정을 확인한 뒤에만 이 부분을 싣는다.
 * 브라우저에서 한 번 더 본다: 자동화 브라우저(navigator.webdriver) · 봇 UA · /admin · /api · 실제 도메인이 아닌 주소면 싣지 않는다.
 *
 * 불러오는 때: next/script 의 lazyOnload(화면의 자원을 다 받은 뒤 한가할 때).
 * afterInteractive 는 화면이 손님 조작을 받기 시작할 때 메타 코드(fbevents.js)와 픽셀 설정 파일을 함께 받아 실행해서,
 * 휴대폰에서 첫 화면 그리기 · 조작 반응과 겹친다. 대신 첫 몇 초 안에 떠난 방문은 PageView 가 빠질 수 있다(리포트 참고).
 *
 * 주소가 바뀔 때(화면 이동) PageView 는 메타 코드가 history 변화를 보고 스스로 보낸다 — 여기서 따로 보내지 않는다(두 번 세지 않게).
 * 같은 id 의 Script 는 화면을 옮겨도 다시 실행되지 않는다.
 */
export function MetaPixel({ id }: { id: string }) {
  const pathname = usePathname();
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    let host = "";
    try {
      host = new URL(siteConfig.url).hostname.toLowerCase().replace(/^www\./, "");
    } catch {
      return;
    }
    const ok = pixelAllowedInBrowser({
      webdriver: navigator.webdriver === true,
      userAgent: navigator.userAgent,
      pathname: pathname ?? location.pathname,
      hostname: location.hostname,
      siteHost: host,
    });
    // 한 번 허락되면 그대로 둔다(화면 이동마다 다시 판단하지 않는다 — 코드는 한 번만 싣는다)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 브라우저에서만 아는 값(webdriver · UA · 도메인)으로 한 번 정한다
    if (ok) setAllowed(true);
  }, [pathname]);

  if (!allowed) return null;
  return <Script id="meta-pixel" strategy="lazyOnload" dangerouslySetInnerHTML={{ __html: pixelBaseCode(id) }} />;
}
