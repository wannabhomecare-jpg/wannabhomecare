/**
 * 관리자: 카테고리 사진 바꾸기(6-1).
 * - 청소 범위 '현관'을 시험 사진으로 바꾼다 → /clean 에 새 사진 → [처음 사진으로] → 원래 사진 · 올린 파일 지워짐
 * - 청소 원칙 카드 4칸을 실제 사진으로 바꾸면 실제 안내, 한 칸을 되돌리면 그 칸은 기본 AI 사진 + AI 안내 → 모두 되돌림
 * - (Phase 2h) 줄눈 원칙 카드: 네 칸 상태 '기본 사진' · 묶음 안내 글자, 한 칸을 올렸다가 되돌리면 기본 AI 사진으로 돌아온다
 * - 끝나면 시험으로 만든 덮어쓰기 0개, category/clean · category/grout 폴더 파일 수가 시작과 같다
 * 대표님이 이미 올린 사진이 그 칸에 있으면 건드리지 않고 멈춘다.
 * 실행: BASE_URL=... node --env-file=.env.local tests/e2e/admin-category-media.mjs [캡처폴더]
 * 값을 쓰는 시험이다 — 격리된 로컬 e2e 서버(SITE_CONTENT_NS=e2e)에서만 돈다. site_content 는 'e2e:<키>' 만 읽고 쓴다(npm run test:e2e).
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import sharp from "sharp";
import { assertWriteTarget, nsKey } from "./lib/isolation.mjs";

const BASE = process.env.BASE_URL || "http://localhost:3000";
await assertWriteTarget(BASE);
const PW = process.env.ADMIN_PASSWORD;
const SHOTS = process.argv[2];
const RAW = "materials/raw/phase2f/seed/before-after";
const supa = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
const KEY = "category_media:clean";
const ENTRY = "scope.rooms.5.image";
const PRINCIPLES = [0, 1, 2, 3].map((i) => `principles.items.${i}.image`);
const GROUT_KEY = "category_media:grout";
const GROUT_P0 = PRINCIPLES[0];
const keyOf = (slug) => `category_media:${slug}`;
const rows = [];
const steps = [];
let failed = false;
async function check(name, fn) {
  try {
    rows.push(`| ${name} | 통과 | ${(await fn()) ?? ""} |`);
  } catch (e) {
    failed = true;
    rows.push(`| ${name} | 실패 | ${String(e.message || e).replace(/\s+/g, " ").slice(0, 300)} |`);
  }
}
const step = (s) => steps.push(s);
async function readKey(key) {
  const r = await fetch(`${supa}/rest/v1/site_content?select=value&key=eq.${encodeURIComponent(nsKey(key))}`, { headers: { apikey: anon } });
  return (await r.json())[0]?.value ?? {};
}
async function listFiles(prefix) {
  const r = await fetch(`${supa}/storage/v1/object/list/site-media`, {
    method: "POST",
    headers: { apikey: service, authorization: `Bearer ${service}`, "content-type": "application/json" },
    body: JSON.stringify({ prefix, limit: 1000 }),
  });
  const list = await r.json();
  return Array.isArray(list) ? list.filter((f) => f.id) : [];
}
const gone = async (url) => (await fetch(`${url}?t=${Date.now()}`)).status !== 200;

if (!PW || !service) {
  rows.push("| 카테고리 사진 | 건너뜀 | ADMIN_PASSWORD · 서버 키 없음 |");
} else {
  const before = await readKey(KEY);
  const filesBefore = await listFiles("category/clean");
  const groutBefore = await readKey(GROUT_KEY);
  const groutFilesBefore = await listFiles("category/grout");
  const touched = [...[ENTRY, ...PRINCIPLES].filter((p) => before[p]), ...(groutBefore[GROUT_P0] ? [`줄눈 ${GROUT_P0}`] : [])];
  if (touched.length > 0) {
    failed = true;
    rows.push(`| 시작 전 확인 | 멈춤 | 대표님이 올린 사진이 있는 칸: ${touched.join(", ")} — 건드리지 않음 |`);
  } else {
    const browser = await chromium.launch();
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    page.on("dialog", (d) => d.accept());
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    const uploaded = [];

    await check("관리자 로그인", async () => {
      await page.goto(`${BASE}/admin/login`);
      await page.locator("#password").fill(PW);
      await page.getByRole("button").first().click();
      await page.waitForURL((u) => !u.pathname.startsWith("/admin/login"), { timeout: 15000 });
      return `시작 전 덮어쓰기 ${Object.keys(before).length}개 · category/clean 파일 ${filesBefore.length}개`;
    });

    /** 칸 하나에 사진 올리기(화면 조작) */
    async function upload(path, file, alt, kind, slug = "clean") {
      await page.goto(`${BASE}/admin/category-media?c=${slug}`, { waitUntil: "networkidle" });
      const card = page.locator(`[data-slot="${path}"]`);
      await card.locator("input[type=file]").setInputFiles(file);
      const editor = card.locator("[data-slot-editor]");
      await editor.waitFor({ timeout: 20000 });
      await editor.locator("[data-align-stage]").waitFor();
      await editor.getByLabel(/사진 설명/).fill(alt);
      if (kind === "confirm") await editor.getByLabel("실제 현장 사진입니다").check();
      else await editor.getByLabel(kind === "ai" ? "AI 연출 이미지" : "실제 현장 사진", { exact: true }).check();
      await editor.getByRole("button", { name: "저장", exact: true }).click();
      await card.getByText("저장했어요").waitFor({ timeout: 30000 });
      await page.locator(`[data-slot="${path}"][data-slot-status="uploaded"]`).waitFor({ timeout: 15000 });
      const ov = (await readKey(keyOf(slug)))[path];
      assert.ok(ov, `${path} 덮어쓰기 없음`);
      uploaded.push(ov);
      return ov;
    }
    async function reset(path, slug = "clean") {
      await page.goto(`${BASE}/admin/category-media?c=${slug}`, { waitUntil: "networkidle" });
      const card = page.locator(`[data-slot="${path}"]`);
      await card.getByRole("button", { name: "처음 사진으로" }).click();
      await card.getByText("처음 사진으로 되돌렸어요").waitFor({ timeout: 20000 });
    }
    /** 화면에 들어온 뒤 사진이 다 뜨고 나타나기 움직임이 끝날 때까지 */
    async function settle(sel) {
      await page.locator(sel).scrollIntoViewIfNeeded();
      await page
        .waitForFunction((s) => [...document.querySelectorAll(`${s} img`)].every((i) => i.complete && i.naturalWidth > 0), sel, { timeout: 15000 })
        .catch(() => {});
      await page.waitForTimeout(1500);
    }
    async function cleanPage() {
      await page.goto(`${BASE}/clean?t=${Date.now()}`, { waitUntil: "load" });
    }

    await check("청소 범위 '현관': 시험 사진으로 바꾸기 → /clean 에 보임", async () => {
      step("왼쪽 메뉴 '사이트 설정 › 카테고리 사진' → [청소] → '청소 범위 · 현관'의 [사진 바꾸기] → 사진 고르기 → 틀에 맞추기 → 설명 → '실제 현장 사진입니다' 체크 → [저장]");
      await page.goto(`${BASE}/admin/category-media?c=clean`, { waitUntil: "networkidle" });
      const label = await page.locator(`[data-slot="${ENTRY}"]`).innerText();
      assert.match(label, /청소 범위 · 현관/);
      assert.match(label, /기본 사진/);
      if (SHOTS) await shot(page, "step6-category-media-list", 1280);
      const ov = await upload(ENTRY, `${RAW}/clean-window-after.webp`, "시험 사진 현관 자리", "confirm");
      assert.match(ov.path, /^category\/clean\/[0-9a-f-]{36}\.webp$/);
      assert.equal(ov.width, 1600);
      assert.equal(ov.height, 1200);
      assert.equal(ov.kind, "real");
      const meta = await sharp(Buffer.from(await (await fetch(ov.url)).arrayBuffer())).metadata();
      assert.equal(meta.format, "webp");
      assert.ok(!meta.exif && !meta.xmp, "메타데이터가 남음");
      await cleanPage();
      await page.locator("#scope-tab-5").click();
      const img = page.locator("#scope-panel img").first();
      await img.waitFor();
      assert.equal(await img.getAttribute("alt"), "시험 사진 현관 자리");
      assert.ok(decodeURIComponent((await img.getAttribute("src")) || "").includes(ov.path), "새 사진 주소가 아님");
      if (SHOTS) {
        await settle("#scope-panel");
        await shot(page.locator("#scope-panel"), "step6-scope-entry-replaced", 1280);
      }
      return `${ov.path} ${ov.width}×${ov.height} · /clean 현관 탭에 새 사진`;
    });

    await check("청소 범위 '현관': [처음 사진으로] → 원래 사진 · 설명, 올린 파일 지움", async () => {
      const ov = uploaded[0];
      step("'청소 범위 · 현관'의 [처음 사진으로] → 확인 창 [확인]");
      await reset(ENTRY);
      assert.equal((await readKey(KEY))[ENTRY], undefined);
      assert.ok(await gone(ov.url), "올린 파일이 남아 있음");
      await cleanPage();
      await page.locator("#scope-tab-5").click();
      const img = page.locator("#scope-panel img").first();
      await img.waitFor();
      assert.ok(decodeURIComponent((await img.getAttribute("src")) || "").includes("/real/clean/scope-entry-v2.webp"));
      assert.notEqual(await img.getAttribute("alt"), "시험 사진 현관 자리");
      return `원래 사진(scope-entry-v2) · 설명 "${await img.getAttribute("alt")}" · 파일 지움`;
    });

    // 청소 원칙 카드는 기본이 AI 연출 사진 4장(2g 5-5). 올린 사진을 되돌리면 그 칸은 기본 AI 사진으로 돌아간다
    const principlesLead = () => page.locator("#principles").innerText();
    await check("원칙 카드: 4칸을 실제 사진으로 바꾸면 실제 안내, 한 칸을 되돌리면 그 칸은 AI 사진 + AI 안내", async () => {
      step("'원칙 카드 사진' 4칸에 차례로 [사진 바꾸기] → 설명 → '실제 현장 사진' → [저장]");
      const files = ["clean-window-before.webp", "clean-veranda-after.webp", "clean-bath-after.webp", "clean-bath-floor-after.webp"];
      for (let i = 0; i < 4; i++) await upload(PRINCIPLES[i], `${RAW}/${files[i]}`, `시험 원칙 사진 ${i + 1}`, "real");
      await cleanPage();
      const modes = await page.locator("[data-principle-card]").evaluateAll((els) => els.map((e) => e.getAttribute("data-principle-card")));
      assert.deepEqual(modes, ["photo", "photo", "photo", "photo"]);
      assert.ok((await principlesLead()).includes("사진은 실제 작업 현장입니다."), "실제 안내");
      if (SHOTS) {
        await settle("#principles");
        await shot(page.locator("#principles"), "step6-principles-photo", 1280);
      }
      step("한 칸(원칙 4)만 [처음 사진으로]");
      await reset(PRINCIPLES[3]);
      await cleanPage();
      const modes2 = await page.locator("[data-principle-card]").evaluateAll((els) => els.map((e) => e.getAttribute("data-principle-card")));
      assert.deepEqual(modes2, ["photo", "photo", "photo", "photo"]);
      const last = await page.locator("[data-principle-card]").nth(3).locator("img").getAttribute("src");
      assert.ok(decodeURIComponent(last || "").includes("/photos/ai/principle-clean-4.webp"), last);
      assert.ok((await principlesLead()).includes("사진은 이해를 돕기 위한 AI 연출 이미지입니다."), "AI 안내");
      return "4칸 실제 → 사진 카드 4개 + 실제 안내, 한 칸 되돌림 → 그 칸 기본 AI 사진 + AI 안내";
    });

    await check("원칙 카드: 모두 되돌리기", async () => {
      for (const p of PRINCIPLES.slice(0, 3)) await reset(p);
      step("남은 3칸도 [처음 사진으로]");
      const now = await readKey(KEY);
      for (const p of PRINCIPLES) assert.equal(now[p], undefined);
      return "원칙 4칸 덮어쓰기 없음";
    });

    // Phase 2h: 줄눈 원칙 카드도 기본이 AI 연출 사진 4장. 한 칸을 올렸다가 되돌리면 기본 AI 사진으로 돌아온다
    await check("줄눈 원칙 카드(2h): 네 칸 '기본 사진' · 안내 글자, 한 칸을 올렸다가 되돌리면 기본 AI 사진 + AI 안내", async () => {
      step("[줄눈] → '원칙 카드 사진' 네 칸이 '기본 사진'인지, 묶음 안내 글자 확인");
      await page.goto(`${BASE}/admin/category-media?c=grout`, { waitUntil: "networkidle" });
      const statuses = await page.locator('[data-slot^="principles.items."]').evaluateAll((els) => els.map((e) => e.getAttribute("data-slot-status")));
      assert.deepEqual(statuses, ["default", "default", "default", "default"], "줄눈 원칙 칸 상태");
      const help = "올리지 않은 칸은 기본 사진(AI 연출 이미지)으로 보입니다. 네 칸을 모두 실제 사진으로 바꾸면 안내 문장이 '실제 작업 현장'으로 바뀝니다.";
      assert.ok((await page.locator("main").innerText()).includes(help), "묶음 안내 글자");
      const groutCards = async () => {
        await page.goto(`${BASE}/grout?t=${Date.now()}`, { waitUntil: "load" });
        const cards = page.locator("[data-principle-card]");
        await cards.first().waitFor();
        return {
          modes: await cards.evaluateAll((els) => els.map((e) => e.getAttribute("data-principle-card"))),
          first: decodeURIComponent((await cards.first().locator("img").getAttribute("src")) || ""),
          lead: await principlesLead(),
        };
      };
      step("'원칙 1'에 [사진 바꾸기] → 설명 → '실제 현장 사진' → [저장]");
      const ov = await upload(GROUT_P0, `${RAW}/clean-window-before.webp`, "시험 줄눈 원칙 사진 1", "real", "grout");
      const up = await groutCards();
      assert.deepEqual(up.modes, ["photo", "photo", "photo", "photo"]);
      assert.ok(up.first.includes(ov.path), `올린 사진이 아님: ${up.first}`);
      assert.ok(up.lead.includes("사진은 이해를 돕기 위한 AI 연출 이미지입니다."), "남은 세 칸이 AI 라 AI 안내");
      step("'원칙 1'의 [처음 사진으로] → 확인 창 [확인]");
      await reset(GROUT_P0, "grout");
      assert.equal((await readKey(GROUT_KEY))[GROUT_P0], undefined, "덮어쓰기가 남음");
      assert.ok(await gone(ov.url), "올린 파일이 남아 있음");
      const back = await groutCards();
      assert.deepEqual(back.modes, ["photo", "photo", "photo", "photo"]);
      assert.ok(back.first.includes("/photos/ai/principle-grout-1.webp"), `기본 AI 사진이 아님: ${back.first}`);
      assert.ok(back.lead.includes("사진은 이해를 돕기 위한 AI 연출 이미지입니다."), "AI 안내");
      return `상태 기본 사진 ×4 · 올림 → 1번 칸 시험 사진(AI 안내 유지) → 되돌림 → principle-grout-1.webp · 파일 지움`;
    });

    await check("끝: 시험 덮어쓰기 0개 · 시험 파일 0개 · 화면 오류 0", async () => {
      const now = await readKey(KEY);
      assert.deepEqual(Object.keys(now).sort(), Object.keys(before).sort());
      assert.deepEqual(Object.keys(await readKey(GROUT_KEY)).sort(), Object.keys(groutBefore).sort(), "줄눈 덮어쓰기");
      assert.equal((await listFiles("category/grout")).length, groutFilesBefore.length, "category/grout 파일 수");
      for (const ov of uploaded) assert.ok(await gone(ov.url), `${ov.path} 남음`);
      const files = await listFiles("category/clean");
      assert.equal(files.length, filesBefore.length, `category/clean 파일 ${files.length}개`);
      assert.deepEqual(errors, []);
      return `올렸다 지운 파일 ${uploaded.length}개 · 덮어쓰기 ${Object.keys(now).length}개 · category/clean 파일 ${files.length}개`;
    });
    await browser.close();
  }
}

async function shot(target, name, w) {
  mkdirSync(SHOTS, { recursive: true });
  const png = await target.screenshot(target.url ? { fullPage: true } : {});
  await sharp(png).webp({ quality: 70 }).toFile(`${SHOTS}/${name}-${w}.webp`);
}

console.log("| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n" + rows.join("\n"));
console.log("\n클릭 순서:\n" + steps.map((s, i) => `${i + 1}. ${s}`).join("\n"));
process.exit(failed ? 1 : 0);
