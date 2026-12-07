/**
 * Phase 4g — 실시간 접수 목록 흐름을 재는 도우미(읽기만 한다).
 * 보이는 줄: [data-row-id] 가운데 아래에서 들어오는 줄([data-incoming="true"], 아직 화면 밖)을 뺀 것.
 */
export const ROW_SEL = '[data-row-id]:not([data-incoming="true"])';
export const TIME_TEXT = /방금|분 전|시간 전|어제|오늘|\d{1,2}:\d{2}|\d+일 전/;

/** 목록의 지금 상태(브라우저 안에서 한 번에 읽는다) */
export async function readBoard(page) {
  return page.evaluate((sel) => {
    const aside = document.querySelector('aside[aria-label="견적 접수 현황"]');
    if (!aside) return null;
    const vis = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
    const rows = [...aside.querySelectorAll(sel)].map((li) => ({
      id: li.getAttribute("data-row-id"),
      demo: li.getAttribute("data-demo") === "true",
      tag: [...li.querySelectorAll("[data-board-demo-tag]")].filter(vis).length,
      news: li.querySelectorAll("[data-board-new]").length,
      text: li.innerText.replace(/\s+/g, " ").trim(),
      status: li.querySelector("[data-status]")?.getAttribute("data-status") ?? li.innerText.match(/견적접수|상담진행|작업완료/)?.[0] ?? "",
    }));
    const all = [...aside.querySelectorAll("[data-row-id]")].map((li) => li.getAttribute("data-row-id"));
    const head = aside.querySelector("[data-board-head]");
    const flow = aside.querySelector("[data-board-flow]");
    return {
      rows,
      all,
      head: head?.getAttribute("data-board-head") ?? null,
      headText: head?.innerText.replace(/\s+/g, " ").trim() ?? "",
      note: aside.querySelector("[data-board-note]")?.innerText.trim() ?? null,
      label: aside.querySelector('[role="list"][aria-label]')?.getAttribute("aria-label") ?? null,
      flow: flow?.getAttribute("data-board-flow") ?? null,
      offset: flow ? Number(flow.getAttribute("data-flow-offset")) : null,
      start: /free quote/i.test(aside.textContent ?? "") ? 1 : 0,
    };
  }, ROW_SEL);
}

/**
 * ms 동안 step 마다 목록을 읽어 흐름을 적는다.
 * 돌려주는 것: 예시 줄 순서가 바뀐 횟수 · 한 화면에 같은 줄이 두 번 보인 횟수 · 예시 줄의 '예시' 빠짐 · NEW · 시각 글자 ·
 * 줄마다 상태가 바뀐 횟수 · 실제 줄이 맨 위가 아니었던 횟수 · 레이아웃 밀림(CLS) 합
 */
export async function sampleFlow(page, ms = 10_000, step = 250) {
  await page.evaluate(() => {
    window.__boardCls = 0;
    try {
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) if (!e.hadRecentInput) window.__boardCls += e.value;
      }).observe({ type: "layout-shift", buffered: false });
    } catch {
      // 레이아웃 밀림을 재지 못하는 브라우저
    }
  });
  const t0 = Date.now();
  const first = await readBoard(page);
  let prevKey = first.rows.filter((r) => r.demo).map((r) => r.id).join(",");
  const statusOf = new Map(first.rows.map((r) => [r.id, r.status]));
  const out = { samples: 0, changes: 0, changeTimes: [], dupes: 0, missingTag: [], demoNew: 0, demoTime: [], statusFlips: 0, realBelowDemo: 0, first, last: first };
  while (Date.now() - t0 < ms) {
    await page.waitForTimeout(step);
    const b = await readBoard(page);
    out.samples++;
    const ids = b.rows.map((r) => r.id);
    if (new Set(ids).size !== ids.length || new Set(b.all).size !== b.all.length) out.dupes++;
    let seenDemo = false;
    for (const r of b.rows) {
      if (r.demo) {
        seenDemo = true;
        if (r.tag < 1) out.missingTag.push(r.text);
        if (r.news > 0) out.demoNew++;
        if (TIME_TEXT.test(r.text)) out.demoTime.push(r.text);
      } else if (seenDemo) out.realBelowDemo++;
      if (statusOf.has(r.id) && statusOf.get(r.id) !== r.status) out.statusFlips++;
      statusOf.set(r.id, r.status);
    }
    const key = b.rows.filter((r) => r.demo).map((r) => r.id).join(",");
    if (key !== prevKey) {
      out.changes++;
      out.changeTimes.push(Math.round((Date.now() - t0) / 100) / 10);
      prevKey = key;
    }
    out.last = b;
  }
  out.cls = await page.evaluate(() => Math.round((window.__boardCls ?? 0) * 10000) / 10000);
  return out;
}
