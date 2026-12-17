/**
 * 개인정보 보호 고정 — 실제 Supabase 프로젝트에 붙어 확인한다(.env.local 값이 없으면 건너뛴다).
 * 1) 공개 키로 견적 요청 표 조회·삽입 거부  2) 공개 목록 뷰의 열은 6개뿐
 * 3) 요청 사진 저장소는 비공개(로그인 없이 안 열림)  4) 요청 표는 실시간 구독 대상이 아니다
 * 시험 행과 사진은 끝나면 지운다.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const skip = !url || !anonKey || !serviceKey ? "Supabase 환경변수가 없어 건너뜀" : false;

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const anon = skip ? null : createClient(url, anonKey, opts);
const admin = skip ? null : createClient(url, serviceKey, opts);

const sample = {
  service: "grout",
  area: "1평",
  sido: "서울",
  sigungu: "중구",
  address_detail: "시험 주소",
  preferred_date: "시험",
  customer_name: "시험행",
  phone: "010-0000-0000",
  message: "시험 요청 내용",
  consent_at: new Date().toISOString(),
};

test("공개 키로 견적 요청 표를 읽을 수 없다", { skip }, async () => {
  const { data, error } = await anon.from("quote_requests").select("id, customer_name, phone").limit(1);
  assert.ok(error, `거부되어야 한다 (data=${JSON.stringify(data)})`);
});

test("공개 키로 견적 요청을 넣을 수 없다", { skip }, async () => {
  const { error } = await anon.from("quote_requests").insert({ ...sample, consent_at: new Date().toISOString() });
  assert.ok(error, "삽입이 거부되어야 한다");
});

test("공개 목록 뷰에는 가린 이름·시/구·서비스·상태·시각만 있다 · 시험 번호(010-0000-0000) 줄은 뷰에 없다", { skip }, async () => {
  // 사이트가 열린 뒤라(2026-12-04) 넣는 줄은 시험 번호로만 넣는다. 이 번호는 공개 목록 뷰에 나오지 않는다(마이그레이션 20261207000002)
  const { data: row, error } = await admin.from("quote_requests").insert(sample).select("id, masked_name, visible_on_board").single();
  assert.ifError(error);
  try {
    assert.equal(row.masked_name, "시○○", "DB 가 만드는 가린 이름");
    assert.equal(row.visible_on_board, true, "노출 표시가 켜져 있어도");
    const { data: onView, error: e2 } = await anon.from("quote_request_board").select("id").eq("id", row.id);
    assert.ifError(e2);
    assert.equal(onView.length, 0, "시험 번호 줄이 공개 목록 뷰에 있음");
  } finally {
    await admin.from("quote_requests").delete().eq("id", row.id);
  }
  // 열(읽기만): 6개는 읽히고, 그 밖의 열은 공개 뷰에 없다
  const six = await anon.from("quote_request_board").select("id, masked_name, region, service_label, status, created_at").limit(1);
  assert.ifError(six.error);
  for (const col of ["phone", "customer_name", "address_detail", "message", "image_paths", "admin_memo", "visible_on_board", "sido", "sigungu", "area", "preferred_date"]) {
    const r = await anon.from("quote_request_board").select(col).limit(1);
    assert.ok(r.error, `공개 뷰에 ${col} 열이 있음`);
  }
  // 뷰에 줄이 있으면 열 이름이 정확히 6개이고 가린 이름 · 시/구 모양인지
  const { data: shown, error: e3 } = await anon.from("quote_request_board").select("*").limit(5);
  assert.ifError(e3);
  for (const d of shown) {
    assert.deepEqual(Object.keys(d).sort(), ["created_at", "id", "masked_name", "region", "service_label", "status"]);
    assert.match(d.masked_name, /○○$/u);
    assert.match(d.region, /^\S+ \S/u);
  }
});

test("직접 넣기(board_manual_entries): 공개 키로 표도 뷰도 읽거나 넣을 수 없다(Phase 4h · 7c)", { skip }, async () => {
  const exists = await admin.from("board_manual_entries").select("id").limit(1);
  assert.equal(exists.error, null, "표가 있어야 한다(마이그레이션 20261207000003)");
  const read = await anon.from("board_manual_entries").select("id, channel, surname").limit(1);
  assert.ok(read.error || (read.data ?? []).length === 0, "공개 키로 읽히면 안 된다");
  const ins = await anon.from("board_manual_entries").insert({ service: "grout", sido: "서울", sigungu: "중구", surname: "시", received_at: new Date().toISOString(), status: "pending", channel: "phone" });
  assert.ok(ins.error, "공개 키로 넣을 수 없어야 한다");
  // Phase 7c: 직접 넣은 줄은 공개 화면에 보이지 않는다 — 공개 뷰도 공개 키로 읽을 수 없다(마이그레이션 20261217000001)
  const view = await anon.from("board_manual_board").select("id").limit(1);
  assert.ok(view.error, `공개 키로 직접 넣은 줄 뷰가 읽힘 (data=${JSON.stringify(view.data)})`);
});

test("홈페이지 견적 수 뷰(quote_request_count): 공개 키로 숫자 하나만 · 시험 번호 줄은 세지 않는다(Phase 7c)", { skip }, async () => {
  const read = async () => {
    const r = await anon.from("quote_request_count").select("*");
    assert.ifError(r.error);
    assert.equal(r.data.length, 1, "줄 하나");
    assert.deepEqual(Object.keys(r.data[0]), ["total"], "열 하나(total)");
    assert.ok(Number.isInteger(r.data[0].total) && r.data[0].total >= 0, `숫자: ${r.data[0].total}`);
    return r.data[0].total;
  };
  for (const col of ["id", "phone", "customer_name", "created_at", "not_real"]) {
    const r = await anon.from("quote_request_count").select(col).limit(1);
    assert.ok(r.error, `숫자 뷰에 ${col} 열이 있음`);
  }
  // 같은 규칙을 서버 키로 센 수(시험 번호 2개 · 실제 문의 아님 제외)와 같아야 한다
  const expected = async () =>
    (await admin.from("quote_requests").select("id", { count: "exact", head: true }).eq("not_real", false).not("phone", "in", '("010-0000-0000","010-0000-0001")')).count;
  // 사이트가 열린 뒤라 넣는 줄은 시험 번호로만 넣는다 — 실제 주소의 숫자는 바뀌지 않는다(이 번호는 세지 않는다)
  const { data: row, error } = await admin.from("quote_requests").insert({ ...sample, consent_at: new Date().toISOString() }).select("id").single();
  assert.ifError(error);
  try {
    const { count } = await admin.from("quote_requests").select("id", { count: "exact", head: true }).eq("id", row.id);
    assert.equal(count, 1, "시험 줄이 들어가지 않음");
    // 그사이 실제 접수가 들어오면 한 번 더 읽는다
    let view = await read();
    let want = await expected();
    if (view !== want) [view, want] = [await read(), await expected()];
    assert.equal(view, want, `숫자 뷰 ${view} · 같은 규칙으로 센 수 ${want}`);
    const { data: onView } = await anon.from("quote_request_board").select("id").eq("id", row.id);
    assert.equal(onView.length, 0, "시험 번호 줄이 공개 목록 뷰에 있음");
  } finally {
    await admin.from("quote_requests").delete().eq("id", row.id);
  }
});

test("요청 사진은 로그인 없이 열리지 않는다", { skip }, async () => {
  const path = `tests/${Date.now()}.png`;
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  );
  const up = await admin.storage.from("request-images").upload(path, png, { contentType: "image/png" });
  assert.ifError(up.error);
  try {
    const res = await fetch(`${url}/storage/v1/object/public/request-images/${path}`);
    assert.notEqual(res.status, 200, "공개 주소로 열리면 안 된다");
    const anonDl = await anon.storage.from("request-images").download(path);
    assert.ok(anonDl.error, "공개 키로 내려받을 수 없어야 한다");
    const anonUp = await anon.storage.from("request-images").upload(`tests/anon-${Date.now()}.png`, png, { contentType: "image/png" });
    assert.ok(anonUp.error, "공개 키로 올릴 수 없어야 한다");
    const signed = await admin.storage.from("request-images").createSignedUrl(path, 60);
    assert.ifError(signed.error);
    assert.equal((await fetch(signed.data.signedUrl)).status, 200, "관리자용 기한 주소는 열려야 한다");
  } finally {
    await admin.storage.from("request-images").remove([path]);
  }
});

const mgmt = process.env.SUPABASE_ACCESS_TOKEN && process.env.SUPABASE_PROJECT_REF;
test("견적 요청 표는 실시간 구독 대상이 아니다", { skip: skip || (!mgmt && "관리 토큰이 없어 건너뜀") }, async () => {
  const res = await fetch(`https://api.supabase.com/v1/projects/${process.env.SUPABASE_PROJECT_REF}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.SUPABASE_ACCESS_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      query:
        "select count(*)::int as n from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'quote_requests'",
    }),
  });
  assert.ok(res.ok, `HTTP ${res.status}`);
  const rows = await res.json();
  assert.equal(rows[0].n, 0);
});

test("사이트 사진 저장소(site-media): 공개 주소로 열리고, 공개 키로는 목록 보기·올리기·지우기가 안 된다", { skip }, async () => {
  const png = Buffer.from(
    "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360f8cf00000301010018dd8db40000000049454e44ae426082",
    "hex",
  );
  const path = `tests/${Date.now()}.png`;
  const up = await admin.storage.from("site-media").upload(path, png, { contentType: "image/png" });
  assert.ifError(up.error);
  try {
    const res = await fetch(`${url}/storage/v1/object/public/site-media/${path}`);
    assert.equal(res.status, 200, "공개 주소로 열려야 한다");

    const list = await anon.storage.from("site-media").list("tests");
    assert.ok(list.error || (list.data ?? []).length === 0, `목록이 보이면 안 된다 (${(list.data ?? []).length}개)`);

    const anonUp = await anon.storage.from("site-media").upload(`tests/anon-${Date.now()}.png`, png, { contentType: "image/png" });
    assert.ok(anonUp.error, "공개 키로 올릴 수 없어야 한다");

    const anonRm = await anon.storage.from("site-media").remove([path]);
    assert.ok(anonRm.error || (anonRm.data ?? []).length === 0, "공개 키로 지울 수 없어야 한다");
    assert.equal((await fetch(`${url}/storage/v1/object/public/site-media/${path}?t=${Date.now()}`)).status, 200, "지우기 시도 뒤에도 남아 있어야 한다");
  } finally {
    await admin.storage.from("site-media").remove([path]);
  }
});

// 방문 통계(page_stats): 숫자만 있는 표지만, 공개 키로는 읽기 · 쓰기 · 함수 부르기 모두 안 된다
const STAT_TEST_DAY = "2000-01-01"; // 실제 날짜와 겹치지 않는 시험용 날짜(끝나면 지운다)

test("방문 통계: 공개 키로 page_stats 를 읽을 수 없다", { skip }, async () => {
  const { data, error } = await anon.from("page_stats").select("*").limit(1);
  assert.ok(error, `거부되어야 한다 (data=${JSON.stringify(data)})`);
});

test("방문 통계: 공개 키로 page_stats 에 넣거나 고치거나 지울 수 없다", { skip }, async () => {
  const ins = await anon.from("page_stats").insert({ day: STAT_TEST_DAY, path: "/", kind: "view", count: 999 });
  assert.ok(ins.error, "넣기가 거부되어야 한다");
  const upd = await anon.from("page_stats").update({ count: 0 }).eq("day", STAT_TEST_DAY);
  assert.ok(upd.error, "고치기가 거부되어야 한다");
  const del = await anon.from("page_stats").delete().eq("day", STAT_TEST_DAY);
  assert.ok(del.error, "지우기가 거부되어야 한다");
});

test("방문 통계: 공개 키로 bump_page_stat 을 부를 수 없고, 서버 키로는 1씩 오른다", { skip }, async () => {
  const args = { day: STAT_TEST_DAY, path: "(기타)", kind: "view" };
  const r = await anon.rpc("bump_page_stat", args);
  assert.ok(r.error, "공개 키 호출이 거부되어야 한다");
  try {
    for (let i = 0; i < 2; i++) assert.ifError((await admin.rpc("bump_page_stat", args)).error);
    const { data, error } = await admin.from("page_stats").select("count").eq("day", STAT_TEST_DAY).eq("path", "(기타)").eq("kind", "view").single();
    assert.ifError(error);
    assert.equal(data.count, 2);
  } finally {
    await admin.from("page_stats").delete().eq("day", STAT_TEST_DAY);
  }
  const { data: left } = await admin.from("page_stats").select("day").eq("day", STAT_TEST_DAY);
  assert.equal(left.length, 0, "시험 행이 남음");
});

// 휴대폰 알림 기기(admin_push_subscriptions, Phase 4c): 공개 키로는 읽기 · 쓰기 모두 안 된다.
// 서버 키로도 시험 기기를 넣지 않는다(실제 견적 알림이 시험 기기로 가지 않게). 표가 있는지는 서버 키로 확인한다.
test("알림 기기: 표가 있고, 공개 키로 admin_push_subscriptions 를 읽을 수 없다", { skip }, async () => {
  const exists = await admin.from("admin_push_subscriptions").select("id").limit(1);
  assert.ifError(exists.error);
  const { data, error } = await anon.from("admin_push_subscriptions").select("*").limit(1);
  assert.ok(error, `거부되어야 한다 (data=${JSON.stringify(data)})`);
  assert.notEqual(error.code, "PGRST205", "표가 없어서 난 오류면 안 된다");
});

test("알림 기기: 공개 키로 넣거나 고치거나 지울 수 없다", { skip }, async () => {
  const fake = { endpoint: "https://fcm.googleapis.com/fcm/send/db-privacy-test", p256dh: "B".repeat(87), auth: "A".repeat(22), label: "시험" };
  const ins = await anon.from("admin_push_subscriptions").insert(fake);
  assert.ok(ins.error, "넣기가 거부되어야 한다");
  const upd = await anon.from("admin_push_subscriptions").update({ fail_count: 0 }).eq("label", "시험");
  assert.ok(upd.error, "고치기가 거부되어야 한다");
  const del = await anon.from("admin_push_subscriptions").delete().eq("label", "시험");
  assert.ok(del.error, "지우기가 거부되어야 한다");
  const { data: left } = await admin.from("admin_push_subscriptions").select("id").eq("endpoint", fake.endpoint);
  assert.equal(left.length, 0, "시험 기기가 남음");
});

test("견적 요청 표의 push_sent_at 은 공개 목록 뷰에 나오지 않는다", { skip }, async () => {
  const r = await anon.from("quote_request_board").select("push_sent_at").limit(1);
  assert.ok(r.error, "공개 뷰에 없어야 한다");
});

test("견적 요청 표의 first_contact_at(첫 연락 시각)은 공개 키로 못 읽고 공개 목록 뷰에도 없다", { skip }, async () => {
  const col = await admin.from("quote_requests").select("first_contact_at").limit(1);
  assert.equal(col.error, null, "열이 있어야 한다(마이그레이션 20261205000002)");
  const r = await anon.from("quote_request_board").select("first_contact_at").limit(1);
  assert.ok(r.error, "공개 뷰에 없어야 한다");
  const t = await anon.from("quote_requests").select("first_contact_at").limit(1);
  assert.ok(t.error || (t.data ?? []).length === 0, "공개 키로 읽히면 안 된다");
});

test("들어온 곳별 숫자(source_stats): 공개 키로 읽기 · 쓰기 · 올리기 함수 모두 거부(Phase 4c)", { skip }, async () => {
  const exists = await admin.from("source_stats").select("day").limit(1);
  assert.equal(exists.error, null, "표가 있어야 한다(마이그레이션 20261205000003)");
  const read = await anon.from("source_stats").select("*").limit(1);
  assert.ok(read.error || (read.data ?? []).length === 0, "공개 키로 읽히면 안 된다");
  const ins = await anon.from("source_stats").insert({ day: "2000-01-02", source: "direct", kind: "visit", count: 1 });
  assert.ok(ins.error, "넣기가 거부되어야 한다");
  const rpc = await anon.rpc("bump_source_stat", { day: "2000-01-02", source: "direct", kind: "visit" });
  assert.ok(rpc.error, "공개 키로 숫자를 올릴 수 없어야 한다");
  const { data: left } = await admin.from("source_stats").select("day").eq("day", "2000-01-02");
  assert.equal(left.length, 0, "시험 줄이 남음");
  // 견적 요청 표에는 들어온 곳 열이 없다(누가 어디서 왔는지 한 사람씩 남기지 않는다)
  for (const col of ["source", "utm_source", "referrer"]) {
    const r = await admin.from("quote_requests").select(col).limit(1);
    assert.ok(r.error, `quote_requests.${col} 이 없어야 한다`);
  }
});

test("작업 사례(cases): 공개 키로는 공개된 사례만 읽고, 넣기 · 고치기 · 지우기는 거부(Phase 4c)", { skip }, async () => {
  const exists = await admin.from("cases").select("id").limit(1);
  assert.equal(exists.error, null, "표가 있어야 한다(마이그레이션 20261205000004)");
  // 시험 표시 줄(is_test)만 만든다. 실제 배포는 is_test=false 만 보므로 공개 화면에는 나오지 않는다
  const base = { service: "clean", sido: "서울", sigungu: "중구", title: "시험 사례(지움)", is_test: true };
  const { data: rows, error } = await admin
    .from("cases")
    .insert([
      { ...base, published: false },
      { ...base, published: true, published_at: new Date().toISOString() },
    ])
    .select("id, published");
  assert.equal(error, null, error?.message);
  const ids = rows.map((r) => r.id);
  try {
    const hidden = rows.find((r) => !r.published).id;
    const shown = rows.find((r) => r.published).id;
    const read = await anon.from("cases").select("id, published").in("id", ids);
    assert.equal(read.error, null);
    assert.deepEqual(read.data.map((r) => r.id), [shown], "공개 키로는 공개된 사례만 보여야 한다");
    const one = await anon.from("cases").select("id").eq("id", hidden);
    assert.equal(one.data.length, 0, "공개 전 사례가 보이면 안 된다");
    const ins = await anon.from("cases").insert({ ...base, published: true, published_at: new Date().toISOString() });
    assert.ok(ins.error, "넣기가 거부되어야 한다");
    await anon.from("cases").update({ title: "바뀜" }).eq("id", shown);
    await anon.from("cases").update({ published: true, published_at: new Date().toISOString() }).eq("id", hidden);
    await anon.from("cases").delete().eq("id", shown);
    const after = await admin.from("cases").select("id, title, published").in("id", ids).order("published");
    assert.deepEqual(
      after.data.map((r) => [r.title, r.published]),
      [
        [base.title, false],
        [base.title, true],
      ],
      "공개 키로 고치거나 지우면 안 된다",
    );
    // 사진 저장소의 cases/ 폴더도 공개 키로는 목록 보기 · 올리기가 안 된다
    const list = await anon.storage.from("site-media").list(`cases/${shown}`);
    assert.ok(list.error || (list.data ?? []).length === 0, "공개 키로 목록이 보이면 안 된다");
    const up = await anon.storage.from("site-media").upload(`cases/${shown}/anon.webp`, new Uint8Array([1, 2, 3]), { contentType: "image/webp" });
    assert.ok(up.error, "공개 키로 올리면 안 된다");
  } finally {
    await admin.from("cases").delete().in("id", ids);
  }
  const { data: left } = await admin.from("cases").select("id").in("id", ids);
  assert.equal(left.length, 0, "시험 줄이 남음");
});
