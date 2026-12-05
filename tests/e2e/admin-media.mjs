/**
 * 관리자: 전·후 사진 · 고객 후기 — 로그인 없이 거부되는지, 그리고 화면에서 실제로 해 본다.
 * - 전·후 사진: [새 짝 만들기] → 맞추기(빈 곳 경고 → 꽉 채우기) → '후 사진만 연출'로 저장 → 1600×1200 두 장
 *   → 공개 켜기 → 공개 화면 표시 확인 → 삭제. 겹쳐서 찍기(가짜 카메라 · 권한 거부)는 저장하지 않는다.
 * - 고객 후기: 가리기 → 올리기 → 공개 켜기 → 끄기 → 삭제.
 * 시험 항목 이름은 '시험'. 다른 항목은 건드리지 않는다.
 * 실행: BASE_URL=... node --env-file=.env.local tests/e2e/admin-media.mjs [캡처폴더]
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
const RAW = "materials/raw/phase2/seed";
const RAW2 = "materials/raw/phase2f/seed/before-after";
const supa = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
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
async function readKey(key) {
  const r = await fetch(`${supa}/rest/v1/site_content?select=value&key=eq.${encodeURIComponent(nsKey(key))}`, { headers: { apikey: anon } });
  return (await r.json())[0]?.value ?? [];
}
const step = (s) => steps.push(s);
let baItem = null;

await check("로그인 없이 관리자 화면·서버 액션 요청은 거부", async () => {
  const out = [];
  for (const p of ["/admin/before-after", "/admin/reviews"]) {
    const g = await fetch(BASE + p, { redirect: "manual" });
    const post = await fetch(BASE + p, {
      method: "POST",
      redirect: "manual",
      headers: { "Next-Action": "0".repeat(42), "Content-Type": "text/plain;charset=UTF-8" },
      body: "[]",
    });
    assert.ok([302, 303, 307, 308].includes(g.status), `${p} GET ${g.status}`);
    assert.ok([302, 303, 307, 308].includes(post.status), `${p} POST ${post.status}`);
    assert.match(post.headers.get("location") || "", /\/admin\/login/);
    out.push(`${p} GET ${g.status} · POST ${post.status}`);
  }
  return out.join(" / ");
});

if (!PW) {
  rows.push("| 관리자 화면 조작 | 건너뜀 | ADMIN_PASSWORD 없음 |");
} else {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  page.on("dialog", (d) => d.accept());
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));

  await check("관리자 로그인", async () => {
    await page.goto(`${BASE}/admin/login`);
    await page.locator("#password").fill(PW);
    await page.getByRole("button").first().click();
    await page.waitForURL((u) => !u.pathname.startsWith("/admin/login"), { timeout: 15000 });
    step("/admin/login 에서 비밀번호 입력 → [로그인]");
    return "통과";
  });

  await check("전·후 사진 목록: 청소 순서 창틀 · 베란다 · 욕실 · 욕실 바닥 · 주방(숨김)", async () => {
    await page.goto(`${BASE}/admin/before-after`, { waitUntil: "networkidle" });
    // 청소 짝만(id 가 p2f-clean-* · seed-clean-*) — 줄눈에도 '욕실 바닥' 짝이 있다(2g 5-2)
    const labels = await page
      .locator("[data-ba-row]")
      .evaluateAll((els) => els.filter((e) => /^(p2f|seed)-clean-/.test(e.getAttribute("data-ba-row") || "")).map((e) => e.querySelector("input[aria-label='이름']")?.value));
    const clean = labels.filter((l) => ["창틀", "베란다", "욕실", "욕실 바닥", "주방"].includes(l));
    assert.deepEqual(clean, ["창틀", "베란다", "욕실", "욕실 바닥", "주방"]);
    return clean.join(" · ");
  });

  const baBefore = (await readKey("before_after")).length;
  await check("전·후 사진 목록: '새 짝 추가' 폼 대신 [새 짝 만들기] 버튼", async () => {
    await page.goto(`${BASE}/admin/before-after`, { waitUntil: "networkidle" });
    assert.equal(await page.getByRole("heading", { name: "새 짝 추가" }).count(), 0, "예전 폼이 남아 있음");
    await page.getByRole("link", { name: "새 짝 만들기" }).click();
    await page.waitForURL(/\/admin\/before-after\/new$/, { timeout: 15000 });
    step("왼쪽 메뉴 '사이트 설정 › 전·후 사진' → [새 짝 만들기]");
    const metas = await page.goto(`${BASE}/admin/before-after`, { waitUntil: "networkidle" }).then(() => page.locator("[data-ba-row-meta]").allInnerTexts());
    assert.ok(metas.length > 0 && metas.every((t) => /지금: .+ · .+ · .*\d+×\d+/.test(t)), "줄마다 보기 방식 · 종류 · 크기");
    return `/admin/before-after/new 로 이동 · 목록 ${metas.length}줄에 보기 방식 · 종류 · 크기`;
  });

  await check("새 짝 만들기: 맞추기 → 빈 곳 경고(저장 막힘) → [꽉 채우기] → '후 사진만 연출'로 저장 → 두 장 1600×1200", async () => {
    await page.goto(`${BASE}/admin/before-after/new`, { waitUntil: "networkidle" });
    await page.getByLabel("서비스").selectOption("clean");
    await page.getByLabel("이름(탭에 보임, 예: 창틀)").fill("시험");
    await page.getByLabel("설명(선택, 예: 입주청소)").fill("시험");
    await page.getByLabel("전 사진 고르기").setInputFiles(`${RAW2}/clean-window-before.webp`);
    await page.getByLabel("후 사진 고르기").setInputFiles(`${RAW2}/clean-window-after.webp`);
    step("서비스 '청소', 이름 '시험', 설명 '시험' → 전 사진 [사진 고르기] → 후 사진 [사진 고르기](묶음의 창틀 전·후)");
    const stage = page.locator("[data-align-stage]");
    await stage.waitFor({ timeout: 20000 });
    assert.equal(await stage.getAttribute("data-gap"), "0", "처음부터 빈 곳");
    const save = page.getByRole("button", { name: "저장", exact: true });
    await stage.focus();
    for (let i = 0; i < 3; i++) await page.keyboard.press("Shift+ArrowRight");
    for (let i = 0; i < 15; i++) await page.getByRole("button", { name: "0.1도 오른쪽으로" }).click();
    assert.equal(await page.locator("[data-align-rotation]").innerText(), "1.5°");
    step("맞추기 화면에서 [후 사진 움직이기](기본) 상태로 Shift+→ 3번(30px), 돌리기 [+] 15번(1.5°)");
    await page.locator("[data-align-gap]").waitFor({ timeout: 5000 });
    assert.equal(await stage.getAttribute("data-gap"), "1");
    assert.match(await page.locator("[data-align-gap]").innerText(), /사진이 틀을 다 채우지 못했어요/);
    assert.ok(await save.isDisabled(), "빈 곳이 있는데 저장할 수 있음");
    await page.locator("[data-align-gap]").getByRole("button", { name: "꽉 채우기" }).click();
    step("빈 곳 경고의 [꽉 채우기]");
    await page.waitForFunction(() => document.querySelector("[data-align-stage]")?.getAttribute("data-gap") === "0", null, { timeout: 5000 });
    const zoom = await page.locator("[data-align-zoom]").innerText();
    // 보기 세 가지
    await page.getByRole("button", { name: "번갈아 보기" }).click();
    const hold = page.locator("[data-align-hold]");
    const hb = await hold.boundingBox();
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await page.mouse.down();
    assert.equal(await page.locator("[data-align-showing]").innerText(), "전 사진");
    await page.mouse.up();
    assert.equal(await page.locator("[data-align-showing]").innerText(), "후 사진");
    await page.getByRole("button", { name: "손잡이로 보기" }).click();
    await page.getByRole("button", { name: "겹쳐 보기" }).click();
    await page.locator("#ba-new-display").selectOption("slider");
    await page.locator("#ba-new-kind").selectOption("staged");
    step("보기 방식 '겹쳐 보기(손잡이)', 사진 종류 '후 사진만 연출' → [저장]");
    assert.ok(!(await save.isDisabled()), "저장 버튼이 막혀 있음");
    await save.click();
    await page.waitForURL(/\/admin\/before-after\?saved=clean/, { timeout: 60000 });
    await page.getByText("저장했어요").waitFor({ timeout: 15000 });
    const items = await readKey("before_after");
    const added = items.find((x) => x.label === "시험");
    assert.ok(added, "DB 에 추가되지 않음");
    assert.equal(added.published, false);
    assert.equal(added.kind, "staged");
    assert.equal(added.display, "slider");
    const sizes = [];
    for (const f of [added.before, added.after]) {
      assert.match(f.path, /^before-after\/clean\/[0-9a-f-]{36}-(before|after)\.webp$/);
      const buf = Buffer.from(await (await fetch(f.url)).arrayBuffer());
      const meta = await sharp(buf).metadata();
      assert.equal(meta.format, "webp");
      assert.equal(`${meta.width}×${meta.height}`, "1600×1200");
      assert.equal(`${f.width}×${f.height}`, "1600×1200");
      assert.ok(buf.length <= 2 * 1024 * 1024, `${f.path} ${buf.length}B`);
      assert.ok(!meta.exif && !meta.xmp, "메타데이터가 남음");
      sizes.push(`${meta.width}×${meta.height} ${Math.round(buf.length / 1024)}KB`);
    }
    const meta = await page.locator(`[data-ba-row="${added.id}"] [data-ba-row-meta]`).innerText();
    assert.match(meta, /겹쳐 보기\(손잡이\) · 후 사진만 연출 · 1600×1200/);
    baItem = added;
    return `꽉 채우기 뒤 확대 ${zoom} · 전 ${sizes[0]} / 후 ${sizes[1]} · 숨김으로 저장 · 목록 "${meta.replace(/\s+/g, " ")}"`;
  });

  await check("새 짝: 공개 켜기 → 공개 화면에 보이고 '전: 실제 사진 · 후: 연출 이미지' 표시 → 삭제", async () => {
    assert.ok(baItem, "앞 단계에서 저장되지 않음");
    try {
      return await stagedPublicCheck();
    } finally {
      await removeTestPairs();
    }
  });

  // 저장 단계에서 실패해 '시험' 짝이 남았어도 지운다
  await removeTestPairs().catch(() => {});

  /** 남은 '시험' 짝을 화면에서 지운다(시험이 중간에 실패해도 남기지 않는다) */
  async function removeTestPairs() {
    for (const t of (await readKey("before_after")).filter((x) => x.label === "시험")) {
      await page.goto(`${BASE}/admin/before-after`, { waitUntil: "networkidle" });
      await page.locator(`[data-ba-row="${t.id}"]`).getByRole("button", { name: "삭제" }).click();
      await page.getByText("지웠어요").waitFor({ timeout: 15000 });
    }
  }

  async function stagedPublicCheck() {
    const row = page.locator(`[data-ba-row="${baItem.id}"]`);
    await row.getByRole("switch").click();
    step("목록의 '시험' 줄에서 [숨김] → '공개 중'");
    await page.waitForFunction(async ([u, k, id, key]) => {
      const r = await fetch(`${u}/rest/v1/site_content?select=value&key=eq.${key}`, { headers: { apikey: k } });
      return (await r.json())[0].value.find((x) => x.id === id)?.published === true;
    }, [supa, anon, baItem.id, encodeURIComponent(nsKey("before_after"))], { timeout: 15000, polling: 500 });
    await page.goto(`${BASE}/clean?t=${Date.now()}`, { waitUntil: "load" });
    const tab = page.locator("#before-after").getByRole("tab", { name: "시험" });
    await tab.waitFor({ timeout: 20000 });
    await tab.click();
    await page.locator(`#before-after [data-ba-pair="${baItem.id}"]:not([aria-hidden])`).waitFor({ timeout: 15000 });
    const frame = page.locator(`#before-after [data-ba-pair="${baItem.id}"] [data-ba-frame]`);
    await frame.waitFor();
    const kindTag = await frame.locator("[data-ba-kind]").innerText();
    assert.equal(kindTag, "전: 실제 사진 · 후: 연출 이미지");
    const alts = await frame.locator("img").evaluateAll((els) => els.map((e) => e.getAttribute("alt")));
    assert.ok(alts.some((a) => a.endsWith("(연출 이미지)")), "후 사진 대체 텍스트에 (연출 이미지) 없음");
    assert.ok(!alts.some((a) => /실제 (작업|시공) 사진/.test(a)));
    if (SHOTS) {
      await page.locator("#before-after").scrollIntoViewIfNeeded();
      await page.waitForTimeout(1500);
      await shotEl(page.locator("#before-after"), "step6-staged-public");
    }
    await page.goto(`${BASE}/admin/before-after`, { waitUntil: "networkidle" });
    await page.locator(`[data-ba-row="${baItem.id}"]`).getByRole("button", { name: "삭제" }).click();
    step("공개 화면 /clean 의 '시험' 탭 확인 → 목록으로 돌아와 [삭제] → 확인 창 [확인]");
    await page.getByText("지웠어요").waitFor({ timeout: 15000 });
    const after = await readKey("before_after");
    assert.equal(after.find((x) => x.id === baItem.id), undefined);
    assert.equal(after.length, baBefore);
    for (const f of [baItem.before, baItem.after]) assert.notEqual((await fetch(`${f.url}?t=${Date.now()}`)).status, 200, "저장소 파일이 남아 있음");
    return `공개 화면 표시 "${kindTag}" · 대체 텍스트 (연출 이미지) · 삭제 뒤 개수 ${baBefore} → ${after.length}, 파일 2개 지움`;
  }

  await check("겹쳐서 찍기: 가짜 카메라 → [찍기] → [이 사진 쓰기] → 맞추기 화면, 카메라 꺼짐", async () => {
    const cb = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
    const c = await cb.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, storageState: await ctx.storageState() });
    await c.addInitScript(() => {
      const md = navigator.mediaDevices;
      if (!md) return;
      const orig = md.getUserMedia.bind(md);
      window.__streams = [];
      md.getUserMedia = async (cons) => {
        window.__cons = cons;
        const st = await orig(cons);
        window.__streams.push(st);
        return st;
      };
    });
    const p = await c.newPage();
    const errs = [];
    p.on("pageerror", (e) => errs.push(String(e)));
    try {
      await p.goto(`${BASE}/admin/before-after/new`, { waitUntil: "networkidle" });
      await p.getByLabel("전 사진 고르기").setInputFiles(`${RAW2}/clean-bath-before.webp`);
      await p.getByRole("button", { name: "전 사진에 겹쳐서 찍기" }).click();
      const cam = p.locator("[data-camera]");
      await cam.waitFor({ timeout: 15000 });
      await p.getByRole("button", { name: "찍기", exact: true }).waitFor();
      await p.waitForFunction(() => !document.querySelector("[data-camera] button:disabled"), null, { timeout: 15000 });
      if (SHOTS) await shotPage(p, "step6-camera-overlay", 390);
      await p.getByRole("button", { name: "찍기", exact: true }).click();
      await p.locator("[data-camera-shot]").waitFor();
      if (SHOTS) await shotPage(p, "step6-camera-shot", 390);
      await p.getByRole("button", { name: "이 사진 쓰기" }).click();
      await cam.waitFor({ state: "detached" });
      await p.locator("[data-align-stage]").waitFor();
      const st = await p.evaluate(() => ({
        n: window.__streams.length,
        ended: window.__streams.every((s) => s.getTracks().every((t) => t.readyState === "ended")),
        audio: window.__cons?.audio,
        facing: JSON.stringify(window.__cons?.video?.facingMode),
      }));
      assert.ok(st.n >= 1 && st.ended, "카메라가 꺼지지 않음");
      assert.equal(st.audio, false);
      assert.match(st.facing, /environment/);
      // 닫기로도 카메라가 꺼지는지
      await p.getByRole("button", { name: "전 사진에 겹쳐서 찍기" }).click();
      await cam.waitFor();
      await p.getByRole("button", { name: "카메라 닫기" }).click();
      await cam.waitFor({ state: "detached" });
      const ended2 = await p.evaluate(() => window.__streams.every((s) => s.getTracks().every((t) => t.readyState === "ended")));
      assert.ok(ended2, "닫은 뒤 카메라가 켜져 있음");
      assert.equal((await p.evaluate(() => document.documentElement.scrollWidth)), 390, "390px 가로 스크롤");
      assert.deepEqual(errs, []);
      step("(휴대폰) 전 사진을 고른 뒤 [전 사진에 겹쳐서 찍기] → 전 사진이 겹친 카메라 화면에서 [찍기] → [이 사진 쓰기] → 맞추기 화면");
      return `카메라 ${st.n}번 켬 · 모두 꺼짐 · 소리 ${st.audio} · facingMode ${st.facing} · 닫기로도 꺼짐`;
    } finally {
      await cb.close();
    }
  });

  await check("겹쳐서 찍기: 카메라 권한이 없으면 안내하고 '사진 고르기'는 그대로", async () => {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, storageState: await ctx.storageState() });
    await c.addInitScript(() => {
      if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("Permission denied", "NotAllowedError"));
    });
    const p = await c.newPage();
    try {
      await p.goto(`${BASE}/admin/before-after/new`, { waitUntil: "networkidle" });
      await p.getByLabel("전 사진 고르기").setInputFiles(`${RAW2}/clean-bath-before.webp`);
      await p.getByRole("button", { name: "전 사진에 겹쳐서 찍기" }).click();
      const msg = await p.locator("[data-camera-error]").innerText({ timeout: 10000 });
      assert.equal(msg, "카메라를 쓸 수 없어요. '사진 고르기'로 올려 주세요.");
      assert.equal(await p.locator("[data-camera]").count(), 0);
      await p.getByLabel("후 사진 고르기").setInputFiles(`${RAW2}/clean-bath-after.webp`);
      await p.locator("[data-align-stage]").waitFor({ timeout: 15000 });
      if (SHOTS) await shotPage(p, "step6-camera-denied", 390);
      return `"${msg}" · 사진 고르기로 맞추기 화면까지`;
    } finally {
      await c.close();
    }
  });

  const rvBefore = (await readKey("review_captures")).length;
  await check("고객 후기: 가리기 → 올리기 → 공개 켜기 → 끄기 → 삭제", async () => {
    await page.goto(`${BASE}/admin/reviews`, { waitUntil: "networkidle" });
    step("왼쪽 메뉴 '사이트 설정 › 고객 후기'");
    await page.getByLabel("캡처 파일").setInputFiles(`${RAW}/reviews/review-02.webp`);
    await page.getByLabel("이름(카드 아래에 보임, 예: 이사청소 · 줄눈)").fill("시험");
    await page.locator("#new-clean").check();
    const canvas = page.locator("[data-mask-canvas]");
    await canvas.waitFor();
    const b = await canvas.boundingBox();
    await page.mouse.move(b.x + 5, b.y + 5);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width * 0.25, b.y + b.height * 0.45, { steps: 6 });
    await page.mouse.up();
    await page.getByText("가린 곳 1개").waitFor();
    step("'새 캡처'에서 캡처 파일(묶음의 가린 후기 1장) 고르기 → 이름 '시험', 서비스 '청소' 체크 → 캡처 위 왼쪽 위를 끌어 사각형 1개 → [가린 결과로 저장]");
    if (SHOTS) await shot(page, "admin-reviews");
    await page.getByRole("button", { name: "가린 결과로 저장" }).click();
    await page.getByText("저장했어요").waitFor({ timeout: 30000 });
    const items = await readKey("review_captures");
    const added = items.find((x) => x.label === "시험");
    assert.ok(added, "DB 에 추가되지 않음");
    assert.match(added.image.path, /^reviews\/[0-9a-f-]{36}\.webp$/);
    // 저장된 파일의 가린 영역이 원본과 다르다
    const saved = await (await fetch(added.image.url)).arrayBuffer();
    const a = await sharp(Buffer.from(saved)).resize(200, 42, { fit: "fill" }).raw().toBuffer();
    const o = await sharp(`${RAW}/reviews/review-02.webp`).resize(200, 42, { fit: "fill" }).raw().toBuffer();
    let diffTopLeft = 0;
    for (let y = 2; y < 16; y++) for (let x = 2; x < 45; x++) diffTopLeft += Math.abs(a[(y * 200 + x) * 3] - o[(y * 200 + x) * 3]);
    assert.ok(diffTopLeft > 0, "가린 곳이 바뀌지 않음");
    const row = page.locator(`[data-review-row="${added.id}"]`);
    await row.getByRole("switch").click();
    step("목록의 '시험' 줄에서 [숨김] → '공개 중'");
    await page.waitForFunction(async ([u, k, id, key]) => {
      const r = await fetch(`${u}/rest/v1/site_content?select=value&key=eq.${key}`, { headers: { apikey: k } });
      return (await r.json())[0].value.find((x) => x.id === id)?.published === true;
    }, [supa, anon, added.id, encodeURIComponent(nsKey("review_captures"))], { timeout: 15000, polling: 500 });
    await page.locator(`[data-review-row="${added.id}"]`).getByRole("switch").click();
    step("[공개 중] → '숨김'");
    await page.waitForFunction(async ([u, k, id, key]) => {
      const r = await fetch(`${u}/rest/v1/site_content?select=value&key=eq.${key}`, { headers: { apikey: k } });
      return (await r.json())[0].value.find((x) => x.id === id)?.published === false;
    }, [supa, anon, added.id, encodeURIComponent(nsKey("review_captures"))], { timeout: 15000, polling: 500 });
    await page.locator(`[data-review-row="${added.id}"]`).getByRole("button", { name: "삭제" }).click();
    step("[삭제] → 확인 창 [확인]");
    await page.getByText("지웠어요").waitFor({ timeout: 15000 });
    const after = await readKey("review_captures");
    assert.equal(after.length, rvBefore);
    assert.notEqual((await fetch(`${added.image.url}?t=${Date.now()}`)).status, 200, "저장소 파일이 남아 있음");
    return `가린 곳 픽셀 변화 ${diffTopLeft}, 추가·공개·숨김·삭제 (개수 ${rvBefore} → ${rvBefore})`;
  });

  await check("관리자 화면 오류 0", async () => {
    assert.deepEqual(errors, []);
    return "0건";
  });
  await browser.close();
}

async function shot(page, name) {
  mkdirSync(SHOTS, { recursive: true });
  const png = await page.screenshot({ fullPage: true });
  await sharp(png).webp({ quality: 70 }).toFile(`${SHOTS}/${name}-1280.webp`);
}
async function shotPage(p, name, w) {
  mkdirSync(SHOTS, { recursive: true });
  const png = await p.screenshot();
  await sharp(png).resize({ width: w }).webp({ quality: 72 }).toFile(`${SHOTS}/${name}-${w}.webp`);
}
async function shotEl(loc, name) {
  mkdirSync(SHOTS, { recursive: true });
  const png = await loc.screenshot();
  await sharp(png).webp({ quality: 72 }).toFile(`${SHOTS}/${name}-1280.webp`);
}

console.log("| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n" + rows.join("\n"));
console.log("\n클릭 순서:\n" + steps.map((s, i) => `${i + 1}. ${s}`).join("\n"));
process.exit(failed ? 1 : 0);
