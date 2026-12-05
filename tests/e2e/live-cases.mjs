/**
 * 작업 사례(Phase 4c 5단계) — 실제 주소 확인. 읽기만 한다(값을 쓰지 않는다. 화면 열기는 fetch 라 방문 숫자도 늘지 않는다).
 *
 * 공개 사례가 0건이면: /cases · 글 주소 404, 공개 화면에 작업 사례 링크 · 카테고리 구역 · 카드 0, 사이트맵에 없음
 * 공개 사례가 있으면: /cases 200, 푸터 링크, 사례가 있는 서비스의 카테고리 구역, 사이트맵에 목록과 글
 * 늘: 시험 표시 줄(is_test) 0 · 시험 줄의 사진 0 · 어느 줄에도 없는 사진 0 (서버 키로 읽기만)
 * 캐시를 피하는 쿼리(?t=)로도 한 번 더 연다.
 *
 * 실행: BASE_URL=https://wannabhomecare.com node --env-file=.env.local tests/e2e/live-cases.mjs
 */
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { adminClient, caseState } from "./lib/isolation.mjs";

const BASE = (process.env.BASE_URL || "https://wannabhomecare.com").replace(/\/$/, "");
const PAGES = ["/", "/clean", "/aircon", "/kirby", "/grout", "/coating", "/newhome", "/privacy", "/terms"];
const rows = [];
let failed = false;
async function check(name, fn) {
  try {
    rows.push(`| ${name} | 통과 | ${(await fn()) ?? ""} |`);
  } catch (e) {
    failed = true;
    rows.push(`| ${name} | 실패 | ${String(e?.message ?? e).replace(/\s*\n\s*/g, " ⏎ ").replace(/\|/g, "\\|").slice(0, 500)} |`);
  }
}
async function get(path, bust = false) {
  const url = `${BASE}${path}${bust ? `${path.includes("?") ? "&" : "?"}t=${Date.now()}` : ""}`;
  const r = await fetch(url, { redirect: "manual", cache: "no-store" });
  return { status: r.status, html: await r.text() };
}
const footerOf = (html) => html.match(/<footer[\s\S]*?<\/footer>/)?.[0] ?? "";

// 공개 키로 읽는다(사이트와 같은 방법: 공개된 실제 사례만)
const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const { data: published, error } = await anon.from("cases").select("no, service, updated_at").eq("published", true).eq("is_test", false);
if (error) {
  console.error(`공개 사례 읽기 실패: ${error.message}`);
  process.exit(1);
}
const services = new Set(published.map((c) => c.service));

await check("DB: 시험 표시 줄 0 · 시험 사진 0 · 주인 없는 사진 0(서버 키로 읽기만)", async () => {
  const st = await caseState(adminClient());
  assert.equal(st.testRows, 0, `시험 줄 ${st.testRows}`);
  assert.equal(st.testFiles, 0, `시험 사진 ${st.testFiles}`);
  assert.equal(st.strayFiles, 0, `주인 없는 사진 ${st.strayFiles}(${st.strayFolders.join(", ")})`);
  return `실제 줄 ${st.realRows}(공개 ${published.length}) · 실제 사진 ${st.realFiles}`;
});

if (published.length === 0) {
  await check("공개 사례 0건: /cases · 글 주소 404(캐시 피하는 쿼리 포함)", async () => {
    for (const bust of [false, true]) {
      assert.equal((await get("/cases", bust)).status, 404, `/cases${bust ? "?t=" : ""}`);
      assert.equal((await get("/cases?service=clean", bust)).status, 404);
      for (const no of [1, 2, 3]) assert.equal((await get(`/cases/${no}`, bust)).status, 404, `/cases/${no}`);
    }
    return "/cases · /cases?service=clean · /cases/1 · /2 · /3 모두 404";
  });
  await check("공개 사례 0건: 공개 화면 9개에 링크 · 구역 · 카드 0(캐시 피하는 쿼리 포함)", async () => {
    for (const p of PAGES) {
      for (const bust of [false, true]) {
        const r = await get(p, bust);
        assert.equal(r.status, 200, `${p} ${r.status}`);
        assert.ok(!r.html.includes('href="/cases'), `${p} 에 작업 사례 링크`);
        assert.ok(!r.html.includes("data-recent-cases") && !r.html.includes("data-case-card"), `${p} 에 사례 구역 · 카드`);
      }
    }
    return `${PAGES.join(" ")} · 각각 그대로 · ?t= 로 한 번 더`;
  });
  await check("공개 사례 0건: 사이트맵 · 404 화면에 없음", async () => {
    for (const bust of [false, true]) assert.ok(!(await get("/sitemap.xml", bust)).html.includes("/cases"), "사이트맵에 /cases");
    const nf = await get(`/no-such-page-${Date.now()}`);
    assert.equal(nf.status, 404);
    assert.ok(!nf.html.includes('href="/cases'));
    return "사이트맵 /cases 0 · 404 화면 링크 0";
  });
} else {
  await check(`공개 사례 ${published.length}건: /cases 200 · 푸터 링크 · 카테고리 구역 · 사이트맵`, async () => {
    assert.equal((await get("/cases", true)).status, 200);
    for (const p of ["/", "/privacy"]) assert.ok(footerOf((await get(p, true)).html).includes('href="/cases"'), `${p} 푸터 링크`);
    for (const s of ["clean", "aircon", "kirby", "grout", "coating", "newhome"]) {
      const has = (await get(`/${s}`, true)).html.includes("data-recent-cases");
      assert.equal(has, services.has(s), `/${s} 구역 ${has ? "있음" : "없음"}`);
    }
    const sm = (await get("/sitemap.xml", true)).html;
    for (const c of published) assert.ok(sm.includes(`/cases/${c.no}</loc>`), `사이트맵에 /cases/${c.no}`);
    return `서비스 ${[...services].join(" · ")} 의 구역만 있음 · 사이트맵 글 ${published.length}개`;
  });
}

console.log(`\n작업 사례 · 실제 주소(${BASE}, 읽기만)\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |\n${rows.join("\n")}`);
process.exit(failed ? 1 : 0);
