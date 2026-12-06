/**
 * Phase 4e 인스타그램 연결 링크 — 단위 시험(바깥 통신 없음. 링크 저장소는 메모리 가짜).
 * 링크 모양 · 해시만 저장 · 48시간 · 한 번 쓰면 끝 · 새로 만들면 전 링크 끝 · 카카오톡 문장 그대로 ·
 * 카카오톡 인앱 판별 · 바깥 브라우저 주소 · 화면(끝난 링크 410 · noindex · no-store · 링크 값을 화면에 다시 쓰지 않음)
 */
import assert from "node:assert/strict";
import test from "node:test";
import {
  checkConnectLink,
  createConnectLink,
  hashLinkToken,
  isLinkToken,
  judgeLink,
  KAKAO_MESSAGE,
  kakaoMessage,
  LINK_TTL_MS,
  markLinkUsed,
  newLinkToken,
  type LinkRow,
  type LinkStore,
} from "../src/lib/instagram/link";
import { expiredPage, isKakaoInApp, kakaoExternalUrl, kakaoPage, readyPage, unconfiguredPage } from "../src/lib/instagram/link-page";

function memStore() {
  const rows = new Map<string, LinkRow>();
  const store: LinkStore = {
    async replace(hash, expiresAt, now) {
      for (const r of rows.values()) if (!r.used_at && new Date(r.expires_at) > now) r.expires_at = now.toISOString();
      rows.set(hash, { token_hash: hash, expires_at: expiresAt.toISOString(), used_at: null });
    },
    async read(hash) {
      return rows.get(hash) ?? null;
    },
    async markUsed(hash, now) {
      const r = rows.get(hash);
      if (!r || r.used_at) return false;
      r.used_at = now.toISOString();
      return true;
    },
  };
  return { rows, store };
}

test("링크 값: base64url 43자 · 해시는 SHA-256 16진수 64자 · 매번 다름", () => {
  const a = newLinkToken();
  const b = newLinkToken();
  assert.match(a.token, /^[A-Za-z0-9_-]{43}$/);
  assert.match(a.hash, /^[0-9a-f]{64}$/);
  assert.equal(a.hash, hashLinkToken(a.token));
  assert.notEqual(a.token, b.token);
  assert.ok(isLinkToken(a.token));
  for (const bad of ["", "abc", `${a.token}x`, `${a.token.slice(0, 42)}=`, "../../etc/passwd", null, undefined]) assert.equal(isLinkToken(bad as string), false);
});

test("만들기: DB 에는 해시만 · 끝 시각은 48시간 뒤 · 값은 돌려준 것 하나뿐", async () => {
  const { rows, store } = memStore();
  const now = new Date("2026-12-06T10:00:00Z");
  const { token, expiresAt } = await createConnectLink(store, now);
  assert.equal(expiresAt.getTime() - now.getTime(), LINK_TTL_MS);
  assert.equal(LINK_TTL_MS, 48 * 3600 * 1000);
  assert.equal(rows.size, 1);
  const [row] = [...rows.values()];
  assert.equal(row.token_hash, hashLinkToken(token));
  assert.ok(!JSON.stringify([...rows.entries()]).includes(token), "링크 값이 저장소에 있음");
});

test("확인: 맞는 링크 ok · 47시간 59분 ok · 48시간 끝 · 모르는 링크 · 모양이 틀린 링크", async () => {
  const { store } = memStore();
  const now = new Date("2026-12-06T10:00:00Z");
  const { token } = await createConnectLink(store, now);
  assert.equal((await checkConnectLink(token, store, now)).ok, true);
  assert.equal((await checkConnectLink(token, store, new Date(now.getTime() + LINK_TTL_MS - 60_000))).ok, true);
  assert.deepEqual(await checkConnectLink(token, store, new Date(now.getTime() + LINK_TTL_MS)), { ok: false, reason: "expired" });
  assert.deepEqual(await checkConnectLink(newLinkToken().token, store, now), { ok: false, reason: "unknown" });
  assert.deepEqual(await checkConnectLink("short", store, now), { ok: false, reason: "malformed" });
});

test("한 번 쓰면 끝: 성공 뒤 '씀' → 다시 열면 끝 · 두 번째 표시는 false", async () => {
  const { store } = memStore();
  const now = new Date("2026-12-06T10:00:00Z");
  const { token } = await createConnectLink(store, now);
  const c = await checkConnectLink(token, store, now);
  assert.ok(c.ok);
  assert.equal(await markLinkUsed(c.hash, store, now), true);
  assert.equal(await markLinkUsed(c.hash, store, now), false);
  assert.deepEqual(await checkConnectLink(token, store, now), { ok: false, reason: "used" });
});

test("실패하면 그대로: 표시하지 않으면 끝 시각 전까지 다시 쓸 수 있다", async () => {
  const { store } = memStore();
  const now = new Date("2026-12-06T10:00:00Z");
  const { token } = await createConnectLink(store, now);
  // 확인은 몇 번 해도 쓰지 않는다(카카오톡 링크 미리보기 · 새로 고침)
  for (let i = 0; i < 3; i++) assert.equal((await checkConnectLink(token, store, now)).ok, true);
});

test("새로 만들면 전 링크는 끝: 앞 링크 expired · 새 링크 ok · 이미 쓴 링크는 '씀' 그대로", async () => {
  const { rows, store } = memStore();
  const t0 = new Date("2026-12-06T10:00:00Z");
  const first = await createConnectLink(store, t0);
  const used = await createConnectLink(store, new Date(t0.getTime() + 1000));
  await markLinkUsed(hashLinkToken(used.token), store, new Date(t0.getTime() + 2000));
  const t1 = new Date(t0.getTime() + 3600_000);
  const second = await createConnectLink(store, t1);
  assert.deepEqual(await checkConnectLink(first.token, store, t1), { ok: false, reason: "expired" });
  assert.deepEqual(await checkConnectLink(used.token, store, t1), { ok: false, reason: "used" });
  assert.equal((await checkConnectLink(second.token, store, t1)).ok, true);
  assert.equal(rows.get(hashLinkToken(used.token))!.used_at, new Date(t0.getTime() + 2000).toISOString());
});

test("judgeLink: 해시가 다른 줄은 unknown", () => {
  const { token } = newLinkToken();
  const row: LinkRow = { token_hash: "0".repeat(64), expires_at: "2099-01-01T00:00:00Z", used_at: null };
  assert.deepEqual(judgeLink(token, row), { ok: false, reason: "unknown" });
});

test("카카오톡 문장: 받은 문장 그대로 + 줄바꿈 + 링크", () => {
  assert.equal(
    KAKAO_MESSAGE,
    "대표님, 아래 링크를 눌러 메타 로그인 후 '허용'을 눌러 주시면 홈페이지에 인스타그램이 연결됩니다. 카카오톡 안에서 열리면 사파리나 크롬으로 열어 주세요.",
  );
  assert.equal(kakaoMessage("https://example.test/instagram/connect/x"), `${KAKAO_MESSAGE}\nhttps://example.test/instagram/connect/x`);
});

test("카카오톡 인앱 판별 · 바깥 브라우저 주소", () => {
  assert.equal(isKakaoInApp("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 KAKAOTALK 10.9.0"), true);
  assert.equal(isKakaoInApp("Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile Safari/537.36 KAKAOTALK 2410200"), true);
  assert.equal(isKakaoInApp("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Mobile/15E148 Safari/604.1"), false);
  assert.equal(isKakaoInApp(null), false);
  assert.equal(kakaoExternalUrl("https://a.test/x?y=1&z=2"), "kakaotalk://web/openExternal?url=https%3A%2F%2Fa.test%2Fx%3Fy%3D1%26z%3D2");
});

test("화면: 상태 코드 · noindex · no-store · 쉬운 문장 · 링크 값을 화면에 새로 쓰지 않음", async () => {
  const exp = expiredPage();
  assert.equal(exp.status, 410);
  const expHtml = await exp.text();
  assert.ok(expHtml.includes("링크가 끝났습니다.") && expHtml.includes("팀장님께 새 링크를 받아 주세요."));
  for (const r of [readyPage("2026-12-08 10:00"), kakaoPage("https://a.test/instagram/connect/abc"), expiredPage(), unconfiguredPage()]) {
    assert.match(r.headers.get("cache-control") ?? "", /no-store/);
    assert.match(r.headers.get("x-robots-tag") ?? "", /noindex/);
    const html = await r.text();
    assert.ok(html.includes('<meta name="robots" content="noindex,nofollow">'));
    assert.ok(html.includes('<meta name="referrer" content="no-referrer">'));
    assert.ok(!/을\(를\)|이\(가\)/.test(html), "괄호 조사");
    assert.ok(!/fbevents|connect\.facebook|googletagmanager|\/api\/visit/.test(html), "픽셀 · 방문 통계가 실림");
  }
  const ready = await readyPage("2026-12-08 10:00").text();
  assert.ok(ready.includes(">인스타그램 연결하기</button>") && ready.includes('<form method="post">'));
  const kakao = await kakaoPage("https://a.test/instagram/connect/abc").text();
  assert.ok(kakao.includes("kakaotalk://web/openExternal?url="));
  assert.ok(kakao.includes("공유 단추") && kakao.includes("⋮"));
  assert.ok(!kakao.includes("인스타그램 연결하기"), "카카오톡 안에서는 연결 단추를 보이지 않음");
});
