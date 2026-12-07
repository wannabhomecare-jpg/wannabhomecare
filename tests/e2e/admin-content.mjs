/**
 * 관리자 보강(Phase 4): 메뉴 이름·순서, 카테고리 문구, 실시간 목록 켜고 끄기.
 * 로그인 없이 거부되는지 본 뒤, 화면에서 실제로 바꾸고 → 공개 화면에 보이는지 → 처음 값으로 되돌린다.
 * 끝나면(실패해도) 시작 전 DB 값을 그대로 다시 넣는다.
 * 실행: BASE_URL=... node --env-file=.env.local tests/e2e/admin-content.mjs [캡처폴더]
 * 값을 쓰는 시험이다 — 격리된 로컬 e2e 서버(SITE_CONTENT_NS=e2e)에서만 돈다. site_content 는 'e2e:<키>' 만 읽고 쓴다(npm run test:e2e).
 */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import sharp from "sharp";
import { adminClient, assertWriteTarget, E2E_PHONE, nsKey } from "./lib/isolation.mjs";

const BASE = process.env.BASE_URL || "http://localhost:3000";
await assertWriteTarget(BASE);
const PW = process.env.ADMIN_PASSWORD;
const SHOTS = process.argv[2];
const supa = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
const BYPASS = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
const extraHeaders = BYPASS ? { "x-vercel-protection-bypass": BYPASS } : {};
const rows = [];
const steps = [];
let failed = false;
async function check(name, fn) {
  try {
    rows.push(`| ${name} | 통과 | ${(await fn()) ?? ""} |`);
  } catch (e) {
    failed = true;
    rows.push(
      `| ${name} | 실패 | ${String(e.message || e)
        .replace(/\s+/g, " ")
        .slice(0, 300)} |`,
    );
  }
}
const step = (s) => steps.push(s);
async function readKey(key) {
  const r = await fetch(
    `${supa}/rest/v1/site_content?select=value&key=eq.${encodeURIComponent(nsKey(key))}`,
    { headers: { apikey: anon } },
  );
  return (await r.json())[0]?.value;
}
async function writeKey(key, value) {
  const r = await fetch(`${supa}/rest/v1/site_content?on_conflict=key`, {
    method: "POST",
    headers: {
      apikey: service,
      Authorization: `Bearer ${service}`,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify({ key: nsKey(key), value }),
  });
  assert.ok(r.ok, `되돌리기 실패 ${key} ${r.status}`);
}
async function html(path) {
  const r = await fetch(`${BASE}${path}?t=${Date.now()}`, { headers: extraHeaders });
  return r.text();
}
async function until(fn, ms = 20000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    last = await fn();
    if (last) return last;
    await new Promise((r) => setTimeout(r, 700));
  }
  throw new Error("시간 안에 바뀌지 않음");
}

await check("로그인 없이 관리자 화면·서버 액션 요청은 거부", async () => {
  const out = [];
  for (const p of ["/admin/categories", "/admin/content", "/admin/live-board"]) {
    const g = await fetch(BASE + p, { redirect: "manual", headers: extraHeaders });
    const post = await fetch(BASE + p, {
      method: "POST",
      redirect: "manual",
      headers: {
        ...extraHeaders,
        "Next-Action": "0".repeat(42),
        "Content-Type": "text/plain;charset=UTF-8",
      },
      body: "[]",
    });
    assert.ok([302, 303, 307, 308].includes(g.status), `${p} GET ${g.status}`);
    assert.ok([302, 303, 307, 308].includes(post.status), `${p} POST ${post.status}`);
    assert.match(post.headers.get("location") || "", /\/admin\/login/);
    out.push(`${p} ${g.status}/${post.status}`);
  }
  return out.join(" · ");
});

if (!PW || !service) {
  rows.push("| 관리자 화면 조작 | 건너뜀 | ADMIN_PASSWORD 또는 서버 키 없음 |");
} else {
  const saved = {
    services: await readKey("services"),
    clean: await readKey("category_text:clean"),
    board: await readKey("live_board"),
  };
  const browser = await chromium.launch();
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    extraHTTPHeaders: extraHeaders,
  });
  const page = await ctx.newPage();
  page.on("dialog", (d) => d.accept());
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));

  try {
    await check("관리자 로그인", async () => {
      await page.goto(`${BASE}/admin/login`);
      await page.locator("#password").fill(PW);
      await page.getByRole("button").first().click();
      await page.waitForURL((u) => !u.pathname.startsWith("/admin/login"), { timeout: 15000 });
      step("/admin/login 에서 비밀번호 입력 → [로그인]");
    });

    const mark = `시험 제목 ${Date.now().toString(36)}`;
    await check("카테고리 문구: 고치기 → 화면 반영 → 처음 문구로", async () => {
      await page.goto(`${BASE}/admin/categories?c=clean`, { waitUntil: "networkidle" });
      step("왼쪽 메뉴 '사이트 설정 › 카테고리 문구' → 위쪽 [청소]");
      const field = page.locator('[id="f-why.need.title"]');
      const original = await field.inputValue();
      await field.fill(mark);
      await page.getByRole("button", { name: "저장", exact: true }).click();
      await page.getByText("고친 칸 1개", { exact: false }).first().waitFor();
      await page.getByRole("status").getByText("저장했습니다").waitFor({ timeout: 15000 });
      step("'왜 필요한가요 › 제목' 칸에 새 글자 → [저장] → '저장했습니다. 고친 칸 1개'");
      assert.deepEqual(await readKey("category_text:clean"), { "why.need.title": mark });
      await until(async () => (await html("/clean")).includes(mark));
      if (SHOTS) await shot(page, "admin-categories");
      await page.getByRole("button", { name: "처음 문구로" }).click();
      assert.equal(await field.inputValue(), original);
      await page.getByRole("button", { name: "저장", exact: true }).click();
      await page.getByRole("status").getByText("고친 칸 0개").waitFor({ timeout: 15000 });
      step("칸 위 [처음 문구로] → [저장]");
      assert.deepEqual(await readKey("category_text:clean"), {});
      await until(async () => {
        const h = await html("/clean");
        return !h.includes(mark) && h.includes(original);
      });
      return "DB 저장 → /clean 에 보임 → 되돌림 → 처음 문구";
    });

    await check("메뉴 이름·순서: 바꾸기 → 머리 메뉴·카테고리 제목 반영 → 되돌리기", async () => {
      await page.goto(`${BASE}/admin/content`, { waitUntil: "networkidle" });
      step("왼쪽 메뉴 '사이트 설정 › 약속 · 메뉴'");
      const svc = page.locator("[data-services-editor]");
      const names = async () =>
        svc
          .locator("li input")
          .evaluateAll((els) => els.filter((_, i) => i % 2 === 0).map((e) => e.value));
      const before = await names();
      await svc.getByRole("button", { name: "줄눈 위로" }).click();
      const nameInput = svc
        .locator("li")
        .nth(before.indexOf("줄눈") - 1)
        .locator("input")
        .first();
      await nameInput.fill("줄눈시공");
      await svc.getByRole("button", { name: "저장", exact: true }).click();
      await svc.getByRole("status").getByText("저장했습니다").waitFor({ timeout: 15000 });
      step("'줄눈' 줄의 [↑] → 이름을 '줄눈시공'으로 → [저장]");
      const stored = await readKey("services");
      const order = stored.map((s) => s.key);
      assert.equal(order.indexOf("grout"), before.indexOf("줄눈") - 1);
      const expected = (await names()).join(",");
      const menuOrder = async () => {
        const p = await ctx.newPage();
        await p.goto(`${BASE}/?t=${Date.now()}`, { waitUntil: "domcontentloaded" });
        const t = await p.locator('nav[aria-label="주요 메뉴"] a').allInnerTexts();
        await p.close();
        const names = new Set(expected.split(","));
        return t.map((s) => s.trim()).filter((s) => names.has(s));
      };
      let seen = "";
      await until(async () => (seen = (await menuOrder()).join(",")) === expected).catch(() => {
        throw new Error(`메뉴 순서 다름: ${seen} ≠ ${expected}`);
      });
      await until(async () => (await html("/grout")).includes("줄눈시공")).catch(() => {
        throw new Error("/grout 제목에 새 이름이 안 보임");
      });
      // 되돌리기: 아래로 + 원래 이름
      await svc.getByRole("button", { name: "줄눈시공 아래로" }).click();
      await svc.locator("li").nth(before.indexOf("줄눈")).locator("input").first().fill("줄눈");
      await svc.getByRole("button", { name: "저장", exact: true }).click();
      await page.waitForTimeout(300);
      await until(
        async () =>
          ((await readKey("services")) ?? []).map((s) => s.name).join(",") === before.join(","),
      );
      return `메뉴 ${expected} → 되돌림 ${before.join(",")}`;
    });

    await check("실시간 목록 끄기 → 메인에 견적 시작 카드 → 다시 켜기", async () => {
      await page.goto(`${BASE}/admin/live-board`, { waitUntil: "networkidle" });
      step("왼쪽 메뉴 '고객 관리 › 실시간 현황판'");
      if (SHOTS) await shot(page, "admin-live-board");
      const sw = page.locator('[data-board-switch="enabled"]');
      const wasOn = (await sw.getAttribute("aria-checked")) === "true";
      if (!wasOn) {
        await sw.click();
        await until(async () => (await readKey("live_board"))?.enabled === true);
      }
      await sw.click();
      step("맨 위 스위치를 눌러 끄기");
      await until(async () => (await readKey("live_board"))?.enabled === false);
      /** 메인 첫 화면 오른쪽 칸: 목록 줄 수 · 견적 시작 카드가 있는지 */
      const home = async () => {
        const p = await ctx.newPage();
        await p.goto(`${BASE}/?t=${Date.now()}`, { waitUntil: "load" });
        const aside = p.locator('aside[aria-label="견적 접수 현황"]');
        await aside.waitFor();
        const state = {
          rows: await aside.locator("[data-row-id]").count(),
          start: await aside.getByText("FREE QUOTE").count(),
        };
        await p.close();
        return state;
      };
      await until(async () => {
        const h = await home();
        return h.rows === 0 && h.start > 0;
      });
      await sw.click();
      step("다시 눌러 켜기");
      await until(async () => (await readKey("live_board"))?.enabled === true);
      // 오픈 단계(production): '예시 줄 함께 보이기'가 켜져 있으면(기본) 늘 8줄. 꺼져 있으면 실제 접수가 MIN_REAL_ROWS 줄보다 적을 때
      // 견적 시작 카드(src/lib/live-board.ts planBoard). 격리 서버의 목록은 E2E_PHONE 시험 접수만 읽는다(src/lib/board.ts)
      // 격리 서버는 E2E_PRODUCTION=1 로 떠서 목록을 오픈 단계 규칙으로 그린다(run-isolated.mjs)
      const minReal = Number(
        readFileSync("src/lib/live-board.ts", "utf8").match(/MIN_REAL_ROWS\s*=\s*(\d+)/)?.[1] ?? 5,
      );
      const fillDemo = (await readKey("live_board"))?.fillDemo !== false;
      const realCount = (await adminClient().from("quote_requests").select("id", { count: "exact", head: true }).eq("phone", E2E_PHONE)).count ?? 0;
      if (!fillDemo && realCount < minReal) {
        await page.waitForTimeout(3000);
        const h = await home();
        assert.equal(h.rows, 0);
        assert.ok(h.start > 0, "견적 시작 카드가 없음");
        return `끔 → 견적 시작 카드 · 켬 → 저장됨(enabled true). 예시 줄 끔 · 시험 접수 ${realCount}줄 < ${minReal}줄이라 켜도 견적 시작 카드(규칙대로)`;
      }
      const n = await until(async () => {
        const c = (await home()).rows;
        return c > 0 ? c : false;
      });
      return `끔 → 목록 0줄 · 견적 시작 카드 · 켬 → ${n}줄`;
    });

    await check(
      "세션 유지(미리 불러오기로 로그아웃되지 않음) → [로그아웃] 버튼으로만 나감",
      async () => {
        await page.goto(`${BASE}/admin`, { waitUntil: "networkidle" });
        await page.waitForTimeout(2000);
        await page.goto(`${BASE}/admin/categories`, { waitUntil: "networkidle" });
        assert.equal(new URL(page.url()).pathname, "/admin/categories", "저절로 로그아웃됨");
        const g = await page.request.get(`${BASE}/admin/logout`, { maxRedirects: 0 });
        assert.equal(g.status(), 303);
        await page.goto(`${BASE}/admin/categories`, { waitUntil: "networkidle" });
        assert.equal(new URL(page.url()).pathname, "/admin/categories", "GET 으로 로그아웃됨");
        await page.getByRole("button", { name: "로그아웃" }).first().click();
        await page.waitForURL((u) => u.pathname === "/admin/login", { timeout: 15000 });
        await page.goto(`${BASE}/admin`);
        assert.equal(new URL(page.url()).pathname, "/admin/login");
        return "GET 은 쿠키 유지, 버튼(POST) 은 로그아웃";
      },
    );

    await check("관리자 화면 오류 0", async () => {
      assert.deepEqual(errors, []);
      return "0건";
    });
  } finally {
    // 시작 전 값으로 되돌린다(없던 키는 '기본값과 같은' 빈 값으로)
    await writeKey("services", saved.services ?? []);
    await writeKey("category_text:clean", saved.clean ?? {});
    await writeKey("live_board", saved.board ?? { enabled: true, fillDemo: true });
    await browser.close();
  }
}

async function shot(page, name) {
  mkdirSync(SHOTS, { recursive: true });
  const png = await page.screenshot({ fullPage: false });
  await sharp(png).webp({ quality: 70 }).toFile(`${SHOTS}/${name}-1280.webp`);
}

console.log("| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n" + rows.join("\n"));
console.log("\n클릭 순서:\n" + steps.map((s, i) => `${i + 1}. ${s}`).join("\n"));
process.exit(failed ? 1 : 0);
