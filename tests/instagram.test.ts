/**
 * Phase 5 인스타그램 — 단위 시험(바깥 통신 없음. 메타 응답은 가짜 fetch 가 준다).
 * 게시물 고르기 · 칸 수 · 토큰 암호화 · state(만료 · 위조 · 두 번 사용) · 코드 교환 · 다른 계정 거부 · 오류 분류 ·
 * 가져오기(새 게시물 · 빠진 게시물 · 토큰 오류 → needs_reconnect, 실패해도 게시물은 그대로) · 메타 주소 규칙
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import type { InstagramConnectionRow, InstagramPostRow } from "../src/types/database";
import { dialogUrl, GRAPH_VERSION, metaHosts, redirectUri, SITE_REDIRECT_URI } from "../src/lib/instagram/config";
import { decryptToken, encryptToken, parseTokenKey } from "../src/lib/instagram/crypto";
import { classifyMetaError, MetaError, needsReconnect } from "../src/lib/instagram/errors";
import { debugToken, exchangeCode, fetchAccounts } from "../src/lib/instagram/graph";
import { imageHostAllowed } from "../src/lib/instagram/image";
import { altText, captionHead, pickPosts, visibleCount, type GraphMedia } from "../src/lib/instagram/pick";
import { chooseAccount, expiringSoon, manualAllowed, missingConfig } from "../src/lib/instagram/rules";
import { acceptState, checkState, createState } from "../src/lib/instagram/state";
import type { InstagramFiles, InstagramStore, PostInput } from "../src/lib/instagram/store";
import { syncInstagram } from "../src/lib/instagram/sync";

const APP = { appId: "1234567890", appSecret: "app-secret-for-test", configId: "9876543210" };
const SECRET = "s".repeat(48);
const KEY_B64 = randomBytes(32).toString("base64");
const KEY = parseTokenKey(KEY_B64);
const LIVE = {} as Record<string, string | undefined>;

function media(n: number, over: (i: number) => Partial<GraphMedia> = () => ({})): GraphMedia[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `1790000000000${String(i).padStart(4, "0")}`,
    media_type: "IMAGE",
    media_url: `https://scontent-icn2-1.cdninstagram.com/v/p${i}.jpg?sig=x`,
    permalink: `https://www.instagram.com/p/POST${i}/`,
    timestamp: new Date(Date.UTC(2026, 10, 30) - i * 3600_000).toISOString(),
    caption: `게시물 ${i} 설명`,
    ...over(i),
  }));
}

// ---------- 고르기 ----------

test("고르기: 사진은 media_url, 여러 장은 media_url(없으면 thumbnail_url), 영상은 thumbnail_url", () => {
  const m: GraphMedia[] = [
    { id: "1", media_type: "IMAGE", media_url: "https://a.cdninstagram.com/1.jpg", thumbnail_url: "https://a.cdninstagram.com/t1.jpg", permalink: "https://www.instagram.com/p/1/", timestamp: "2026-11-30T10:00:00+0000" },
    { id: "2", media_type: "CAROUSEL_ALBUM", thumbnail_url: "https://a.cdninstagram.com/t2.jpg", permalink: "https://www.instagram.com/p/2/", timestamp: "2026-11-30T09:00:00+0000" },
    { id: "3", media_type: "VIDEO", media_url: "https://a.cdninstagram.com/3.mp4", thumbnail_url: "https://a.cdninstagram.com/t3.jpg", permalink: "https://www.instagram.com/reel/3/", timestamp: "2026-11-30T08:00:00+0000" },
    { id: "4", media_type: "CAROUSEL_ALBUM", media_url: "https://a.cdninstagram.com/4.jpg", permalink: "https://www.instagram.com/p/4/", timestamp: "2026-11-30T07:00:00+0000" },
  ];
  const p = pickPosts(m);
  assert.deepEqual(
    p.map((x) => [x.id, x.mediaType, new URL(x.imageUrl).pathname]),
    [
      ["1", "IMAGE", "/1.jpg"],
      ["2", "CAROUSEL_ALBUM", "/t2.jpg"],
      ["3", "VIDEO", "/t3.jpg"],
      ["4", "CAROUSEL_ALBUM", "/4.jpg"],
    ],
  );
});

test("고르기: media_url 이 빠진 사진 · thumbnail_url 없는 영상은 건너뛰고 다음 것으로 9개를 채운다", () => {
  const m = media(14, (i) => (i === 0 ? { media_url: undefined } : i === 2 ? { media_type: "VIDEO", media_url: undefined, thumbnail_url: undefined } : {}));
  const p = pickPosts(m);
  assert.equal(p.length, 9);
  assert.equal(p[0].id, m[1].id);
  assert.ok(!p.some((x) => x.id === m[0].id || x.id === m[2].id));
  assert.equal(p[8].id, m[10].id);
});

test("고르기: 최신순 · 같은 게시물 한 번 · instagram.com 이 아닌 주소 · http 그림 · 모르는 종류는 뺀다", () => {
  const m = media(5);
  const shuffled = [m[3], m[0], m[4], m[1], m[2], { ...m[0] }];
  shuffled.push({ ...m[0], id: "999", permalink: "https://evil.example/p/1" });
  shuffled.push({ ...m[0], id: "998", media_url: "http://a.cdninstagram.com/x.jpg" });
  shuffled.push({ ...m[0], id: "997", media_type: "STORY" });
  assert.deepEqual(
    pickPosts(shuffled).map((x) => x.id),
    m.map((x) => x.id),
  );
});

test("고르기: http 그림은 격리 서버의 가짜 메타 주소(testOrigin)일 때만 받는다", () => {
  const fake = "http://127.0.0.1:3299";
  const m = media(3, (i) => ({ media_url: i === 0 ? `${fake}/img/1.jpg` : i === 1 ? "http://127.0.0.1:9999/img/2.jpg" : "http://a.cdninstagram.com/3.jpg" }));
  assert.deepEqual(pickPosts(m).map((x) => x.id), []);
  assert.deepEqual(
    pickPosts(m, 9, fake).map((x) => x.imageUrl),
    [`${fake}/img/1.jpg`],
  );
});

test("칸 수: 3개보다 적으면 0(숨김), 그 위로는 3 · 6 · 9 로 끊는다", () => {
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 25].map(visibleCount),
    [0, 0, 0, 3, 3, 3, 6, 6, 6, 9, 9, 9],
  );
});

test("대체 텍스트(Phase 4h): 캡션 첫 문장 · 해시태그 · 이모지 빼고 60자, 없으면 '@wannab.homecare 인스타그램 게시물' · 캡션은 앞 200자만", () => {
  const FALLBACK = "@wannab.homecare 인스타그램 게시물";
  assert.equal(altText(null), FALLBACK);
  assert.equal(altText("  "), FALLBACK);
  assert.equal(altText("#줄눈 #워너비홈케어 ✨🏠"), FALLBACK, "해시태그 · 이모지뿐");
  assert.equal(altText("가".repeat(80)), "가".repeat(60));
  assert.equal(altText("줄눈\n\n시공 #워너비"), "줄눈", "첫 줄");
  assert.equal(altText("✨ 욕실 줄눈 시공을 마쳤어요! 깔끔하게 바뀌었습니다. #줄눈 #욕실"), "욕실 줄눈 시공을 마쳤어요!");
  assert.equal(altText("#입주청소 강동구 입주청소 현장입니다. 다음 주 예약 받아요 👍"), "강동구 입주청소 현장입니다.");
  assert.equal(altText("🇰🇷👨‍👩‍👧 에어컨 분해 세척 3대 완료"), "에어컨 분해 세척 3대 완료", "국기 · 이어 붙인 이모지");
  assert.equal(altText("1.5평 베란다 탄성코트 시공 후 모습"), "1.5평 베란다 탄성코트 시공 후 모습", "숫자 속 점은 문장 끝이 아니다");
  assert.ok(!/[#\p{Extended_Pictographic}]/u.test(altText("새집증후군 시공 🌿 #새집증후군")));
  assert.equal(captionHead("나".repeat(250))?.length, 200);
});

// ---------- 암호화 ----------

test("토큰 암호화: 풀면 같은 값 · 암호문에 토큰 글자가 없다 · 매번 다른 암호문", () => {
  const token = `EAAG${randomBytes(40).toString("hex")}`;
  const a = encryptToken(token, KEY);
  const b = encryptToken(token, KEY);
  assert.match(a, /^v1\.[\w-]+\.[\w-]+\.[\w-]+$/);
  assert.notEqual(a, b);
  assert.ok(!a.includes(token.slice(4, 20)));
  assert.equal(decryptToken(a, KEY), token);
});

test("토큰 암호화: 열쇠가 다르면 · 한 글자라도 바뀌면 풀리지 않는다", () => {
  const sealed = encryptToken("token-value", KEY);
  assert.throws(() => decryptToken(sealed, randomBytes(32)));
  const parts = sealed.split(".");
  const flip = (s: string) => (s[0] === "A" ? "B" : "A") + s.slice(1);
  for (const i of [1, 2, 3]) {
    const bad = parts.map((p, j) => (j === i ? flip(p) : p)).join(".");
    assert.throws(() => decryptToken(bad, KEY), `${i}번째 조각을 바꾸면 실패`);
  }
  assert.throws(() => decryptToken(sealed.replace(/^v1/, "v2"), KEY));
  assert.throws(() => parseTokenKey(undefined));
  assert.throws(() => parseTokenKey(randomBytes(16).toString("base64")));
  assert.equal(parseTokenKey(randomBytes(32).toString("base64url")).length, 32);
});

// ---------- state ----------

test("state: 만든 것은 통과 · 위조 · 다른 비밀값 · 모양이 다르면 거부 · 15분 지나면 만료", () => {
  const now = 1_800_000_000;
  const { state, nonce, expiresAt } = createState(SECRET, now);
  assert.equal(expiresAt.getTime(), (now + 900) * 1000);
  assert.deepEqual(checkState(state, SECRET, now), { ok: true, nonce });
  const [n, exp, sig] = state.split(".");
  assert.equal(checkState(`${n}.${Number(exp) + 600}.${sig}`, SECRET, now).ok, false, "만료를 늘리면 서명이 맞지 않음");
  assert.deepEqual(checkState(`${n}.${exp}.${sig.slice(0, -1)}${sig.endsWith("A") ? "B" : "A"}`, SECRET, now), { ok: false, reason: "invalid_signature" });
  assert.deepEqual(checkState(state, "t".repeat(48), now), { ok: false, reason: "invalid_signature" });
  assert.deepEqual(checkState("abc", SECRET, now), { ok: false, reason: "malformed" });
  assert.deepEqual(checkState(null, SECRET, now), { ok: false, reason: "missing" });
  assert.deepEqual(checkState(state, SECRET, now + 901), { ok: false, reason: "expired" });
  assert.throws(() => createState("short"));
});

test("state: 같은 state 는 한 번만 받아들인다(두 번째는 'used')", async () => {
  const now = 1_800_000_000;
  const { state } = createState(SECRET, now);
  const used = new Set<string>();
  const take = async (nonce: string) => (used.has(nonce) ? false : (used.add(nonce), true));
  assert.equal((await acceptState(state, SECRET, take, now)).ok, true);
  assert.deepEqual(await acceptState(state, SECRET, take, now), { ok: false, reason: "used" });
  // 서명이 틀리면 표시를 쓰지 않는다
  let called = 0;
  await acceptState(`${state}x`, SECRET, async () => (called++, true), now);
  assert.equal(called, 0);
});

// ---------- 가짜 메타 ----------

type Call = { path: string; params: URLSearchParams };
function fakeFetch(handler: (path: string, params: URLSearchParams) => { status?: number; body: unknown }, calls: Call[] = []): typeof fetch {
  return (async (input: string | URL | Request) => {
    const u = new URL(typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url);
    calls.push({ path: u.pathname, params: u.searchParams });
    const r = handler(u.pathname, u.searchParams);
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
}

test("코드 교환: 문서의 주소와 인자(client_id · client_secret · redirect_uri · code)로 부르고 토큰을 받는다", async () => {
  const calls: Call[] = [];
  const fetchImpl = fakeFetch(() => ({ body: { access_token: "TOKEN-123", token_type: "bearer" } }), calls);
  const r = await exchangeCode(APP, "CODE-1", SITE_REDIRECT_URI, { fetchImpl, env: LIVE });
  assert.equal(r.token, "TOKEN-123");
  assert.equal(r.expiresAt, null);
  assert.equal(calls[0].path, `/${GRAPH_VERSION}/oauth/access_token`);
  assert.equal(calls[0].params.get("client_id"), APP.appId);
  assert.equal(calls[0].params.get("client_secret"), APP.appSecret);
  assert.equal(calls[0].params.get("redirect_uri"), SITE_REDIRECT_URI);
  assert.equal(calls[0].params.get("code"), "CODE-1");
  const exp = await exchangeCode(APP, "C", SITE_REDIRECT_URI, { fetchImpl: fakeFetch(() => ({ body: { access_token: "T", expires_in: 5184000 } })), env: LIVE });
  assert.ok(exp.expiresAt && exp.expiresAt.getTime() > Date.now() + 59 * 86400_000);
  await assert.rejects(
    exchangeCode(APP, "C", SITE_REDIRECT_URI, { fetchImpl: fakeFetch(() => ({ status: 400, body: { error: { code: 100, type: "OAuthException" } } })), env: LIVE }),
    (e: unknown) => e instanceof MetaError && e.kind === "other" && e.code === 100,
  );
  await assert.rejects(
    exchangeCode(APP, "C", SITE_REDIRECT_URI, { fetchImpl: fakeFetch(() => ({ body: {} })), env: LIVE }),
    (e: unknown) => e instanceof MetaError && e.kind === "invalid",
  );
});

test("계정 확인: /me/assigned_instagram_accounts 를 부르고, wannab.homecare 가 아니면 거부한다", async () => {
  const calls: Call[] = [];
  const acc = await fetchAccounts("T", { fetchImpl: fakeFetch(() => ({ body: { data: [{ id: "17841400000000001", username: "someone.else" }] } }), calls), env: LIVE });
  assert.equal(calls[0].path, `/${GRAPH_VERSION}/me/assigned_instagram_accounts`);
  assert.equal(calls[0].params.get("fields"), "id,username");
  assert.deepEqual(chooseAccount(acc), { ok: false, why: "other_account" });
  assert.deepEqual(chooseAccount([]), { ok: false, why: "no_account" });
  const ok = chooseAccount([
    { id: "1", username: "other" },
    { id: "17841400000000002", username: "Wannab.Homecare" },
  ]);
  assert.ok(ok.ok && ok.account.id === "17841400000000002");
});

test("토큰 상태: debug_token 은 앱 토큰으로 부르고, expires_at 0 은 '만료 없음'", async () => {
  const calls: Call[] = [];
  const st = await debugToken(APP, "T", { fetchImpl: fakeFetch(() => ({ body: { data: { is_valid: true, expires_at: 0, data_access_expires_at: 0 } } }), calls), env: LIVE });
  assert.deepEqual(st, { valid: true, expiresAt: null, dataAccessExpiresAt: null, errorCode: null });
  assert.equal(calls[0].path, `/${GRAPH_VERSION}/debug_token`);
  assert.equal(calls[0].params.get("access_token"), `${APP.appId}|${APP.appSecret}`);
  const bad = await debugToken(APP, "T", { fetchImpl: fakeFetch(() => ({ body: { data: { is_valid: false, expires_at: 1_700_000_000, error: { code: 190 } } } })), env: LIVE });
  assert.equal(bad.valid, false);
  assert.equal(bad.errorCode, 190);
  assert.equal(bad.expiresAt?.getTime(), 1_700_000_000_000);
});

test("오류 분류: 190 → 토큰(다시 연결), 10 · 200 – 299 → 권한(다시 연결), 4 · 17 · 32 · 613 · 80002 → 한도, 나머지 → 기타", () => {
  const k = (code: number, sub?: number) => classifyMetaError(400, { error: { code, error_subcode: sub, type: "OAuthException" } });
  assert.equal(k(190, 463).kind, "token");
  assert.equal(k(190, 463).label, "token:190/463");
  assert.equal(k(10).kind, "permission");
  assert.equal(k(200).kind, "permission");
  assert.equal(k(299).kind, "permission");
  for (const c of [4, 17, 32, 613, 80002]) assert.equal(k(c).kind, "rate");
  assert.equal(k(100).kind, "other");
  assert.equal(classifyMetaError(500, null).kind, "other");
  assert.ok(needsReconnect(k(190)) && needsReconnect(k(10)));
  assert.ok(!needsReconnect(k(4)) && !needsReconnect(new MetaError("network")));
});

// ---------- 가져오기 ----------

function memory(conn: Partial<InstagramConnectionRow> | null, posts: InstagramPostRow[] = []) {
  const state = {
    conn: conn
      ? ({
          is_test: true,
          ig_user_id: "17841400000000002",
          username: "wannab.homecare",
          token_ciphertext: encryptToken("TOKEN-OK", KEY),
          token_expires_at: null,
          connected_at: "2026-12-01T00:00:00.000Z",
          connected_via: "owner",
          checked_at: null,
          synced_at: null,
          manual_sync_at: null,
          status: "connected",
          last_error: null,
          updated_at: "2026-12-01T00:00:00.000Z",
          ...conn,
        } as InstagramConnectionRow)
      : null,
    posts: new Map(posts.map((p) => [p.id, p])),
    files: new Set(posts.map((p) => p.image_path)),
  };
  const store: InstagramStore = {
    readConnection: async () => (state.conn ? { ...state.conn } : null),
    saveConnection: async () => {},
    updateConnection: async (patch) => {
      if (state.conn) state.conn = { ...state.conn, ...patch } as InstagramConnectionRow;
    },
    deleteConnection: async () => {
      state.conn = null;
    },
    readPosts: async () => [...state.posts.values()].sort((a, b) => a.position - b.position),
    upsertPosts: async (rows: PostInput[]) => {
      for (const r of rows) state.posts.set(r.id, { ...r, is_test: true, created_at: "x" });
    },
    deletePosts: async (ids) => {
      for (const id of ids) state.posts.delete(id);
    },
  };
  const files: InstagramFiles = {
    put: async (p) => void state.files.add(p),
    remove: async (ps) => ps.forEach((p) => state.files.delete(p)),
    list: async () => [...state.files],
  };
  return { state, store, files };
}

function graphFor(list: () => GraphMedia[], opts: { mediaError?: { status: number; code: number; sub?: number } } = {}) {
  return {
    env: LIVE,
    fetchImpl: fakeFetch((path) => {
      if (path.endsWith("/media")) {
        if (opts.mediaError) return { status: opts.mediaError.status, body: { error: { code: opts.mediaError.code, error_subcode: opts.mediaError.sub, type: "OAuthException" } } };
        return { body: { data: list() } };
      }
      if (path.endsWith("/debug_token")) return { body: { data: { is_valid: true, expires_at: 0 } } };
      return { status: 404, body: { error: { code: 803 } } };
    }),
  };
}

const quiet = () => {};
const fakeImage = async () => Buffer.from("img");

test("가져오기: 연결 줄이 없으면 아무것도 하지 않는다", async () => {
  const m = memory(null);
  assert.deepEqual(await syncInstagram({ store: m.store, files: m.files, tokenKey: KEY_B64, log: quiet }), { ok: false, why: "not-connected" });
});

test("가져오기: 최신 9개를 옮겨 두고, 새 게시물이 생기면 맨 앞이 바뀌고 아홉 번째는 줄 · 사진이 지워진다", async () => {
  let list = media(12);
  const m = memory({});
  let revalidated = 0;
  const downloads: string[] = [];
  const deps = {
    store: m.store,
    files: m.files,
    graph: graphFor(() => list),
    app: null,
    tokenKey: KEY_B64,
    log: quiet,
    download: async (u: string) => (downloads.push(u), Buffer.from("img")),
    convert: async (b: Buffer) => b,
    revalidate: () => void revalidated++,
  };
  const first = await syncInstagram(deps);
  assert.deepEqual(first, { ok: true, count: 9, added: 9, removed: 0, skipped: 0 });
  assert.equal(m.state.files.size, 9);
  assert.equal(revalidated, 1);
  const ninth = (await m.store.readPosts())[8];
  // 새 게시물 하나
  list = [...media(1, () => ({ id: "17900000000009999", permalink: "https://www.instagram.com/p/NEW/", timestamp: "2026-12-05T00:00:00Z" })), ...list];
  downloads.length = 0;
  const second = await syncInstagram(deps);
  assert.deepEqual(second, { ok: true, count: 9, added: 1, removed: 1, skipped: 0 });
  assert.equal(downloads.length, 1, "새 게시물만 내려받는다");
  const posts = await m.store.readPosts();
  assert.equal(posts[0].id, "17900000000009999");
  assert.equal(posts.length, 9);
  assert.ok(!posts.some((p) => p.id === ninth.id), "아홉 번째 줄이 빠짐");
  assert.ok(!m.state.files.has(ninth.image_path), "아홉 번째 사진 파일이 지워짐");
  assert.equal(m.state.files.size, 9);
  assert.equal(m.state.conn?.status, "connected");
});

test("가져오기: 사진을 못 받은 게시물은 건너뛰고 다음 것으로 채운다", async () => {
  const m = memory({});
  const r = await syncInstagram({
    store: m.store,
    files: m.files,
    graph: graphFor(() => media(12)),
    app: null,
    tokenKey: KEY_B64,
    log: quiet,
    download: async (u: string) => {
      if (u.includes("/p1.jpg")) throw new Error("x");
      return Buffer.from("img");
    },
    convert: async (b: Buffer) => b,
  });
  assert.ok(r.ok && r.count === 9 && r.skipped === 1);
  assert.ok(!(await m.store.readPosts()).some((p) => p.permalink.endsWith("/POST1/")));
});

test("가져오기: 토큰 만료(190) → needs_reconnect, 옮겨 둔 게시물 · 사진은 그대로", async () => {
  const m = memory({});
  const base = { store: m.store, files: m.files, app: null, tokenKey: KEY_B64, log: quiet, download: fakeImage, convert: async (b: Buffer) => b };
  await syncInstagram({ ...base, graph: graphFor(() => media(9)) });
  const before = (await m.store.readPosts()).map((p) => p.id);
  const r = await syncInstagram({ ...base, graph: graphFor(() => [], { mediaError: { status: 400, code: 190, sub: 463 } }) });
  assert.deepEqual(r, { ok: false, why: "reconnect", error: "token:190/463" });
  assert.equal(m.state.conn?.status, "needs_reconnect");
  assert.equal(m.state.conn?.last_error, "token:190/463");
  assert.deepEqual(
    (await m.store.readPosts()).map((p) => p.id),
    before,
  );
  assert.equal(m.state.files.size, 9);
  // 다시 되면 connected 로 돌아온다
  const again = await syncInstagram({ ...base, graph: graphFor(() => media(9)) });
  assert.ok(again.ok);
  assert.equal(m.state.conn?.status, "connected");
  assert.equal(m.state.conn?.last_error, null);
});

test("가져오기: 권한 오류(10)도 needs_reconnect, 한도 · 네트워크 오류는 상태를 바꾸지 않는다", async () => {
  const m = memory({});
  const base = { store: m.store, files: m.files, app: null, tokenKey: KEY_B64, log: quiet, download: fakeImage, convert: async (b: Buffer) => b };
  const rate = await syncInstagram({ ...base, graph: graphFor(() => [], { mediaError: { status: 400, code: 4 } }) });
  assert.deepEqual(rate, { ok: false, why: "error", error: "rate:4" });
  assert.equal(m.state.conn?.status, "connected");
  const net = await syncInstagram({ ...base, graph: { env: LIVE, fetchImpl: (async () => { throw new TypeError("fail"); }) as unknown as typeof fetch } });
  assert.deepEqual(net, { ok: false, why: "error", error: "network" });
  assert.equal(m.state.conn?.status, "connected");
  const perm = await syncInstagram({ ...base, graph: graphFor(() => [], { mediaError: { status: 403, code: 10 } }) });
  assert.equal(perm.ok ? "" : perm.why, "reconnect");
  assert.equal(m.state.conn?.status, "needs_reconnect");
});

test("가져오기: 토큰 상태 확인(하루 한 번)에서 무효면 needs_reconnect", async () => {
  const m = memory({});
  const fetchImpl = fakeFetch((path) => (path.endsWith("/debug_token") ? { body: { data: { is_valid: false, expires_at: 0, error: { code: 190 } } } } : { body: { data: [] } }));
  const r = await syncInstagram({ store: m.store, files: m.files, app: APP, checkToken: true, tokenKey: KEY_B64, log: quiet, graph: { env: LIVE, fetchImpl } });
  assert.deepEqual(r, { ok: false, why: "reconnect", error: "token:190" });
  assert.equal(m.state.conn?.status, "needs_reconnect");
  assert.ok(m.state.conn?.checked_at);
});

test("가져오기: 열쇠가 없거나 다르면 'unconfigured'(상태는 그대로)", async () => {
  const m = memory({});
  assert.deepEqual(await syncInstagram({ store: m.store, files: m.files, tokenKey: "", log: quiet }), { ok: false, why: "unconfigured", error: "key" });
  assert.deepEqual(await syncInstagram({ store: m.store, files: m.files, tokenKey: randomBytes(32).toString("base64"), log: quiet }), {
    ok: false,
    why: "unconfigured",
    error: "key",
  });
  assert.equal(m.state.conn?.status, "connected");
  // Phase 7b: 흔적을 남긴다(예전에는 로그만 남아 DB 로는 알 수 없었다)
  assert.equal(m.state.conn?.last_error, "key");
});

// ---------- Phase 7b: 실패 길마다 last_error ----------

const base7b = (m: ReturnType<typeof memory>) => ({
  store: m.store,
  files: m.files,
  tokenKey: KEY_B64,
  log: quiet,
  download: fakeImage,
  convert: async (b: Buffer) => b,
});

test("가져오기(7b): 매일(checkToken) 성공하면 checked_at · synced_at 이 그 시각으로 바뀌고 last_error 는 비운다", async () => {
  const m = memory({ last_error: "run" });
  const at = new Date("2026-12-17T00:05:00.000Z");
  const r = await syncInstagram({ ...base7b(m), app: APP, checkToken: true, graph: graphFor(() => media(9)), now: () => at });
  assert.equal(r.ok, true);
  assert.equal(m.state.conn?.checked_at, at.toISOString());
  assert.equal(m.state.conn?.synced_at, at.toISOString());
  assert.equal(m.state.conn?.last_error, null);
});

test("가져오기(7b): 저장 중 예외가 나면 'run' 을 남기고, 옮겨 둔 게시물 · 상태는 그대로", async () => {
  const m = memory({});
  await syncInstagram({ ...base7b(m), app: null, graph: graphFor(() => media(9)) });
  const before = (await m.store.readPosts()).map((p) => p.id);
  const broken = { ...m.store, upsertPosts: async () => { throw new Error("db:57014"); } };
  const r = await syncInstagram({ ...base7b(m), store: broken, app: null, graph: graphFor(() => media(10)) });
  assert.deepEqual(r, { ok: false, why: "error", error: "run" });
  assert.equal(m.state.conn?.last_error, "run");
  assert.equal(m.state.conn?.status, "connected");
  assert.deepEqual((await m.store.readPosts()).map((p) => p.id), before);
});

test("가져오기(7b): 기록 쓰기마저 실패해도 예외를 던지지 않는다(결과 낱말은 돌려준다)", async () => {
  const m = memory({});
  const broken = {
    ...m.store,
    updateConnection: async () => {
      throw new Error("db:08006");
    },
  };
  const r = await syncInstagram({ ...base7b(m), store: broken, tokenKey: "" });
  assert.deepEqual(r, { ok: false, why: "unconfigured", error: "key" });
  const r2 = await syncInstagram({ ...base7b(m), store: broken, app: null, graph: graphFor(() => [], { mediaError: { status: 400, code: 4 } }) });
  assert.deepEqual(r2, { ok: false, why: "error", error: "run" });
});

test("가져오기(7b): 토큰 상태 확인만 실패(네트워크)하면 가져오기는 하고 last_error 'check' — 다음에 확인되면 비운다", async () => {
  const m = memory({});
  const ok = graphFor(() => media(9));
  const fetchImpl = (async (input: string | URL | Request) => {
    const u = String(input instanceof Request ? input.url : input);
    if (u.includes("/debug_token")) throw new TypeError("fail");
    return ok.fetchImpl(input);
  }) as typeof fetch;
  const r = await syncInstagram({ ...base7b(m), app: APP, checkToken: true, graph: { env: LIVE, fetchImpl } });
  assert.equal(r.ok, true);
  assert.equal(m.state.conn?.last_error, "check");
  assert.equal(m.state.conn?.checked_at, null);
  assert.ok(m.state.conn?.synced_at);
  await syncInstagram({ ...base7b(m), app: APP, checkToken: true, graph: ok });
  assert.equal(m.state.conn?.last_error, null);
  assert.ok(m.state.conn?.checked_at);
});

test("가져오기(7b): 메인 다시 그리기가 실패해도 가져오기는 성공으로 끝난다", async () => {
  const m = memory({});
  const r = await syncInstagram({
    ...base7b(m),
    app: null,
    graph: graphFor(() => media(9)),
    revalidate: () => {
      throw new Error("static generation store missing");
    },
  });
  assert.equal(r.ok, true);
  assert.equal(m.state.conn?.last_error, null);
});

// ---------- 규칙 · 주소 ----------

test("메타 주소: 가짜 서버는 격리 서버에서만, Vercel 에서는 무시한다", () => {
  const fake = "http://127.0.0.1:3299";
  assert.equal(metaHosts({ INSTAGRAM_FAKE_META: fake }).fake, false, "이름표 없으면 실제 메타");
  assert.equal(metaHosts({ INSTAGRAM_FAKE_META: fake, SITE_CONTENT_NS: "e2e", VERCEL: "1" }).fake, false, "Vercel 은 무시");
  assert.equal(metaHosts({ INSTAGRAM_FAKE_META: "https://evil.example", SITE_CONTENT_NS: "e2e" }).fake, false, "로컬 주소만");
  const h = metaHosts({ INSTAGRAM_FAKE_META: fake, SITE_CONTENT_NS: "e2e" });
  assert.deepEqual(h, { graph: `${fake}/graph`, dialog: `${fake}/dialog/oauth`, fake: true });
  assert.equal(metaHosts({}).graph, "https://graph.facebook.com");
  assert.equal(metaHosts({}).dialog, "https://www.facebook.com/dialog/oauth");
});

test("로그인 주소: client_id · config_id · redirect_uri · response_type=code · override_default_response_type · state", () => {
  const u = new URL(dialogUrl(APP, SITE_REDIRECT_URI, "STATE", LIVE));
  assert.equal(u.origin + u.pathname, "https://www.facebook.com/dialog/oauth");
  assert.deepEqual(Object.fromEntries(u.searchParams), {
    client_id: APP.appId,
    config_id: APP.configId,
    redirect_uri: "https://wannabhomecare.com/api/instagram/callback",
    response_type: "code",
    override_default_response_type: "true",
    state: "STATE",
  });
  assert.equal(redirectUri("https://wannabhomecare-abc.vercel.app", LIVE), SITE_REDIRECT_URI, "실제 배포는 저장한 주소 그대로");
  assert.equal(redirectUri("http://localhost:3200", { SITE_CONTENT_NS: "e2e" }), "http://localhost:3200/api/instagram/callback");
});

test("사진 주소: https 의 메타 사진 서버만 내려받는다", () => {
  assert.ok(imageHostAllowed("https://scontent-icn2-1.cdninstagram.com/v/a.jpg?x=1", LIVE));
  assert.ok(imageHostAllowed("https://scontent.xx.fbcdn.net/v/a.jpg", LIVE));
  assert.ok(!imageHostAllowed("http://scontent.cdninstagram.com/a.jpg", LIVE));
  assert.ok(!imageHostAllowed("https://cdninstagram.com.evil.example/a.jpg", LIVE));
  assert.ok(!imageHostAllowed("https://169.254.169.254/latest", LIVE));
  const e2e = { SITE_CONTENT_NS: "e2e", INSTAGRAM_FAKE_META: "http://127.0.0.1:3299" };
  assert.ok(imageHostAllowed("http://127.0.0.1:3299/img/1.jpg", e2e));
  assert.ok(!imageHostAllowed("http://127.0.0.1:3300/img/1.jpg", e2e));
});

test("규칙: 1분에 한 번 · 만료 14일 전 알림 · 설정 전 이름", () => {
  const now = new Date("2026-12-06T00:00:00Z");
  assert.ok(manualAllowed(null, now));
  assert.ok(!manualAllowed("2026-12-05T23:59:30Z", now));
  assert.ok(manualAllowed("2026-12-05T23:59:00Z", now));
  assert.ok(!expiringSoon(null, now));
  assert.ok(expiringSoon("2026-12-19T00:00:00Z", now));
  assert.ok(!expiringSoon("2026-12-21T00:00:00Z", now));
  assert.deepEqual(missingConfig({}), ["META_APP_ID", "META_APP_SECRET", "META_LOGIN_CONFIG_ID", "INSTAGRAM_TOKEN_KEY"]);
  assert.deepEqual(missingConfig({ META_APP_ID: "123456", META_APP_SECRET: "x", META_LOGIN_CONFIG_ID: "654321", INSTAGRAM_TOKEN_KEY: KEY_B64 }), []);
});
