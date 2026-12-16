/**
 * 시험 격리(Phase 2g 보완 1, 2026-12-05) — 값을 쓰는 시험의 공통 도구.
 *
 * 사이트가 열린 뒤에는 시험이 실제 주소가 읽는 값을 바꾸지 않는다. 값을 쓰는 시험은
 * SITE_CONTENT_NS=e2e 로 띄운 로컬 서버(격리 서버)에서만 돌고, site_content 는 "e2e:<키>" 만 읽고 쓴다.
 * - assertWriteTarget(주소): 실제 주소 · *.vercel.app · 로컬이 아닌 주소, 격리 서버가 아닌 곳이면 멈춘다
 * - nsKey(키): 시험이 읽고 쓰는 키("e2e:<키>")
 * - 실제 키 적어 두기 · 복사 · 지우기 · 비교: tests/e2e/run-isolated.mjs 가 쓴다
 */
import { createClient } from "@supabase/supabase-js";

export const NS = "e2e";
export const REFUSE = "값을 쓰는 시험은 실제 주소에서 돌리지 않습니다";
const ONLY_ISOLATED = "값을 쓰는 시험은 격리된 로컬 e2e 서버에서만 돌립니다";
export const LIVE_HOSTS = ["wannabhomecare.com", "www.wannabhomecare.com"];
const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);
/** 시험 번호(Phase 4h): 이 번호의 접수는 공개 목록 · 통계 · 알림 · 메일 · 시트에서 빠진다(src/lib/board.ts 의 TEST_QUOTE_PHONE) */
export const TEST_PHONE = "010-0000-0000";
/** 격리 서버에서 '실제 접수처럼' 다루는 시험 번호(Phase 4h): 격리 목록 · 통계 · 알림(메모리)에 실제처럼 잡힌다(src/lib/board.ts 의 E2E_BOARD_PHONE) */
export const E2E_PHONE = "010-0000-0001";
export const TEST_PHONES = [TEST_PHONE, E2E_PHONE];

/** 실제 주소가 읽는 키 — 시험 전후로 한 글자도 바뀌면 안 된다 */
export const REAL_EXACT = [
  "services",
  "before_after",
  "review_captures",
  "live_board",
  "hero_slides",
  "promise_section",
  // Phase 4c: 시험이 실제 키로 만들지도 바꾸지도 않는다(없으면 끝난 뒤에도 없어야 한다)
  "alerts",
  "reply_templates",
  "notice_bar",
  "channels",
  // Phase 4e: 메타 픽셀 설정(관리자 시험은 'e2e:meta_pixel' 만 바꾼다)
  "meta_pixel",
  // Phase 4g: 인스타그램 게시물 직접 올리기(시험은 'e2e:instagram_manual' 과 e2e/instagram-manual/ 사진만)
  "instagram_manual",
];
/**
 * 실제 배포가 스스로 쓰는 상태 키 — 시험은 쓰지 않는다(격리 서버는 'e2e:' 만 쓴다).
 * 실제 주소의 Cron(아침 요약 · 인스타그램 다시 연결 알림, 한국 9시대)이 시험 도중 써도 '실제 키 비교'가 틀리지 않게 비교에서 뺀다.
 */
// Phase 7b: Cron 실행 기록(cron_runs)도 실제 Cron 이 쓴다
export const PROD_STATE_KEYS = ["push_digest_state", "instagram_alert_state", "cron_runs"];
export const REAL_PREFIX = ["category_text:", "category_media:"];
export const isRealKey = (k) => REAL_EXACT.includes(k) || REAL_PREFIX.some((p) => k.startsWith(p));

export const nsKey = (key) => `${NS}:${key}`;

/** 값을 쓰면 안 되는 주소면 그 까닭, 괜찮으면 null */
export function refuseReason(base) {
  let u;
  try {
    u = new URL(base);
  } catch {
    return `${REFUSE} — 주소를 읽지 못했습니다: ${base}`;
  }
  if (LIVE_HOSTS.includes(u.hostname) || u.hostname.endsWith(".vercel.app")) return REFUSE;
  if (!LOCAL.has(u.hostname)) return `${REFUSE} — 로컬 주소(localhost)에서만 돌립니다`;
  return null;
}

/** 그 주소의 서버가 격리 서버인가(/api/e2e → { ns: "e2e" }) */
export async function isIsolatedServer(base) {
  try {
    const r = await fetch(`${base.replace(/\/$/, "")}/api/e2e?t=${Date.now()}`, { cache: "no-store" });
    if (!r.ok) return false;
    return (await r.json())?.ns === NS;
  } catch {
    return false;
  }
}

/** 격리 시험이 여는 공개 화면 */
export const PUBLIC_PATHS = ["/", "/clean", "/aircon", "/kirby", "/grout", "/coating", "/newhome", "/privacy"];

/** 서버가 내보내는 빌드 id — 첫 화면 HTML 안의 "b":"<id>"(Next 가 넣는 값). 못 읽으면 null */
export async function servedBuildId(base) {
  try {
    const r = await fetch(`${base.replace(/\/$/, "")}/?b=${Date.now()}`, { cache: "no-store" });
    const m = (await r.text()).match(/\\?"b\\?":\\?"([A-Za-z0-9_-]{6,64})\\?"/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

/**
 * 격리 서버의 공개 화면 캐시를 비우고(POST /api/e2e), 화면마다 두 번 열어 'e2e:' 값으로 새로 그리게 한다.
 * 빌드할 때 실제 키로 그린 화면이 시험의 첫 요청에 나가지 않게 한다(Phase 4c 0-1).
 */
export async function freshPages(base, paths = PUBLIC_PATHS) {
  const b = base.replace(/\/$/, "");
  const r = await fetch(`${b}/api/e2e`, { method: "POST", cache: "no-store" });
  if (!r.ok) return { ok: false, count: 0, why: `POST /api/e2e ${r.status}` };
  let ok = 0;
  for (const p of paths) {
    let status = 0;
    for (let i = 0; i < 2; i++) status = (await fetch(`${b}${p}`, { cache: "no-store" }).then((x) => x.status, () => 0));
    if (status === 200) ok++;
  }
  return { ok: ok === paths.length, count: ok, why: ok === paths.length ? "" : `200 이 아닌 화면 ${paths.length - ok}개` };
}

/** 값을 쓰는 시험의 첫 줄: 실제 주소면 멈추고, 격리 서버가 아니어도 멈춘다 */
export async function assertWriteTarget(base) {
  const why = refuseReason(base);
  if (why) {
    console.error(why);
    process.exit(2);
  }
  if (process.env.SITE_CONTENT_NS !== NS) {
    console.error(`${ONLY_ISOLATED} — SITE_CONTENT_NS=${NS} 로 돌려 주세요(npm run test:e2e)`);
    process.exit(2);
  }
  if (!(await isIsolatedServer(base))) {
    console.error(`${ONLY_ISOLATED} — ${base} 는 격리 서버가 아닙니다(SITE_CONTENT_NS=${NS} 로 띄운 서버: npm run e2e:server)`);
    process.exit(2);
  }
}

export function adminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** 이름표 없는 키(실제 키)마다 저장된 글자 그대로(jsonb → text) */
export async function snapshotReal(sb) {
  const { data, error } = await sb.from("site_content").select("key, text:value::text").order("key");
  if (error) throw new Error(`site_content 읽기 실패: ${error.message}`);
  return new Map(data.filter((r) => !r.key.startsWith(`${NS}:`) && !PROD_STATE_KEYS.includes(r.key)).map((r) => [r.key, r.text]));
}

/** 'e2e:' 키를 모두 지운다(실제 키는 'e2e:' 로 시작하지 않는다). 지운 개수 */
export async function dropNsKeys(sb) {
  const { data, error } = await sb.from("site_content").delete().like("key", `${NS}:%`).select("key");
  if (error) throw new Error(`'${NS}:' 키 지우기 실패: ${error.message}`);
  return data?.length ?? 0;
}

/** 실제 키를 모두 'e2e:' 키로 복사한다(예전 시험이 남긴 'e2e:' 키는 먼저 지운다). 복사한 개수 */
export async function copyRealToNs(sb) {
  await dropNsKeys(sb);
  const { data, error } = await sb.from("site_content").select("key, value");
  if (error) throw new Error(`site_content 읽기 실패: ${error.message}`);
  const rows = data
    .filter((r) => !r.key.startsWith(`${NS}:`) && !PROD_STATE_KEYS.includes(r.key))
    .map((r) => ({ key: nsKey(r.key), value: r.value }));
  if (rows.length) {
    const { error: e2 } = await sb.from("site_content").upsert(rows, { onConflict: "key" });
    if (e2) throw new Error(`'${NS}:' 키 복사 실패: ${e2.message}`);
  }
  return rows.length;
}

/** 시험 전과 지금의 실제 키 비교: 바뀐 키 · 없어진 키 · 생긴 키 */
export function diffReal(before, now) {
  const changed = [];
  for (const [k, v] of before) if (!now.has(k)) changed.push(`${k}(없어짐)`);
  else if (now.get(k) !== v) changed.push(k);
  for (const k of now.keys()) if (!before.has(k)) changed.push(`${k}(새로 생김)`);
  return changed;
}

/**
 * 시험 번호 줄의 id(Phase 4h). 시험을 시작할 때 적어 두고, 그 뒤에 생긴 줄만 '남은 시험 행'으로 센다 · 지운다.
 * 시험 전부터 있던 줄(팀장님 · 대표님이 실제 주소에서 넣은 시험 접수 — 예: 2026-12-07 두 줄)은 세지도 지우지도 않는다.
 */
export async function testQuoteIds(sb) {
  const { data, error } = await sb.from("quote_requests").select("id").in("phone", TEST_PHONES);
  if (error) throw new Error(`접수 읽기 실패: ${error.message}`);
  return new Set(data.map((r) => r.id));
}

/** 시험 번호 줄 가운데 keep(시험 전부터 있던 줄)이 아닌 것의 수 */
export async function newTestQuoteCount(sb, keep) {
  return [...(await testQuoteIds(sb))].filter((id) => !keep.has(id)).length;
}

/** 이번 시험이 만든 시험 번호 줄 개수(keep 제외)와, 시험 번호 줄 전체 가운데 공개 목록(뷰)에 보이는 개수 */
export async function testQuotes(sb, keep = new Set()) {
  const all = [...(await testQuoteIds(sb))];
  const mine = all.filter((id) => !keep.has(id));
  if (!all.length) return { rows: 0, onBoard: 0, kept: 0 };
  const { data: board, error: e2 } = await sb.from("quote_request_board").select("id").in("id", all);
  if (e2) throw new Error(`공개 목록 읽기 실패: ${e2.message}`);
  return { rows: mine.length, onBoard: board.length, kept: all.length - mine.length };
}

/**
 * 방문 통계 · 들어온 곳 숫자의 시험 날짜(src/lib/visit-stats.ts 의 TEST_STATS_DAY).
 * 격리 서버는 숫자를 이 날짜에만 올린다. 실제 대시보드는 최근 30일만 읽으므로 실제 주소에 보이지 않는다.
 */
export const TEST_STATS_DAY = "2000-01-01";
export const STAT_TABLES = ["page_stats", "source_stats"];

/** 시험 날짜의 줄 수(표마다) */
export async function testDayStatCount(sb) {
  const out = {};
  for (const t of STAT_TABLES) {
    const { count, error } = await sb.from(t).select("day", { count: "exact", head: true }).eq("day", TEST_STATS_DAY);
    if (error) throw new Error(`${t} 읽기 실패: ${error.message}`);
    out[t] = count ?? 0;
  }
  return out;
}

/** 시험 날짜의 줄만 지운다(실제 날짜의 줄은 건드리지 않는다). 지운 줄 수 */
export async function dropTestDayStats(sb) {
  let n = 0;
  for (const t of STAT_TABLES) {
    const { data, error } = await sb.from(t).delete().eq("day", TEST_STATS_DAY).select("day");
    if (error) throw new Error(`${t} 시험 날짜 줄 지우기 실패: ${error.message}`);
    n += data?.length ?? 0;
  }
  return n;
}

// ============================================================
// 작업 사례(Phase 4c 5단계)
// 격리 서버는 시험 표시 줄(is_test=true)만 만들고, 실제 배포는 is_test=false 만 읽는다.
// 사진은 site-media 의 cases/<사례 id>/ 에 있다.
// ============================================================
const CASE_BUCKET = "site-media";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function listCaseFolder(sb, id) {
  const { data, error } = await sb.storage.from(CASE_BUCKET).list(`cases/${id}`, { limit: 1000 });
  if (error) throw new Error(`cases/${id}/ 목록 읽기 실패: ${error.message}`);
  return (data ?? []).filter((f) => f.id !== null).map((f) => `cases/${id}/${f.name}`);
}

/**
 * 작업 사례 상태: 시험 줄 · 실제 줄 수와 cases/ 아래 사진 수(시험 줄의 사진 · 실제 줄의 사진 · 어느 줄에도 없는 폴더의 사진)
 * 실제 줄과 그 사진은 대표님이 올린 것이라 세기만 하고 건드리지 않는다.
 */
export async function caseState(sb) {
  const { data, error } = await sb.from("cases").select("id, is_test");
  if (error) throw new Error(`작업 사례 읽기 실패: ${error.message}`);
  const testIds = new Set(data.filter((r) => r.is_test).map((r) => r.id));
  const realIds = new Set(data.filter((r) => !r.is_test).map((r) => r.id));
  const { data: top, error: e2 } = await sb.storage.from(CASE_BUCKET).list("cases", { limit: 1000 });
  if (e2) throw new Error(`cases/ 목록 읽기 실패: ${e2.message}`);
  const out = { testRows: testIds.size, realRows: realIds.size, testFiles: 0, realFiles: 0, strayFiles: 0, strayFolders: [] };
  for (const entry of top ?? []) {
    if (entry.id !== null) {
      // cases/ 바로 아래의 파일(있으면 안 된다)
      out.strayFiles += 1;
      continue;
    }
    const files = (await listCaseFolder(sb, entry.name)).length;
    if (testIds.has(entry.name)) out.testFiles += files;
    else if (realIds.has(entry.name)) out.realFiles += files;
    else if (files) {
      out.strayFiles += files;
      out.strayFolders.push(entry.name);
    }
  }
  return out;
}

/** 시험 줄(is_test=true)과 그 폴더의 사진만 지운다(실제 줄 · 실제 사진은 건드리지 않는다). 지운 줄 수 · 사진 수 */
export async function dropTestCases(sb) {
  const { data, error } = await sb.from("cases").select("id").eq("is_test", true);
  if (error) throw new Error(`시험 사례 읽기 실패: ${error.message}`);
  let files = 0;
  for (const { id } of data) {
    if (!UUID_RE.test(id)) continue;
    const paths = await listCaseFolder(sb, id);
    if (paths.length) {
      const { error: e2 } = await sb.storage.from(CASE_BUCKET).remove(paths);
      if (e2) throw new Error(`시험 사례 사진 지우기 실패: ${e2.message}`);
      files += paths.length;
    }
  }
  const { data: gone, error: e3 } = await sb.from("cases").delete().eq("is_test", true).select("id");
  if (e3) throw new Error(`시험 사례 지우기 실패: ${e3.message}`);
  return { rows: gone?.length ?? 0, files };
}

// ============================================================
// 전·후 사진 · 고객 후기 · 카테고리 사진(Phase 4c 보완 1)
// 사진은 site-media 의 before-after/<서비스>/ · reviews/ · category/<카테고리>/ 에 있고, site_content 의 값이 가리킨다.
// '주인 없는 사진' = 어느 키의 값도 가리키지 않는 파일. 시험이 남긴 사진이 있으면 늘어난다.
// 세기만 하고 지우지 않는다(실제 파일일 수 있다).
// ============================================================
const MEDIA_ROOTS = ["before-after", "reviews", "category", "instagram-manual"];

async function listTree(sb, prefix, depth) {
  const { data, error } = await sb.storage.from(CASE_BUCKET).list(prefix, { limit: 1000 });
  if (error) throw new Error(`${prefix}/ 목록 읽기 실패: ${error.message}`);
  const out = [];
  for (const f of data ?? []) {
    if (f.id !== null) out.push(`${prefix}/${f.name}`);
    else if (depth > 0) out.push(...(await listTree(sb, `${prefix}/${f.name}`, depth - 1)));
  }
  return out;
}

/** 전·후 · 후기 · 카테고리 폴더에서 어느 키의 값도 가리키지 않는 파일(경로 목록) */
export async function mediaOrphans(sb) {
  const { data, error } = await sb.from("site_content").select("key, value");
  if (error) throw new Error(`site_content 읽기 실패: ${error.message}`);
  const ref = JSON.stringify(data.map((r) => r.value));
  const files = [];
  for (const root of MEDIA_ROOTS) files.push(...(await listTree(sb, root, 1)));
  return { total: files.length, orphans: files.filter((p) => !ref.includes(p)) };
}

/**
 * Phase 5 인스타그램: 실제 줄(is_test=false)과 실제 사진(instagram/)의 모습, 시험 줄(is_test=true)과 시험 사진(e2e/instagram/)의 수.
 * 실제 쪽은 글자로 적어 두고 시험 전후로 같은지 본다(토큰 암호문도 글자 그대로 비교만 하고 출력하지 않는다).
 */
export async function instagramState(sb) {
  // instagram_connect_links(Phase 4e): 실제 링크 줄은 시험이 끝내거나 '씀'으로 바꾸면 안 된다 — 글자 그대로 비교
  // instagram_connect_events(Phase 4g): 실제 줄은 실제 사람이 링크를 열거나 연결할 때 생긴다(시험이 아님) — 시험 줄만 센다
  const tables = ["instagram_connection", "instagram_posts", "instagram_oauth_states", "instagram_connect_links", "instagram_connect_events"];
  const out = { real: {}, test: {} };
  for (const t of tables) {
    const { data, error } = await sb.from(t).select("*").eq("is_test", false);
    if (error) throw new Error(`${t}: ${error.code}`);
    // 연결 표시는 실제 관리자가 [연결하기]를 누를 때마다 생긴다(시험이 아님): 개수 대신 시험 쪽만 센다
    out.real[t] = t === "instagram_oauth_states" || t === "instagram_connect_events" ? null : JSON.stringify([...data].sort((a, b) => String(a.id ?? a.token_hash ?? a.is_test).localeCompare(String(b.id ?? b.token_hash ?? b.is_test))));
    const { count } = await sb.from(t).select("is_test", { count: "exact", head: true }).eq("is_test", true);
    out.test[t] = count ?? -1;
  }
  const list = async (folder) => ((await sb.storage.from("site-media").list(folder, { limit: 1000 })).data ?? []).filter((f) => f.id).map((f) => `${folder}/${f.name}`);
  out.real.files = JSON.stringify((await list("instagram")).sort());
  out.test.files = (await list("e2e/instagram")).length;
  // Phase 4g: 직접 올린 게시물 사진
  out.real.manualFiles = JSON.stringify((await list("instagram-manual")).sort());
  out.test.manualFiles = (await list("e2e/instagram-manual")).length;
  return out;
}

/** 시험 줄 · 시험 사진을 지운다(실패해도 늘). 지운 수를 돌려준다 */
export async function dropTestInstagram(sb) {
  let rows = 0;
  for (const t of ["instagram_posts", "instagram_oauth_states", "instagram_connection", "instagram_connect_links", "instagram_connect_events"]) {
    const { data } = await sb.from(t).delete().eq("is_test", true).select("is_test");
    rows += data?.length ?? 0;
  }
  const files = [];
  for (const folder of ["e2e/instagram", "e2e/instagram-manual"]) {
    files.push(...((await sb.storage.from("site-media").list(folder, { limit: 1000 })).data ?? []).filter((f) => f.id).map((f) => `${folder}/${f.name}`));
  }
  if (files.length) await sb.storage.from("site-media").remove(files);
  return { rows, files: files.length };
}

// ============================================================
// 실제 접수 직접 넣기(Phase 4h 3단계)
// 격리 서버는 시험 표시 줄(is_test=true)만 만들고, 실제 배포는 is_test=false 만 읽는다.
// 실제 줄(대표님 · 팀장님이 넣은 것)은 세기만 하고 건드리지 않는다.
// ============================================================
/** 직접 넣기 줄 수: 시험 줄 · 실제 줄 */
export async function manualState(sb) {
  const out = {};
  for (const [k, v] of [["test", true], ["real", false]]) {
    const { count, error } = await sb.from("board_manual_entries").select("id", { count: "exact", head: true }).eq("is_test", v);
    if (error) throw new Error(`board_manual_entries 읽기 실패: ${error.message}`);
    out[k] = count ?? 0;
  }
  return out;
}

/** 시험 줄만 지운다(실제 줄은 건드리지 않는다). 지운 줄 수 */
export async function dropTestManual(sb) {
  const { data, error } = await sb.from("board_manual_entries").delete().eq("is_test", true).select("id");
  if (error) throw new Error(`board_manual_entries 시험 줄 지우기 실패: ${error.message}`);
  return data?.length ?? 0;
}
