/**
 * 원칙 카드(Phase 2h) — 읽기만 한다. 실제 주소에서 돌려도 값을 바꾸지 않는다.
 *
 * 카테고리 6개 × 390 · 1440:
 *   응답 200 · 원칙 카드 4장 · 사진 카드면 사진 4장(경로 /photos/ai/principle-<화면>-<번호>.webp · 대체 텍스트 끝 '(AI 연출 이미지)')
 *   · 안내 문장 '사진은 이해를 돕기 위한 AI 연출 이미지입니다.' 1줄 · 사진이 다 뜸 · 깨진 사진 0 · 콘솔 오류 0 · 가로 스크롤 0
 *   · 휴대폰 폭에서 사진 틀이 카드 안에 있음
 * /api/visit 은 브라우저 안에서 가로채 서버에 닿지 않는다.
 *
 * 환경변수
 *   EXPECT_PHOTO=clean,aircon      사진 카드여야 하는 화면(기본: 여섯 화면 모두). 나머지는 아이콘 카드여야 한다
 *   STATE_OUT=<파일.json>           화면마다 카드 모양 · 번호 · 제목 · 본문 · 사진 경로 · 대체 텍스트 · 안내 문장, 전·후 구역 모습을 적어 둔다
 *   STATE_COMPARE=<파일.json>       적어 둔 것과 비교: 여섯 화면의 번호 · 제목 · 본문, 청소 · 에어컨 카드 전부, 여섯 화면의 전·후 구역이 같아야 한다
 *   SHOTS=<폴더> SHOT_PREFIX=principles   원칙 구역을 <prefix>-<화면>-<폭>.webp 로 찍는다(컬비 · 줄눈 · 탄성코트 · 새집증후군)
 * 실행: BASE_URL=https://wannabhomecare.com node tests/e2e/live-principles.mjs
 */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import sharp from "sharp";

const BASE = (process.env.BASE_URL || "https://wannabhomecare.com").replace(/\/$/, "");
const SLUGS = ["clean", "aircon", "kirby", "grout", "coating", "newhome"];
const EXPECT_PHOTO = (process.env.EXPECT_PHOTO || SLUGS.join(",")).split(",").filter(Boolean);
const SHOT_SLUGS = ["kirby", "grout", "coating", "newhome"];
const AI_LEAD = "사진은 이해를 돕기 위한 AI 연출 이미지입니다.";
const SHOTS = process.env.SHOTS;
const PREFIX = process.env.SHOT_PREFIX || "principles";

const rows = [];
let failed = false;
async function check(name, fn) {
  try {
    const v = await fn();
    rows.push(`| ${name} | 통과 | ${v ?? ""} |`);
  } catch (e) {
    failed = true;
    rows.push(`| ${name} | 실패 | ${String(e?.message ?? e).split("\n")[0].slice(0, 240)} |`);
  }
}

const state = {};
const browser = await chromium.launch();
try {
  for (const width of [390, 1440]) {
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
    for (const slug of SLUGS) {
      const page = await ctx.newPage();
      const errors = [];
      const bad = [];
      page.on("pageerror", (e) => errors.push(String(e).slice(0, 140)));
      page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 140)));
      page.on("response", (r) => r.request().resourceType() === "image" && r.status() >= 400 && bad.push(r.status()));
      const photo = EXPECT_PHOTO.includes(slug);
      await check(`${width} /${slug}: 원칙 카드 ${photo ? "사진 4장 · 안내 문장" : "아이콘 4개"}`, async () => {
        const res = await page.goto(`${BASE}/${slug}?pr=${Date.now()}`, { waitUntil: "load" });
        assert.equal(res?.status(), 200, "응답");
        const sec = page.locator("#principles");
        await sec.scrollIntoViewIfNeeded();
        const cards = sec.locator("[data-principle-card]");
        await cards.first().waitFor({ timeout: 10000 });
        if (photo) {
          await page.waitForFunction(
            () => {
              const imgs = [...document.querySelectorAll("#principles [data-principle-card] img")];
              return imgs.length === 4 && imgs.every((i) => i.complete && i.naturalWidth > 0);
            },
            null,
            { timeout: 20000 },
          );
        }
        const info = await sec.evaluate((s) => {
          const clean = (t) => (t || "").replace(/\s+/g, " ").trim();
          const cards = [...s.querySelectorAll("[data-principle-card]")].map((c) => {
            const img = c.querySelector("img");
            const h3 = c.querySelector("h3");
            const num = h3?.querySelector("span.mr-2");
            const box = c.getBoundingClientRect();
            const frame = c.firstElementChild?.getBoundingClientRect();
            return {
              mode: c.getAttribute("data-principle-card"),
              num: num ? clean(num.textContent) : null,
              title: clean(h3?.textContent).replace(/^\d{2}\s*/, ""),
              body: clean(c.querySelector("p")?.textContent),
              src: img ? decodeURIComponent(new URL(img.getAttribute("src"), location.href).searchParams.get("url") || img.getAttribute("src")) : null,
              alt: img?.alt ?? null,
              focus: img?.style.objectPosition || null,
              inside: frame ? frame.left >= box.left - 0.5 && frame.right <= box.right + 0.5 : true,
            };
          });
          return { title: clean(s.querySelector("#principles-title")?.textContent), lead: clean(s.querySelector("#principles-title")?.parentElement?.querySelector("p")?.textContent), text: clean(s.textContent), cards };
        });
        assert.equal(info.cards.length, 4, "카드 수");
        const leadCount = info.text.split(AI_LEAD).length - 1;
        if (photo) {
          assert.deepEqual(info.cards.map((c) => c.mode), ["photo", "photo", "photo", "photo"]);
          info.cards.forEach((c, i) => {
            assert.equal(c.src, `/photos/ai/principle-${slug}-${i + 1}.webp`, `${i + 1}번 사진 경로`);
            assert.ok(c.alt?.endsWith("(AI 연출 이미지)"), `${i + 1}번 대체 텍스트: ${c.alt}`);
            assert.ok(c.inside, `${i + 1}번 사진 틀이 카드 밖`);
          });
          assert.equal(leadCount, 1, `안내 문장 ${leadCount}줄`);
        } else {
          assert.deepEqual(info.cards.map((c) => c.mode), ["icon", "icon", "icon", "icon"]);
          assert.equal(leadCount, 0, "아이콘 카드에 AI 안내");
        }
        const ba = await page.evaluate(() => {
          const sec = document.querySelector("#before-after");
          if (!sec) return null;
          const t = (sel) => [...sec.querySelectorAll(sel)].map((e) => e.textContent.replace(/\s+/g, " ").trim());
          return {
            title: t("#ba-title")[0],
            tabs: t("[role=tab]"),
            pairs: [...sec.querySelectorAll("[data-ba-pair]")].map((e) => e.getAttribute("data-ba-pair")),
            note: t("[data-ba-note]")[0],
          };
        });
        state[`${slug}@${width}`] = { principles: info, beforeAfter: ba };
        if (SHOTS && SHOT_SLUGS.includes(slug)) {
          mkdirSync(SHOTS, { recursive: true });
          const hide = await page.addStyleTag({ content: "header, .sticky, .fixed { visibility: hidden !important; }" });
          await page.waitForTimeout(600);
          const png = await sec.screenshot({ animations: "disabled" });
          await sharp(png).webp({ quality: 80 }).toFile(path.join(SHOTS, `${PREFIX}-${slug}-${width}.webp`));
          await hide.evaluate((el) => el.remove());
        }
        // 늦게 불러오는 사진까지: 끝까지 내렸다가 센다
        await page.evaluate(async () => {
          for (let y = 0; y < document.body.scrollHeight; y += 600) {
            window.scrollTo(0, y);
            await new Promise((r) => setTimeout(r, 100));
          }
        });
        await page.waitForTimeout(1000);
        const broken = await page.evaluate(() => [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.getAttribute("src")).length);
        const hscroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert.equal(broken, 0, "깨진 사진");
        assert.equal(bad.length, 0, `사진 응답 오류 ${bad.join(",")}`);
        assert.equal(hscroll <= 0, true, `가로 스크롤 ${hscroll}`);
        assert.equal(errors.length, 0, errors.slice(0, 2).join(" / "));
        const nums = info.cards.map((c) => c.num).filter(Boolean);
        return `${info.cards.map((c) => c.mode).join(" ")}${nums.length ? ` · 번호 ${nums.join(" ")}` : ""} · 안내 ${leadCount}줄 · 깨진 사진 0 · 콘솔 오류 0`;
      });
      await page.close();
    }
    await ctx.close();
  }
} finally {
  await browser.close();
}

if (process.env.STATE_OUT) writeFileSync(process.env.STATE_OUT, `${JSON.stringify(state, null, 1)}\n`);
if (process.env.STATE_COMPARE) {
  const before = JSON.parse(readFileSync(process.env.STATE_COMPARE, "utf8"));
  const pick = (s) => ({ title: s.principles.title, cards: s.principles.cards.map((c) => ({ num: c.num, title: c.title, body: c.body })) });
  for (const key of Object.keys(before)) {
    const [slug] = key.split("@");
    await check(`${key}: 원칙 제목 · 번호 · 카드 제목 · 본문이 시작 때와 같다`, async () => {
      assert.deepEqual(pick(state[key]), pick(before[key]));
      return "같음";
    });
    if (slug === "clean" || slug === "aircon") {
      await check(`${key}: 청소 · 에어컨 원칙 카드(사진 · 대체 텍스트 · 안내)가 시작 때와 같다`, async () => {
        const strip = (s) => ({ ...s.principles, cards: s.principles.cards.map((c) => ({ ...c, inside: undefined })) });
        assert.deepEqual(strip(state[key]), strip(before[key]));
        return "같음";
      });
    }
    await check(`${key}: 전·후 구역이 시작 때와 같다`, async () => {
      assert.deepEqual(state[key].beforeAfter, before[key].beforeAfter);
      return state[key].beforeAfter ? `${state[key].beforeAfter.pairs.join(",")}` : "구역 없음(그대로)";
    });
  }
}

console.log(`\n원칙 카드(${BASE}, 읽기만 · 사진 카드여야 하는 화면: ${EXPECT_PHOTO.join(", ")})\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
process.exit(failed ? 1 : 0);
