/**
 * Phase 4c 보완 1 — '연달아 저장': 작업 사례(CaseEditor · 지우기는 ConfirmButton).
 * - 새 사례 저장 4번: 목록의 [새 작업 사례] → 사진 1장 · 서비스 · 지역 → [임시 저장] → 그 사례 화면으로 보냄. 보낸 화면이 5초 안에 뜨는지
 * - 첫 사례로 4번씩: 고치기(제목 · 임시 저장), 공개 · 숨김([공개하기] ↔ [비공개로 돌리기])
 * - 삭제 4번: 사례 화면의 [이 작업 사례 지우기] → 목록으로 보냄. 다음 사례는 목록의 링크로 연다
 * 매번 누른 때부터 5초 안에 단추가 다시 눌리고, 값이 화면과 DB(시험 표시 줄)에 있는지 본다.
 * 사진은 코드로 만든 단색 그림이다. 격리 서버는 시험 표시 줄(is_test=true)만 만들고 읽는다(실제 주소에 안 보임).
 * 끝나면(실패해도) 시험 줄과 그 사진을 지운다.
 */
import { chromium } from "playwright";
import { adminClient, assertWriteTarget, caseState, dropTestCases } from "./lib/isolation.mjs";
import { enabled, login, open, present, recorder, solidPng, text } from "./lib/repeat.mjs";

const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
await assertWriteTarget(BASE);
const PW = process.env.ADMIN_PASSWORD;
if (!PW) {
  console.error("ADMIN_PASSWORD 가 없어 멈춤");
  process.exit(2);
}
const sb = adminClient();
const rec = recorder("admin-repeat-cases");
const SCREEN = "작업 사례";
const st0 = await caseState(sb);
if (st0.testRows !== 0) {
  console.error("시작 전 시험 사례가 남아 있음");
  process.exit(1);
}
const dbCase = async (id) => (await sb.from("cases").select("id, no, title, published, is_test").eq("id", id).maybeSingle()).data;

const browser = await chromium.launch();
const errors = [];
const created = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  rec.watchErrors(page, errors);
  page.on("dialog", (d) => d.accept());
  await login(page, BASE, PW);
  await open(page, `${BASE}/admin/cases`);

  const status = page.locator("[data-case-status]");
  const draft = page.locator("[data-case-draft]");
  const publish = page.locator("[data-case-publish]");
  const describe = async () =>
    `주소 ${new URL(page.url()).pathname} · [${await text(publish)}] ${(await enabled(publish)) ? "켜짐" : "꺼짐"} · [${await text(draft)}] ${(await enabled(draft)) ? "켜짐" : "꺼짐"} · 안내 '${await text(status)}'`;

  // ---------- 새 사례 저장 4번 ----------
  for (let i = 0; i < 4; i++) {
    await rec.step(page, SCREEN, "새 사례 저장(사례 화면으로 보냄)", "CaseEditor", async () => {
      if (new URL(page.url()).pathname !== "/admin/cases") await page.getByRole("link", { name: "작업 사례 목록" }).or(page.locator('a[href="/admin/cases"]').first()).first().click();
      await page.waitForURL((u) => u.pathname === "/admin/cases", { timeout: 15000 });
      await page.locator("[data-case-new]").click();
      await page.waitForURL((u) => u.pathname === "/admin/cases/new", { timeout: 15000 });
      await page.locator("[data-case-editor]").waitFor();
      await page.locator("[data-case-photo-input]").setInputFiles([await solidPng(800, 600, [140 + i * 20, 170, 200], "e2e-case.png")]);
      await page.locator("[data-case-photo]").first().waitFor({ timeout: 20000 });
      await page.locator("[data-case-service]").selectOption("clean");
      const region = page.locator("[data-case-region]");
      await region.getByRole("button", { name: "서울", exact: true }).click();
      await region.getByRole("button", { name: "중구", exact: true }).click();
      await page.locator("[data-case-area]").fill(String(20 + i));
      await page.waitForFunction(() => !document.querySelector("[data-case-draft]")?.disabled, null, { timeout: 10000 });
      let id = null;
      return {
        click: () => draft.click(),
        ready: async () => {
          const m = new URL(page.url()).pathname.match(/^\/admin\/cases\/([0-9a-f-]{36})$/);
          if (m && !id) {
            id = m[1];
            created.push(id);
          }
          return !!m && (await enabled(page.locator("[data-case-draft]"))) && (await page.locator("[data-case-editor]").getAttribute("data-case-id")) === id;
        },
        shown: async () => (await text(status)) === "임시 저장했습니다.",
        saved: async () => !!id && (await dbCase(id))?.is_test === true,
        state: describe,
        recover: () => open(page, `${BASE}/admin/cases`),
      };
    });
  }
  if (created.length < 1) throw new Error("시험 사례를 만들지 못해 이어 갈 수 없음");
  const C1 = created[0];
  if (new URL(page.url()).pathname !== `/admin/cases/${C1}`) {
    await open(page, `${BASE}/admin/cases`);
    await page.locator(`a[href="/admin/cases/${C1}"]`).first().click();
    await page.waitForURL((u) => u.pathname === `/admin/cases/${C1}`, { timeout: 15000 });
  }
  await page.locator("[data-case-editor]").waitFor();

  // ---------- 고치기(제목 → 임시 저장) ----------
  let lastTitle = null;
  await rec.repeat(page, SCREEN, "고치기(제목 · 임시 저장)", "CaseEditor", async (i) => {
    const title = `중구 시험반복 고침 ${i + 1} ${Date.now() % 10000}`;
    lastTitle = title;
    await page.locator("[data-case-title]").fill(title);
    return {
      click: () => draft.click(),
      ready: async () => (await enabled(draft)) && (await enabled(publish)),
      shown: async () => (await text(status)) === "임시 저장했습니다." && (await page.locator("[data-case-title]").inputValue()) === title,
      saved: async () => (await dbCase(C1))?.title === title,
      state: describe,
    };
  });
  await rec.afterReload(page, "고치기(제목 · 임시 저장)", async () => {
    const v = await page.locator("[data-case-title]").inputValue();
    return v === lastTitle || v;
  });

  // ---------- 공개 · 숨김 ----------
  let want = null;
  await rec.repeat(page, SCREEN, "공개 · 숨김", "CaseEditor", async () => {
    want = (await page.locator("[data-case-editor]").getAttribute("data-case-published")) !== "1";
    if (want) {
      await page.locator('[data-case-consent="0"]').check();
      await page.locator('[data-case-consent="1"]').check();
    }
    const btn = want ? publish : draft;
    return {
      click: () => btn.click(),
      ready: async () => (await enabled(draft)) && (await enabled(publish)),
      shown: async () =>
        (await page.locator("[data-case-editor]").getAttribute("data-case-published")) === (want ? "1" : "0") &&
        (await text(status)) === (want ? "공개했습니다." : "비공개로 돌렸습니다."),
      saved: async () => (await dbCase(C1))?.published === want,
      state: describe,
    };
  });
  await rec.afterReload(page, "공개 · 숨김", async () => {
    const v = await page.locator("[data-case-editor]").getAttribute("data-case-published");
    return v === (want ? "1" : "0") || v;
  });

  // ---------- 삭제 4번 ----------
  await rec.repeat(page, SCREEN, "삭제(목록으로 보냄)", "ConfirmButton", async (i) => {
    const id = created[i];
    if (!id) throw new Error("지울 시험 사례가 없음(앞에서 만들지 못함)");
    if (new URL(page.url()).pathname !== `/admin/cases/${id}`) {
      const link = page.locator(`a[href="/admin/cases/${id}"]`).first();
      if ((await link.count()) > 0) await link.click();
      else await open(page, `${BASE}/admin/cases/${id}`);
      await page.waitForURL((u) => u.pathname === `/admin/cases/${id}`, { timeout: 15000 });
    }
    const del = page.locator("[data-case-delete]").getByRole("button");
    await del.waitFor({ timeout: 15000 });
    return {
      click: () => del.click(),
      ready: async () => new URL(page.url()).pathname === "/admin/cases" && (await present(page.locator("[data-case-new]"))),
      shown: async () => (await page.locator(`a[href="/admin/cases/${id}"]`).count()) === 0,
      saved: async () => !(await dbCase(id)),
      state: async () => `주소 ${new URL(page.url()).pathname} · 단추 '${await text(del)}'${(await enabled(del)) ? "" : " · 꺼짐"}`,
      recover: () => open(page, `${BASE}/admin/cases`),
    };
  });
  await rec.afterReload(page, "삭제(목록으로 보냄)", async () => {
    const left = await page.locator(created.map((id) => `a[href="/admin/cases/${id}"]`).join(",")).count();
    return left === 0 || `시험 사례 ${left}개 보임`;
  });

  await rec.check("콘솔 오류 0", async () => {
    if (errors.length) {
      console.error(`콘솔 오류\n${errors.join("\n")}`);
      throw new Error(`${errors.length}건: ${errors.join(" / ")}`);
    }
    return "0건";
  });
  await ctx.close();
} catch (e) {
  rec.fail();
  console.error(e);
} finally {
  await browser.close();
  const gone = await dropTestCases(sb).catch(() => ({ rows: -1, files: -1 }));
  const st = await caseState(sb);
  await rec.check("시험 사례 · 사진 정리", async () => {
    if (st.testRows || st.testFiles || st.strayFiles) throw new Error(`시험 줄 ${st.testRows} · 시험 사진 ${st.testFiles} · 주인 없는 사진 ${st.strayFiles}`);
    if (st.realRows !== st0.realRows || st.realFiles !== st0.realFiles) throw new Error(`실제 줄 ${st0.realRows} → ${st.realRows} · 실제 사진 ${st0.realFiles} → ${st.realFiles}`);
    return `만든 사례 ${created.length}개 · 정리 ${gone.rows}줄 · ${gone.files}장 · 남은 시험 줄 0 · 시험 사진 0`;
  });
  const failed = rec.report(`연달아 저장 — 작업 사례(${BASE})`);
  process.exit(failed ? 1 : 0);
}
