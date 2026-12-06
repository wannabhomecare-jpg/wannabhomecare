/**
 * 실제 주소에서 견적의 평수 길 확인 — 읽기만 한다(Phase 4d).
 * 서비스를 고른 뒤 다음 화면만 본다. 제출하지 않고, /api/visit 요청은 브라우저 안에서 가로채 서버에 닿지 않는다.
 * - 에어컨청소 · 줄눈 · 탄성코트: 다음 화면이 '작업할 주소', 진행 표시 5단계
 * - 새집증후군: 다음 화면이 '공급 평수', 6단계 / 청소: '청소의 형태'
 * - 콘솔 오류 0
 * - (Phase 2h) PC 1440: 서비스를 고른 뒤 '선택한 내용' 옆 안내가 괄호 조사 없이 받침에 맞는 '를'
 *   (에어컨청소 · 줄눈 · 탄성코트 '이어서 날짜, 연락처를 …', 새집증후군 '이어서 주소, 날짜, 연락처를 …', 청소 '이어서 평수, 주소, 날짜, 연락처를 …')
 *
 * QUOTE_STATE_OUT=<파일.json>      390 · 1440 에서 첫 화면과 서비스마다 다음 화면의 글자(질문 · 선택지 · 단추 · 선택한 내용)를 적어 둔다.
 *                                  옆 안내 한 줄은 '이어서 …(옆 안내)' 로 바꿔 적는다
 * QUOTE_STATE_COMPARE=<파일.json>  적어 둔 것과 같아야 한다(옆 안내의 조사만 바뀌는 것을 확인)
 * 실행: BASE_URL=https://wannabhomecare.com node tests/e2e/live-quote-area.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const BASE = (process.env.BASE_URL || "https://wannabhomecare.com").replace(/\/$/, "");
const rows = [];
let failed = false;
const errors = [];

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
await ctx.route(/\/api\/visit(\?|$)/, (route) => route.fulfill({ status: 204, body: "" }));
await ctx.addInitScript(() => {
  navigator.sendBeacon = () => false;
});
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 160)));

const q = page.locator("#quote");
const state = {};
/** 견적 카드 + '선택한 내용'의 글자(옆 안내 한 줄은 가림) */
const quoteText = (p) =>
  p.evaluate(() => {
    const grid = document.querySelector("#quote [role=progressbar]")?.closest(".grid");
    return (grid?.innerText ?? "")
      .replace(/이어서 [^\n]*여쭤봅니다\./g, "이어서 …(옆 안내)")
      .replace(/[ \t]+/g, " ")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .join("\n");
  });
const NOTE = {
  에어컨청소: "이어서 날짜, 연락처를 차례로 여쭤봅니다.",
  줄눈: "이어서 날짜, 연락처를 차례로 여쭤봅니다.",
  탄성코트: "이어서 날짜, 연락처를 차례로 여쭤봅니다.",
  새집증후군: "이어서 주소, 날짜, 연락처를 차례로 여쭤봅니다.",
  청소: "이어서 평수, 주소, 날짜, 연락처를 차례로 여쭤봅니다.",
};
const CASES = [
  ["에어컨청소", "작업할 주소", 5],
  ["줄눈", "작업할 주소", 5],
  ["탄성코트", "작업할 주소", 5],
  ["새집증후군", "공급 평수", 6],
  ["청소", "청소의 형태", 7],
];

try {
  for (const [svc, nextTitle, steps] of CASES) {
    try {
      await page.goto(`${BASE}/?live-area=${Date.now()}#quote`, { waitUntil: "load" });
      await page.evaluate(() => sessionStorage.clear());
      await page.reload({ waitUntil: "load" });
      await q.locator("h3").filter({ hasText: "어떤 서비스가 필요하세요?" }).waitFor({ timeout: 15000 });
      state["390 첫 화면"] = await quoteText(page);
      await q.getByRole("radio", { name: svc, exact: false }).first().click();
      await q.locator("h3").filter({ hasText: nextTitle }).waitFor({ timeout: 10000 });
      state[`390 ${svc} 다음`] = await quoteText(page);
      const max = Number(await q.getByRole("progressbar", { name: "진행" }).getAttribute("aria-valuemax"));
      const sawArea = (await q.locator("h3").filter({ hasText: "공급 평수" }).count()) > 0;
      const ok = max === steps && (nextTitle === "공급 평수" ? sawArea : !sawArea);
      rows.push(`| ${svc} → 다음 화면 | ${ok ? "통과" : "실패"} | '${nextTitle}' · ${max}단계 |`);
      if (!ok) failed = true;
    } catch (e) {
      failed = true;
      rows.push(`| ${svc} → 다음 화면 | 실패 | ${String(e?.message ?? e).split("\n")[0].slice(0, 200)} |`);
    }
  }

  // PC 1440: 옆 안내(Phase 2h). 서비스만 고르고 다음 화면을 읽는다(제출하지 않음)
  const pc = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  await pc.route(/\/api\/visit(\?|$)/, (route) => route.fulfill({ status: 204, body: "" }));
  await pc.addInitScript(() => {
    navigator.sendBeacon = () => false;
  });
  const pp = await pc.newPage();
  pp.on("pageerror", (e) => errors.push(`1440 ${String(e).slice(0, 160)}`));
  pp.on("console", (m) => m.type() === "error" && errors.push(`1440 ${m.text().slice(0, 160)}`));
  const pq = pp.locator("#quote");
  const note = pp.getByRole("complementary", { name: "선택한 내용" }).locator("p", { hasText: "이어서" });
  for (const [svc, nextTitle] of CASES) {
    try {
      await pp.goto(`${BASE}/?live-note=${Date.now()}#quote`, { waitUntil: "load" });
      await pp.evaluate(() => sessionStorage.clear());
      await pp.reload({ waitUntil: "load" });
      await pq.locator("h3").filter({ hasText: "어떤 서비스가 필요하세요?" }).waitFor({ timeout: 15000 });
      state["1440 첫 화면"] = await quoteText(pp);
      const before = await note.count();
      await pq.getByRole("radio", { name: svc, exact: false }).first().click();
      await pq.locator("h3").filter({ hasText: nextTitle }).waitFor({ timeout: 10000 });
      state[`1440 ${svc} 다음`] = await quoteText(pp);
      const text = (await note.innerText()).replace(/\s+/g, " ").trim();
      const bracket = /을\(를\)|를\(을\)|이\(가\)/.test(await pq.innerText());
      const ok = before === 0 && text === NOTE[svc] && !bracket;
      rows.push(`| 1440 ${svc} → 옆 안내 | ${ok ? "통과" : "실패"} | '${text}'${bracket ? " · 괄호 조사 있음" : ""}${before ? " · 고르기 전 안내 있음" : ""} |`);
      if (!ok) failed = true;
    } catch (e) {
      failed = true;
      rows.push(`| 1440 ${svc} → 옆 안내 | 실패 | ${String(e?.message ?? e).split("\n")[0].slice(0, 200)} |`);
    }
  }
  await pc.close();

  rows.push(`| 콘솔 오류 | ${errors.length ? "실패" : "통과"} | ${errors.length ? errors.slice(0, 2).join(" / ") : "0"} |`);
  if (errors.length) failed = true;
} finally {
  await browser.close();
}

if (process.env.QUOTE_STATE_OUT) writeFileSync(process.env.QUOTE_STATE_OUT, `${JSON.stringify(state, null, 1)}\n`);
if (process.env.QUOTE_STATE_COMPARE) {
  const before = JSON.parse(readFileSync(process.env.QUOTE_STATE_COMPARE, "utf8"));
  for (const key of Object.keys(before)) {
    const same = state[key] === before[key];
    rows.push(`| ${key}: 질문 · 선택지 · 단추 글자가 시작 때와 같다(옆 안내 제외) | ${same ? "통과" : "실패"} | ${same ? `${before[key].split("\n").length}줄 같음` : "다름"} |`);
    if (!same) failed = true;
  }
}
console.log(`\n견적 평수 길(${BASE}, 읽기만 · 제출 안 함)\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
process.exit(failed ? 1 : 0);
