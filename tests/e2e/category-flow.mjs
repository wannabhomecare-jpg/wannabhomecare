/**
 * 카테고리 흐름 — 메뉴 → 카테고리 화면 → 전·후 슬라이더(키보드·끌기) → 견적 프리셋.
 * 견적은 접수하지 않는다(DB 에 행을 만들지 않는다).
 * 보완 2: 겹쳐 보기 '전' · '후' 이름표(손잡이 0 · 50 · 100 의 불투명도, 1440 · 390) · 에어컨 탭 순서.
 * 기다리기: networkidle 대신 load + 누를 요소의 hydration(tests/e2e/lib/ready.mjs — 로컬 서버에서 링크 미리 받기가 멈춰 30초를 넘기던 문제, Phase 4c 0-1)
 * 실행: BASE_URL=http://localhost:3000 node tests/e2e/category-flow.mjs
 *      SHOTS=docs/reports/phase-2g SHOT_PREFIX=fix2 를 더하면 이름표 캡처(<PREFIX>-labels-0-50-100-<폭>.webp, /aircon 첫 짝)도 남긴다
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import sharp from "sharp";
import { gotoReady } from "./lib/ready.mjs";

const BASE = process.env.BASE_URL || "http://localhost:3000";
const rows = [];
let failed = false;
async function check(name, fn) {
  try {
    const v = await fn();
    rows.push(`| ${name} | 통과 | ${v ?? ""} |`);
  } catch (e) {
    failed = true;
    rows.push(`| ${name} | 실패 | ${String(e.message || e).replace(/\s+/g, " ").slice(0, 1200)} |`);
  }
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

async function presetAfterQuote(slugPath) {
  await gotoReady(page, `${BASE}${slugPath}`, { ready: "section[aria-label='견적 문의'] a[href*='quote']" });
  await page.evaluate(() => sessionStorage.clear());
  await page.locator("section[aria-label='견적 문의']").getByRole("link", { name: /30초 무료 견적 문의/ }).click();
  await page.waitForURL(/\/#quote$/);
  const radio = page.locator("#quote [role=radiogroup][aria-label='서비스'] [role=radio][aria-checked=true]");
  await radio.first().waitFor({ timeout: 10000 });
  const label = (await radio.first().innerText()).split("\n")[0].trim();
  await page.waitForFunction(() => !!sessionStorage.getItem("wb-quote-draft"), null, { timeout: 5000 }).catch(() => {});
  const draft = await page.evaluate(() => JSON.parse(sessionStorage.getItem("wb-quote-draft") || "null"));
  return { label, service: draft?.answers?.service, extras: draft?.answers?.extras ?? [] };
}

await check("메뉴 → /clean (aria-current)", async () => {
  await gotoReady(page, `${BASE}/`);
  await page.getByRole("navigation", { name: "주요 메뉴" }).getByRole("link", { name: "청소", exact: true }).click();
  await page.waitForURL(/\/clean$/);
  const cur = await page.getByRole("navigation", { name: "주요 메뉴" }).locator("[aria-current=page]").innerText();
  assert.equal(cur.trim(), "청소");
  assert.match(await page.locator("h1").innerText(), /깨끗한 집, 쾌적한 집!/);
  return "h1·현재 메뉴 확인";
});

await check("메인 서비스 카드 6개 → 각 화면", async () => {
  await gotoReady(page, `${BASE}/`);
  const hrefs = await page.locator("#services a").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  assert.deepEqual(hrefs, ["/clean", "/aircon", "/kirby", "/grout", "/coating", "/newhome"]);
  return hrefs.join(" ");
});

await check("전·후 슬라이더: 키보드 ←/→ 10%", async () => {
  await gotoReady(page, `${BASE}/clean`, { ready: "#before-after [role=slider]" });
  const slider = page.locator("#before-after [role=slider]");
  await slider.scrollIntoViewIfNeeded();
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await slider.getAttribute("aria-valuenow"), "60");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  assert.equal(await slider.getAttribute("aria-valuenow"), "40");
  return "50 → 60 → 40";
});

await check("전·후 슬라이더: 끌기", async () => {
  const frame = page.locator("#before-after [data-ba-frame]");
  const box = await frame.boundingBox();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.5, { steps: 5 });
  await page.mouse.up();
  const v = Number(await page.locator("#before-after [role=slider]").getAttribute("aria-valuenow"));
  assert.ok(v >= 15 && v <= 25, `값 ${v}`);
  return `→ ${v}`;
});

await check("전·후 표시: 겹쳐 보기 틀 안 종류 표시와 아래 안내 문장(끄는 기능 없음)", async () => {
  await gotoReady(page, `${BASE}/clean`, { ready: "#before-after [role=slider]" });
  const frame = page.locator("#before-after [data-ba-pair]:not([aria-hidden]) [data-ba-frame]");
  const kind = (await frame.getAttribute("data-ba-kind-value")) || "real";
  const tag = (await frame.locator("[data-ba-kind]").innerText()).trim();
  const want = { real: "실제 현장 사진", staged: "전: 실제 사진 · 후: 연출 이미지", ai: "AI 연출 이미지" }[kind];
  assert.equal(tag, want);
  const note = (await page.locator("#before-after [data-ba-note]").innerText()).trim();
  assert.ok(note.length > 10, note);
  const tabs = await page.locator("#before-after [role=tab]").allInnerTexts();
  return `${kind} · '${tag}' · 탭 ${tabs.length}개(${tabs.join(", ")})`;
});

await check("견적 프리셋: 청소 → 청소", async () => {
  const r = await presetAfterQuote("/clean");
  assert.equal(r.service, "clean");
  return `${r.label}`;
});
await check("견적 프리셋: 에어컨 → 에어컨청소", async () => {
  const r = await presetAfterQuote("/aircon");
  assert.equal(r.service, "aircon");
  return `${r.label}`;
});
await check("견적 프리셋: 컬비 → 청소 + 컬비청소 체크", async () => {
  const r = await presetAfterQuote("/kirby");
  assert.equal(r.service, "clean");
  assert.ok(r.extras.includes("컬비청소"), JSON.stringify(r.extras));
  return `${r.label} + ${r.extras.join(",")}`;
});


await check("전·후 슬라이더: 터치 끌기", async () => {
  const tctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
  const tp = await tctx.newPage();
  await gotoReady(tp, `${BASE}/clean`, { ready: "#before-after [role=slider]" });
  const frame = tp.locator("#before-after [data-ba-frame]");
  await frame.scrollIntoViewIfNeeded();
  const box = await frame.boundingBox();
  const y = box.y + box.height / 2;
  const ev = (type, x) => frame.dispatchEvent(type, { pointerType: "touch", pointerId: 7, isPrimary: true, clientX: x, clientY: y, bubbles: true });
  await ev("pointerdown", box.x + box.width * 0.5);
  await ev("pointermove", box.x + box.width * 0.7);
  await ev("pointermove", box.x + box.width * 0.85);
  await ev("pointerup", box.x + box.width * 0.85);
  const v = Number(await tp.locator("#before-after [role=slider]").getAttribute("aria-valuenow"));
  await tctx.close();
  assert.ok(v >= 80 && v <= 90, `값 ${v}`);
  return `터치 → ${v}`;
});

await check("청소 작업 영상 창: 열기 → 재생 → Esc 로 닫기", async () => {
  await gotoReady(page, `${BASE}/clean`, { ready: "#before-after [role=slider]" });
  const before = await page.locator("video").count();
  assert.equal(before, 0, "창을 열기 전에는 영상을 불러오지 않는다");
  const open = page.getByRole("button", { name: "작업 영상 보기" });
  await open.click();
  const dlg = page.getByRole("dialog", { name: "실제 작업 영상" });
  await dlg.waitFor();
  await dlg.getByText("실제 작업 영상 · 소리 없음").waitFor();
  const video = dlg.locator("video");
  const info = await video.evaluate(async (v) => {
    const can = v.canPlayType('video/mp4; codecs="avc1.64001F"');
    await new Promise((r) => setTimeout(r, 2500));
    return { can, src: v.currentSrc, t: v.currentTime, muted: v.muted, inline: v.playsInline, err: v.error?.code ?? null };
  });
  assert.match(info.src, /\/real\/clean\/video-steam\.mp4$/);
  const list = dlg.getByRole("list", { name: "다른 영상" }).getByRole("button");
  assert.equal(await list.count(), 4, "청소 영상 4개");
  assert.match((await list.first().textContent()) ?? "", /창틀 스팀 청소/);
  assert.ok(info.muted && info.inline);
  let played = "브라우저에 H.264 코덱 없음 — 재생 확인 생략";
  if (info.can) {
    assert.ok(info.t > 0, `재생 시간 ${info.t}`);
    played = `재생 ${info.t.toFixed(1)}초`;
  }
  await dlg.getByRole("button", { name: /욕실/ }).click();
  assert.match(await video.getAttribute("src"), /video-bath\.mp4$/);
  await page.keyboard.press("Escape");
  await dlg.waitFor({ state: "hidden" });
  const focused = await page.evaluate(() => document.activeElement?.textContent?.trim());
  assert.equal(focused, "작업 영상 보기");
  return `영상 4개, 첫 영상 창틀 스팀 청소 · ${played} · 목록에서 욕실로 바꿈 · Esc 후 버튼으로 포커스`;
});

// 사진 크게 보기: 작업 과정(에어컨) · 청소 범위(청소) · 나란히 보기(에어컨 전·후). 연출 짝의 '실제 … 사진 보기'는 그 짝이 있을 때만
const LIGHTBOX = [
  ["작업 과정", "/aircon", "#process [data-zoom=process]"],
  ["청소 범위", "/clean", "[data-zoom=scope]"],
  ["나란히 보기", "/aircon", "#before-after [data-ba-pair]:not([aria-hidden]) [data-ba-side-photo] button"],
];
for (const [name, path, sel] of LIGHTBOX) {
  await check(`사진 크게 보기: ${name} — 열기 → 다음 → 이전 → Esc, 포커스 돌아옴`, async () => {
    await page.goto(`${BASE}${path}`, { waitUntil: "load" });
    const opener = page.locator(sel).first();
    await opener.waitFor({ timeout: 8000 }).catch(() => {});
    if ((await opener.count()) === 0) return "이 화면에 해당 사진 없음(건너뜀)";
    await opener.scrollIntoViewIfNeeded();
    await opener.evaluate((el) => el.setAttribute("data-test-opener", ""));
    await opener.click();
    const dlg = page.locator("dialog[open][aria-label='사진 크게 보기']");
    await dlg.waitFor({ timeout: 5000 });
    const count = () => dlg.locator("[data-lightbox-count]").innerText();
    const first = await count();
    const total = Number(first.split("/")[1]);
    assert.ok(total >= 2, first);
    await dlg.getByRole("button", { name: "다음 사진" }).click();
    assert.equal(await count(), `2 / ${total}`);
    await page.keyboard.press("ArrowLeft");
    assert.equal(await count(), `1 / ${total}`);
    const caption = await dlg.locator("figcaption span").first().innerText();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    assert.equal(await page.locator("dialog[open][aria-label='사진 크게 보기']").count(), 0, "닫힘");
    assert.ok(await page.evaluate(() => document.activeElement?.hasAttribute("data-test-opener")), "연 버튼으로 포커스");
    return `${first} '${caption}' → 2 / ${total} → 1 / ${total} → 닫힘`;
  });
}

await check("새집증후군 연무: 캔버스(aria-hidden) · '연출 이미지' 표시 · 안내 문장 · 대체 텍스트 (연출 이미지)", async () => {
  await page.goto(`${BASE}/newhome`, { waitUntil: "load" });
  const frame = page.locator("#before-after [data-ba-pair]:not([aria-hidden]) [data-ba-frame]");
  await frame.waitFor({ timeout: 8000 }).catch(() => {});
  if ((await frame.count()) === 0) return "전·후 칸 없음(연무 짝을 넣기 전)";
  const canvas = frame.locator("canvas[data-fumes]");
  assert.equal(await canvas.count(), 1, "연무 캔버스");
  assert.equal(await canvas.getAttribute("aria-hidden"), "true");
  // 캔버스는 전 층(잘리는 층) 안에 있다
  assert.ok(await canvas.evaluate((c) => !!c.parentElement?.style.clipPath), "전 층 안");
  const tag = (await frame.locator("[data-ba-kind]").innerText()).trim();
  assert.equal(tag, "연출 이미지");
  const note = (await page.locator("#before-after [data-ba-note]").innerText()).trim();
  assert.equal(note, "눈에 보이지 않는 유해물질을 이해하기 쉽게 표현한 연출 이미지입니다.");
  const alts = await frame.locator("img").evaluateAll((els) => els.map((e) => e.alt));
  assert.ok(alts.length === 2 && alts.every((a) => a.endsWith("(연출 이미지)")), alts.join(" / "));
  assert.ok(!(await page.locator("#before-after").innerText()).includes("실제"), "연출 짝에 '실제' 글자 없음");
  return `${tag} · ${alts.join(" / ")}`;
});

// 연출 짝(2g 5-1 · 5-2 · 5-3): 표시 · 안내 · 대체 텍스트는 끄는 기능 없이 늘 함께. 읽기만 한다
const STAGED_TAG = "전: 실제 사진 · 후: 연출 이미지";
const STAGED_NOTE = "전 사진은 실제 현장 사진입니다. 후 사진은 같은 구도로 비교하실 수 있게 오염만 지운 연출 이미지입니다.";
const AI_NOTE = "이해를 돕기 위해 AI로 만든 연출 이미지입니다. 실제 시공 사진은 준비되는 대로 바꿔 올립니다.";
const srcOf = async (img) => decodeURIComponent((await img.getAttribute("src")) || "");

await check("에어컨 연출 짝: 표시 · 안내 · 대체 텍스트, '실제 세척 후 사진 보기' → 실제 사진 두 장(냉각핀은 자르지 않은 전 사진)", async () => {
  await page.goto(`${BASE}/aircon`, { waitUntil: "load" });
  const tabs = page.locator("#before-after [role=tab]");
  await tabs.first().waitFor({ timeout: 8000 }).catch(() => {});
  const n = await tabs.count();
  const seen = [];
  for (let i = 0; i < Math.max(n, 1); i++) {
    if (n) await tabs.nth(i).click();
    const label = n ? (await tabs.nth(i).innerText()).trim() : "";
    const pair = page.locator("#before-after [data-ba-pair]:not([aria-hidden])");
    // 짝은 새 사진을 다 불러온 뒤에 바뀐다 — 보이는 짝의 사진 설명이 고른 탭 이름으로 시작할 때까지
    await page.waitForFunction(
      (l) => !l || [...document.querySelectorAll("#before-after [data-ba-pair]:not([aria-hidden]) img")].some((i) => i.alt.startsWith(l)),
      label,
      { timeout: 10000 },
    );
    const frame = pair.locator("[data-ba-frame]");
    if ((await frame.count()) === 0) {
      seen.push(`${label}: 나란히 보기`);
      continue;
    }
    const kind = (await frame.getAttribute("data-ba-kind-value")) || "real";
    if (kind !== "staged") {
      seen.push(`${label}: ${kind}`);
      continue;
    }
    assert.equal((await frame.locator("[data-ba-kind]").innerText()).trim(), STAGED_TAG, label);
    assert.equal((await page.locator("#before-after [data-ba-note]").innerText()).trim(), STAGED_NOTE, label);
    const alts = await frame.locator("img").evaluateAll((els) => els.map((e) => e.alt));
    assert.ok(alts.some((a) => a.endsWith("(연출 이미지)")) && alts.some((a) => !a.includes("연출")), `${label} ${alts.join(" / ")}`);
    // 겹쳐 보기의 전 사진(설명이 '… 세척 전' 으로)
    const pairBefore = await srcOf(frame.locator(`img[alt^="${label} 세척 전"]`));
    const proof = page.locator("#before-after [data-ba-proof]");
    assert.equal((await proof.innerText()).trim(), "실제 세척 후 사진 보기", label);
    await proof.click();
    const dlg = page.locator("dialog[open][aria-label='사진 크게 보기']");
    await dlg.waitFor({ timeout: 5000 });
    assert.equal(await dlg.locator("[data-lightbox-count]").innerText(), "1 / 2", label);
    assert.equal((await dlg.locator("[data-lightbox-tag]").first().innerText()).trim(), "실제 현장 사진", label);
    const realBefore = await srcOf(dlg.locator("img").first());
    if (label === "냉각핀") {
      assert.ok(pairBefore.includes("coil-before-crop"), `겹쳐 보기 전 사진은 자른 것: ${pairBefore}`);
      assert.ok(realBefore.includes("coil-before") && !realBefore.includes("crop"), `크게 보기 전 사진은 원래 것: ${realBefore}`);
    }
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    seen.push(`${label}: staged${label === "냉각핀" ? "(전 사진 자름 · 크게 보기는 원래 것)" : ""}`);
  }
  return seen.join(" · ");
});

for (const [slug, label] of [
  ["grout", "욕실 바닥"],
  ["coating", "베란다 벽"],
]) {
  await check(`${slug} AI 연출 짝(${label}): 'AI 연출 이미지' 표시 · 안내 · 대체 텍스트 (연출 이미지)`, async () => {
    await page.goto(`${BASE}/${slug}`, { waitUntil: "load" });
    const frame = page.locator("#before-after [data-ba-pair]:not([aria-hidden]) [data-ba-frame]");
    await frame.waitFor({ timeout: 8000 }).catch(() => {});
    if ((await frame.count()) === 0) return "전·후 칸 없음(짝을 넣기 전)";
    assert.equal(await frame.getAttribute("data-ba-kind-value"), "ai");
    assert.equal((await frame.locator("[data-ba-kind]").innerText()).trim(), "AI 연출 이미지");
    assert.equal((await page.locator("#before-after [data-ba-note]").innerText()).trim(), AI_NOTE);
    const alts = await frame.locator("img").evaluateAll((els) => els.map((e) => e.alt));
    assert.ok(alts.length === 2 && alts.every((a) => a.startsWith(label) && a.endsWith("(연출 이미지)")), alts.join(" / "));
    assert.ok(!(await page.locator("#before-after").innerText()).includes("실제 현장"), "AI 짝에 '실제 현장' 없음");
    return alts.join(" / ");
  });
}

await check("원칙 카드: 청소 · 에어컨청소는 AI 연출 사진 4장 + 안내 문장, 나머지는 아이콘 카드", async () => {
  const out = [];
  for (const slug of ["clean", "aircon", "kirby", "grout", "coating", "newhome"]) {
    await page.goto(`${BASE}/${slug}`, { waitUntil: "load" });
    const cards = page.locator("[data-principle-card]");
    await cards.first().waitFor({ timeout: 8000 });
    const modes = await cards.evaluateAll((els) => els.map((e) => e.getAttribute("data-principle-card")));
    if (slug === "clean" || slug === "aircon") {
      assert.deepEqual(modes, ["photo", "photo", "photo", "photo"], slug);
      assert.ok((await page.locator("#principles").innerText()).includes("사진은 이해를 돕기 위한 AI 연출 이미지입니다."), `${slug} 안내`);
      const imgs = page.locator("#principles [data-principle-card] img");
      await imgs.last().scrollIntoViewIfNeeded();
      await page.waitForFunction(() => [...document.querySelectorAll("#principles [data-principle-card] img")].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 10000 });
      const info = await imgs.evaluateAll((els) => els.map((e) => ({ alt: e.alt, src: decodeURIComponent(e.currentSrc || e.src) })));
      assert.equal(info.length, 4, slug);
      info.forEach((x, i) => {
        assert.ok(x.alt.endsWith("(AI 연출 이미지)"), x.alt);
        assert.ok(x.src.includes(`/photos/ai/principle-${slug}-${i + 1}.webp`), x.src);
      });
      out.push(`${slug} 사진 4`);
    } else {
      assert.deepEqual(modes, ["icon", "icon", "icon", "icon"], slug);
      out.push(`${slug} 아이콘`);
    }
  }
  return out.join(" · ");
});

await check("카테고리별 후기 개수", async () => {
  const want = { clean: 13, aircon: 1, kirby: 0, grout: 1, coating: 0, newhome: 2 };
  const got = {};
  for (const slug of Object.keys(want)) {
    await page.goto(`${BASE}/${slug}`, { waitUntil: "domcontentloaded" });
    got[slug] = await page.locator("#reviews figure").count();
  }
  assert.deepEqual(got, want);
  return Object.entries(got).map(([k, v]) => `${k} ${v}`).join(" · ");
});

const RAW = "materials/raw/phase2/content";
if (existsSync(RAW)) {
  await check("묶음 문구 10개 무작위 대조", async () => {
    const pool = [];
    for (const slug of ["clean", "aircon", "kirby", "grout", "coating", "newhome"]) {
      const c = JSON.parse(readFileSync(`${RAW}/${slug}.json`, "utf8"));
      const add = (t) => typeof t === "string" && t.length >= 6 && pool.push([slug, t]);
      [...c.hero.chips, ...c.hero.slogan, c.hero.lead, ...c.hero.hashtags, c.notice, c.cta.title].forEach(add);
      // 전·후 제목: 줄눈·탄성·새집은 연출 사진만 있으면 다른 제목(titleWhenStaged), 짝이 없으면 오픈 단계에서 숨김 — 청소·에어컨만 대조
      if (slug === "clean" || slug === "aircon") add(c.beforeAfter.title);
      for (const w of [c.why.need, c.why.diff]) [w.kicker, w.title, w.body].forEach(add);
      [c.principles.title, ...c.principles.items.flatMap((x) => [x.title, x.body])].forEach(add);
      c.process?.steps.forEach((x) => [x.title, x.body].forEach(add));
      c.faq.forEach((x) => add(x.q));
      c.faq.filter((x) => !x.a.includes("\n")).forEach((x) => add(x.a));
      c.materials?.rows.forEach((r) => [r.name, r.desc].forEach(add));
      c.grades?.rows.forEach((r) => r.values.forEach(add));
      c.compare?.rows.forEach((r) => r.values.forEach(add));
      if (c.crossSell) [c.crossSell.title, c.crossSell.body].forEach(add);
    }
    const picked = [];
    while (picked.length < 10) {
      const x = pool[Math.floor(Math.random() * pool.length)];
      if (!picked.includes(x)) picked.push(x);
    }
    const texts = {};
    for (const [slug, t] of picked) {
      if (!texts[slug]) {
        await page.goto(`${BASE}/${slug}`, { waitUntil: "domcontentloaded" });
        texts[slug] = (await page.evaluate(() => document.body.textContent)).replace(/\s+/g, " ");
      }
      assert.ok(texts[slug].includes(t.replace(/\s+/g, " ")), `${slug}: ${t}`);
    }
    return picked.map(([s, t]) => `${s}: ${t.slice(0, 18)}…`).join(" / ");
  });
}

await check("초안 배지 0(초안은 2026-12-04 에 모두 확정)", async () => {
  await page.goto(`${BASE}/newhome`, { waitUntil: "domcontentloaded" });
  const n = await page.locator("[data-draft-badge]").count();
  const stage = await (await fetch(`${BASE}/version.json?t=${Date.now()}`)).json();
  assert.equal(n, 0, "초안 배지가 보임");
  return `${stage.stage} · 배지 ${n}개(새집증후군)`;
});

// 보완 2: '전' · '후' 이름표는 그쪽 사진이 거의 안 보이면 사라진다. 종류 표시 · 손잡이의 aria 값은 그대로
const SHOTS = process.env.SHOTS || "";
const PREFIX = process.env.SHOT_PREFIX || "fix2";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
async function rowShot(buffers, name) {
  const meta = await sharp(buffers[0]).metadata();
  const tw = Math.min(600, meta.width);
  const th = Math.round((tw * meta.height) / meta.width);
  const tiles = await Promise.all(buffers.map((b) => sharp(b).resize({ width: tw, height: th }).toBuffer()));
  await sharp({ create: { width: tw * buffers.length + 6 * (buffers.length - 1), height: th, channels: 3, background: "#ffffff" } })
    .composite(tiles.map((t, i) => ({ input: t, left: i * (tw + 6), top: 0 })))
    .webp({ quality: 80 })
    .toFile(`${SHOTS}/${name}`);
}
const BADGE_WANT = { 0: [0, 1], 50: [1, 1], 100: [1, 0] };
for (const v of [
  { w: 1440, h: 1000, dsf: 1, mobile: false },
  { w: 390, h: 844, dsf: 3, mobile: true },
]) {
  await check(`${v.w}: 겹쳐 보기 이름표 — 손잡이 0% 전 0 · 후 1, 50% 둘 다 1, 100% 전 1 · 후 0, 종류 표시는 늘 1, aria 그대로`, async () => {
    const c = await browser.newContext({ viewport: { width: v.w, height: v.h }, deviceScaleFactor: v.dsf, isMobile: v.mobile, hasTouch: v.mobile });
    const p = await c.newPage();
    const errs = [];
    p.on("pageerror", (e) => errs.push(String(e)));
    p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
    const seen = [];
    try {
      for (const slug of ["clean", "aircon", "kirby", "grout", "coating", "newhome"]) {
        await p.goto(`${BASE}/${slug}?lb=${Date.now()}`, { waitUntil: "load" });
        const frame = p.locator("#before-after [data-ba-pair]:not([aria-hidden]) [data-ba-frame]");
        if ((await frame.count()) === 0) {
          seen.push(`/${slug}: 겹쳐 보기 없음`);
          continue;
        }
        await frame.evaluate((el) => el.scrollIntoView({ block: "center" }));
        // 처음 한 번 움직임(손잡이 안내 약 1.6초 · 새집증후군 3.4초)이 끝날 때까지 기다린다
        await p.waitForTimeout(slug === "newhome" ? 4200 : 2000);
        const slider = frame.locator("[role=slider]");
        const ariaLabel = await slider.getAttribute("aria-label");
        const before = (await frame.locator("[data-ba-badge=before]").innerText()).trim();
        const shots = [];
        const out = [];
        for (const at of [0, 50, 100]) {
          await slider.focus();
          if (at === 0) await p.keyboard.press("Home");
          else {
            await p.keyboard.press("End");
            for (let i = 0; i < (100 - at) / 10; i++) await p.keyboard.press("ArrowLeft");
          }
          await slider.blur();
          await p.mouse.move(0, 0);
          await p.waitForTimeout(400);
          const o = await frame.evaluate((f) => {
            const op = (sel) => Number(getComputedStyle(f.querySelector(sel)).opacity);
            return { before: op("[data-ba-badge=before]"), after: op("[data-ba-badge=after]"), kind: op("[data-ba-kind]") };
          });
          assert.deepEqual([o.before, o.after, o.kind], [...BADGE_WANT[at], 1], `/${slug} ${at}%: 전 ${o.before} · 후 ${o.after} · 종류 ${o.kind}`);
          assert.equal(await slider.getAttribute("aria-valuenow"), String(at));
          assert.equal(await slider.getAttribute("aria-valuetext"), `${before} ${at}%`);
          assert.equal(await slider.getAttribute("aria-label"), ariaLabel);
          if (SHOTS && slug === "aircon") shots.push(await frame.screenshot());
          out.push(`${at}% ${o.before}/${o.after}/${o.kind}`);
        }
        if (shots.length) await rowShot(shots, `${PREFIX}-labels-0-50-100-${v.w}.webp`);
        seen.push(`/${slug}: ${out.join(" · ")}`);
      }
      assert.deepEqual(errs, [], errs.join(" / "));
    } finally {
      await c.close();
    }
    return `전/후/종류 — ${seen.join(" ; ")}`;
  });
}

await check("에어컨 전·후 탭 순서: 송풍팬 · 드레인판 · 토출구 날개 · 필터 · 냉각핀", async () => {
  await page.goto(`${BASE}/aircon?to=${Date.now()}`, { waitUntil: "load" });
  const tabs = (await page.locator("#before-after [role=tab]").allInnerTexts()).map((t) => t.trim());
  assert.deepEqual(tabs, ["송풍팬", "드레인판", "토출구 날개", "필터", "냉각핀"]);
  return tabs.join(" · ");
});

await check("콘솔 에러 0", async () => {
  assert.deepEqual(errors, [], errors.join(" / "));
  return "0건";
});

await browser.close();
console.log("| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n" + rows.join("\n"));
process.exit(failed ? 1 : 0);
