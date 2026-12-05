/**
 * Phase 4c 1단계 — 실제 주소 읽기 전용 확인: 관리자 홈 화면 앱(manifest · 서비스 워커)과 '알림 설정' 상태.
 *
 * 값을 쓰지 않는다. 버튼을 누르지 않고, 서비스 워커를 등록하지 않는다.
 * ADMIN_PASSWORD 가 있으면 로그인해 '알림 설정'의 상태 글자만 읽는다(설정 전이 아니어야 한다).
 * 실행: BASE_URL=https://wannabhomecare.com node --env-file=.env.local tests/e2e/live-admin-app.mjs
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";

const BASE = (process.env.BASE_URL || "https://wannabhomecare.com").replace(/\/$/, "");
const PW = process.env.ADMIN_PASSWORD;
const PUBLIC = ["/", "/clean", "/aircon", "/kirby", "/grout", "/coating", "/newhome", "/privacy"];
const rows = [];
let failed = false;
async function check(name, fn) {
  try {
    rows.push(`| ${name} | 통과 | ${(await fn()) ?? ""} |`);
  } catch (e) {
    failed = true;
    rows.push(`| ${name} | 실패 | ${String(e.message || e).replace(/\s+/g, " ").slice(0, 300)} |`);
  }
}
const bust = (p) => `${BASE}${p}${p.includes("?") ? "&" : "?"}t=${Date.now()}`;

await check("/admin-sw.js: 200 · JavaScript · 알림만(요청 가로채기 없음)", async () => {
  const r = await fetch(bust("/admin-sw.js"), { redirect: "manual" });
  assert.equal(r.status, 200);
  const type = r.headers.get("content-type") ?? "";
  assert.match(type, /javascript/);
  const js = await r.text();
  assert.ok(js.includes('addEventListener("push"') && js.includes('addEventListener("notificationclick"'));
  assert.ok(!js.includes('addEventListener("fetch"'), "fetch 가로채기가 없어야 한다");
  return type.split(";")[0];
});

await check("/admin.webmanifest: 200 · 이름 · 범위 /admin · standalone · 아이콘 3개 200", async () => {
  const r = await fetch(bust("/admin.webmanifest"), { redirect: "manual" });
  assert.equal(r.status, 200);
  const m = JSON.parse(await r.text());
  assert.equal(m.name, "워너비홈케어 관리자");
  assert.equal(m.short_name, "워너비 관리자");
  assert.equal(m.start_url, "/admin");
  assert.equal(m.scope, "/admin");
  assert.equal(m.id, "/admin");
  assert.equal(m.display, "standalone");
  assert.equal(m.icons.length, 3);
  for (const icon of m.icons) {
    const ir = await fetch(bust(icon.src));
    assert.equal(ir.status, 200, icon.src);
    assert.match(ir.headers.get("content-type") ?? "", /image\/png/);
  }
  return `${r.headers.get("content-type")?.split(";")[0]} · ${m.icons.map((i) => `${i.sizes}${i.purpose === "maskable" ? " maskable" : ""}`).join(", ")}`;
});

await check("관리자 화면(로그인 화면) HTML 에 manifest 링크 · 홈 화면 이름", async () => {
  const r = await fetch(bust("/admin/login"));
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /<link rel="manifest" href="\/admin\.webmanifest"/);
  assert.match(html, /<meta name="apple-mobile-web-app-title" content="워너비 관리자"/);
  return "manifest · apple-mobile-web-app-title";
});

await check("공개 화면 8개: manifest 링크 0", async () => {
  const counts = [];
  for (const p of PUBLIC) {
    const r = await fetch(bust(p));
    assert.equal(r.status, 200, p);
    const n = ((await r.text()).match(/rel="manifest"/g) ?? []).length;
    assert.equal(n, 0, `${p} 에 manifest 링크 ${n}개`);
    counts.push(n);
  }
  return `${PUBLIC.length}개 화면 모두 0`;
});

const browser = await chromium.launch({ channel: "chromium" });
try {
  await check("공개 화면: 서비스 워커 0 · admin-sw.js 요청 0", async () => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const swRequests = [];
    page.on("request", (q) => {
      if (q.url().includes("admin-sw.js") || q.url().includes("webmanifest")) swRequests.push(q.url());
    });
    for (const p of ["/", "/clean"]) {
      await page.goto(bust(p), { waitUntil: "load" });
      await page.waitForTimeout(1500);
      const regs = await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length);
      assert.equal(regs, 0, `${p} 서비스 워커 ${regs}개`);
    }
    assert.deepEqual(swRequests, []);
    await ctx.close();
    return "/ · /clean";
  });

  if (PW) {
    await check("'알림 설정' 상태가 '설정 전'이 아니다(읽기만)", async () => {
      const ctx = await browser.newContext();
      await ctx.grantPermissions(["notifications"], { origin: BASE });
      const page = await ctx.newPage();
      await page.goto(`${BASE}/admin/login`);
      await page.locator("#password").fill(PW);
      await page.getByRole("button").first().click();
      await page.waitForURL((u) => !u.pathname.startsWith("/admin/login"), { timeout: 20000 });
      await page.goto(bust("/admin/alerts"), { waitUntil: "load" });
      await page.waitForFunction(() => {
        const s = document.querySelector("[data-alert-state]")?.getAttribute("data-alert-state");
        return s && s !== "확인하는 중";
      }, null, { timeout: 20000 });
      const state = await page.locator("[data-alert-state]").getAttribute("data-alert-state");
      assert.notEqual(state, "설정 전");
      assert.equal(await page.getByText("이 주소에서는 알림을 쓸 수 없습니다(설정 전).").count(), 0);
      const devices = await page.getByRole("heading", { name: /알림 받는 기기 \d+대/ }).textContent();
      const regs = await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length);
      assert.equal(regs, 0, "누르기 전에는 서비스 워커를 등록하지 않는다");
      await ctx.close();
      return `상태 '${state}' · ${devices.trim()} · 서비스 워커 0(버튼을 누르지 않음)`;
    });
  }
} finally {
  await browser.close();
}

console.log(`실제 주소 ${BASE}\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
process.exit(failed ? 1 : 0);
