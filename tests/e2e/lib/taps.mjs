/**
 * 관리자 휴대폰(390) 누르는 곳 크기 점검 — 공통(Phase 4h 6단계).
 * admin-mobile-check(격리 서버) · live-admin-taps(실제 주소, 읽기만)가 같이 쓴다.
 *  - 누르는 것: 단추 · 링크 · 입력 칸 · 고르는 칸 · 스위치. 44px 보다 낮은 것을 적고, 40px 보다 낮으면 실패(44px 안팎)
 *  - 글 속 링크(문장 안의 링크)는 높이 기준에서 뺀다(WCAG 2.5.8 의 글 속 예외)
 *  - 체크 상자 · 라디오는 둘러싼 label 의 높이로 잰다
 *  - 모양은 그대로 두고 ::before · ::after(absolute)로 누르는 곳을 넓힌 것(동그란 스위치)은 넓힌 높이로 잰다
 *  - 촬영용 보기(board-shoot)는 이번 단계에서 고치지 않으므로(지시) 기준에서 빼고 몇 개인지만 센다
 */
export const MIN_TAP = 44;
export const FAIL_TAP = 40;

/** 점검하는 관리자 화면. 'DETAIL' 은 견적 상세(격리 서버의 시험 견적만) */
export const ADMIN_PAGES = [
  "/admin",
  "/admin/requests",
  "/admin/requests?test=1",
  "DETAIL",
  "/admin/live-board",
  "/admin/live-board/demo",
  "/admin/alerts",
  "/admin/replies",
  "/admin/hero",
  "/admin/content",
  "/admin/categories",
  "/admin/category-media",
  "/admin/before-after",
  "/admin/reviews",
  "/admin/instagram",
  "/admin/cases",
  "/admin/notice",
  "/admin/pixel",
];

/** 브라우저 안: 누르는 것 가운데 높이가 기준보다 작은 것 */
export function smallTaps(min) {
  const out = [];
  const seen = new Set();
  const inText = (el) => {
    if (el.tagName !== "A") return false;
    const cs = getComputedStyle(el);
    if (!cs.display.startsWith("inline") || cs.display === "inline-flex" || cs.display === "inline-block") return false;
    const p = el.parentElement;
    return !!p && [...p.childNodes].some((n) => n !== el && n.nodeType === 3 && n.textContent.trim().length > 0);
  };
  for (const el of document.querySelectorAll("a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=switch], summary")) {
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    if (el.closest(".sr-only")) continue;
    let target = el;
    if (el.matches("input[type=checkbox], input[type=radio]")) target = el.closest("label") ?? el;
    if (seen.has(target)) continue;
    seen.add(target);
    if (inText(el)) continue;
    // 촬영용 보기(board-shoot)는 이번 단계에서 고치지 않는다(지시) — 따로 센다
    if (el.closest("[data-board-shoot-state]")) {
      window.__tapShoot = (window.__tapShoot ?? 0) + 1;
      continue;
    }
    const box = target.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) continue;
    // 모양은 그대로 두고 ::before · ::after(absolute)로 누르는 곳을 넓힌 것은 넓힌 높이로 잰다
    let top = box.top;
    let bottom = box.bottom;
    for (const pseudo of ["::before", "::after"]) {
      const ps = getComputedStyle(target, pseudo);
      if (ps.content === "none" || ps.position !== "absolute") continue;
      const t = parseFloat(ps.top);
      const b = parseFloat(ps.bottom);
      if (Number.isFinite(t)) top = Math.min(top, box.top + t);
      if (Number.isFinite(b)) bottom = Math.max(bottom, box.bottom - b);
    }
    const r = { width: box.width, height: bottom - top };
    if (r.height < min) {
      const name = (target.getAttribute("aria-label") || target.innerText || target.getAttribute("placeholder") || target.getAttribute("name") || target.tagName).replace(/\s+/g, " ").trim().slice(0, 24);
      out.push(`${name}(${Math.round(r.width)}×${Math.round(r.height)})`);
      if (window.__tapDump) window.__tapDump.push({ name, w: Math.round(r.width), h: Math.round(r.height), tag: target.tagName, role: target.getAttribute("role"), type: target.getAttribute("type"), cls: (target.getAttribute("class") || "").slice(0, 160), parent: target.parentElement?.tagName });
    }
  }
  return out;
}

/** 화면 하나를 잰다: 가로 넘침 · 낮은 것 · 촬영용 보기 개수 */
export async function measureTaps(page, dump) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (dump) await page.evaluate(() => (window.__tapDump = []));
  await page.evaluate(() => (window.__tapShoot = 0));
  const small = await page.evaluate(smallTaps, MIN_TAP);
  const shoot = await page.evaluate(() => window.__tapShoot);
  const detail = dump ? await page.evaluate(() => window.__tapDump) : null;
  const tiny = small.filter((x) => Number(x.match(/×(\d+)\)$/)?.[1] ?? 0) < FAIL_TAP);
  return { over, small, tiny, shoot, detail };
}

/** 표 한 줄의 값 */
export function tapCell({ over, small, tiny, shoot }) {
  return `가로 넘침 ${Math.max(0, over)} · ${FAIL_TAP}px 보다 낮은 것 ${tiny.length} · 40–43px ${small.length - tiny.length}${small.length ? ` — ${small.slice(0, 6).join(", ")}` : ""}${shoot ? ` · 촬영용 보기 ${shoot}개는 고치지 않아 빼고 셈` : ""}`;
}
