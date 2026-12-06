/**
 * Phase 4c 보완 1 — '연달아 저장': 카테고리 사진(CategoryMediaManager).
 * 청소의 청소 범위 칸 하나에서 [사진 바꾸기]로 올리기 → 다시 바꾸기 → [처음 사진으로](지우기)를 새로 고치지 않고 4바퀴 돈다.
 * 매번 누른 때부터 5초 안에: 그 칸의 단추가 다시 눌리고, 칸의 표시('올린 사진' · '기본 사진')와 안내가 바뀌고, 'e2e:' 키에 저장됐는지 본다.
 * 사진은 코드로 만든 단색 그림이다(고객 사진이 아니다). 순서 바꾸기는 이 화면에 없다.
 *
 * 값을 쓰는 시험이다 — 격리된 로컬 e2e 서버(SITE_CONTENT_NS=e2e)에서만 돈다. 'e2e:category_media:clean' 만 쓴다.
 * 그 칸에 대표님이 올린 사진이 있으면(복사본에도 있으면) 건드리지 않고 다른 칸을 고른다.
 * 끝나면(실패해도) 키를 시작 전 값으로 되돌리고, 시험이 올린 파일(category/clean/)을 지운다.
 */
import { chromium } from "playwright";
import { adminClient, assertWriteTarget, nsKey } from "./lib/isolation.mjs";
import { enabled, login, open, reload, present, recorder, solidPng, text } from "./lib/repeat.mjs";

const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
await assertWriteTarget(BASE);
const PW = process.env.ADMIN_PASSWORD;
if (!PW) {
  console.error("ADMIN_PASSWORD 가 없어 멈춤");
  process.exit(2);
}
const sb = adminClient();
const rec = recorder("admin-repeat-category-media");
const KEY = "category_media:clean";
const CANDIDATES = [5, 4, 3, 2, 1, 0].map((i) => `scope.rooms.${i}.image`);

async function readNs() {
  const { data, error } = await sb.from("site_content").select("value").eq("key", nsKey(KEY)).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? data.value : undefined;
}
const original = await readNs();
const SLOT = CANDIDATES.find((p) => !original?.[p]);
const uploaded = new Set();

const browser = await chromium.launch();
const errors = [];
try {
  if (!SLOT) {
    rec.absent("카테고리 사진", "올리기 · 바꾸기 · 지우기", "CategoryMediaManager", "청소 범위 칸이 모두 올린 사진이라 건드리지 않음");
    throw new Error("빈 칸 없음");
  }
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  rec.watchErrors(page, errors);
  page.on("dialog", (d) => d.accept());
  await login(page, BASE, PW);
  await open(page, `${BASE}/admin/category-media?c=clean`);

  const card = page.locator(`[data-slot="${SLOT}"]`);
  const fileInput = card.locator("input[type=file]");
  const resetBtn = card.getByRole("button", { name: "처음 사진으로" });
  const msg = card.locator("p[role=status], p[role=alert]");
  const describe = async () =>
    `칸 표시 '${await text(card.locator("[data-slot-badge]"))}' · 작은 사진 '${await card.locator("img").first().getAttribute("alt").catch(() => "")}' · 사진 고르기 ${(await enabled(fileInput)) ? "켜짐" : "꺼짐"} · [처음 사진으로] ${(await present(resetBtn)) ? ((await enabled(resetBtn)) ? "켜짐" : "꺼짐") : "없음"} · 편집 칸 ${(await present(card.locator("[data-slot-editor]"))) ? "열림" : "닫힘"} · 안내 '${await text(msg)}'`;

  /** 사진을 골라 설명을 쓰고 체크한 뒤 저장 단추를 돌려준다 */
  async function prepare(alt, color) {
    await fileInput.setInputFiles(await solidPng(1200, 900, color, "e2e-category.png"));
    const editor = card.locator("[data-slot-editor]");
    await editor.waitFor({ timeout: 20000 });
    await editor.locator("[data-align-stage]").waitFor({ timeout: 20000 });
    await editor.getByLabel(/사진 설명/).fill(alt);
    await editor.getByLabel("실제 현장 사진입니다").check();
    return editor.getByRole("button", { name: /^(저장|저장 중…|사진 만드는 중…)$/ });
  }
  const upload = (name, alt, color) =>
    rec.step(page, "카테고리 사진", name, "CategoryMediaManager", async () => {
      const save = await prepare(alt, color);
      return {
        click: () => save.click(),
        ready: async () => (await enabled(fileInput)) && !(await present(card.locator("[data-slot-editor]"))),
        // 칸의 작은 사진이 새 사진(설명 글자로 구별)으로 바뀌어야 한다. 표시('올린 사진')만으로는 바꾸기 전과 구별되지 않는다
        shown: async () =>
          (await card.getAttribute("data-slot-status")) === "uploaded" &&
          (await card.locator("img").first().getAttribute("alt").catch(() => null)) === alt &&
          (await text(msg)).startsWith("저장했어요") &&
          (await present(resetBtn)),
        saved: async () => {
          const ov = (await readNs())?.[SLOT];
          if (ov?.path) uploaded.add(ov.path);
          return ov?.alt === alt;
        },
        state: describe,
      };
    });

  /**
   * 칸의 작은 사진이 다 뜰 때까지(사람은 올린 사진을 보고 나서 다음 일을 한다).
   * 다 뜨기 전에 바로 바꾸면, 서버가 지운 예전 파일을 화면이 늦게 불러와 사진 요청 400 이 콘솔에 남는다(시험만의 일)
   */
  const thumbLoaded = () =>
    card
      .locator("img")
      .first()
      .evaluate((img) => (img.complete && img.naturalWidth > 0) || new Promise((r) => img.addEventListener("load", () => r(true), { once: true })), null, { timeout: 15000 })
      .catch(() => {});
  let lastAlt = null;
  for (let i = 0; i < 4; i++) {
    const n = Date.now() % 100000;
    // 올리기: 기본 사진 칸에 처음 올린다
    if ((await card.getAttribute("data-slot-status")) !== "default") await reload(page);
    await thumbLoaded();
    await upload("올리기", `시험반복 올리기 ${i + 1} ${n}`, [150 + i * 10, 170, 190]);
    // 바꾸기: 올린 사진을 다른 사진으로
    if ((await card.getAttribute("data-slot-status")) !== "uploaded") await reload(page);
    await thumbLoaded();
    lastAlt = `시험반복 바꾸기 ${i + 1} ${n}`;
    await upload("바꾸기", lastAlt, [190, 160 + i * 10, 150]);
    if (i === 3) break; // 마지막 바퀴는 새로 고친 뒤 값을 본 다음 지운다
    // 지우기: [처음 사진으로]
    if (!(await present(resetBtn))) await reload(page);
    await thumbLoaded();
    await rec.step(page, "카테고리 사진", "지우기(처음 사진으로)", "CategoryMediaManager", async () => ({
      click: () => resetBtn.click(),
      ready: () => enabled(fileInput),
      shown: async () => (await card.getAttribute("data-slot-status")) === "default" && (await text(msg)) === "처음 사진으로 되돌렸어요." && !(await present(resetBtn)),
      saved: async () => !(await readNs())?.[SLOT],
      state: describe,
    }));
  }
  await rec.afterReload(page, "바꾸기", async () => {
    const c = page.locator(`[data-slot="${SLOT}"]`);
    const st = await c.getAttribute("data-slot-status");
    const alt = await c.locator("img").first().getAttribute("alt");
    return (st === "uploaded" && alt === lastAlt) || `${st} · ${alt}`;
  });
  await thumbLoaded();
  await rec.step(page, "카테고리 사진", "지우기(처음 사진으로)", "CategoryMediaManager", async () => ({
    click: () => resetBtn.click(),
    ready: () => enabled(fileInput),
    shown: async () => (await card.getAttribute("data-slot-status")) === "default" && (await text(msg)) === "처음 사진으로 되돌렸어요." && !(await present(resetBtn)),
    saved: async () => !(await readNs())?.[SLOT],
    state: describe,
  }));
  await rec.afterReload(page, "지우기(처음 사진으로)", async () => {
    const st = await page.locator(`[data-slot="${SLOT}"]`).getAttribute("data-slot-status");
    return st === "default" || st;
  });
  rec.absent("카테고리 사진", "순서 바꾸기", "CategoryMediaManager", "카테고리 사진 화면에는 순서를 바꾸는 단추가 없다(칸마다 자리가 정해져 있다)");

  await rec.check("콘솔 오류 0", async () => {
    if (errors.length) {
      console.error(`콘솔 오류\n${errors.join("\n")}`);
      throw new Error(`${errors.length}건: ${errors.join(" / ")}`);
    }
    return "0건";
  });
  await ctx.close();
} catch (e) {
  if (String(e?.message) !== "빈 칸 없음") {
    rec.fail();
    console.error(e);
  }
} finally {
  await browser.close();
  // 키를 시작 전 값으로, 시험이 올린 파일은 지운다(실제 키가 쓰는 파일은 처음부터 고르지 않았다)
  if (original === undefined) await sb.from("site_content").delete().eq("key", nsKey(KEY));
  else await sb.from("site_content").upsert({ key: nsKey(KEY), value: original }, { onConflict: "key" });
  const { data: folder } = await sb.storage.from("site-media").list("category/clean", { limit: 1000 });
  const keep = JSON.stringify(original ?? {});
  const realRows = (await sb.from("site_content").select("value").like("key", "category_media:%")).data ?? [];
  const realRef = JSON.stringify(realRows.map((r) => r.value));
  const leftovers = (folder ?? []).filter((f) => f.id).map((f) => `category/clean/${f.name}`).filter((p) => !keep.includes(p) && !realRef.includes(p));
  if (leftovers.length) await sb.storage.from("site-media").remove(leftovers);
  await rec.check("시험 파일 정리", async () => {
    const { data: after } = await sb.storage.from("site-media").list("category/clean", { limit: 1000 });
    const stray = (after ?? []).filter((f) => f.id).map((f) => `category/clean/${f.name}`).filter((p) => !keep.includes(p) && !realRef.includes(p));
    if (stray.length) throw new Error(`남은 시험 파일 ${stray.length}개`);
    return `올린 파일 ${uploaded.size}개 · 남은 것 ${leftovers.length}개 지움 → 0개`;
  });
  const failed = rec.report(`연달아 저장 — 카테고리 사진(${BASE})`);
  process.exit(failed ? 1 : 0);
}
