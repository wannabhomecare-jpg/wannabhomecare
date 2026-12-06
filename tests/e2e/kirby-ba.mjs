/**
 * 컬비 전·후(대표님이 준 필터 사진, Phase 4d).
 *
 * 두 가지로 돈다.
 * - 격리 서버(러너가 SITE_CONTENT_NS=e2e 로 부를 때): 'e2e:before_after' 에서 이 짝을 뺀 뒤
 *   scripts/phase4d-kirby-media.mjs 를 SITE_CONTENT_NS=e2e 로 두 번 돌려(더함 → 같음) 화면을 본다.
 *   끝나면 'e2e:before_after' 를 시작 때 값으로 되돌린다. 실제 키는 건드리지 않는다.
 *   사진 자료(materials/photos/kirby, 커밋하지 않음)가 없으면 스크립트 단계는 건너뛰고 'e2e:' 복사본 그대로 화면만 본다.
 *     node --env-file=.env.local tests/e2e/run-isolated.mjs --only=kirby-ba
 * - 실제 주소(읽기만): 화면만 본다. /api/visit 은 브라우저 안에서 가로채 서버에 닿지 않는다.
 *     BASE_URL=https://wannabhomecare.com node tests/e2e/kirby-ba.mjs
 *   SHOTS=<폴더> 면 kirby-ba-1440.webp · kirby-ba-390.webp · kirby-lightbox-390.webp 를 남긴다.
 *
 * 보는 것: /kirby 200 · 구역 제목 · 짝 1개(고르는 탭 없음) · 390 위아래 · 1440 나란히 · 배지 '케어 전' · '케어 후'
 *   · '실제 현장 사진' 2 · 안내 '실제 작업 사진입니다.' · 대체 텍스트(연출 표시 없음) · 깨진 사진 0 · 빠른 이동 '전후'(1440)
 *   · 크게 보기 열기 · 넘기기 · 닫기 · 화면에 '같은 자리' · '번째' 없음 · 콘솔 오류 0
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import sharp from "sharp";
import { adminClient, assertWriteTarget, freshPages, nsKey } from "./lib/isolation.mjs";

const BASE = (process.env.BASE_URL || "https://wannabhomecare.com").replace(/\/$/, "");
// 러너는 격리 서버 시험에만 SITE_CONTENT_NS 를 넘긴다. 그때만 'e2e:' 키에 쓴다(쓰기 전에 격리 서버인지 다시 확인)
const SEED = Boolean(process.env.SITE_CONTENT_NS);
const SHOTS = process.env.SHOTS;
const ID = "p4d-kirby-filters";
const LABEL = "먼지 필터";
const TITLE = "필터에 남은 먼지로 보는 컬비 케어 전과 후";
const NOTE = "실제 작업 사진입니다.";
const BADGES = ["케어 전", "케어 후"];
const BANNED = ["같은 자리", "번째"];
const PHOTOS = "materials/photos/kirby";

const rows = [];
let failed = false;
async function check(name, fn) {
  try {
    const v = await fn();
    rows.push(`| ${name} | 통과 | ${v ?? ""} |`);
  } catch (e) {
    failed = true;
    rows.push(`| ${name} | 실패 | ${String(e?.message ?? e).split("\n")[0].slice(0, 220)} |`);
  }
}

let sb = null;
let original;
const runScript = () =>
  execFileSync(process.execPath, ["scripts/phase4d-kirby-media.mjs"], { env: { ...process.env, SITE_CONTENT_NS: "e2e" }, encoding: "utf8", timeout: 120000 });

if (SEED) {
  await assertWriteTarget(BASE);
  sb = adminClient();
  const { data, error } = await sb.from("site_content").select("value").eq("key", nsKey("before_after")).maybeSingle();
  if (error) throw new Error(`e2e:before_after 읽기 실패: ${error.message}`);
  original = data ? data.value : null;
}

const browser = await chromium.launch();
try {
  if (SEED && existsSync(PHOTOS)) {
    await check("스크립트(e2e 키): 짝을 뺀 복사본에 더함 · 다른 항목 한 글자도 같음 · 사진은 올리지 않음", async () => {
      const without = (Array.isArray(original) ? original : []).filter((x) => x.id !== ID);
      const { error } = await sb.from("site_content").upsert({ key: nsKey("before_after"), value: without }, { onConflict: "key" });
      if (error) throw new Error(error.message);
      const out = runScript();
      assert.match(out, /이름표 'e2e:' 키에만 씁니다/);
      assert.match(out, new RegExp(`항목 ${ID}: 더함`));
      assert.match(out, /다른 항목 \d+개: 한 글자도 같음/);
      assert.match(out, /올림 0 · 이미 있음 2/);
      assert.match(out, /사진 주소 200: 2\/2/);
      return out.match(/다른 항목 \d+개: 한 글자도 같음/)[0];
    });
    await check("스크립트(e2e 키) 다시 실행: 같음(두 번 돌려도 결과가 같다)", async () => {
      const out = runScript();
      assert.match(out, new RegExp(`항목 ${ID}: 같음`));
      assert.match(out, /올림 0 · 이미 있음 2/);
      const { data } = await sb.from("site_content").select("value").eq("key", nsKey("before_after")).maybeSingle();
      const mine = data.value.filter((x) => x.id === ID);
      assert.equal(mine.length, 1, "짝 1개");
      const m = mine[0];
      assert.deepEqual(
        { service: m.service, label: m.label, display: m.display, kind: m.kind, published: m.published, size: `${m.before.width}×${m.before.height} · ${m.after.width}×${m.after.height}` },
        { service: "kirby", label: LABEL, display: "side", kind: "real", published: true, size: "1950×1560 · 1950×1560" },
      );
      return `kirby · ${LABEL} · side · real · 공개 · 1950×1560`;
    });
    const fresh = await freshPages(BASE, ["/kirby"]);
    if (!fresh.ok) rows.push(`| 격리 서버 캐시 비우기 | 실패 | ${fresh.why} |`);
  } else if (SEED) {
    rows.push(`| 스크립트(e2e 키) | 건너뜀 | ${PHOTOS} 가 없어 'e2e:' 복사본 그대로 화면만 봄 |`);
  }

  for (const width of [1440, 390]) {
    const mobile = width < 768;
    const ctx = await browser.newContext({
      viewport: { width, height: mobile ? 844 : 900 },
      deviceScaleFactor: mobile ? 2 : 1,
      isMobile: mobile,
      hasTouch: mobile,
      reducedMotion: "reduce",
    });
    await ctx.route(/\/api\/visit(\?|$)/, (route) => route.fulfill({ status: 204, body: "" }));
    await ctx.addInitScript(() => {
      navigator.sendBeacon = () => false;
    });
    const page = await ctx.newPage();
    const errors = [];
    const badResponses = [];
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 160)));
    page.on("response", (r) => r.request().resourceType() === "image" && r.status() >= 400 && badResponses.push(`${r.status()}`));
    const sec = page.locator("#before-after");
    const pair = sec.locator(`[data-ba-pair="${ID}"]`);

    try {
      await check(`${width}: /kirby 200 · 짝이 보임`, async () => {
        let status = 0;
        // 격리 서버는 값을 쓴 뒤 첫 요청에 예전 화면이 나갈 수 있다(ISR) — 몇 번 다시 연다
        for (let i = 0; i < (SEED ? 8 : 2); i++) {
          const res = await page.goto(`${BASE}/kirby?ba=${Date.now()}`, { waitUntil: "load" });
          status = res?.status() ?? 0;
          if ((await pair.count()) > 0) break;
          await page.waitForTimeout(1500);
        }
        assert.equal(status, 200);
        assert.equal(await pair.count(), 1, "짝이 화면에 없음");
        return `200 · data-ba-pair=${ID}`;
      });

      await check(`${width}: 구역 제목 · 짝 1개(탭 없음) · 안내 문장 · 확인 안 된 말 없음`, async () => {
        const title = (await sec.locator("#ba-title").innerText()).trim();
        assert.equal(title, TITLE);
        assert.equal(await sec.locator("[data-ba-pair]").count(), 1, "짝 수");
        assert.equal(await sec.locator("[role=tablist]").count(), 0, "짝 고르는 탭");
        const note = (await sec.locator("[data-ba-note]").innerText()).trim();
        assert.equal(note, NOTE);
        const text = await page.locator("main").innerText();
        for (const w of BANNED) assert.ok(!text.includes(w), `화면에 '${w}'`);
        return `'${title}' · 짝 1 · 안내 '${note}' · '같은 자리' · '번째' 0`;
      });

      await check(`${width}: 배지 · 사진 종류 · 대체 텍스트 · 사진 불러옴`, async () => {
        await sec.scrollIntoViewIfNeeded();
        const side = pair.locator("[data-ba-side]");
        await side.waitFor({ timeout: 8000 });
        await page.waitForFunction(
          (id) => {
            const imgs = [...document.querySelectorAll(`[data-ba-pair="${id}"] [data-ba-side-photo] img`)];
            return imgs.length === 2 && imgs.every((i) => i.complete && i.naturalWidth > 0);
          },
          ID,
          { timeout: 15000 },
        );
        const info = await side.locator("[data-ba-side-photo]").evaluateAll((els) =>
          els.map((f) => ({
            which: f.getAttribute("data-ba-side-photo"),
            badge: f.querySelector("span:not([data-ba-kind])")?.textContent?.trim(),
            kind: f.querySelector("[data-ba-kind]")?.textContent?.trim(),
            alt: f.querySelector("img")?.alt,
            src: decodeURIComponent(f.querySelector("img")?.currentSrc || ""),
          })),
        );
        assert.deepEqual(info.map((x) => x.which), ["before", "after"]);
        assert.deepEqual(info.map((x) => x.badge), BADGES);
        assert.deepEqual(info.map((x) => x.kind), ["실제 현장 사진", "실제 현장 사진"]);
        assert.deepEqual(info.map((x) => x.alt), BADGES.map((b) => `${LABEL} ${b}`));
        assert.ok(info.every((x) => !x.alt.includes("연출")), "대체 텍스트에 연출 표시");
        assert.ok(info[0].src.includes("before-after/kirby/p4d/filters-before") && info[1].src.includes("before-after/kirby/p4d/filters-after"), "사진 경로");
        return `${BADGES.join(" · ")} · 실제 현장 사진 2 · 대체 텍스트 '${info[0].alt}' · '${info[1].alt}'`;
      });

      await check(`${width}: ${mobile ? "위아래(1칸)" : "나란히(2칸)"}`, async () => {
        const [a, b] = await pair.locator("[data-ba-side-photo]").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
        if (mobile) {
          assert.ok(b.top >= a.bottom - 1, `위아래가 아님: 전 ${Math.round(a.top)}–${Math.round(a.bottom)}, 후 ${Math.round(b.top)}`);
          assert.ok(Math.abs(a.left - b.left) < 2, "왼쪽 끝이 다름");
        } else {
          assert.ok(Math.abs(a.top - b.top) < 2, "윗줄이 다름");
          assert.ok(b.left >= a.right - 1, "나란히가 아님");
        }
        const hscroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert.equal(hscroll, 0, "가로 스크롤");
        return `전 ${Math.round(a.width)}×${Math.round(a.height)} @(${Math.round(a.left)}, ${Math.round(a.top)}) · 후 @(${Math.round(b.left)}, ${Math.round(b.top)}) · 가로 스크롤 0`;
      });

      if (!mobile) {
        await check(`${width}: 빠른 이동에 '전후'`, async () => {
          const link = page.locator('[aria-label="빠른 이동"] a[href="#before-after"]');
          assert.equal(await link.count(), 1);
          const t = (await link.innerText()).trim();
          assert.equal(t, "전후");
          return `'${t}' → #before-after`;
        });
      }

      if (SHOTS) {
        mkdirSync(SHOTS, { recursive: true });
        // 구역만 찍는다. 위에 떠 있는 머리말 · 빠른 이동 · 아래 고정 바는 잠깐 숨긴다(사진을 가리지 않게)
        const hide = await page.addStyleTag({ content: "header, .sticky, .fixed { visibility: hidden !important; }" });
        const png = await sec.screenshot({ animations: "disabled" });
        await sharp(png).webp({ quality: 82 }).toFile(path.join(SHOTS, `kirby-ba-${width}.webp`));
        await hide.evaluate((el) => el.remove());
      }

      await check(`${width}: 크게 보기 — 열기 · 넘기기 · 닫기`, async () => {
        await pair.locator('[data-ba-side-photo="before"] button').click();
        const dlg = page.locator("dialog[open]");
        await dlg.waitFor({ timeout: 8000 });
        await page.waitForFunction(() => {
          const i = document.querySelector("dialog[open] [data-lightbox] img");
          return i && i.complete && i.naturalWidth > 0;
        }, null, { timeout: 15000 });
        const cap1 = (await dlg.locator("figcaption").innerText()).replace(/\s+/g, " ").trim();
        const tag1 = (await dlg.locator("[data-lightbox-tag]").innerText()).trim();
        assert.ok(cap1.includes(`${LABEL} · ${BADGES[0]}`), cap1);
        assert.equal(tag1, "실제 현장 사진");
        if (SHOTS && mobile) {
          await page.waitForTimeout(400);
          const png = await page.screenshot({ animations: "disabled" });
          await sharp(png).webp({ quality: 82 }).toFile(path.join(SHOTS, `kirby-lightbox-${width}.webp`));
        }
        await page.keyboard.press("ArrowRight");
        await page.waitForFunction((want) => document.querySelector("dialog[open] figcaption")?.textContent?.includes(want), `${LABEL} · ${BADGES[1]}`, { timeout: 5000 });
        await page.keyboard.press("Escape");
        await page.waitForFunction(() => !document.querySelector("dialog[open]"), null, { timeout: 5000 });
        return `'${cap1}' · '${tag1}' → 넘기면 '${BADGES[1]}' → Esc 로 닫힘`;
      });

      await check(`${width}: 깨진 사진 0 · 콘솔 오류 0`, async () => {
        // 화면 끝까지 내려 늦게 불러오는 사진도 불러오게 한 뒤 센다
        await page.evaluate(async () => {
          for (let y = 0; y < document.body.scrollHeight; y += 600) {
            window.scrollTo(0, y);
            await new Promise((r) => setTimeout(r, 120));
          }
        });
        await page.waitForTimeout(1500);
        const broken = await page.evaluate(() => [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.getAttribute("src")).map((i) => i.alt || i.src).slice(0, 3));
        assert.equal(broken.length, 0, `깨진 사진: ${broken.join(" / ")}`);
        assert.equal(badResponses.length, 0, `사진 응답 오류 ${badResponses.join(", ")}`);
        assert.equal(errors.length, 0, errors.slice(0, 2).join(" / "));
        return "깨진 사진 0 · 사진 응답 오류 0 · 콘솔 오류 0";
      });
    } finally {
      await ctx.close();
    }
  }
} finally {
  await browser.close();
  if (SEED) {
    // 'e2e:before_after' 를 시작 때 값으로 되돌린다(없었으면 지운다)
    const r =
      original === null
        ? await sb.from("site_content").delete().eq("key", nsKey("before_after"))
        : await sb.from("site_content").upsert({ key: nsKey("before_after"), value: original }, { onConflict: "key" });
    rows.push(`| 'e2e:before_after' 되돌림 | ${r.error ? "실패" : "통과"} | ${r.error ? r.error.message : "시작 때 값 그대로"} |`);
    if (r.error) failed = true;
    await freshPages(BASE, ["/kirby"]).catch(() => null);
  }
}

console.log(`\n컬비 전·후(${BASE}, ${SEED ? "격리 서버 — 'e2e:' 키만" : "읽기만"})\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
process.exit(failed ? 1 : 0);
