/**
 * Phase 4c 보완 1 — '연달아 저장': 첫 화면(히어로) · 약속 · 메뉴 · 카테고리 문구 · 실시간 현황판.
 * 동작마다 같은 화면에서 4번 연달아 저장하고, 매번 5초 안에 단추가 다시 눌리는지 · 값이 화면과 DB 에 있는지 본다(lib/repeat.mjs).
 *
 * 값을 쓰는 시험이다 — 격리된 로컬 e2e 서버(SITE_CONTENT_NS=e2e)에서만 돈다. site_content 는 'e2e:<키>' 만 읽고 쓴다.
 * 끝나면(실패해도) 건드린 'e2e:' 키를 시작 전 값으로 되돌린다.
 * 실행: npm run test:e2e:repeat (또는 run-isolated.mjs --only=admin-repeat-content)
 */
import { chromium } from "playwright";
import { adminClient, assertWriteTarget, nsKey } from "./lib/isolation.mjs";
import { doubleClickOnce, enabled, login, open, present, recorder, sleep, text } from "./lib/repeat.mjs";

const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
await assertWriteTarget(BASE);
const PW = process.env.ADMIN_PASSWORD;
if (!PW) {
  console.error("ADMIN_PASSWORD 가 없어 멈춤");
  process.exit(2);
}
const sb = adminClient();
const rec = recorder("admin-repeat-content");
const KEYS = ["hero_slides", "promise_section", "services", "category_text:clean", "live_board"];

async function readNs(key) {
  const { data, error } = await sb.from("site_content").select("value").eq("key", nsKey(key)).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? data.value : undefined;
}
const original = {};
for (const k of KEYS) original[k] = await readNs(k);

async function restore() {
  for (const k of KEYS) {
    if (original[k] === undefined) await sb.from("site_content").delete().eq("key", nsKey(k));
    else await sb.from("site_content").upsert({ key: nsKey(k), value: original[k] }, { onConflict: "key" });
  }
}

const browser = await chromium.launch();
const errors = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  rec.watchErrors(page, errors);
  page.on("dialog", (d) => d.accept());
  await login(page, BASE, PW);

  // ---------- 첫 화면(히어로) ----------
  {
    await open(page, `${BASE}/admin/hero`);
    const SLIDE = 5; // 6장째
    const box = page.locator("fieldset").nth(SLIDE);
    const save = page.getByRole("button", { name: /^(저장|저장 중…)$/ });
    const msg = page.getByRole("status");
    const describe = async () => `저장 단추 '${await text(save)}'${(await enabled(save)) ? "" : " · 꺼짐"} · 안내 '${await text(msg)}'`;
    const marks = [];
    await rec.repeat(page, "첫 화면(히어로)", "문구 저장", "HeroEditor", async (i) => {
      const mark = `시험반복 문구 ${i + 1} ${Date.now() % 100000}`;
      marks.push(mark);
      await box.getByLabel("한 줄(없으면 비움)").fill(mark);
      return {
        click: () => save.click(),
        ready: async () => (await enabled(save)) && (await text(save)) === "저장",
        shown: async () => (await box.getByLabel("한 줄(없으면 비움)").inputValue()) === mark && (await text(msg)) === "저장했습니다.",
        saved: async () => (await readNs("hero_slides"))?.[SLIDE]?.lead === mark,
        state: describe,
      };
    });
    await rec.afterReload(page, "문구 저장", async () => {
      const v = await page.locator("fieldset").nth(SLIDE).getByLabel("한 줄(없으면 비움)").inputValue();
      return v === marks.at(-1) || v;
    });

    const photos = ["/photos/service-1-clean.webp", "/photos/service-2-aircon.webp"];
    let lastPhoto = null;
    await rec.repeat(page, "첫 화면(히어로)", "사진 바꾸기", "HeroEditor", async (i) => {
      // 첫 번째 선택 상자가 '사진'(둘째는 '사진 배치'). 라벨이 상자를 감싸 이름에 고른 값이 붙어 getByLabel 로 못 고른다
      const sel = page.locator("fieldset").nth(SLIDE).locator("select").first();
      const cur = await sel.inputValue();
      const next = photos.find((p) => p !== cur) ?? photos[i % 2];
      lastPhoto = next;
      await sel.selectOption(next);
      return {
        click: () => save.click(),
        ready: async () => (await enabled(save)) && (await text(save)) === "저장",
        shown: async () => (await sel.inputValue()) === next && (await text(msg)) === "저장했습니다.",
        saved: async () => (await readNs("hero_slides"))?.[SLIDE]?.image === next,
        state: describe,
      };
    });
    await rec.afterReload(page, "사진 바꾸기", async () => {
      const v = await page.locator("fieldset").nth(SLIDE).locator("select").first().inputValue();
      return v === lastPhoto || v;
    });
    rec.absent("첫 화면(히어로)", "순서 바꾸기", "HeroEditor", "첫 화면 편집 화면에 순서를 바꾸는 단추가 없다(6장 순서는 고정)");
  }

  // ---------- 약속 · 메뉴 ----------
  {
    await open(page, `${BASE}/admin/content`);
    const promise = page.locator("section").filter({ has: page.getByRole("heading", { name: "약속 3칸" }) });
    const pSave = promise.getByRole("button", { name: /^(저장|저장 중…)$/ });
    const pMsg = promise.getByRole("status");
    const title = promise.locator("textarea").first(); // '제목'
    const marks = [];
    await rec.repeat(page, "약속 · 메뉴", "약속 저장", "ContentEditor", async (i) => {
      const mark = `시험반복 약속 ${i + 1} ${Date.now() % 100000}`;
      marks.push(mark);
      await title.fill(mark);
      return {
        click: () => pSave.click(),
        ready: async () => (await enabled(pSave)) && (await text(pSave)) === "저장",
        shown: async () => (await title.inputValue()) === mark && (await text(pMsg)) === "저장했습니다.",
        saved: async () => (await readNs("promise_section"))?.title === mark,
        state: async () => `저장 단추 '${await text(pSave)}'${(await enabled(pSave)) ? "" : " · 꺼짐"} · 안내 '${await text(pMsg)}'`,
      };
    });
    await rec.afterReload(page, "약속 저장", async () => {
      const v = await title.inputValue();
      return v === marks.at(-1) || v;
    });

    const svc = page.locator("[data-services-editor]");
    const sSave = svc.getByRole("button", { name: /^(저장|저장 중…)$/ });
    const sMsg = svc.getByRole("status");
    let lastSvc = null;
    await rec.repeat(page, "약속 · 메뉴", "메뉴 저장(한 줄 · 순서)", "ContentEditor", async (i) => {
      const mark = `시험반복 메뉴 ${i + 1} ${Date.now() % 100000}`;
      // 첫 줄의 '한 줄'을 바꾸고, 첫 두 줄의 순서를 바꾼다
      const firstName = await svc.locator("li").first().locator("input").first().inputValue();
      await svc.locator("li").first().locator("input").nth(1).fill(mark);
      await svc.getByRole("button", { name: `${firstName} 아래로`, exact: true }).click();
      const names = await svc.locator("li").evaluateAll((els) => els.map((li) => li.querySelectorAll("input")[0].value));
      lastSvc = { mark, names };
      return {
        click: () => sSave.click(),
        ready: async () => (await enabled(sSave)) && (await text(sSave)) === "저장",
        shown: async () => (await text(sMsg)) === "저장했습니다." && (await svc.locator("li").nth(1).locator("input").nth(1).inputValue()) === mark,
        saved: async () => {
          const v = await readNs("services");
          return Array.isArray(v) && v[1]?.summary === mark && v.map((s) => s.name).join() === names.join();
        },
        state: async () => `저장 단추 '${await text(sSave)}'${(await enabled(sSave)) ? "" : " · 꺼짐"} · 안내 '${await text(sMsg)}'`,
      };
    });
    await rec.check("약속 · 메뉴: 저장 중 표시 · 두 번 눌러도 한 번 저장(약속 · 메뉴 각각)", async () => {
      const promise = page.locator("section").filter({ has: page.getByRole("heading", { name: "약속 3칸" }) });
      await promise.locator("textarea").first().fill(`시험반복 두 번 ${Date.now() % 100000}`);
      const a = await doubleClickOnce(page, promise.getByRole("button", { name: /^(저장|저장 중…)$/ }), "저장 중…");
      const svc = page.locator("[data-services-editor]");
      await svc.locator("li").first().locator("input").nth(1).fill(`시험반복 두 번 ${Date.now() % 100000}`);
      const b = await doubleClickOnce(page, svc.getByRole("button", { name: /^(저장|저장 중…)$/ }), "저장 중…");
      return `약속 ${a} / 메뉴 ${b}`;
    });
    await rec.afterReload(page, "메뉴 저장(한 줄 · 순서)", async () => {
      const s = page.locator("[data-services-editor]");
      const names = await s.locator("li").evaluateAll((els) => els.map((li) => li.querySelectorAll("input")[0].value));
      const sum = await s.locator("li").nth(1).locator("input").nth(1).inputValue();
      return (names.join() === lastSvc.names.join() && sum === lastSvc.mark) || `${names.join()} / ${sum}`;
    });
  }

  // ---------- 카테고리 문구 ----------
  {
    await open(page, `${BASE}/admin/categories?c=clean`);
    const field = page.locator('[id="f-why.need.title"]');
    const save = page.getByRole("button", { name: /^(저장|저장 중…)$/ });
    const msg = page.getByRole("status");
    const marks = [];
    await rec.repeat(page, "카테고리 문구", "저장", "CategoryTextEditor", async (i) => {
      const mark = `시험반복 문구 ${i + 1} ${Date.now() % 100000}`;
      marks.push(mark);
      await field.fill(mark);
      return {
        click: () => save.click(),
        ready: async () => (await enabled(save)) && (await text(save)) === "저장",
        shown: async () => (await field.inputValue()) === mark && (await text(msg)).startsWith("저장했습니다"),
        saved: async () => (await readNs("category_text:clean"))?.["why.need.title"] === mark,
        state: async () => `저장 단추 '${await text(save)}'${(await enabled(save)) ? "" : " · 꺼짐"} · 안내 '${await text(msg)}'`,
      };
    });
    await rec.afterReload(page, "저장", async () => {
      const v = await page.locator('[id="f-why.need.title"]').inputValue();
      return v === marks.at(-1) || v;
    });
  }

  // ---------- 실시간 현황판(Phase 4e: 스위치 둘 — 목록 보이기 · 예시 줄 함께 보이기) ----------
  for (const [kind, label, onText, offText] of [
    ["enabled", "켜기 · 끄기", "메인에 목록을 보여 줍니다", "목록 대신 '견적 시작 카드'를 보여 줍니다"],
    ["fillDemo", "예시 줄 켜기 · 끄기", "예시 줄 함께 보이기 — 켜짐", "예시 줄 함께 보이기 — 꺼짐"],
  ]) {
    await open(page, `${BASE}/admin/live-board`);
    const sw = page.locator(`[data-board-switch="${kind}"]`);
    let want = null;
    await rec.repeat(page, "실시간 현황판", label, "LiveBoardToggle", async () => {
      want = (await sw.getAttribute("aria-checked")) !== "true";
      return {
        click: () => sw.click(),
        ready: () => enabled(sw),
        shown: async () => (await sw.getAttribute("aria-checked")) === String(want) && (await present(page.getByText(want ? onText : offText, { exact: true }))),
        saved: async () => {
          const v = await readNs("live_board");
          return kind === "enabled" ? v?.enabled === want : (v?.fillDemo !== false) === want;
        },
        state: async () => `스위치 ${(await enabled(sw)) ? "켜짐" : "꺼짐(누를 수 없음)"} · aria-checked=${await sw.getAttribute("aria-checked")}`,
      };
    });
    await rec.afterReload(page, label, async () => {
      const v = await page.locator(`[data-board-switch="${kind}"]`).getAttribute("aria-checked");
      return v === String(want) || v;
    });
  }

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
  await restore().catch((e) => {
    rec.fail();
    console.error(`되돌리기 실패: ${e.message}`);
  });
  await sleep(0);
  const failed = rec.report(`연달아 저장 — 첫 화면 · 약속 · 메뉴 · 카테고리 문구 · 실시간 현황판(${BASE})`);
  process.exit(failed ? 1 : 0);
}
