"use client";

import { useEffect } from "react";

/** 견적 목록을 열면 홈 화면 아이콘의 숫자 배지를 지운다(지원하는 기기만, Badging API) */
export function ClearAppBadge() {
  useEffect(() => {
    const nav = navigator as Navigator & { clearAppBadge?: () => Promise<void> };
    nav.clearAppBadge?.().catch(() => undefined);
  }, []);
  return null;
}
