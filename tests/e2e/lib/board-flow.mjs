/**
 * 최근 견적 접수 현황(메인 첫 화면 오른쪽 목록)을 읽는 도우미(읽기만 한다).
 *
 * Phase 4j: 목록은 실제 접수(홈페이지 접수 + 직접 넣은 실제 문의)만 보인다 — 만든 줄 · 상태 자동 넘김 · 1초 타이머가 없다.
 * 줄이 하나도 없으면 목록 상자 대신 견적 시작 카드(FREE QUOTE)가 보인다.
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
      return {
        rows,
        head: head?.getAttribute("data-board-head") ?? null,
        headText: head?.innerText.replace(/\s+/g, " ").trim() ?? "",
        label: aside.querySelector('[role="list"][aria-label]')?.getAttribute("aria-label") ?? null,
        start: /free quote/i.test(aside.textContent ?? "") ? 1 : 0,
      };
    },
    [ROW_SEL, STATUS_RE.source],
  );
}
