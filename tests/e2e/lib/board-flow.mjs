/**
 * 최근 견적 접수 현황(메인 첫 화면 오른쪽 목록)을 읽는 도우미(읽기만 한다).
 *
 * Phase 4j: 목록은 실제 접수만 보인다 — 만든 줄 · 상태 자동 넘김 · 1초 타이머가 없다.
 * Phase 7c: 가장 새 실제 접수가 48시간 안이면 목록 + 숫자 한 줄, 아니면 숫자 카드, 홈페이지 견적이 0건이거나 스위치를 끄면 견적 시작 카드(FREE QUOTE).
 */
export const ROW_SEL = "[data-row-id]";
/** 실제 줄의 시각 글자: 방금 · N분 전 · N시간 전 · 어제 · N일 전 */
export const REAL_TIME = /^(방금|\d+분 전|\d+시간 전|어제|\d+일 전)$/;
/** 상태 글자(src/types/database.ts STATUS_LABEL) */
export const STATUS_ORDER = ["견적접수", "상담진행", "작업진행", "작업완료"];
const STATUS_RE = new RegExp(STATUS_ORDER.join("|"));

/** 목록의 지금 상태(브라우저 안에서 한 번에 읽는다) */
export async function readBoard(page) {
  return page.evaluate(
    ([sel, statusSrc]) => {
      const aside = document.querySelector('aside[aria-label="견적 접수 현황"]');
      if (!aside) return null;
      const statusRe = new RegExp(statusSrc);
      const vis = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
      const rows = [...aside.querySelectorAll(sel)].map((li) => {
        const id = li.getAttribute("data-row-id") ?? "";
        const text = li.innerText.replace(/\s+/g, " ").trim();
        return {
          id,
          // NEW 는 휴대폰 · PC 자리에 하나씩 있고 화면 폭에 맞는 하나만 보인다
          news: [...li.querySelectorAll("[data-board-new]")].filter(vis).length,
          time: [...li.querySelectorAll("time")].filter(vis).map((t) => t.textContent.trim())[0] ?? "",
          status: text.match(statusRe)?.[0] ?? "",
          text,
        };
      });
      const head = aside.querySelector("[data-board-head]");
      const num = (sel, attr) => {
        const el = aside.querySelector(sel);
        return el ? Number(el.getAttribute(attr)) : null;
      };
      return {
        rows,
        // Phase 7c: 'list'(목록 + 숫자 한 줄) · 'count'(숫자 카드) · 'start'(견적 시작 카드) · null(스위치를 꺼서 부품이 없음)
        mode: aside.querySelector("[data-board-mode]")?.getAttribute("data-board-mode") ?? null,
        count: num("[data-board-count]", "data-board-count"),
        countText: aside.querySelector("[data-board-count-text]")?.textContent.replace(/\s+/g, " ").trim() ?? "",
        total: num("[data-board-total]", "data-board-total"),
        totalText: aside.querySelector("[data-board-total]")?.textContent.replace(/\s+/g, " ").trim() ?? "",
        head: head?.getAttribute("data-board-head") ?? null,
        headText: head?.innerText.replace(/\s+/g, " ").trim() ?? "",
        label: aside.querySelector('[role="list"][aria-label]')?.getAttribute("aria-label") ?? null,
        start: /free quote/i.test(aside.textContent ?? "") ? 1 : 0,
      };
    },
    [ROW_SEL, STATUS_RE.source],
  );
}
