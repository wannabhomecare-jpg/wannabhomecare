/**
 * Phase 4h 6단계 — 공개 화면 전체 점검. 실제 주소에서 읽기만 한다(제출 · 저장 없음, 방문 숫자는 브라우저에서 막는다).
 * 화면: sitemap.xml 의 모든 주소 + /privacy · /terms × 390 · 1440
 *  - 응답 200 · 콘솔 오류 0 · 깨진 사진 0(끝까지 내려 늦게 불러오는 사진까지) · 사진 응답 오류 0 · 가로 넘침 0
 *  - 겹침 0: 보이는 글자 칸끼리 겹치지 않는다 · 맨 아래까지 내렸을 때 화면에 붙은 칸(머리말 · 아래 단추 줄)이 글자를 가리지 않는다
 *  - 404 0: 화면의 내부 링크(같은 주소)를 모두 한 번씩 열어 400 이상이 없다 · '#이름' 링크는 그 이름이 화면에 있다
 * 실행: BASE_URL=https://wannabhomecare.com node tests/e2e/live-full-check.mjs
 */
import { chromium } from "playwright";

const BASE = (process.env.BASE_URL || "https://wannabhomecare.com").replace(/\/$/, "");
const origin = new URL(BASE).origin;
const rows = [];
let failed = false;

const sitemap = await (await fetch(`${BASE}/sitemap.xml`)).text();
const PAGES = [...new Set([...[...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname), "/privacy", "/terms"])];

/** 브라우저 안: 보이는 글자 칸끼리 겹침 · 붙은 칸이 가리는 글자 */
function overlapScan() {
  const fixedOf = (el) => {
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      const p = getComputedStyle(e).position;
      if (p === "fixed" || p === "sticky") return e;
    }
    return null;
  };
  // [data-board-list]: 실시간 접수 목록은 약 1.5초마다 새 줄이 맨 위로 들어와 아래 줄이 밀린다(티커) — 한 순간의 겹침을 재지 않는다
  const skip = (el) => el.closest("[data-board-list], .sr-only, [aria-hidden='true'], svg, script, style, noscript, template");
  const leaves = [];
  for (const el of document.body.querySelectorAll("*")) {
    if (skip(el)) continue;
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!own) continue;
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const range = document.createRange();
    range.selectNodeContents(el);
    // 글자 줄의 실제 상자(블록 전체가 아니라 글자가 그려진 곳)
    const rects = [...el.childNodes]
      .filter((n) => n.nodeType === 3 && n.textContent.trim())
      .flatMap((n) => {
        const r = document.createRange();
        r.selectNodeContents(n);
        return [...r.getClientRects()];
      })
      .filter((r) => r.width > 2 && r.height > 2);
    if (!rects.length) continue;
    leaves.push({ el, rects, fixed: fixedOf(el), text: el.textContent.replace(/\s+/g, " ").trim().slice(0, 30) });
  }
  const hit = (a, b) => {
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return w > 2 && h > 2 && w * h > 0.2 * Math.min(a.width * a.height, b.width * b.height);
  };
  const pairs = [];
  const flow = leaves.filter((l) => !l.fixed);
  for (let i = 0; i < flow.length; i++) {
    for (let j = i + 1; j < flow.length; j++) {
      const a = flow[i];
      const b = flow[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      if (a.rects.some((ra) => b.rects.some((rb) => hit(ra, rb)))) pairs.push(`'${a.text}' ↔ '${b.text}'`);
    }
  }
  return { leaves: leaves.length, pairs };
}

/**
 * 맨 아래까지 내린 뒤: 화면 아래에 붙은 줄(휴대폰 아래 단추 줄처럼 fixed · 폭의 절반 넘게 · 화면 바닥에 닿음)이 맨 끝 글자를 가리는가.
 * 위에 붙은 머리말은 본문이 그 아래로 지나가게 만든 것이라 보지 않는다.
 */
function coveredAtBottom() {
  const fixedBoxes = [...document.body.querySelectorAll("*")]
    .filter((e) => getComputedStyle(e).position === "fixed" && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
    .map((e) => e.getBoundingClientRect())
    .filter((r) => r.width > innerWidth * 0.5 && r.height > 20 && r.bottom >= innerHeight - 4 && r.top < innerHeight);
  const out = [];
  for (const el of document.body.querySelectorAll("footer *, main *")) {
    if (el.closest(".sr-only, [aria-hidden='true']")) continue;
    if (getComputedStyle(el).position === "fixed" || el.closest("[style*='position: fixed']")) continue;
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!own || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    let fixedAncestor = false;
    for (let e = el; e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).position === "fixed") fixedAncestor = true;
    if (fixedAncestor) continue;
    const r = el.getBoundingClientRect();
    if (r.bottom <= 0 || r.top >= innerHeight) continue;
    if (fixedBoxes.some((f) => Math.min(r.right, f.right) - Math.max(r.left, f.left) > 2 && Math.min(r.bottom, f.bottom) - Math.max(r.top, f.top) > 2)) {
      out.push(el.textContent.replace(/\s+/g, " ").trim().slice(0, 30));
    }
  }
  return out;
}

const links = new Map(); // 내부 링크 → 처음 본 화면
const anchors = []; // [화면, #이름, 있는가]
const browser = await chromium.launch();
try {
  for (const width of [390, 1440]) {
    const mobile = width < 768;
    const ctx = await browser.newContext({
      viewport: { width, height: mobile ? 844 : 900 },
      deviceScaleFactor: mobile ? 2 : 1,
      isMobile: mobile,
      hasTouch: mobile,
      reducedMotion: "reduce",
    });
    await ctx.route(/\/api\/visit(\?|$)/, (route) => route.fulfill({ status: 204, body: "" }));
    await ctx.addInitScript(() => {
      navigator.sendBeacon = () => false;
    });
    for (const p of PAGES) {
      const page = await ctx.newPage();
      const errors = [];
      const bad = [];
      page.on("pageerror", (e) => errors.push(String(e).slice(0, 140)));
      page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 140)));
      page.on("response", (r) => r.request().resourceType() === "image" && r.status() >= 400 && bad.push(r.status()));
      try {
        const res = await page.goto(`${BASE}${p}?fc=${Date.now()}`, { waitUntil: "load" });
        const status = res?.status() ?? 0;
        await page.evaluate(async () => {
          for (let y = 0; y < document.body.scrollHeight; y += 600) {
            window.scrollTo(0, y);
            await new Promise((r) => setTimeout(r, 120));
          }
        });
        await page.waitForTimeout(1200);
        const covered = await page.evaluate(coveredAtBottom);
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(400);
        const info = await page.evaluate(() => ({
          total: document.images.length,
          broken: [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.getAttribute("src")).map((i) => i.alt || i.src).slice(0, 2),
          hscroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          hrefs: [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")),
          ids: [...document.querySelectorAll("[id]")].map((e) => e.id),
        }));
        const ov = await page.evaluate(overlapScan);
        for (const h of info.hrefs) {
          if (!h || /^(tel:|sms:|mailto:|javascript:)/.test(h)) continue;
          const u = new URL(h, `${BASE}${p}`);
          if (u.origin !== origin) continue;
          if (u.hash && u.pathname === p) anchors.push([`${width} ${p}`, u.hash, info.ids.includes(decodeURIComponent(u.hash.slice(1)))]);
          const key = u.pathname + u.search;
          if (!links.has(key)) links.set(key, `${width} ${p}`);
        }
        const ok = status === 200 && info.broken.length === 0 && bad.length === 0 && errors.length === 0 && info.hscroll <= 0 && ov.pairs.length === 0 && covered.length === 0;
        if (!ok) failed = true;
        const extra = [
          info.broken.length ? `깨진 사진: ${info.broken.join(" / ")}` : "",
          errors.length ? `콘솔: ${errors[0]}` : "",
          ov.pairs.length ? `겹침: ${ov.pairs.slice(0, 3).join(" / ")}` : "",
          covered.length ? `가려진 글자: ${covered.slice(0, 3).join(" / ")}` : "",
        ].filter(Boolean);
        rows.push(
          `| ${width} ${p} | ${ok ? "통과" : "실패"} | ${status} · 사진 ${info.total} · 깨진 사진 ${info.broken.length} · 사진 응답 오류 ${bad.length} · 콘솔 오류 ${errors.length} · 가로 넘침 ${Math.max(0, info.hscroll)} · 글자 칸 ${ov.leaves}개 겹침 ${ov.pairs.length} · 맨 아래 가려진 글자 ${covered.length}${extra.length ? ` — ${extra.join(" · ")}` : ""} |`,
        );
      } catch (e) {
        failed = true;
        rows.push(`| ${width} ${p} | 실패 | ${String(e?.message ?? e).split("\n")[0].slice(0, 200)} |`);
      } finally {
        await page.close();
      }
    }
    await ctx.close();
  }
} finally {
  await browser.close();
}

// 내부 링크: 한 번씩만 연다(읽기만)
const dead = [];
for (const [key, from] of links) {
  const r = await fetch(`${BASE}${key}`, { redirect: "follow" }).catch(() => null);
  if (!r || r.status >= 400) dead.push(`${key}(${r?.status ?? "오류"} · ${from})`);
}
const missing = anchors.filter((a) => !a[2]).map((a) => `${a[0]} ${a[1]}`);
const linkOk = dead.length === 0 && missing.length === 0;
if (!linkOk) failed = true;
rows.push(`| 내부 링크 · 앵커 | ${linkOk ? "통과" : "실패"} | 내부 주소 ${links.size}개 404 · 오류 ${dead.length} · '#' 링크 ${anchors.length}개 중 없는 이름 ${missing.length}${dead.length ? ` — ${dead.slice(0, 5).join(", ")}` : ""}${missing.length ? ` — ${[...new Set(missing)].slice(0, 5).join(", ")}` : ""} |`);

console.log(`\n공개 화면 전체 점검(${BASE}, 읽기만 · 화면 ${PAGES.length}개: ${PAGES.join(" ")})\n| 화면 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
process.exit(failed ? 1 : 0);
