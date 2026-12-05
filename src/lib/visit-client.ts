/**
 * 방문 통계 보내기(브라우저) — VisitBeacon 과 견적 폼이 함께 쓴다. 숫자만 센다.
 *
 * - 본문은 { p: 경로, k: 종류, s: 들어온 곳 묶음 이름 } 셋뿐이다(300바이트 이하).
 *   주소의 값(검색어 · 키워드 · 광고 이름)과 들어오기 전 주소는 보내지 않는다.
 * - 들어온 곳은 이번 방문의 첫 화면에서 한 번 정해 sessionStorage 에 묶음 이름만 둔다(쿠키 없음).
 * - navigator.sendBeacon(없으면 fetch keepalive). 자동화 도구로 띄운 브라우저(navigator.webdriver)는 보내지 않는다.
 */
import type { StepId } from "@/lib/quote";
import { classifySource, normalizeSource, SOURCE_SESSION_KEY, type SourceId } from "@/lib/source";
import { STEPS_SESSION_KEY, stepKind } from "@/lib/visit-stats";

/** 이번 방문의 들어온 곳(처음이면 정해서 적어 둔다) */
export function visitSource(): SourceId {
  try {
    const saved = sessionStorage.getItem(SOURCE_SESSION_KEY);
    if (saved) return normalizeSource(saved);
  } catch {
    // 저장소를 못 쓰면 그때그때 정한다
  }
  const s = classifySource({
    href: location.href,
    referrer: document.referrer,
    userAgent: navigator.userAgent,
    siteHosts: [location.host, location.hostname],
  });
  try {
    sessionStorage.setItem(SOURCE_SESSION_KEY, s);
  } catch {
    // 무시
  }
  return s;
}

export function sendStat(p: string, k: string) {
  // 자동화 도구(Playwright · Selenium 등)로 띄운 브라우저는 보내지 않는다(시험이 실제 숫자를 올리지 않게)
  if (navigator.webdriver) return;
  const body = JSON.stringify({ p, k, s: visitSource() });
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

/** 화면 조회 · 질문 답함은 모아 두었다가 한가할 때 보낸다. 그 전에 화면을 떠나면(pagehide · 숨김) 바로 보낸다 */
const queue: { p: string; k: string }[] = [];
let scheduled = false;
export function flushStats() {
  scheduled = false;
  for (const e of queue.splice(0)) sendStat(e.p, e.k);
}
export function sendStatLater(p: string, k: string) {
  queue.push({ p, k });
  if (scheduled) return;
  scheduled = true;
  if ("requestIdleCallback" in window) window.requestIdleCallback(flushStats, { timeout: 3000 });
  else setTimeout(flushStats, 1500);
}

/**
 * 견적 질문 하나를 넘어갔다(답함). 방문당 질문마다 한 번만 보낸다.
 * 견적 폼의 화면 · 문구 · 흐름은 그대로 두고 이 함수만 부른다.
 */
export function trackQuoteStep(step: StepId) {
  try {
    const seen = (sessionStorage.getItem(STEPS_SESSION_KEY) ?? "").split(",").filter(Boolean);
    if (seen.includes(step)) return;
    sessionStorage.setItem(STEPS_SESSION_KEY, [...seen, step].join(","));
  } catch {
    // 저장소를 못 쓰면 세지 않는다(같은 질문을 여러 번 세지 않게)
    return;
  }
  sendStatLater(location.pathname, stepKind(step));
}
