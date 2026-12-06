/**
 * Phase 4c 실제 주소 읽기 전용 확인.
 *  1단계: 관리자 홈 화면 앱(manifest · 서비스 워커)과 '알림 설정' 상태
 *  2단계: 대시보드 구역 순서 · '먼저 연락할 견적' · 답장 문구 화면
 *  3단계: 대시보드 '어디서 오셨나' · '견적 문의 어디까지 가나' · '정확히 세는 주소'
 *  4단계: 안내 띠 · 채널 — 값이 비어 있으면 공개 화면에 흔적 0, 관리자 화면은 빈 상태(저장 단추를 누르지 않는다)
 *  5단계: 작업 사례 — 관리자 목록 · 새 작업 사례 화면이 열린다(사진을 고르거나 저장하지 않는다). 공개 화면 확인은 live-cases.mjs
 *  보완 1: 4c 전 관리자 화면 9곳이 열리고 가만히 있을 때 저장 단추 · 칸이 눌리는 상태다(누르지 않는다)
 *
 * 값을 쓰지 않는다. 버튼(전화 · 문자 · 저장)을 누르지 않고, 서비스 워커를 등록하지 않는다.
 * 실제 문의의 성함 · 연락처는 읽거나 찍지 않는다(개수 · 속성만 본다).
 * ADMIN_PASSWORD 가 있으면 로그인해 읽는다.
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

async function login(page) {
  await page.goto(`${BASE}/admin/login`);
  await page.locator("#password").fill(PW);
  await page.getByRole("button").first().click();
  await page.waitForURL((u) => !u.pathname.startsWith("/admin/login"), { timeout: 20000 });
}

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

  await check("4단계: 띠 · 채널이 비어 있으면 공개 화면 9개에 띠 · 띠 스크립트 · 채널 링크 0, sameAs 그대로", async () => {
    let sameAs = [];
    for (const p of [...PUBLIC, "/terms"]) {
      const html = await (await fetch(bust(p))).text();
      assert.ok(!html.includes("data-notice-bar") && !html.includes("wb-notice-closed"), `${p} 띠`);
      assert.ok(!html.includes("data-channel="), `${p} 채널 링크`);
      if (p === "/") {
        sameAs = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap((m) => JSON.parse(m[1]).sameAs ?? []);
      }
    }
    assert.ok(sameAs.length > 0, "메인 sameAs 없음");
    assert.ok(!sameAs.some((u) => /naver\.(com|me)|youtube\.com|youtu\.be|daangn\.com/.test(new URL(u).hostname)), `sameAs ${sameAs.join(" ")}`);
    return `공개 화면 9개 · 메인 sameAs ${sameAs.length}개(${sameAs.map((u) => new URL(u).hostname).join(" · ")})`;
  });

  if (PW) {
    await check("4단계: 관리자 '안내 띠 · 채널' 화면이 빈 상태(읽기만, 저장하지 않음)", async () => {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(String(e).slice(0, 120)));
      page.on("console", (m) => m.type() === "error" && errors.push(`console ${m.text().slice(0, 120)}`));
      await login(page);
      await page.goto(bust("/admin/notice"), { waitUntil: "load" });
      await page.locator("[data-notice-editor]").waitFor();
      assert.equal(await page.locator("h1").first().innerText(), "안내 띠 · 채널");
      assert.ok((await page.getByRole("link", { name: "안내 띠 · 채널" }).count()) >= 1, "메뉴");
      assert.match(await page.locator("[data-notice-state]").innerText(), /아직 저장한 띠가 없습니다/);
      assert.equal(await page.getByRole("switch", { name: "안내 띠 보이기" }).isChecked(), false);
      assert.equal(await page.locator("[data-notice-input]").inputValue(), "");
      const inputs = await page.locator("[data-channel-field] input").evaluateAll((els) => els.map((e) => e.value));
      assert.deepEqual(inputs, ["", "", "", ""]);
      assert.equal(await page.locator("[data-notice-bar]").count(), 0, "관리자 화면에 띠");
      assert.deepEqual(errors, []);
      await ctx.close();
      return "제목 · 메뉴 · '아직 저장한 띠가 없습니다' · 꺼짐 · 문구 빈칸 · 채널 4칸 빈칸 · 관리자 화면 띠 0 · 콘솔 오류 0";
    });

    await check("5단계: 관리자 '작업 사례' 목록 · 새 작업 사례 화면(읽기만, 고르거나 저장하지 않음)", async () => {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(String(e).slice(0, 120)));
      page.on("console", (m) => m.type() === "error" && errors.push(`console ${m.text().slice(0, 120)}`));
      await login(page);
      await page.goto(bust("/admin/cases"), { waitUntil: "load" });
      assert.equal(await page.locator("h1").first().innerText(), "작업 사례");
      assert.ok((await page.locator('a[href="/admin/cases"]').count()) >= 1, "메뉴");
      const rows = await page.locator("[data-case-row]").count();
      const empty = await page.locator("[data-case-empty]").count();
      assert.ok(rows > 0 || empty === 1, "목록 또는 빈 안내");
      await page.goto(bust("/admin/cases/new"), { waitUntil: "load" });
      await page.locator("[data-case-editor]").waitFor();
      assert.equal(await page.locator("[data-case-photo]").count(), 0);
      assert.equal(await page.locator("[data-case-photo-input]").getAttribute("accept"), "image/jpeg,image/png,image/webp");
      assert.equal(await page.locator("[data-case-consent]").count(), 2);
      assert.deepEqual(errors, []);
      await ctx.close();
      return `목록 ${rows ? `${rows}개` : "빈 안내"} · 메뉴 · 새 작업 사례(사진 0 · 기기 사진만 · 확인 체크 2) · 콘솔 오류 0`;
    });

    await check("'알림 설정' 상태가 '설정 전'이 아니다(읽기만)", async () => {
      const ctx = await browser.newContext();
      await ctx.grantPermissions(["notifications"], { origin: BASE });
      const page = await ctx.newPage();
      await login(page);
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

    await check("2단계: 대시보드 순서 · '먼저 연락할 견적' · 답장 문구 화면(읽기만)", async () => {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(String(e).slice(0, 120)));
      await login(page);
      await page.goto(bust("/admin"), { waitUntil: "load" });
      // 스트리밍: 내용이 숨은 자리에서 main 안으로 옮겨진 뒤에 읽는다
      await page.locator("main [data-dash='recent']").waitFor();
      const order = await page.evaluate(() => [...document.querySelectorAll("main [data-dash]")].map((e) => e.getAttribute("data-dash")));
      // 다른 단계가 사이에 구역을 더해도 이 순서는 지킨다
      const want = ["summary", "first-contact", "sync", "visits", "recent"];
      assert.deepEqual(
        order.filter((x) => want.includes(x)),
        want,
      );
      const box = page.locator("[data-first-contact]");
      const rows = await box.locator("[data-request-row]").count();
      const empty = await box.getByText("연락을 기다리는 문의가 없습니다.").count();
      assert.ok(rows > 0 ? empty === 0 : empty === 1, `줄 ${rows} · 빈 안내 ${empty}`);
      assert.ok(rows <= 5);
      assert.equal(await box.locator("[data-contact-buttons]").count(), rows, "줄마다 전화 · 문자 버튼");
      assert.equal(await box.locator("[data-elapsed]").count(), rows, "줄마다 '접수 후'");
      assert.ok((await page.getByRole("link", { name: "답장 문구" }).count()) >= 1, "메뉴에 답장 문구");
      await page.goto(bust("/admin/replies"), { waitUntil: "load" });
      const templates = await page.locator("[data-template]").count();
      const isDefault = (await page.locator("[data-default-note]").count()) === 1;
      assert.ok(templates <= 6);
      if (isDefault) assert.equal(templates, 3);
      await page.getByText("할인 · 이벤트 안내처럼 광고가 되는 문자는", { exact: false }).waitFor();
      assert.deepEqual(errors, []);
      await ctx.close();
      return `${order.join(" → ")} · 먼저 연락할 견적 ${rows}줄(버튼 · 접수 후 표시 ${rows}) · 답장 문구 ${templates}개${isDefault ? "(기본 문구)" : ""}`;
    });

    await check("3단계: '어디서 오셨나' · '견적 문의 어디까지 가나' · '정확히 세는 주소'(읽기만)", async () => {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(String(e).slice(0, 120)));
      await login(page);
      await page.goto(bust("/admin"), { waitUntil: "load" });
      await page.locator("main [data-dash='recent']").waitFor();
      const order = await page.evaluate(() => [...document.querySelectorAll("main [data-dash]")].map((e) => e.getAttribute("data-dash")));
      const want = ["visits", "sources", "funnel", "links", "recent"];
      assert.deepEqual(order.filter((x) => want.includes(x)), want);
      const lines = await page.locator("main [data-source-row]").count();
      const empty = await page.locator("main [data-source-empty]").count();
      assert.ok(lines > 0 ? empty === 0 : empty === 1, `줄 ${lines} · 빈 안내 ${empty}`);
      if (lines > 0) {
        const heads = (await page.locator("main [data-source-stats] thead th").allTextContents()).map((t) => t.trim());
        assert.deepEqual(heads, ["들어온 곳", "방문", "전화", "카톡", "견적 버튼", "견적 접수"]);
      }
      const few = await page.locator("main [data-funnel-few]").count();
      const steps = await page.locator("main [data-funnel-step]").evaluateAll((els) => els.map((e) => e.getAttribute("data-funnel-step")));
      assert.ok(few === 1 ? steps.length === 0 : steps[0] === "service" && steps.at(-1) === "submit", `견적 진행 ${few} · ${steps.join(",")}`);
      const links = await page.locator("main [data-tracking-link] code").allTextContents();
      assert.deepEqual(
        links.map((t) => t.trim()),
        ["instagram", "naver_place", "naver_blog", "daangn", "kakao_channel", "flyer"].map((u) => `https://wannabhomecare.com/?utm_source=${u}`),
      );
      assert.deepEqual(errors, []);
      await ctx.close();
      return `${order.join(" → ")} · 들어온 곳 ${lines}줄 · 견적 진행 ${few ? "'아직 숫자가 적습니다.'" : `${steps.length}칸`} · 정확히 세는 주소 6개`;
    });

    // 보완 1: 4c 전부터 있던 관리자 화면이 열리고, 가만히 있을 때 저장 단추 · 칸이 눌리는 상태다(누르지 않는다)
    await check("보완 1: 4c 전 관리자 화면 9곳이 열리고 저장 단추가 눌리는 상태(읽기만, 누르지 않음)", async () => {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
      page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 160)));
      await login(page);
      const SCREENS = [
        ["/admin/hero", "button", /^저장$/],
        ["/admin/content", "button", /^저장$/],
        ["/admin/categories?c=clean", "button", /^저장$/],
        ["/admin/category-media?c=clean", "input[type=file]", null],
        ["/admin/before-after", "a", /새 짝 만들기/],
        ["/admin/reviews", "input[type=file]", null],
        ["/admin/live-board", "[role=switch]", null],
        ["/admin", "[data-sync-test]", /^시험 보내기$/],
        ["/admin/cases", "[data-case-new]", null],
      ];
      const out = [];
      for (const [path, sel, name] of SCREENS) {
        const r = await page.goto(bust(path), { waitUntil: "load" });
        assert.equal(r?.status(), 200, path);
        let loc = page.locator(`main ${sel}`);
        if (name) loc = loc.filter({ hasText: name });
        // 화면이 늦게 이어 보내질 때(불러오는 중 화면)가 있어, 세기 전에 그 단추 · 칸이 뜰 때까지 기다린다
        await loc.first().waitFor({ state: "attached", timeout: 15000 }).catch(() => {});
        const n = await loc.count();
        assert.ok(n > 0, `${path}: ${sel} 없음`);
        const on = await loc.evaluateAll((els) => els.filter((e) => !e.disabled).length);
        assert.equal(on, n, `${path}: 꺼진 것 ${n - on}개`);
        out.push(`${path.replace("/admin", "") || "대시보드"} ${n}`);
      }
      assert.deepEqual(errors, []);
      await ctx.close();
      return `${out.join(" · ")} · 콘솔 오류 0`;
    });
  }
} finally {
  await browser.close();
}

console.log(`실제 주소 ${BASE}\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
process.exit(failed ? 1 : 0);
