/**
 * Phase 4c 보완 1 — '연달아 저장': 대시보드 [시험 보내기] · 견적 상세 [이 신청 삭제] · [다시 보내기].
 * - [시험 보내기](SyncTestButton): 격리 서버는 시트 · 메일을 끈다(SYNC_DISABLED · SITE_CONTENT_NS). 보내는 것은 없고 '설정 전'이 나온다.
 *   누른 뒤 5초 안에 단추가 다시 눌리고 결과가 보이는지만 본다. 4번 연달아.
 * - [이 신청 삭제](ConfirmButton → 목록으로 보냄): 시험 견적 4줄(휴대폰 010-0000-0000, 공개 목록에 안 보임)을 서버 키로 넣고
 *   상세에서 하나씩 지운다. 보낸 목록 화면이 5초 안에 뜨고 그 줄이 없는지 본다. 다음 줄은 목록의 링크로 연다.
 * - [다시 보내기](ResyncButton): 시트 · 메일이 '실패'인 견적에만 보인다. 설정 전(실제 주소)과 격리 서버(꺼 둠)에서는 '실패'가 생기지 않아 화면에 없다.
 * 끝나면(실패해도) 시험 견적을 지운다.
 */
import { chromium } from "playwright";
import { adminClient, assertWriteTarget, newTestQuoteCount, TEST_PHONE, testQuoteIds } from "./lib/isolation.mjs";
import { doubleClickOnce, enabled, login, open, present, recorder, text } from "./lib/repeat.mjs";

const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
await assertWriteTarget(BASE);
const PW = process.env.ADMIN_PASSWORD;
if (!PW) {
  console.error("ADMIN_PASSWORD 가 없어 멈춤");
  process.exit(2);
}
const sb = adminClient();
// 시험 전부터 있던 시험 번호 줄(사람이 넣은 시험 접수)은 세지도 지우지도 않는다(Phase 4h)
const KEEP = await testQuoteIds(sb);
const rec = recorder("admin-repeat-requests");

const ids = [];
for (let i = 0; i < 4; i++) {
  const { data, error } = await sb
    .from("quote_requests")
    .insert({
      service: "clean",
      clean_type: "입주청소",
      area: "20평",
      sido: "서울",
      sigungu: "중구",
      address_detail: "시험 주소",
      preferred_date: "12월 20일",
      customer_name: `시험반복${i + 1}`,
      phone: TEST_PHONE,
      message: "시험 요청 내용",
      consent_at: new Date().toISOString(),
      visible_on_board: false,
      created_at: new Date(Date.now() - (10 + i) * 60_000).toISOString(),
    })
    .select("id")
    .single();
  if (error || !data) {
    console.error(`시험 견적을 넣지 못했습니다: ${error?.message}`);
    await sb.from("quote_requests").delete().in("id", ids);
    process.exit(1);
  }
  ids.push(data.id);
}

const browser = await chromium.launch();
const errors = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  rec.watchErrors(page, errors);
  page.on("dialog", (d) => d.accept());
  await login(page, BASE, PW);

  // ---------- 대시보드 [시험 보내기] ----------
  await open(page, `${BASE}/admin`);
  const btn = page.locator("[data-sync-test]");
  const result = page.locator("[data-sync-test-result]");
  await rec.repeat(page, "대시보드", "시험 보내기", "SyncTestButton", async () => {
    return {
      click: () => btn.click(),
      ready: async () => (await enabled(btn)) && (await text(btn)) === "시험 보내기",
      shown: async () => (await present(result)) && (await text(result)).includes("설정 전"),
      state: async () => `단추 '${await text(btn)}'${(await enabled(btn)) ? "" : " · 꺼짐"} · 결과 '${await text(result)}'`,
    };
  });

  await rec.check("시험 보내기: 저장 중 표시 · 두 번 눌러도 한 번 보냄", () => doubleClickOnce(page, btn, "보내는 중…"));

  // ---------- 견적 상세 [이 신청 삭제] → 목록 ----------
  await open(page, `${BASE}/admin/requests/${ids[0]}`);
  await rec.repeat(page, "견적 상세", "이 신청 삭제(목록으로 보냄)", "ConfirmButton", async (i) => {
    const id = ids[i];
    if (!page.url().endsWith(`/admin/requests/${id}`)) {
      // 목록에서 그 줄의 링크로 연다(새로 고치지 않는다)
      const link = page.locator(`[data-request-row="${id}"] a[href="/admin/requests/${id}"]`).first();
      if ((await link.count()) > 0) await link.click();
      else await open(page, `${BASE}/admin/requests/${id}`);
      await page.waitForURL((u) => u.pathname === `/admin/requests/${id}`, { timeout: 15000 });
    }
    const del = page.getByRole("button", { name: /^(이 신청 삭제|처리 중\.\.\.)$/ });
    await del.waitFor({ timeout: 15000 });
    return {
      click: () => del.click(),
      ready: async () => new URL(page.url()).pathname === "/admin/requests" && (await present(page.getByRole("heading", { level: 1 }))),
      shown: async () => (await page.locator(`[data-request-row="${id}"]`).count()) === 0,
      saved: async () => !(await sb.from("quote_requests").select("id").eq("id", id).maybeSingle()).data,
      state: async () => `주소 ${new URL(page.url()).pathname} · 단추 '${await text(del)}'${(await enabled(del)) ? "" : " · 꺼짐"}`,
      recover: async () => open(page, `${BASE}/admin/requests`),
    };
  });
  await rec.afterReload(page, "이 신청 삭제(목록으로 보냄)", async () => {
    const left = await page.locator(ids.map((id) => `[data-request-row="${id}"]`).join(",")).count();
    return left === 0 || `시험 줄 ${left}개 보임`;
  });

  rec.absent("견적 상세 · 목록", "다시 보내기", "ResyncButton", "시트 · 메일이 '실패'인 견적에만 보인다. 실제 주소는 Phase 3 설정 전이라 '실패'가 생기지 않고, 격리 서버는 시트 · 메일을 꺼 두어 단추가 나오지 않는다");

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
  await sb.from("quote_requests").delete().in("id", ids);
  const left = await newTestQuoteCount(sb, KEEP);
  await rec.check("시험 견적 지우기", async () => {
    if (left !== 0) throw new Error(`남은 시험 행 ${left}`);
    return "남은 시험 행 0";
  });
  const failed = rec.report(`연달아 저장 — 대시보드 · 견적 상세(${BASE})`);
  process.exit(failed ? 1 : 0);
}
