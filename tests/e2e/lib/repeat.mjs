/**
 * '연달아 저장' 시험 도구(Phase 4c 보완 1, 2026-12-05).
 *
 * 관리자에서 저장한 뒤 칸 · 단추가 꺼진 채 남는 문제(Next 16.2.6 라우터가 저장 함수가 보낸 새 화면을 적용하지 않고
 * 기다리기만 하는 때가 있다 — src/components/admin/useSaving.ts)를 화면마다 확인한다.
 *
 * 동작 하나 = 값을 바꿔 저장 → 누른 때부터 5초 안에
 *   ① 그 칸 · 단추가 다시 눌리는 상태(ready)
 *   ② 저장한 값이 새로 고침 없이 화면에 보임(shown)
 *   ③ 저장한 값이 DB 에 있음(saved, 'e2e:' 키 · 시험 표시 줄만 읽는다)
 * 이것을 같은 화면에서 4번 연달아 한다. 마지막에 새로 고쳐 값이 남아 있는지 본다.
 * 5초 안에 안 되면 '실패'로 적고, 그 때의 화면 상태를 적는다. 그 뒤 20초까지 풀리는지 더 보고(풀린 시각을 적는다),
 * 그래도 그대로면 새로 고쳐서 다음 번을 이어 간다.
 *
 * 결과는 표로 찍고, E2E_REPEAT_OUT=<파일> 이 있으면 JSON 한 줄씩 덧붙인다(tests/e2e/repeat-3x.mjs 가 3번을 모은다).
 */
import { appendFileSync } from "node:fs";
import sharp from "sharp";

export const LIMIT_MS = 5000;
const WATCH_MS = 20000;
export const REPS = 4;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 코드로 만든 단색 그림(고객 사진이 아니다) */
export async function solidPng(width, height, [r, g, b], name = "e2e.png") {
  const buffer = await sharp({ create: { width, height, channels: 3, background: { r, g, b } } }).png().toBuffer();
  return { name, mimeType: "image/png", buffer };
}

/** 관리자 화면 본문의 첫 단추 · 입력칸이 React 에 연결될 때까지(연결 전에 고르거나 누르면 화면이 받지 못한다) */
export async function hydrated(page, selector = "main button, main input, main select, main a") {
  await page.waitForFunction(
    (sel) => {
      // 모든 관리자 화면 맨 위의 빨간 띠(Phase 4h, AdminShell)는 화면 본문보다 먼저 연결된다 — 띠 안의 단추는 세지 않는다
      const el = [...document.querySelectorAll(sel)].find((e) => !e.closest("[data-admin-banners]"));
      return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps$"));
    },
    selector,
    { timeout: 15000 },
  );
}
/** 주소를 열고 React 연결까지 기다린다 */
export async function open(page, url) {
  await page.goto(url, { waitUntil: "load" });
  await hydrated(page);
}
/** 새로 고치고 React 연결까지 기다린다 */
export async function reload(page) {
  await page.reload({ waitUntil: "load" });
  await hydrated(page);
}

export async function login(page, base, password) {
  await page.goto(`${base}/admin/login`);
  await page.locator("#password").fill(password);
  await page.getByRole("button").first().click();
  await page.waitForURL((u) => !u.pathname.startsWith("/admin/login"), { timeout: 15000 });
}

/** 로케이터가 있고 눌리는 상태인지(기다리지 않는다) */
export async function enabled(locator) {
  try {
    if ((await locator.count()) === 0) return false;
    return await locator.first().isEnabled({ timeout: 200 });
  } catch {
    return false;
  }
}
export async function present(locator) {
  try {
    return (await locator.count()) > 0 && (await locator.first().isVisible());
  } catch {
    return false;
  }
}
export async function text(locator) {
  try {
    if ((await locator.count()) === 0) return "";
    return ((await locator.first().innerText({ timeout: 200 })) ?? "").replace(/\s+/g, " ").trim();
  } catch {
    return "";
  }
}

/**
 * 시험 파일 하나의 기록.
 * file: 시험 파일 이름. 동작마다 rep 결과를 모아 표 · JSON 으로 낸다.
 */
export function recorder(file) {
  const actions = new Map(); // name → { screen, part, reps: [], reload: null, note }
  const rows = [];
  let failed = false;
  /** 지금 하는 동작(콘솔 오류에 함께 적는다) */
  const now = { current: "시작", t0: Date.now() };
  const fail = () => (failed = true);

  function action(screen, name, part) {
    const k = `${screen}::${name}`;
    if (!actions.has(k)) actions.set(k, { screen, name, part, reps: [], reload: null, note: "" });
    return actions.get(k);
  }

  /**
   * 한 번 하기.
   * spec: { click, ready, shown, saved?, state, recover? }
   *  - click: 누르기(시간은 누르기 직전부터 잰다)
   *  - ready · shown · saved: true/false 를 돌려주는 함수(기다리지 않는다)
   *  - state: 실패 때 화면 상태를 짧게 적는 함수
   *  - recover: 실패 뒤 다음 번을 이어 가기 위한 준비(기본: 새로 고침)
   */
  async function once(page, a, spec) {
    const t0 = Date.now();
    now.current = `${a.name} ${a.reps.length + 1}번째`;
    now.t0 = t0;
    await spec.click();
    const check = async () => {
      const r = await spec.ready();
      const s = await spec.shown();
      const d = spec.saved ? await spec.saved() : true;
      return { ready: r, shown: s, saved: d };
    };
    let last = await check();
    while (!(last.ready && last.shown && last.saved) && Date.now() - t0 < LIMIT_MS) {
      await sleep(100);
      last = await check();
    }
    const ms = Date.now() - t0;
    if (last.ready && last.shown && last.saved) {
      a.reps.push({ ok: true, ms });
      return true;
    }
    fail();
    const state = (await spec.state().catch((e) => `상태 읽기 실패: ${e.message}`)) || "";
    const miss = [!last.ready && "다시 눌리지 않음", !last.shown && "화면에 값이 안 보임", !last.saved && "DB 에 없음"].filter(Boolean).join(" · ");
    let recoveredMs = null;
    while (Date.now() - t0 < WATCH_MS) {
      await sleep(250);
      const c = await check();
      if (c.ready && c.shown && c.saved) {
        recoveredMs = Date.now() - t0;
        break;
      }
    }
    a.reps.push({ ok: false, ms: null, miss, state, recoveredMs });
    if (recoveredMs === null) {
      if (spec.recover) await spec.recover();
      else await reload(page);
    }
    return false;
  }

  /** 한 동작을 한 번(여러 동작을 돌아가며 4바퀴 할 때). make() 는 spec 을 돌려준다. 성공하면 true */
  async function step(page, screen, name, part, make) {
    const a = action(screen, name, part);
    try {
      const spec = await make();
      return await once(page, a, spec);
    } catch (e) {
      fail();
      a.reps.push({ ok: false, ms: null, miss: "시험 진행 오류", state: String(e?.message ?? e).replace(/\s+/g, " ").slice(0, 200), recoveredMs: null });
      await reload(page).catch(() => {});
      return false;
    }
  }

  /** 같은 동작을 REPS 번 연달아. each(i) 는 i 번째 spec 을 돌려준다(값을 바꿔 가며) */
  async function repeat(page, screen, name, part, each) {
    for (let i = 0; i < REPS; i++) await step(page, screen, name, part, () => each(i));
    return action(screen, name, part);
  }

  /** 새로 고친 뒤 마지막 값이 남아 있는지 */
  async function afterReload(page, name, fn) {
    const a = [...actions.values()].filter((x) => x.name === name).at(-1);
    try {
      await reload(page);
      const v = await fn();
      if (a) a.reload = v === true ? "남아 있음" : `다름: ${v}`;
      if (v !== true) fail();
    } catch (e) {
      fail();
      if (a) a.reload = `확인 실패: ${String(e?.message ?? e).slice(0, 120)}`;
    }
  }

  /** 화면에 없는 동작(이유를 적는다) */
  function absent(screen, name, part, why) {
    const a = action(screen, name, part);
    a.note = `없음 — ${why}`;
  }

  async function check(name, fn) {
    try {
      rows.push(`| ${name} | 통과 | ${(await fn()) ?? ""} |`);
    } catch (e) {
      fail();
      rows.push(`| ${name} | 실패 | ${String(e?.message ?? e).replace(/\s+/g, " ").replace(/\|/g, "\\|").slice(0, 300)} |`);
    }
  }

  function report(title) {
    const out = [];
    for (const a of actions.values()) {
      if (a.note) {
        out.push(`| ${a.screen} | ${a.name} | ${a.part} | - | ${a.note} |`);
        continue;
      }
      const bad = a.reps.filter((r) => !r.ok);
      const times = a.reps.filter((r) => r.ok).map((r) => r.ms);
      const detail = bad.length
        ? bad.map((r) => `${r.miss}${r.state ? ` (${r.state})` : ""}${r.recoveredMs ? ` → ${(r.recoveredMs / 1000).toFixed(1)}초에 풀림` : r.miss === "시험 진행 오류" ? "" : " → 20초까지 그대로"}`).join(" / ")
        : `가장 늦은 ${Math.max(...times)}ms`;
      out.push(`| ${a.screen} | ${a.name} | ${a.part} | ${a.reps.length - bad.length}/${a.reps.length} | ${detail.replace(/\|/g, "\\|")}${a.reload ? ` · 새로 고친 뒤 ${a.reload}` : ""} |`);
    }
    console.log(`\n${title}\n| 화면 | 동작 | 부품 | 5초 안 | 값 |\n| --- | --- | --- | --- | --- |\n${out.join("\n")}`);
    if (rows.length) console.log(`\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
    const target = process.env.E2E_REPEAT_OUT;
    if (target) {
      for (const a of actions.values()) {
        appendFileSync(target, `${JSON.stringify({ file, screen: a.screen, name: a.name, part: a.part, note: a.note, reload: a.reload, reps: a.reps })}\n`);
      }
      appendFileSync(target, `${JSON.stringify({ file, checks: rows })}\n`);
    }
    return failed;
  }

  /** 콘솔 오류 모으기: 오류마다 그때 하던 동작과 누른 뒤 시간을 함께 적는다 */
  function watchErrors(page, errors, tag = "") {
    const at = () => ` @${now.current} +${Date.now() - now.t0}ms`;
    page.on("pageerror", (e) => errors.push(`${tag}pageerror ${String(e).slice(0, 200)}${at()}`));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(`${tag}console ${m.text().slice(0, 200)}${m.location()?.url ? ` [${m.location().url.slice(0, 240)}]` : ""}${at()}`);
    });
  }

  return { repeat, step, afterReload, absent, check, report, fail, actions, watchErrors };
}

/**
 * 저장 중 표시와 두 번 누르기(그대로여야 하는 것): 저장 요청을 1.5초 늦추고 단추를 두 번 누른다.
 * 저장 중에는 단추가 꺼져 있고 글자가 busyLabel 이어야 하며, 서버로 간 저장 요청은 1번이어야 한다.
 * 끝나면 단추가 다시 눌리는지(늦춘 시간 + 5초 안)도 본다. idleLabel 을 주면 그 글자로 돌아오는지를 본다.
 */
export async function doubleClickOnce(page, button, busyLabel, { delay = 1500, idleLabel = null } = {}) {
  const path = new URL(page.url()).pathname;
  let posts = 0;
  const match = (url) => url.pathname === path;
  const handler = async (route) => {
    const req = route.request();
    if (req.method() === "POST" && req.headers()["next-action"]) {
      posts += 1;
      await sleep(delay);
    }
    await route.continue();
  };
  await page.route(match, handler);
  try {
    await button.dblclick();
    await sleep(300);
    const during = { disabled: !(await enabled(button)), label: await text(button) };
    // idleLabel 이 있으면(저장 뒤 입력칸이 비어 단추가 꺼지는 화면) 글자가 돌아오는지만 본다
    const done = async () => (idleLabel ? (await text(button)) === idleLabel : enabled(button));
    const t0 = Date.now();
    while (!(await done()) && Date.now() - t0 < delay + 5000) await sleep(100);
    const after = { enabled: await done(), label: await text(button) };
    if (!during.disabled || during.label !== busyLabel) throw new Error(`저장 중 표시가 다름: 꺼짐 ${during.disabled} · '${during.label}'`);
    if (posts !== 1) throw new Error(`저장 요청 ${posts}번`);
    if (!after.enabled) throw new Error(`끝난 뒤 단추가 꺼진 채: '${after.label}'`);
    return `저장 중 꺼짐 · '${during.label}' · 저장 요청 ${posts}번 · 끝난 뒤 '${after.label}'`;
  } finally {
    await page.unroute(match, handler);
  }
}
