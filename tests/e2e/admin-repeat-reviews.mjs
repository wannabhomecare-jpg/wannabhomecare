/**
 * Phase 4c 보완 1 — '연달아 저장': 고객 후기(ReviewManager).
 * - 올리기 4번: '새 캡처'에 캡처 고르기 · 이름 · 서비스 → [가린 결과로 저장]. 새로 고치지 않고 다음 캡처를 바로 올린다
 * - 그 시험 후기로 4번씩: 이름 고치기(표에 없는 동작이지만 같은 부품이라 함께 본다), 공개 · 숨김, 순서 바꾸기, 삭제
 * 매번 누른 때부터 5초 안에 단추가 다시 눌리고, 값이 화면과 'e2e:review_captures' 에 있는지 본다.
 * 캡처는 코드로 만든 단색 그림이다(고객 캡처가 아니다). 대표님이 올린 후기는 건드리지 않는다.
 *
 * 값을 쓰는 시험이다 — 격리된 로컬 e2e 서버(SITE_CONTENT_NS=e2e)에서만 돈다.
 * 끝나면(실패해도) 키를 시작 전 값으로 되돌리고 시험 후기의 파일을 지운다.
 */
import { chromium } from "playwright";
import { adminClient, assertWriteTarget, nsKey } from "./lib/isolation.mjs";
import { doubleClickOnce, enabled, login, open, present, recorder, solidPng, text } from "./lib/repeat.mjs";

const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
await assertWriteTarget(BASE);
const PW = process.env.ADMIN_PASSWORD;
if (!PW) {
  console.error("ADMIN_PASSWORD 가 없어 멈춤");
  process.exit(2);
}
const sb = adminClient();
const rec = recorder("admin-repeat-reviews");
const KEY = "review_captures";
const SCREEN = "고객 후기";
const PART = "ReviewManager";

async function readNs() {
  const { data, error } = await sb.from("site_content").select("value").eq("key", nsKey(KEY)).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? data.value : undefined;
}
const original = await readNs();
const RUN = Date.now().toString(36);
const created = [];
const files = new Set();

const browser = await chromium.launch();
const errors = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  rec.watchErrors(page, errors);
  page.on("dialog", (d) => d.accept());
  await login(page, BASE, PW);
  await open(page, `${BASE}/admin/reviews`);

  const row = (id) => page.locator(`[data-review-row="${id}"]`);
  const status = page.locator("p[role=status], p[role=alert]").first();
  const addBtn = page.getByRole("button", { name: /^(가린 결과로 저장|저장 중…)$/ });
  const nameInput = page.getByLabel("이름(카드 아래에 보임, 예: 이사청소 · 줄눈)");

  // ---------- 올리기 4번 ----------
  await rec.repeat(page, SCREEN, "올리기", PART, async (i) => {
    const label = `시험반복${i + 1}-${RUN}`;
    await page.getByLabel("캡처 파일").setInputFiles(await solidPng(480, 900, [235, 230 - i * 15, 200], "e2e-review.png"));
    await nameInput.fill(label);
    await page.locator("#new-clean").check();
    await page.locator("[data-mask-canvas]").waitFor({ timeout: 15000 });
    let id = null;
    return {
      click: () => addBtn.click(),
      ready: async () => (await text(addBtn)) === "가린 결과로 저장" && (await nameInput.inputValue()) === "",
      shown: async () => (await text(status)).startsWith("저장했어요") && !!id && (await present(row(id))),
      saved: async () => {
        const it = ((await readNs()) ?? []).find((x) => x.label === label);
        if (it && !id) {
          id = it.id;
          created.push(it.id);
          files.add(it.image.path);
        }
        return !!it;
      },
      state: async () => `저장 단추 '${await text(addBtn)}'${(await enabled(addBtn)) ? "" : " · 꺼짐"} · 이름 칸 '${await nameInput.inputValue()}' · 안내 '${await text(status)}'`,
    };
  });
  // 올린 뒤 새 캡처를 다시 고르면 저장 단추가 켜지는지(꺼진 채 남지 않는지)
  await rec.check("올리기 4번 뒤 다음 캡처를 고르면 저장 단추가 켜짐", async () => {
    await page.getByLabel("캡처 파일").setInputFiles(await solidPng(480, 900, [200, 200, 200], "e2e-review.png"));
    await nameInput.fill("시험반복-고르기만");
    await page.locator("[data-mask-canvas]").waitFor({ timeout: 15000 });
    const t0 = Date.now();
    while (!(await enabled(addBtn)) && Date.now() - t0 < 5000) await new Promise((r) => setTimeout(r, 100));
    if (!(await enabled(addBtn))) throw new Error(`저장 단추 '${await text(addBtn)}' 꺼짐`);
    await nameInput.fill("");
    return "켜짐(저장하지 않음)";
  });
  await rec.check("올리기: 저장 중 표시 · 두 번 눌러도 한 번 저장", async () => {
    const label = `시험반복두번-${RUN}`;
    await page.getByLabel("캡처 파일").setInputFiles(await solidPng(480, 900, [210, 220, 230], "e2e-review.png"));
    await nameInput.fill(label);
    await page.locator("#new-clean").check();
    await page.locator("[data-mask-canvas]").waitFor({ timeout: 15000 });
    const r = await doubleClickOnce(page, addBtn, "저장 중…", { idleLabel: "가린 결과로 저장" });
    const items = ((await readNs()) ?? []).filter((x) => x.label === label);
    for (const it of items) files.add(it.image.path);
    if (items.length !== 1) throw new Error(`같은 이름의 후기 ${items.length}개`);
    // 이 후기는 여기서 지운다(아래 4번씩 하는 동작은 앞의 4개로 한다). 사람처럼 작은 사진이 뜬 뒤에 지운다
    // (뜨기 전에 지우면 지운 파일을 화면이 늦게 불러와 사진 요청 400 이 콘솔에 남는다)
    await row(items[0].id)
      .locator("img")
      .first()
      .evaluate((img) => (img.complete && img.naturalWidth > 0) || new Promise((r) => img.addEventListener("load", () => r(true), { once: true })), null, { timeout: 15000 });
    await row(items[0].id).getByRole("button", { name: "삭제" }).click();
    await row(items[0].id).waitFor({ state: "detached", timeout: 10000 });
    return `${r} · 후기 1개(확인 뒤 지움)`;
  });
  await rec.afterReload(page, "올리기", async () => {
    const n = await page.locator(created.map((id) => `[data-review-row="${id}"]`).join(",") || "x-none").count();
    return n === created.length || `시험 줄 ${n}/${created.length}`;
  });
  if (created.length < 2) throw new Error(`시험 후기를 ${created.length}개만 만들어 이어 갈 수 없음`);
  const [R1, R2] = created;

  // ---------- 이름 고치기 ----------
  let lastLabel = null;
  await rec.repeat(page, SCREEN, "이름 고치기(표 밖, 같은 부품)", PART, async (i) => {
    const label = `시험반복고침${i + 1}-${RUN}`.slice(0, 30);
    lastLabel = label;
    await row(R1).getByLabel("이름", { exact: true }).fill(label);
    const save = row(R1).getByRole("button", { name: "저장", exact: true });
    return {
      click: () => save.click(),
      ready: async () => (await enabled(row(R1).getByRole("switch"))) && !(await present(save)),
      shown: async () => (await row(R1).getByLabel("이름", { exact: true }).inputValue()) === label && (await text(status)) === "저장했어요.",
      saved: async () => ((await readNs()) ?? []).find((x) => x.id === R1)?.label === label,
      state: async () => `[저장] ${(await present(save)) ? ((await enabled(save)) ? "켜짐" : "꺼짐") : "없음"} · 공개 단추 ${(await enabled(row(R1).getByRole("switch"))) ? "켜짐" : "꺼짐"} · 안내 '${await text(status)}'`,
    };
  });
  await rec.afterReload(page, "이름 고치기(표 밖, 같은 부품)", async () => {
    const v = await row(R1).getByLabel("이름", { exact: true }).inputValue();
    return v === lastLabel || v;
  });

  // ---------- 공개 · 숨김 ----------
  let want = null;
  await rec.repeat(page, SCREEN, "공개 · 숨김", PART, async () => {
    const sw = row(R1).getByRole("switch");
    want = (await sw.getAttribute("aria-checked")) !== "true";
    return {
      click: () => sw.click(),
      ready: () => enabled(row(R1).getByRole("switch")),
      shown: async () => (await row(R1).getByRole("switch").getAttribute("aria-checked")) === String(want) && (await text(status)) === (want ? "공개했어요." : "숨겼어요."),
      saved: async () => ((await readNs()) ?? []).find((x) => x.id === R1)?.published === want,
      state: async () => `공개 단추 ${(await enabled(row(R1).getByRole("switch"))) ? "켜짐" : "꺼짐"} '${await text(row(R1).getByRole("switch"))}' · 안내 '${await text(status)}'`,
    };
  });
  await rec.afterReload(page, "공개 · 숨김", async () => {
    const v = await row(R1).getByRole("switch").getAttribute("aria-checked");
    return v === String(want) || v;
  });

  // ---------- 순서 바꾸기 ----------
  const domOrder = () =>
    page.locator("[data-review-row]").evaluateAll((els, ids) => els.map((e) => e.getAttribute("data-review-row")).filter((x) => ids.includes(x)), [R1, R2]);
  let wantFirst = null;
  await rec.repeat(page, SCREEN, "순서 바꾸기", PART, async (i) => {
    const down = i % 2 === 0;
    wantFirst = down ? R2 : R1;
    const btn = row(R1).getByRole("button", { name: down ? "아래로" : "위로", exact: true });
    return {
      click: () => btn.click(),
      ready: async () => (await enabled(row(R1).getByRole("switch"))) && (await enabled(row(R1).getByRole("button", { name: down ? "위로" : "아래로", exact: true }))),
      shown: async () => (await domOrder())[0] === wantFirst,
      saved: async () => {
        const list = ((await readNs()) ?? []).filter((x) => x.id === R1 || x.id === R2).sort((a, b) => a.order - b.order);
        return list[0]?.id === wantFirst;
      },
      state: async () => `시험 후기 순서 ${(await domOrder()).map((x) => (x === R1 ? "1" : "2")).join(",")} · 공개 단추 ${(await enabled(row(R1).getByRole("switch"))) ? "켜짐" : "꺼짐"}`,
    };
  });
  await rec.afterReload(page, "순서 바꾸기", async () => {
    const o = await domOrder();
    return o[0] === wantFirst || o.join(",");
  });

  // ---------- 삭제 ----------
  const order = [...created];
  await rec.repeat(page, SCREEN, "삭제", PART, async (i) => {
    const id = order[i];
    if (!id) throw new Error("지울 시험 후기가 없음(앞에서 만들지 못함)");
    const next = order[i + 1];
    const del = row(id).getByRole("button", { name: "삭제" });
    return {
      click: () => del.click(),
      ready: async () => (next ? enabled(row(next).getByRole("button", { name: "삭제" })) : (await text(addBtn)) === "가린 결과로 저장"),
      shown: async () => (await row(id).count()) === 0 && (await text(status)) === "지웠어요.",
      saved: async () => !((await readNs()) ?? []).some((x) => x.id === id),
      state: async () => `지운 줄 ${(await row(id).count()) ? "보임" : "없음"} · 안내 '${await text(status)}'`,
    };
  });
  await rec.afterReload(page, "삭제", async () => {
    const left = await page.locator(created.map((id) => `[data-review-row="${id}"]`).join(",")).count();
    return left === 0 || `시험 줄 ${left}개 보임`;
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
  for (const it of ((await readNs()) ?? []).filter((x) => x.label?.startsWith("시험반복"))) if (it.image?.path) files.add(it.image.path);
  if (original === undefined) await sb.from("site_content").delete().eq("key", nsKey(KEY));
  else await sb.from("site_content").upsert({ key: nsKey(KEY), value: original }, { onConflict: "key" });
  const realRef = JSON.stringify(((await sb.from("site_content").select("value").eq("key", KEY)).data ?? []).map((r) => r.value)) + JSON.stringify(original ?? []);
  const drop = [...files].filter((p) => /^reviews\//.test(p) && !realRef.includes(p));
  if (drop.length) await sb.storage.from("site-media").remove(drop);
  await rec.check("시험 후기 · 파일 정리", async () => {
    const { data } = await sb.storage.from("site-media").list("reviews", { limit: 1000 });
    const left = (data ?? []).filter((f) => f.id && drop.includes(`reviews/${f.name}`));
    if (left.length) throw new Error(`남은 시험 파일 ${left.length}개`);
    return `만든 후기 ${created.length}개 · 확인한 파일 ${drop.length}개 · 남은 것 0`;
  });
  const failed = rec.report(`연달아 저장 — 고객 후기(${BASE})`);
  process.exit(failed ? 1 : 0);
}
