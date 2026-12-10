/**
 * Phase 4c 휴대폰 알림 — 순수 함수와 보내기 묶음(바깥 통신 없음. fetch 는 가짜).
 */
import assert from "node:assert/strict";
import test from "node:test";
import { generateVAPIDKeys } from "web-push";
import {
  areaLabel,
  deviceLabelFromUA,
  digestPushMessage,
  normalizeAlertSettings,
  normalizeDeviceLabel,
  pushFieldsFromRow,
  pushTopic,
  quotePushMessage,
  testPushMessage,
} from "../src/lib/push/content";
import { alertsMode, pushStatus, readPushConfig } from "../src/lib/push/config";
import { endpointService, parseSubscription } from "../src/lib/push/endpoint";
import { deliver, digestWindow } from "../src/lib/push/notify";
import { outcomeOf, sendToDevices } from "../src/lib/push/send";
import { canAdd, DEVICE_FULL_MESSAGE, MAX_DEVICES, memoryStore, planResults } from "../src/lib/push/store";
import { boardServiceLabel, messagePreview } from "../src/lib/quote";

const ID = "3f2b8a1c-9d4e-4f6a-8b7c-1d2e3f4a5b6c";

/** 실제 견적 행 모양(가짜 개인정보) */
const fullRow = {
  id: ID,
  service: "clean",
  clean_type: "입주청소",
  sido: "서울",
  sigungu: "강남구",
  area: "34평",
  address_detail: "가짜동 101동 1203호",
  customer_name: "가짜성함",
  masked_name: "가○○",
  phone: "010-9876-5432",
  message: "가짜 요청사항 비밀번호 1234",
  preferred_date: "2026-12-24",
  image_paths: ["requests/x/y.jpg"],
  building_type: "아파트",
};

test("알림 내용: 성함 · 연락처 · 상세 주소 · 요청사항 · 사진이 들어가지 않는다", () => {
  const m = quotePushMessage(pushFieldsFromRow(fullRow), 3);
  const all = JSON.stringify(m);
  for (const pii of ["가짜성함", "가○○", "010-9876-5432", "9876", "5432", "가짜동", "1203", "가짜 요청사항", "1234", "requests/x", "y.jpg", "2026-12-24", "아파트"]) {
    assert.ok(!all.includes(pii), `알림에 들어가면 안 됨: ${pii}`);
  }
  assert.deepEqual(Object.keys(pushFieldsFromRow(fullRow)).sort(), ["airconUnits", "area", "cleanType", "extras", "id", "service", "sido", "sigungu"]);
});

test("알림 내용: 제목 · 본문 · 주소 · 묶음 이름", () => {
  const m = quotePushMessage(pushFieldsFromRow(fullRow), 3);
  assert.equal(m.title, "새 견적 문의");
  assert.equal(m.body, `${boardServiceLabel("clean", "입주청소")} · 서울 강남구 · 34평`);
  assert.equal(m.url, `/admin/requests/${ID}`);
  assert.equal(m.tag, `quote-${ID}`);
  assert.equal(m.badge, 3);
  const g = quotePushMessage({ id: ID, service: "grout", cleanType: null, sido: "경기", sigungu: "성남시 분당구", area: "모름" });
  assert.equal(g.body, `${boardServiceLabel("grout", null)} · 경기 성남시 분당구`);
  assert.equal("badge" in g, false);
});

test("평수: 숫자 모양만 넣고 나머지는 뺀다", () => {
  const cases: [string | null, string | null][] = [
    ["34", "34평"],
    ["34평", "34평"],
    [" 34 평 ", "34평"],
    ["약 34평", "34평"],
    ["34.5평", "34.5평"],
    ["84㎡", "84㎡"],
    ["84m2", "84㎡"],
    ["84m²", "84㎡"],
    ["84 제곱미터", "84㎡"],
    ["30평대", null],
    ["모름", null],
    ["34평 아파트", null],
    ["010-1234-5678", null],
    ["서울 강남구 34평", null],
    ["0", null],
    ["99999", null],
    ["", null],
    [null, null],
  ];
  for (const [raw, want] of cases) assert.equal(areaLabel(raw), want, `평수 ${JSON.stringify(raw)}`);
});

test("아침 요약 · 시험 알림 문구", () => {
  const d = digestPushMessage(4);
  assert.equal(d.title, "연락 전 견적 4건");
  assert.equal(d.body, "아직 연락 전인 문의가 있습니다.");
  assert.equal(d.url, "/admin/requests?status=pending");
  assert.equal(testPushMessage().title, "[시험] 알림이 잘 옵니다");
  const now = new Date("2026-12-06T00:30:00Z");
  const w = digestWindow(now);
  assert.equal(w.to, "2026-12-05T23:30:00.000Z");
  assert.equal(w.from, "2026-11-22T00:30:00.000Z");
});

test("Topic: URL-safe 글자 32자 이내, 문의마다 다르다", () => {
  const a = pushTopic(`quote-${ID}`);
  assert.match(a, /^[A-Za-z0-9]{1,32}$/);
  assert.notEqual(a, pushTopic("quote-00000000-0000-4000-8000-000000000000"));
  assert.equal(pushTopic("test"), "test");
});

test("기기 이름 · 알림 설정 기본값", () => {
  assert.equal(deviceLabelFromUA("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15"), "아이폰");
  assert.equal(deviceLabelFromUA("Mozilla/5.0 (Linux; Android 15; SM-S928N) AppleWebKit/537.36 Chrome/131 Mobile"), "안드로이드 휴대폰");
  assert.equal(deviceLabelFromUA("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131"), "PC");
  assert.equal(normalizeDeviceLabel("<script>"), "PC");
  assert.equal(normalizeDeviceLabel("아이폰"), "아이폰");
  assert.deepEqual(normalizeAlertSettings(null), { morningDigest: true });
  assert.deepEqual(normalizeAlertSettings({}), { morningDigest: true });
  assert.deepEqual(normalizeAlertSettings({ morningDigest: "no" }), { morningDigest: true });
  assert.deepEqual(normalizeAlertSettings({ morningDigest: false }), { morningDigest: false });
});

test("푸시 주소: https 이고 허용한 서비스만", () => {
  const ok: [string, string][] = [
    ["https://fcm.googleapis.com/fcm/send/abc:APA91b", "fcm"],
    ["https://web.push.apple.com/QGx2Zm9v", "apple"],
    ["https://api.push.apple.com/3/device/x", "apple"],
    ["https://updates.push.services.mozilla.com/wpush/v2/gAAAA", "mozilla"],
    ["https://wns2-par02p.notify.windows.com/w/?token=BQYAAA", "microsoft"],
  ];
  for (const [u, s] of ok) assert.equal(endpointService(u), s, u);
  const bad = [
    "http://fcm.googleapis.com/fcm/send/abc",
    "https://evil.example/fcm.googleapis.com/",
    "https://fcm.googleapis.com.evil.example/x",
    "https://push.apple.com.evil.example/x",
    "https://evilpush.apple.com.example/x",
    "https://notify.windows.com/x",
    "https://user:@fcm.googleapis.com/fcm/send/x", // 사용자 이름이 들어간 주소
    "https://fcm.googleapis.com:8443/fcm/send/x",
    "https://127.0.0.1/push",
    "https://localhost/push",
    "javascript:alert(1)",
    `https://fcm.googleapis.com/fcm/send/${"a".repeat(1000)}`,
    "",
    42,
    null,
  ];
  for (const u of bad) assert.equal(endpointService(u), null, String(u).slice(0, 60));
});

const keys = { p256dh: "B".repeat(87), auth: "A".repeat(22) };

test("구독 값 확인: 허용 목록 밖 · http · 키 모양이 틀리면 저장하지 않는다", () => {
  assert.deepEqual(parseSubscription({ endpoint: "https://fcm.googleapis.com/fcm/send/x", keys }), {
    endpoint: "https://fcm.googleapis.com/fcm/send/x",
    keys,
  });
  assert.equal(parseSubscription({ endpoint: "https://evil.example/x", keys }), null);
  assert.equal(parseSubscription({ endpoint: "http://fcm.googleapis.com/fcm/send/x", keys }), null);
  assert.equal(parseSubscription({ endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: "짧음", auth: keys.auth } }), null);
  assert.equal(parseSubscription({ endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: keys.p256dh, auth: "a b c d e f g h" } }), null);
  assert.equal(parseSubscription(null), null);
});

const vapid = generateVAPIDKeys();
const prodEnv = {
  VERCEL: "1",
  VERCEL_ENV: "production",
  WEB_PUSH_PUBLIC_KEY: vapid.publicKey,
  WEB_PUSH_PRIVATE_KEY: vapid.privateKey,
  NEXT_PUBLIC_SITE_URL: "https://wannabhomecare.com",
};

test("보낼 수 있는 곳: Vercel Production · 키 있음 · SYNC_DISABLED 아님 · 격리 서버 아님", () => {
  const ok = readPushConfig(prodEnv);
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.subject, "https://wannabhomecare.com");
  const why = (env: Record<string, string | undefined>) => {
    const c = readPushConfig(env);
    return c.ok ? "ok" : c.why;
  };
  assert.equal(why({}), "not-production");
  assert.equal(why({ ...prodEnv, VERCEL_ENV: undefined, VERCEL: undefined }), "not-production"); // 로컬(.env.local 에 키가 있어도)
  assert.equal(why({ ...prodEnv, VERCEL_ENV: "preview" }), "not-production");
  assert.equal(why({ ...prodEnv, VERCEL_ENV: "development" }), "not-production");
  assert.equal(why({ ...prodEnv, WEB_PUSH_PRIVATE_KEY: "" }), "no-keys");
  assert.equal(why({ ...prodEnv, WEB_PUSH_PUBLIC_KEY: undefined }), "no-keys");
  assert.equal(why({ ...prodEnv, SYNC_DISABLED: "1" }), "sync-disabled");
  assert.equal(why({ ...prodEnv, VERCEL: undefined, SITE_CONTENT_NS: "e2e" }), "isolated");
  assert.equal(why({ ...prodEnv, NEXT_PUBLIC_SITE_URL: "http://localhost:3000" }), "no-site-url");
  assert.equal(alertsMode(readPushConfig(prodEnv)), "live");
  assert.equal(alertsMode(readPushConfig({ SITE_CONTENT_NS: "e2e" })), "e2e");
  assert.equal(alertsMode(readPushConfig({})), "off");
});

/** 가짜 fetch: 부른 횟수를 센다 */
function fakeFetch(statusFor: (url: string) => number) {
  const calls: string[] = [];
  const impl = (async (url: string | URL | Request) => {
    const u = String(url);
    calls.push(u);
    return new Response(null, { status: statusFor(u) });
  }) as typeof fetch;
  return { impl, calls };
}

function device(id: string, endpoint: string, fail_count = 0) {
  return {
    id,
    created_at: new Date().toISOString(),
    endpoint,
    p256dh: "",
    auth: "",
    label: "PC",
    last_success_at: null,
    fail_count,
  };
}

test("보내지 않는 곳에서는 기기 목록도 읽지 않고 0번 보낸다", async () => {
  const f = fakeFetch(() => 201);
  let listed = 0;
  const store = { ...memoryStore({ rows: [] }), list: async () => (listed++, []) };
  for (const env of [{}, { ...prodEnv, VERCEL_ENV: "preview" }, { ...prodEnv, SYNC_DISABLED: "1" }, { ...prodEnv, WEB_PUSH_PRIVATE_KEY: "" }]) {
    const r = await deliver(testPushMessage(), { config: readPushConfig(env), store, fetchImpl: f.impl });
    assert.equal(r.ok, false);
  }
  assert.equal(f.calls.length, 0);
  assert.equal(listed, 0);
});

/** 브라우저 구독 키(가짜 기기) */
async function browserKeys() {
  const { createECDH, randomBytes } = await import("node:crypto");
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return { p256dh: ecdh.getPublicKey().toString("base64url"), auth: randomBytes(16).toString("base64url") };
}

test("응답 코드: 2xx 받아들임 · 404 · 410 기기 지움 · 그 밖 실패 +1", async () => {
  assert.equal(outcomeOf(201), "accepted");
  assert.equal(outcomeOf(200), "accepted");
  assert.equal(outcomeOf(404), "gone");
  assert.equal(outcomeOf(410), "gone");
  assert.equal(outcomeOf(413), "failed");
  assert.equal(outcomeOf(429), "failed");
  assert.equal(outcomeOf(500), "failed");

  const k = await browserKeys();
  const box = {
    rows: [
      { ...device("a", "https://fcm.googleapis.com/fcm/send/ok"), ...k },
      { ...device("b", "https://fcm.googleapis.com/fcm/send/gone404"), ...k },
      { ...device("c", "https://web.push.apple.com/gone410"), ...k },
      { ...device("d", "https://updates.push.services.mozilla.com/wpush/v2/err", 2), ...k },
    ],
  };
  const f = fakeFetch((u) => (u.endsWith("gone404") ? 404 : u.endsWith("gone410") ? 410 : u.endsWith("err") ? 500 : 201));
  const lines: string[] = [];
  const now = new Date("2026-12-05T10:00:00Z");
  const r = await deliver(testPushMessage(), {
    config: readPushConfig(prodEnv),
    store: memoryStore(box),
    fetchImpl: f.impl,
    log: (l) => lines.push(l),
    now,
  });
  assert.deepEqual(r, { ok: true, sent: 4, accepted: 1, gone: 2, failed: 1, skipped: 0 });
  assert.deepEqual(box.rows.map((d) => d.id).sort(), ["a", "d"]);
  const a = box.rows.find((d) => d.id === "a")!;
  const d = box.rows.find((x) => x.id === "d")!;
  assert.equal(a.last_success_at, now.toISOString());
  assert.equal(a.fail_count, 0);
  assert.equal(d.fail_count, 3);
  // 기록에는 서비스 종류와 응답 코드만(주소 · 키 · 본문 없음)
  assert.equal(lines.length, 4);
  for (const l of lines) {
    assert.match(l, /^\[push\] (구글 FCM|애플|모질라|마이크로소프트) \d{3}$/);
    assert.ok(!l.includes("https") && !l.includes(k.auth) && !l.includes("시험"));
  }
});

test("허용 목록 밖 기기는 보내지 않는다(DB 에 잘못 들어 있어도)", async () => {
  const f = fakeFetch(() => 201);
  const k = await browserKeys();
  const r = await sendToDevices(
    [
      { id: "x", endpoint: "https://evil.example/push", ...k },
      { id: "y", endpoint: "http://fcm.googleapis.com/fcm/send/x", ...k },
    ],
    testPushMessage(),
    { vapid: { subject: "https://wannabhomecare.com", ...vapid }, fetchImpl: f.impl, log: () => undefined },
  );
  assert.deepEqual(
    r.map((x) => x.outcome),
    ["skipped", "skipped"],
  );
  assert.equal(f.calls.length, 0);
});

test("5초 안에 답하지 않는 기기는 실패로 보고 다른 기기를 기다리게 하지 않는다", async () => {
  const k = await browserKeys();
  const slow = (async (url: string | URL | Request, init?: RequestInit) =>
    String(url).endsWith("slow")
      ? new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal!.reason)))
      : new Response(null, { status: 201 })) as typeof fetch;
  const t0 = Date.now();
  const r = await sendToDevices(
    [
      { id: "s", endpoint: "https://fcm.googleapis.com/fcm/send/slow", ...k },
      { id: "f", endpoint: "https://fcm.googleapis.com/fcm/send/fast", ...k },
    ],
    testPushMessage(),
    { vapid: { subject: "https://wannabhomecare.com", ...vapid }, fetchImpl: slow, timeoutMs: 200, log: () => undefined },
  );
  assert.ok(Date.now() - t0 < 2000);
  assert.deepEqual(
    r.map((x) => x.outcome),
    ["failed", "accepted"],
  );
});

test("결과 → 할 일(순수 함수)", () => {
  const plan = planResults(
    [
      { id: "a", outcome: "accepted", status: 201, service: "fcm" },
      { id: "b", outcome: "gone", status: 410, service: "apple" },
      { id: "c", outcome: "gone", status: 404, service: "fcm" },
      { id: "d", outcome: "failed", status: 500, service: "mozilla" },
      { id: "e", outcome: "skipped", status: null, service: null },
    ],
    [{ id: "d", endpoint: "", p256dh: "", auth: "", fail_count: 4 }],
  );
  assert.deepEqual(plan, { remove: ["b", "c"], success: ["a"], fail: [{ id: "d", fail_count: 5 }] });
});

test("기기는 10대까지(이미 있는 기기는 다시 등록할 수 있다)", async () => {
  const box = { rows: [] as ReturnType<typeof device>[] };
  const store = memoryStore(box);
  for (let i = 0; i < MAX_DEVICES; i++) {
    const r = await store.add({ endpoint: `https://fcm.googleapis.com/fcm/send/${i}`, keys }, "PC");
    assert.equal(r.ok, true);
  }
  const over = await store.add({ endpoint: "https://fcm.googleapis.com/fcm/send/new", keys }, "PC");
  assert.deepEqual(over, { ok: false, error: DEVICE_FULL_MESSAGE });
  assert.match(DEVICE_FULL_MESSAGE, /먼저 안 쓰는 기기를 지워 주세요/);
  const again = await store.add({ endpoint: "https://fcm.googleapis.com/fcm/send/3", keys }, "아이폰");
  assert.equal(again.ok, true);
  assert.equal(box.rows.length, MAX_DEVICES);
  // Phase 4h: 같은 기기를 다시 켜면 키만 고치고 이름은 그대로 둔다(붙여 둔 이름이 지워지지 않게)
  assert.equal(box.rows[3].label, "PC");
  assert.equal(canAdd(box.rows, "https://fcm.googleapis.com/fcm/send/other"), false);
});

test("견적 목록의 휴대폰 표시", () => {
  assert.equal(pushStatus({ push_sent_at: "2026-12-05T00:00:00Z" }, true, 1), "sent");
  assert.equal(pushStatus({ push_sent_at: null }, false, 0), "unconfigured");
  assert.equal(pushStatus({ push_sent_at: null }, true, 0), "no-devices");
  assert.equal(pushStatus({ push_sent_at: null }, true, 2), "not-sent");
});

test("알림 내용(4i): 함께 알아보는 견적 이름은 최대 2개, 나머지는 '외 N'", () => {
  const base = { id: ID, service: "clean", cleanType: "입주청소", sido: "서울", sigungu: "강남구", area: "34평" };
  assert.equal(quotePushMessage(base).body, "입주청소 · 서울 강남구 · 34평");
  assert.equal(quotePushMessage({ ...base, extras: [] }).body, "입주청소 · 서울 강남구 · 34평");
  assert.equal(quotePushMessage({ ...base, extras: ["에어컨청소"] }).body, "입주청소 · 서울 강남구 · 34평 · 함께 에어컨청소");
  assert.equal(quotePushMessage({ ...base, extras: ["컬비청소", "줄눈", "탄성코트"] }).body, "입주청소 · 서울 강남구 · 34평 · 함께 컬비청소, 줄눈 외 1");
  const long = quotePushMessage({ ...base, sigungu: "성남시 분당구", extras: ["컬비청소", "에어컨청소", "줄눈", "탄성코트", "새집증후군"] });
  assert.ok(long.body.length <= 60, `본문 길이 ${long.body.length}`);
  assert.ok(long.body.endsWith("함께 컬비청소, 에어컨청소 외 3"));
  // 개인정보는 여전히 없다
  const row = pushFieldsFromRow({ ...fullRow, extra_services: ["줄눈"] });
  const all = JSON.stringify(quotePushMessage(row));
  for (const pii of ["가짜성함", "010-9876", "가짜동", "가짜 요청사항"]) assert.ok(!all.includes(pii));
  assert.ok(all.includes("함께 줄눈"));
});

test("목록 요약(4i): 요청사항 앞 30자", () => {
  assert.equal(messagePreview(null), "");
  assert.equal(messagePreview("  "), "");
  assert.equal(messagePreview("짧은 글"), "짧은 글");
  const s = "가".repeat(31);
  assert.equal(messagePreview(s), "가".repeat(30) + "…");
  assert.equal(messagePreview("가".repeat(30)), "가".repeat(30));
  assert.equal(messagePreview("줄\n바꿈   공백"), "줄 바꿈 공백");
});
