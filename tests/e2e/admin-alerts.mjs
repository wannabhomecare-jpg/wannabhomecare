/**
 * Phase 4c 1단계 — 관리자 '알림 설정' 화면. Phase 4h: 모든 관리자 화면의 빨간 띠, 쉬운 안내, 기기 이름 바꾸기, 시험 알림 결과 글.
 *
 * 격리된 로컬 e2e 서버(SITE_CONTENT_NS=e2e)에서만 돈다(npm run test:e2e). 그 서버는
 *  - 알림을 보내지 않고(src/lib/push/config.ts), 알림 받는 기기를 서버 메모리에만 둔다(실제 DB 에 남지 않음)
 *  - '아침 요약' 설정은 'e2e:alerts' 에만 쓴다
 * 헤드리스 Chromium 은 실제 푸시 서비스에 구독할 수 없어, PushManager 의 구독만 가짜로 바꾼다
 * (서비스 워커 등록 · 권한 · 저장은 실제로 한다). 가짜 구독 주소는 허용 목록(fcm.googleapis.com) 모양이다.
 *
 *   ALERTS_EXPECT=off  설정 전(프리뷰 · 로컬) 화면만 확인한다. 값을 쓰지 않는다. 격리가 아닌 로컬 서버에서 돈다.
 *   E2E_SHOTS=<폴더>    상태마다 390 · 1440 캡처를 남긴다(시험 행 · 실제 문의는 찍지 않는다)
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";
import { adminClient, assertWriteTarget, nsKey, refuseReason } from "./lib/isolation.mjs";

const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
const OFF_ONLY = process.env.ALERTS_EXPECT === "off";
if (OFF_ONLY) {
  const why = refuseReason(BASE);
  if (why) {
    console.error(why);
    process.exit(2);
  }
} else {
  await assertWriteTarget(BASE);
}
const PW = process.env.ADMIN_PASSWORD;
const SHOTS = process.env.E2E_SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const UA = {
  android:
    "Mozilla/5.0 (Linux; Android 15; SM-S928N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  iphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  kakao:
    "Mozilla/5.0 (Linux; Android 15; SM-S928N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 KAKAOTALK 10.9.0",
};

/** 가짜 구독(헤드리스 Chromium 은 실제 푸시 서비스에 붙지 못한다). 주소는 매번 다르다 */
const fakePush = () => {
  const id = Math.random().toString(36).slice(2);
  const sub = {
    endpoint: `https://fcm.googleapis.com/fcm/send/e2e-${id}`,
    expirationTime: null,
    toJSON() {
      return { endpoint: this.endpoint, expirationTime: null, keys: { p256dh: "B".repeat(87), auth: "A".repeat(22) } };
    },
    async unsubscribe() {
      localStorage.removeItem("e2e-push-sub");
      return true;
    },
  };
  const restore = () => {
    const saved = localStorage.getItem("e2e-push-sub");
    if (saved) sub.endpoint = saved;
    return saved ? sub : null;
  };
  PushManager.prototype.getSubscription = async function () {
    return restore();
  };
  PushManager.prototype.subscribe = async function (opts) {
    if (!opts || opts.userVisibleOnly !== true) throw new Error("userVisibleOnly 가 true 여야 한다");
    localStorage.setItem("e2e-push-sub", sub.endpoint);
    return sub;
  };
};
const noPush = () => {
  delete window.PushManager;
};
const deniedPermission = () => {
  Object.defineProperty(Notification, "permission", { get: () => "denied" });
};

const rows = [];
let failed = false;
async function check(name, fn) {
  try {
    rows.push(`| ${name} | 통과 | ${(await fn()) ?? ""} |`);
  } catch (e) {
    failed = true;
    rows.push(`| ${name} | 실패 | ${String(e.message || e).replace(/\s+/g, " ").slice(0, 300)} |`);
  }
}

// 헤드리스 셸(기본)은 Notification.permission 을 늘 'denied' 로 알려 준다. 새 헤드리스(channel: "chromium")는 권한을 제대로 준다
const browser = await chromium.launch({ channel: "chromium" });
const errors = [];
const axeIssues = [];

async function open({ width, ua, init = [], grant = true }) {
  const ctx = await browser.newContext({
    viewport: { width, height: width < 600 ? 844 : 900 },
    ...(ua ? { userAgent: ua } : {}),
    ...(width < 600 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
    reducedMotion: "reduce",
  });
  if (grant) await ctx.grantPermissions(["notifications"], { origin: BASE });
  for (const f of init) await ctx.addInitScript(f);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${width} ${String(e).slice(0, 160)}`));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`${width} console ${m.text().slice(0, 160)}`);
  });
  page.on("dialog", (d) => d.accept());
  await page.goto(`${BASE}/admin/login`);
  await page.locator("#password").fill(PW);
  await page.getByRole("button").first().click();
  await page.waitForURL((u) => !u.pathname.startsWith("/admin/login"), { timeout: 15000 });
  return { ctx, page };
}

async function gotoAlerts(page) {
  await page.goto(`${BASE}/admin/alerts`, { waitUntil: "load" });
  await page.waitForFunction(() => {
    const s = document.querySelector("[data-alert-state]")?.getAttribute("data-alert-state");
    return s && s !== "확인하는 중";
  }, null, { timeout: 15000 });
}

const state = (page) => page.locator("[data-alert-state]").getAttribute("data-alert-state");

/** 빨간 띠를 확인할 관리자 화면(Phase 4h: 모든 관리자 화면 맨 위) */
const ADMIN_PAGES = ["/admin", "/admin/requests", "/admin/live-board", "/admin/alerts", "/admin/instagram", "/admin/pixel", "/admin/hero"];

async function shot(page, name) {
  if (!SHOTS) return;
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

async function axe(page, label) {
  const r = await new AxeBuilder({ page }).analyze();
  for (const v of r.violations) {
    if (v.impact === "serious" || v.impact === "critical") axeIssues.push(`${label} ${v.id}(${v.nodes.length}) ${v.nodes[0]?.target?.join(" ")}`);
  }
}

const sb = adminClient();
const realDevices = async () => {
  const { count, error } = await sb.from("admin_push_subscriptions").select("id", { count: "exact", head: true });
  if (error) throw new Error(`기기 표 읽기 실패: ${error.message}`);
  return count ?? 0;
};
const realBefore = await realDevices();

try {
  if (OFF_ONLY) {
    for (const width of [390, 1440]) {
      await check(`설정 전 화면 ${width}`, async () => {
        const { ctx, page } = await open({ width, ua: width < 600 ? UA.android : undefined, init: [fakePush] });
        await gotoAlerts(page);
        assert.equal(await state(page), "설정 전");
        await page.getByText("이 주소에서는 알림을 쓸 수 없습니다(설정 전).").waitFor();
        assert.equal(await page.getByRole("button", { name: "이 휴대폰에서 알림 받기" }).isDisabled(), true);
        assert.equal(await page.getByRole("button", { name: "시험 알림 보내기" }).isDisabled(), true);
        assert.equal(await page.getByRole("switch").isDisabled(), true);
        assert.equal(await page.locator("[data-device]").count(), 0);
        const reg = await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length);
        assert.equal(reg, 0, "서비스 워커가 등록되면 안 된다");
        await shot(page, `alerts-unconfigured-${width}`);
        await axe(page, `설정 전 ${width}`);
        await ctx.close();
        return "버튼 3개 · 스위치 꺼짐, 기기 목록 없음, 서비스 워커 0";
      });
    }
  } else {
    for (const width of [1440, 390]) {
      const ua = width < 600 ? UA.android : undefined;
      const { ctx, page } = await open({ width, ua, init: [fakePush] });

      await check(`꺼짐 → 켜기 → 켜짐 (${width})`, async () => {
        await gotoAlerts(page);
        assert.equal(await state(page), "알림 꺼짐");
        assert.equal(await page.getByRole("heading", { name: "알림 받는 기기 0대" }).count(), 1);
        await page.getByText("알림에는 서비스 · 지역 · 평수만 나옵니다. 성함과 연락처는 알림을 눌러 들어가야 보입니다.").waitFor();
        await shot(page, `alerts-off-${width}`);
        await axe(page, `꺼짐 ${width}`);
        await page.getByRole("button", { name: "이 휴대폰에서 알림 받기" }).click();
        await page.waitForFunction(() => document.querySelector("[data-alert-state]")?.getAttribute("data-alert-state") === "알림 켜짐", null, {
          timeout: 15000,
        });
        await page.getByRole("heading", { name: "알림 받는 기기 1대" }).waitFor();
        await page.getByText("이 기기", { exact: true }).waitFor();
        // Phase 4h: 1대가 되면 맨 위 빨간 띠가 바로 사라진다(레이아웃을 새로 받음)
        await page.waitForFunction(() => !document.querySelector("[data-push-banner]"), null, { timeout: 15000 });
        const label = await page.locator("[data-device-name]").first().textContent();
        assert.match(label, width < 600 ? /^안드로이드 휴대폰/ : /^PC/);
        const scope = await page.evaluate(async () => (await navigator.serviceWorker.getRegistration("/admin"))?.scope ?? null);
        assert.equal(scope, `${BASE}/admin`);
        await shot(page, `alerts-on-${width}`);
        await axe(page, `켜짐 ${width}`);
        return `서비스 워커 범위 ${new URL(scope).pathname} · 기기 이름 '${label.replace("이 기기", "").trim()}'`;
      });

      await check(`시험 알림 보내기 (${width})`, async () => {
        await page.getByRole("button", { name: "시험 알림 보내기" }).click();
        await page.getByText("시험 서버라 실제로 보내지 않았습니다(기기 1대).").waitFor();
        return "격리 서버: 보내지 않음";
      });

      await check(`기기 이름 바꾸기 (${width})`, async () => {
        const name = width < 600 ? "팀장님 갤럭시" : "대표님 PC";
        await page.getByRole("button", { name: "이름 바꾸기" }).click();
        const input = page.locator("[data-device-name-input]");
        await input.fill("010-1234-5678");
        await page.getByRole("button", { name: "저장" }).click();
        await page.getByText("전화번호나 메일 주소는 적지 마세요.").waitFor();
        await input.fill(name);
        await page.getByRole("button", { name: "저장" }).click();
        await page.getByText("이름을 바꿨습니다.").waitFor();
        await page.locator("[data-device-name]").filter({ hasText: name }).waitFor();
        await shot(page, `alerts-renamed-${width}`);
        await page.reload();
        await gotoAlerts(page);
        await page.locator("[data-device-name]").filter({ hasText: name }).waitFor();
        return `전화번호 모양은 거절 · '${name}' 저장 · 다시 열어도 그대로`;
      });

      await check(`알림 켜는 방법 안내 (${width})`, async () => {
        const g = page.locator("[data-alert-guide]");
        assert.equal(await g.locator('[data-guide="iphone"] li').count(), 6);
        assert.equal(await g.locator('[data-guide="android"] li').count(), 3);
        const text = (await g.textContent()) ?? "";
        for (const w of ["Safari로 이 화면을 엽니다.", "홈 화면에 추가", "'워너비 관리자' 아이콘으로 엽니다.", "Chrome으로 이 화면을 엽니다.", "'허용'을 누릅니다.", "설정 › 알림", "방해 금지 모드"])
          assert.ok(text.includes(w), w);
        return "아이폰 6단계 · 안드로이드 3단계 · 알림이 오지 않을 때 4줄";
      });

      if (width === 1440) {
        await check("아침 요약 스위치: 'e2e:alerts' 에만 저장", async () => {
          const sw = page.getByRole("switch");
          assert.equal(await sw.getAttribute("aria-checked"), "true");
          await sw.click();
          await page.waitForFunction(() => document.querySelector("[role=switch]")?.getAttribute("aria-checked") === "false");
          let v = null;
          for (let i = 0; i < 20; i++) {
            v = (await sb.from("site_content").select("value").eq("key", nsKey("alerts")).maybeSingle()).data?.value;
            if (v?.morningDigest === false) break;
            await new Promise((r) => setTimeout(r, 250));
          }
          assert.deepEqual(v, { morningDigest: false });
          await page.reload();
          await gotoAlerts(page);
          assert.equal(await page.getByRole("switch").getAttribute("aria-checked"), "false");
          await page.getByRole("switch").click();
          await page.waitForFunction(() => document.querySelector("[role=switch]")?.getAttribute("aria-checked") === "true");
          const real = (await sb.from("site_content").select("key").eq("key", "alerts")).data ?? [];
          assert.equal(real.length, 0, "실제 키 'alerts' 가 생기면 안 된다");
          return "끄기 → 다시 열어도 꺼짐 → 켜기 · 실제 키 없음";
        });

        await check("기기가 1대 있으면 모든 관리자 화면에 알림 띠가 없다", async () => {
          for (const p of ADMIN_PAGES) {
            await page.goto(`${BASE}${p}`, { waitUntil: "load" });
            assert.equal(await page.locator("[data-push-banner]").count(), 0, p);
          }
          return `${ADMIN_PAGES.length}개 화면 띠 0`;
        });

        await check("견적 목록 · 상세: '휴대폰' 표시", async () => {
          await page.goto(`${BASE}/admin/requests`, { waitUntil: "load" });
          const n = await page.locator("[data-push-badge]").count();
          const rowsN = await page.locator("a[href^='/admin/requests/']").count();
          if (rowsN > 0) assert.ok(n > 0, "목록에 휴대폰 표시가 있어야 한다");
          const states = new Set(await page.locator("[data-push-badge]").evaluateAll((els) => els.map((e) => e.getAttribute("data-push-badge"))));
          // 실제 견적 줄(같은 DB)은 12/08 부터 휴대폰 알림이 실제로 나가 'sent' 일 수 있다. 격리 서버의 시험 줄은 '설정 전'이다
          for (const s of states) assert.ok(s === "unconfigured" || s === "sent", `격리 서버는 '설정 전'(실제 줄은 'sent'): ${s}`);
          return `목록 표시 ${n}개(격리 서버는 '휴대폰 설정 전')`;
        });
        await page.goto(`${BASE}/admin/alerts`);
        await gotoAlerts(page);
      }

      await check(`이 기기 알림 끄기 (${width})`, async () => {
        await page.getByRole("button", { name: "이 기기 알림 끄기" }).click();
        await page.waitForFunction(() => document.querySelector("[data-alert-state]")?.getAttribute("data-alert-state") === "알림 꺼짐", null, {
          timeout: 15000,
        });
        await page.getByRole("heading", { name: "알림 받는 기기 0대" }).waitFor();
        return "0대";
      });

      if (width === 1440) {
        await check("기기가 0대면 모든 관리자 화면 맨 위에 빨간 띠 · [알림 설정으로]", async () => {
          for (const p of ADMIN_PAGES) {
            await page.goto(`${BASE}${p}`, { waitUntil: "load" });
            const banner = page.locator("[data-push-banner]");
            await banner.getByText("지금은 견적이 들어와도 알림이 가지 않습니다. 휴대폰 알림을 켜 주세요.").waitFor();
            const link = banner.getByRole("link", { name: "알림 설정으로" });
            if (p === "/admin/alerts") assert.equal(await link.count(), 0, "알림 설정 화면에서는 단추 없음");
            else assert.equal(await link.getAttribute("href"), "/admin/alerts", p);
            const first = await page.evaluate(() => document.querySelector("main section")?.hasAttribute("data-push-banner"));
            assert.equal(first, true, `${p}: 맨 위 첫 구역이어야 한다`);
          }
          await page.goto(`${BASE}/admin/requests`, { waitUntil: "load" });
          await shot(page, "banner-push-requests-1440");
          return `${ADMIN_PAGES.length}개 화면 · 맨 위`;
        });
      }
      await ctx.close();
    }

    await check("기기 목록에서 지우기", async () => {
      const { ctx, page } = await open({ width: 1440, init: [fakePush] });
      await gotoAlerts(page);
      await page.getByRole("button", { name: "이 휴대폰에서 알림 받기" }).click();
      await page.getByRole("heading", { name: "알림 받는 기기 1대" }).waitFor();
      await page.getByRole("button", { name: "지우기" }).click();
      await page.getByRole("heading", { name: "알림 받는 기기 0대" }).waitFor();
      await page.waitForFunction(() => document.querySelector("[data-alert-state]")?.getAttribute("data-alert-state") === "알림 꺼짐");
      await ctx.close();
      return "확인 창 → 0대 · 알림 꺼짐";
    });

    for (const width of [390, 1440]) {
      await check(`아이폰 Safari(홈 화면 추가 전) 안내 ${width}`, async () => {
        const { ctx, page } = await open({ width, ua: UA.iphone, init: [noPush], grant: false });
        await gotoAlerts(page);
        assert.equal(await state(page), "이 브라우저에서는 알림을 켤 수 없습니다");
        const guide = page.locator("[data-ios-guide]");
        await guide.getByText("아이폰은 홈 화면 아이콘으로 열어야 알림을 받을 수 있습니다.").waitFor();
        assert.equal(await guide.locator("li").count(), 6);
        const text = await guide.textContent();
        for (const w of ["Safari", "공유", "홈 화면에 추가", "워너비 관리자", "이 휴대폰에서 알림 받기", "허용"]) assert.ok(text.includes(w), w);
        // 이 안내가 버튼보다 먼저 보인다
        const order = await page.evaluate(() => {
          const g = document.querySelector("[data-ios-guide]");
          const b = [...document.querySelectorAll("main button")].find((x) => x.textContent.includes("이 휴대폰에서 알림 받기"));
          return g && b ? g.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING : 0;
        });
        assert.ok(order, "아이폰 안내가 버튼보다 앞");
        assert.equal(await page.locator('[data-alert-guide] [data-guide="iphone"]').count(), 0, "아래 안내 카드에 아이폰 단계를 또 적지 않는다");
        assert.equal(await page.getByRole("button", { name: "이 휴대폰에서 알림 받기" }).isDisabled(), true);
        await shot(page, `alerts-iphone-guide-${width}`);
        await axe(page, `아이폰 안내 ${width}`);
        await ctx.close();
        return "6단계 안내(버튼보다 먼저) · 버튼 꺼짐";
      });

      await check(`알림을 못 켜는 브라우저 ${width}`, async () => {
        const { ctx, page } = await open({ width, init: [noPush], grant: false });
        await gotoAlerts(page);
        assert.equal(await state(page), "이 브라우저에서는 알림을 켤 수 없습니다");
        await page.getByText("Safari(아이폰, 홈 화면에 추가한 뒤)나 Chrome(안드로이드 · PC)에서 열어 주세요.").waitFor();
        await shot(page, `alerts-unsupported-${width}`);
        await axe(page, `못 켬 ${width}`);
        await ctx.close();
      });
    }

    await check("카카오톡 안 브라우저 390", async () => {
      const { ctx, page } = await open({ width: 390, ua: UA.kakao, init: [fakePush] });
      await gotoAlerts(page);
      assert.equal(await state(page), "이 브라우저에서는 알림을 켤 수 없습니다");
      await page.getByText("앱 안에서는 알림을 켤 수 없습니다. Safari(아이폰)나 Chrome(안드로이드)에서 열어 주세요.").waitFor();
      await shot(page, "alerts-in-app-390");
      await ctx.close();
    });

    await check("알림을 막아 둔 경우 390", async () => {
      const { ctx, page } = await open({ width: 390, ua: UA.android, init: [fakePush, deniedPermission], grant: false });
      await gotoAlerts(page);
      assert.equal(await state(page), "알림 꺼짐");
      await page.locator("[data-denied-guide]").waitFor();
      assert.equal(await page.getByRole("button", { name: "이 휴대폰에서 알림 받기" }).isDisabled(), true);
      await shot(page, "alerts-denied-390");
      await ctx.close();
    });

    await check("390: 버튼 높이 44px 이상 · 겹치지 않음", async () => {
      const { ctx, page } = await open({ width: 390, ua: UA.android, init: [fakePush] });
      await gotoAlerts(page);
      const boxes = await page.locator("main button").evaluateAll((els) =>
        els.filter((e) => e.getAttribute("role") !== "switch" && e.offsetParent).map((e) => {
          const r = e.getBoundingClientRect();
          return { t: e.textContent.trim(), x: r.x, y: r.y, w: r.width, h: r.height };
        }),
      );
      for (const b of boxes) assert.ok(b.h >= 44, `${b.t} 높이 ${b.h}`);
      for (let i = 0; i < boxes.length; i++)
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i];
          const b = boxes[j];
          const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
          assert.ok(!overlap, `${a.t} · ${b.t} 겹침`);
        }
      await ctx.close();
      return boxes.map((b) => `${b.t} ${Math.round(b.h)}px`).join(" · ");
    });
  }

  await check("실제 DB 의 알림 기기 수가 시험 전과 같다", async () => {
    const after = await realDevices();
    assert.equal(after, realBefore);
    return `${after}대`;
  });
  await check("콘솔 오류 0", async () => {
    assert.equal(errors.length, 0, errors.slice(0, 3).join(" / "));
    return "0";
  });
  await check("axe serious · critical 0", async () => {
    assert.equal(axeIssues.length, 0, axeIssues.slice(0, 3).join(" / "));
    return "0";
  });
} finally {
  await browser.close();
}

console.log("| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n" + rows.join("\n"));
process.exit(failed ? 1 : 0);
