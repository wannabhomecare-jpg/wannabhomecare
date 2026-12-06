/**
 * Phase 4c 보완 1 — '연달아 저장': 전·후 사진(NewPairWizard · BeforeAfterManager).
 * - 새 짝 만들기(끝까지) 4번: 목록의 [새 짝 만들기] → 이름 · 사진 두 장 → [저장] → 목록으로 보냄. 보낸 목록이 5초 안에 뜨고 새 줄이 보이는지
 * - 그 시험 짝으로 4번씩: 이름 · 설명 · 보기 방식 · 사진 종류 고치기, 공개 · 숨김, 순서 바꾸기, 삭제
 * 매번 누른 때부터 5초 안에 그 줄의 단추가 다시 눌리고, 값이 화면과 'e2e:before_after' 에 있는지 본다. 새로 고치지 않는다.
 * 사진은 코드로 만든 단색 그림이다(고객 사진이 아니다). 대표님이 올린 짝은 건드리지 않는다(시험 짝만 고친다).
 *
 * 값을 쓰는 시험이다 — 격리된 로컬 e2e 서버(SITE_CONTENT_NS=e2e)에서만 돈다.
 * 끝나면(실패해도) 키를 시작 전 값으로 되돌리고 시험 짝의 사진 파일을 지운다.
 */
import { chromium } from "playwright";
import { adminClient, assertWriteTarget, nsKey } from "./lib/isolation.mjs";
import { enabled, login, open, present, recorder, solidPng, text } from "./lib/repeat.mjs";

const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
await assertWriteTarget(BASE);
const PW = process.env.ADMIN_PASSWORD;
if (!PW) {
  console.error("ADMIN_PASSWORD 가 없어 멈춤");
  process.exit(2);
}
const sb = adminClient();
const rec = recorder("admin-repeat-before-after");
const KEY = "before_after";
const SCREEN = "전·후 사진";
const PART = "BeforeAfterManager";
const DISPLAY = { slider: "겹쳐 보기(손잡이)", side: "나란히 보기" };
const KIND = { real: "실제 사진(전·후 모두)", ai: "AI 연출(전·후 모두)" };

async function readNs() {
  const { data, error } = await sb.from("site_content").select("value").eq("key", nsKey(KEY)).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? data.value : undefined;
}
const original = await readNs();
const RUN = Date.now().toString(36);
const created = []; // 시험 짝 id(만든 순서)
const files = new Set();

const browser = await chromium.launch();
const errors = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  rec.watchErrors(page, errors);
  page.on("dialog", (d) => d.accept());
  await login(page, BASE, PW);
  await open(page, `${BASE}/admin/before-after`);

  const row = (id) => page.locator(`[data-ba-row="${id}"]`);
  const status = page.locator("p[role=status], p[role=alert]").first();
  const findByLabel = async (label) => ((await readNs()) ?? []).find((x) => x.label === label);

  // ---------- 새 짝 만들기(끝까지) 4번 ----------
  for (let i = 0; i < 4; i++) {
    const label = `시험반복${i + 1}-${RUN}`;
    await rec.step(page, SCREEN, "새 짝 만들기(끝까지, 목록으로 보냄)", "NewPairWizard", async () => {
      if (new URL(page.url()).pathname !== "/admin/before-after") await open(page, `${BASE}/admin/before-after`);
      await page.getByRole("link", { name: "새 짝 만들기" }).click();
      await page.locator("[data-ba-wizard]").waitFor({ timeout: 15000 });
      await page.getByLabel("서비스").selectOption("clean");
      await page.getByLabel("이름(탭에 보임, 예: 창틀)").fill(label);
      await page.getByLabel("전 사진 고르기").setInputFiles(await solidPng(1600, 1200, [120 + i * 20, 130, 140], "e2e-before.png"));
      await page.getByLabel("후 사진 고르기").setInputFiles(await solidPng(1600, 1200, [220, 225, 230 - i * 10], "e2e-after.png"));
      await page.locator('[data-align-stage][data-gap="0"]').waitFor({ timeout: 20000 });
      const save = page.getByRole("button", { name: /^(저장|저장 중…|사진 만드는 중…)$/ });
      await page.waitForFunction(() => {
        const b = [...document.querySelectorAll("[data-ba-wizard] button")].find((x) => x.textContent?.trim() === "저장");
        return b && !b.disabled;
      }, null, { timeout: 10000 });
      let id = null;
      return {
        click: () => save.click(),
        ready: async () => new URL(page.url()).pathname === "/admin/before-after" && (await present(page.getByRole("link", { name: "새 짝 만들기" }))),
        shown: async () => (await text(status)).startsWith("저장했어요") && !!id && (await present(row(id))),
        saved: async () => {
          const it = await findByLabel(label);
          if (it && !id) {
            id = it.id;
            created.push(it.id);
            files.add(it.before.path).add(it.after.path);
          }
          return !!it;
        },
        state: async () => `주소 ${new URL(page.url()).pathname} · 저장 단추 '${await text(save)}' · 안내 '${await text(status)}'`,
        recover: () => open(page, `${BASE}/admin/before-after`),
      };
    });
  }
  if (created.length < 2) throw new Error(`시험 짝을 ${created.length}개만 만들어 이어 갈 수 없음`);
  const [P1, P2] = created;

  // ---------- 이름 · 설명 · 보기 방식 · 사진 종류 고치기 ----------
  let last = null;
  await rec.repeat(page, SCREEN, "이름 · 설명 · 보기 방식 · 사진 종류 고치기", PART, async (i) => {
    const r = row(P1);
    const label = `시험반복고침${i + 1}-${RUN}`.slice(0, 30);
    const caption = `시험 설명 ${i + 1}`;
    const display = i % 2 === 0 ? "side" : "slider";
    const kind = i % 2 === 0 ? "ai" : "real";
    last = { label, caption, display, kind };
    await r.getByLabel("이름", { exact: true }).fill(label);
    await r.getByLabel("설명", { exact: true }).fill(caption);
    await page.locator(`#ba-${P1}-display`).selectOption(display);
    await page.locator(`#ba-${P1}-kind`).selectOption(kind);
    const save = r.getByRole("button", { name: "바꾼 내용 저장" });
    return {
      click: () => save.click(),
      ready: async () => (await enabled(r.getByRole("switch"))) && !(await present(save)),
      shown: async () =>
        (await text(r.locator("[data-ba-row-meta]"))).includes(`${DISPLAY[display]} · ${KIND[kind]}`) &&
        (await r.getByLabel("이름", { exact: true }).inputValue()) === label &&
        (await text(status)) === "저장했어요.",
      saved: async () => {
        const it = ((await readNs()) ?? []).find((x) => x.id === P1);
        return it?.label === label && it?.caption === caption && it?.display === display && it?.kind === kind;
      },
      state: async () => `[바꾼 내용 저장] ${(await present(save)) ? ((await enabled(save)) ? "켜짐" : "꺼짐") : "없음"} · 공개 단추 ${(await enabled(r.getByRole("switch"))) ? "켜짐" : "꺼짐"} · 줄 '${await text(r.locator("[data-ba-row-meta]"))}' · 안내 '${await text(status)}'`,
    };
  });
  await rec.afterReload(page, "이름 · 설명 · 보기 방식 · 사진 종류 고치기", async () => {
    const meta = await text(row(P1).locator("[data-ba-row-meta]"));
    const label = await row(P1).getByLabel("이름", { exact: true }).inputValue();
    return (label === last.label && meta.includes(`${DISPLAY[last.display]} · ${KIND[last.kind]}`)) || `${label} · ${meta}`;
  });

  // ---------- 공개 · 숨김 ----------
  let want = null;
  await rec.repeat(page, SCREEN, "공개 · 숨김", PART, async () => {
    const sw = row(P1).getByRole("switch");
    want = (await sw.getAttribute("aria-checked")) !== "true";
    return {
      click: () => sw.click(),
      ready: () => enabled(row(P1).getByRole("switch")),
      shown: async () => (await row(P1).getByRole("switch").getAttribute("aria-checked")) === String(want) && (await text(status)) === (want ? "공개했어요." : "숨겼어요."),
      saved: async () => ((await readNs()) ?? []).find((x) => x.id === P1)?.published === want,
      state: async () => `공개 단추 ${(await enabled(row(P1).getByRole("switch"))) ? "켜짐" : "꺼짐"} '${await text(row(P1).getByRole("switch"))}' · 안내 '${await text(status)}'`,
    };
  });
  await rec.afterReload(page, "공개 · 숨김", async () => {
    const v = await row(P1).getByRole("switch").getAttribute("aria-checked");
    return v === String(want) || v;
  });

  // ---------- 순서 바꾸기(시험 짝 1을 아래로 · 위로) ----------
  const domOrder = () =>
    page.locator("[data-ba-row]").evaluateAll((els, ids) => els.map((e) => e.getAttribute("data-ba-row")).filter((x) => ids.includes(x)), [P1, P2]);
  let wantFirst = null;
  await rec.repeat(page, SCREEN, "순서 바꾸기", PART, async (i) => {
    const down = i % 2 === 0;
    wantFirst = down ? P2 : P1;
    const btn = row(P1).getByRole("button", { name: down ? "아래로" : "위로", exact: true });
    return {
      click: () => btn.click(),
      ready: async () => (await enabled(row(P1).getByRole("switch"))) && (await enabled(row(P1).getByRole("button", { name: down ? "위로" : "아래로", exact: true }))),
      shown: async () => (await domOrder())[0] === wantFirst,
      saved: async () => {
        const list = ((await readNs()) ?? []).filter((x) => x.id === P1 || x.id === P2).sort((a, b) => a.order - b.order);
        return list[0]?.id === wantFirst;
      },
      state: async () => `시험 짝 순서 ${(await domOrder()).map((x) => (x === P1 ? "1" : "2")).join(",")} · 위로 ${(await enabled(row(P1).getByRole("button", { name: "위로", exact: true }))) ? "켜짐" : "꺼짐"} · 아래로 ${(await enabled(row(P1).getByRole("button", { name: "아래로", exact: true }))) ? "켜짐" : "꺼짐"}`,
    };
  });
  await rec.afterReload(page, "순서 바꾸기", async () => {
    const o = await domOrder();
    return o[0] === wantFirst || o.join(",");
  });

  // ---------- 삭제(시험 짝 4개를 하나씩) ----------
  const order = [...created];
  await rec.repeat(page, SCREEN, "삭제", PART, async (i) => {
    const id = order[i];
    if (!id) throw new Error("지울 시험 짝이 없음(앞에서 만들지 못함)");
    const next = order[i + 1];
    const del = row(id).getByRole("button", { name: "삭제" });
    return {
      click: () => del.click(),
      ready: async () => (next ? enabled(row(next).getByRole("button", { name: "삭제" })) : present(page.getByRole("link", { name: "새 짝 만들기" }))),
      shown: async () => (await row(id).count()) === 0 && (await text(status)) === "지웠어요.",
      saved: async () => !((await readNs()) ?? []).some((x) => x.id === id),
      state: async () => `지운 줄 ${(await row(id).count()) ? "보임" : "없음"} · 그 줄 삭제 단추 ${(await present(del)) ? ((await enabled(del)) ? "켜짐" : "꺼짐") : "없음"} · 안내 '${await text(status)}'`,
    };
  });
  await rec.afterReload(page, "삭제", async () => {
    const left = await page.locator(created.map((id) => `[data-ba-row="${id}"]`).join(",")).count();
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
  // 남은 시험 짝까지 모아 파일을 지우고, 키를 시작 전 값으로 되돌린다
  for (const it of ((await readNs()) ?? []).filter((x) => x.label?.startsWith("시험반복"))) {
    for (const f of [it.before, it.after, it.proof]) if (f?.path) files.add(f.path);
  }
  if (original === undefined) await sb.from("site_content").delete().eq("key", nsKey(KEY));
  else await sb.from("site_content").upsert({ key: nsKey(KEY), value: original }, { onConflict: "key" });
  const realRef = JSON.stringify(((await sb.from("site_content").select("value").eq("key", KEY)).data ?? []).map((r) => r.value)) + JSON.stringify(original ?? []);
  const drop = [...files].filter((p) => /^before-after\//.test(p) && !realRef.includes(p));
  if (drop.length) await sb.storage.from("site-media").remove(drop);
  await rec.check("시험 짝 · 사진 정리", async () => {
    const left = [];
    for (const p of drop) {
      const dir = p.split("/").slice(0, -1).join("/");
      const { data } = await sb.storage.from("site-media").list(dir, { limit: 1000, search: p.split("/").pop() });
      if ((data ?? []).some((f) => f.id && `${dir}/${f.name}` === p)) left.push(p);
    }
    if (left.length) throw new Error(`남은 시험 사진 ${left.length}장`);
    return `만든 짝 ${created.length}개 · 확인한 사진 ${drop.length}장 · 남은 것 0`;
  });
  const failed = rec.report(`연달아 저장 — 전·후 사진(${BASE})`);
  process.exit(failed ? 1 : 0);
}
