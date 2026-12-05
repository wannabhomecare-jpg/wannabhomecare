/*
 * 워너비홈케어 관리자 알림 서비스 워커 (Phase 4c)
 *
 * 하는 일은 두 가지뿐이다.
 *  1) push: 받은 알림을 언제나 화면에 보여 준다(아이폰은 보이지 않는 알림을 허용하지 않는다).
 *  2) notificationclick: 열려 있는 관리자 창이 있으면 그 창으로 가고, 없으면 새로 연다.
 *     같은 사이트의 /admin 으로 시작하는 주소만 연다.
 * 요청 가로채기(fetch)와 캐시는 하지 않는다. 등록 범위는 /admin 이다(관리자 화면의 버튼을 눌렀을 때만 등록).
 */

const FALLBACK = "/admin";

function adminPath(value) {
  if (typeof value !== "string") return FALLBACK;
  try {
    const url = new URL(value, self.location.origin);
    if (url.origin !== self.location.origin) return FALLBACK;
    if (url.pathname !== "/admin" && !url.pathname.startsWith("/admin/")) return FALLBACK;
    return url.pathname + url.search;
  } catch {
    return FALLBACK;
  }
}

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === "string" && data.title ? data.title : "워너비홈케어 관리자";
  const options = {
    body: typeof data.body === "string" ? data.body : "",
    tag: typeof data.tag === "string" && data.tag ? data.tag : undefined,
    data: { url: adminPath(data.url) },
    icon: "/admin-icon-192.png",
    lang: "ko",
  };
  const jobs = [self.registration.showNotification(title, options)];
  // 홈 화면 아이콘 배지(지원하는 기기만): 연락 전 건수
  if (typeof data.badge === "number" && "setAppBadge" in self.navigator) {
    jobs.push(
      (data.badge > 0 ? self.navigator.setAppBadge(data.badge) : self.navigator.clearAppBadge()).catch(() => undefined),
    );
  }
  event.waitUntil(Promise.all(jobs));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(adminPath(event.notification.data && event.notification.data.url), self.location.origin).href;
  event.waitUntil(
    (async () => {
      // 이 서비스 워커가 맡은(= /admin 범위) 창만 고른다
      const windows = await self.clients.matchAll({ type: "window" });
      for (const client of windows) {
        try {
          const focused = await client.focus();
          if (focused && "navigate" in focused) await focused.navigate(target);
          return;
        } catch {
          // 다음 창 또는 새 창
        }
      }
      await self.clients.openWindow(target);
    })(),
  );
});
