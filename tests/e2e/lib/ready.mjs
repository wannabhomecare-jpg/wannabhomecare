/**
 * 화면이 준비됐는지 기다리기(Phase 4c 0-1, 2026-12-05).
 *
 * 'networkidle'(0.5초 동안 요청 없음)을 기다리지 않는다. Playwright 도 시험에는 쓰지 말라고 한다(DISCOURAGED).
 * 로컬 next start(HTTP/1.1)에서는 같은 화면을 연달아 열면 링크 미리 받기(?_rsc=, next-router-prefetch) 28개가
 * 브라우저 안에서 멈춰 있다가 약 28초 뒤 취소된다. 서버는 같은 요청에 몇 ms 만에 답한다(curl). 실제 주소(HTTP/2)에서는 생기지 않는다.
 * 그래서 '불러오기 끝(load) + 누를 요소가 React 에 연결됨(hydration)'을 기다린다.
 */

/** 그 요소가 React 에 연결됐는지(hydration 이 끝나 클릭 · 키 입력을 받는지) */
export async function waitHydrated(page, selector, timeout = 15000) {
  await page.waitForFunction(
    (sel) => {
      // 관리자 화면 맨 위의 빨간 띠(Phase 4h)는 본문보다 먼저 연결된다 — 띠 안의 요소는 세지 않는다
      const el = [...document.querySelectorAll(sel)].find((e) => !e.closest("[data-admin-banners]"));
      return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps$"));
    },
    selector,
    { timeout },
  );
}

/**
 * 주소를 열고 준비될 때까지 기다린다.
 * ready: 누르거나 읽을 요소(없으면 머리말의 첫 링크). settle: 그 뒤 잠깐 조용해지길 기다리는 시간(넘어도 실패 아님).
 */
export async function gotoReady(page, url, { ready = "header a", settle = 1500 } = {}) {
  const res = await page.goto(url, { waitUntil: "load" });
  await waitHydrated(page, ready);
  if (settle > 0) await page.waitForLoadState("networkidle", { timeout: settle }).catch(() => {});
  return res;
}
