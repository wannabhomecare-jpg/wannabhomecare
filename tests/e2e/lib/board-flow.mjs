/**
 * 실시간 접수 목록(티커)을 재는 도우미(읽기만 한다).
 *
 * 2026-12-09: 목록은 '실제 줄 + 티커 줄(화면용으로 만든 줄)'이다. 모든 줄이 data-demo="false" 라서 실제 줄과 티커 줄은 id 로 나눈다 —
 * 티커 줄 id 는 'ticker-' 로 시작하고(맨 위로 들어온 줄은 'ticker-d01-<시각>'), 실제 줄 id 는 DB 값이다.
 * 티커는 약 1.5초마다 새 줄을 맨 위에 넣고(시각 '방금' · NEW · 견적접수), 약 1.8초마다 보이는 줄 하나의 상태를 한 단계 넘긴다.
 * 마우스를 올림 · 동작 줄이기 · 탭 숨김 · 화면 밖이면 멈춘다. 실제 접수는 15초마다 다시 읽어 맨 위에 더한다.
 */
export const ROW_SEL = "[data-row-id]";
export const TIME_TEXT = /방금|분 전|시간 전|어제|오늘|\d{1,2}:\d{2}|\d+일 전/;
/** 상태 글자(src/types/database.ts STATUS_LABEL) — 넘어가는 순서대로 */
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
          ticker: id.startsWith("ticker-"),
          // NEW 는 휴대폰 · PC 자리에 하나씩 있고 화면 폭에 맞는 하나만 보인다
          news: [...li.querySelectorAll("[data-board-new]")].filter(vis).length,
          justAdded: li.getAttribute("data-just-added") === "true",
          changed: li.getAttribute("data-status-changed") === "true",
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

/**
 * ms 동안 step 마다 목록을 읽어 티커의 움직임을 적는다.
 * 돌려주는 것: 맨 위 줄이 바뀐 횟수(새 줄이 들어온 횟수) · 들어온 때 · 들어온 줄이 '방금' · NEW · 견적접수 가 아니었던 줄 ·
 * 한 화면에 같은 줄이 두 번 보인 횟수 · 줄 수 종류 · 상태가 앞으로 넘어간 횟수 · 거꾸로 간 횟수 · 레이아웃 밀림(CLS) 합
 */
export async function sampleTicker(page, ms = 10_000, step = 250) {
  await page.evaluate(() => {
    window.__boardCls = 0;
    window.__boardClsMax = 0;
    try {
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) {
          if (e.hadRecentInput) continue;
          window.__boardCls += e.value;
          window.__boardClsMax = Math.max(window.__boardClsMax, e.value);
        }
      }).observe({ type: "layout-shift", buffered: false });
    } catch {
      // 레이아웃 밀림을 재지 못하는 브라우저
    }
  });
  const t0 = Date.now();
  const first = await readBoard(page);
  let prevTop = first.rows[0]?.id ?? null;
  const statusOf = new Map(first.rows.map((r) => [r.id, r.status]));
  const out = {
    samples: 0,
    arrivals: 0,
    arrivalTimes: [],
    badArrivals: [],
    dupes: 0,
    rowCounts: new Set([first.rows.length]),
    statusAdvances: 0,
    statusBackwards: 0,
    first,
    last: first,
  };
  while (Date.now() - t0 < ms) {
    await page.waitForTimeout(step);
    const b = await readBoard(page);
    out.samples++;
    const ids = b.rows.map((r) => r.id);
    if (new Set(ids).size !== ids.length) out.dupes++;
    out.rowCounts.add(b.rows.length);
    const top = b.rows[0];
    if (top && top.id !== prevTop) {
      out.arrivals++;
      out.arrivalTimes.push(Math.round((Date.now() - t0) / 100) / 10);
      // 새로 들어온 티커 줄: 맨 위 · '방금' · NEW · 견적접수(실제 줄이 들어온 때는 이 규칙을 보지 않는다).
      // 들어온 직후 약 1.8초 박자의 상태 넘김이 마침 이 줄을 골랐으면 샘플 사이에 한 단계(상담진행) 앞설 수 있다 — 그 정도까지는 본다
      if (top.ticker && !(top.time === "방금" && top.news >= 1 && STATUS_ORDER.slice(0, 2).includes(top.status))) out.badArrivals.push(`${top.id}: ${top.text}`);
      prevTop = top.id;
    }
    for (const r of b.rows) {
      const was = statusOf.get(r.id);
      if (was !== undefined && was !== r.status) {
        if (STATUS_ORDER.indexOf(r.status) > STATUS_ORDER.indexOf(was)) out.statusAdvances++;
        else out.statusBackwards++;
      }
      statusOf.set(r.id, r.status);
    }
    out.last = b;
  }
  // cls: 재는 동안 밀림의 합 · clsMax: 한 번의 가장 큰 밀림(새 줄이 끼어들 때마다 아래 줄이 밀리므로 합은 줄 수에 따라 늘어난다)
  out.cls = await page.evaluate(() => Math.round((window.__boardCls ?? 0) * 10000) / 10000);
  out.clsMax = await page.evaluate(() => Math.round((window.__boardClsMax ?? 0) * 10000) / 10000);
  return out;
}
