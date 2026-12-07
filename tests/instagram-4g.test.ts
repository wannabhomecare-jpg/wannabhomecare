/**
 * Phase 4g 인스타그램 — 단위 시험(바깥 통신 없음).
 *  - 연결 시도 기록: 오류 종류만 남는 꼴 · 브라우저 묶음 · 쉬운 말 · '마지막 연결 시도'(15분 지나도 안 돌아오면 그렇게 말한다)
 *  - 연결 길 세 곳(관리자 단추 · 연결 링크 · 돌아오는 주소)이 단계마다 한 줄을 남기고, 값(코드 · state · 토큰 · 링크)은 넘기지 않는다
 *  - 게시물 직접 올리기: 주소 확인(https://www.instagram.com/p/ · /reel/ 만) · 9개 · 순서 · 경로 · 메인에 보일 차례(자동 우선)
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { attemptLines, browserKind, cleanDetail, describeAttempt, lastAttempt, type AttemptRow } from "../src/lib/instagram/attempts";
import {
  altOrDefault,
  cleanAlt,
  MANUAL_GUIDE,
  manualPath,
  MAX_MANUAL,
  moveManual,
  normalizeManual,
  normalizePostUrl,
  ownManualPath,
  pickFeed,
  type ManualPost,
} from "../src/lib/instagram/manual";
import { formatMonthDayHM } from "../src/lib/time";

const at = (iso: string, stage: AttemptRow["stage"], via: AttemptRow["via"] = null, detail: string | null = null): AttemptRow => ({ created_at: iso, stage, via, detail });

test("4g 기록: 오류 종류는 짧은 꼴만 남는다(값 · 주소 · 문장은 빠진다)", () => {
  assert.equal(cleanDetail("token:190/463"), "token:190/463");
  assert.equal(cleanDetail("network"), "network");
  assert.equal(cleanDetail(null), null);
  assert.equal(cleanDetail(""), null);
  assert.equal(cleanDetail("token:abc?code=XYZ"), "token");
  assert.equal(cleanDetail("https://graph.instagram.com/x?access_token=SECRET"), "other");
  assert.equal(cleanDetail("IGQVJ_SECRET_TOKEN_VALUE"), "other");
});

test("4g 기록: 브라우저 묶음은 미리보기 · 카카오톡 · 브라우저 셋뿐", () => {
  assert.equal(browserKind("facebookexternalhit/1.1; kakaotalk-scrap/1.0; +https://devtalk.kakao.com/t/scrap/33984"), "preview");
  assert.equal(browserKind("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 KAKAOTALK 10.9.1"), "kakao");
  assert.equal(browserKind("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 KAKAOTALK 10.9.0"), "kakao");
  assert.equal(browserKind("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36"), "browser");
  assert.equal(browserKind(null), "browser");
});

test("4g 기록: 단계마다 쉬운 말 · 프롬프트 예시 문장", () => {
  assert.equal(describeAttempt(at("2026-12-07T01:12:00Z", "other_account", "link")), "메타 계정 목록에 wannab.homecare 없음");
  assert.equal(describeAttempt(at("x", "start", "admin")), "관리자 화면에서 메타 로그인 화면으로 보냈습니다");
  assert.equal(describeAttempt(at("x", "start", "link")), "연결 링크에서 메타 로그인 화면으로 보냈습니다");
  assert.match(describeAttempt(at("x", "exchange_failed", "link", "token:190")), /메타가 연결을 받아 주지 않았습니다 · 권한 값이 맞지 않습니다\(메타 코드 190\)/);
  assert.match(describeAttempt(at("x", "link_open", "link", "preview")), /미리보기/);
  assert.equal(describeAttempt(at("x", "connected", "link")), "연결됐습니다");
  for (const s of ["link_open", "link_closed", "start", "cancelled", "bad_state", "unconfigured", "exchange_failed", "account_failed", "no_account", "other_account", "connected"] as const) {
    const t = describeAttempt(at("x", s, "link", "network"));
    assert.ok(t.length > 3 && !/\(를\)|\(을\)|\(이\)|\(가\)/.test(t), `${s}: ${t}`);
  }
});

test("4g 기록: 마지막 연결 시도 — 시각은 '12/7 10:12' 꼴, 링크 열기만 있으면 그것, 15분 지나도 안 돌아오면 그렇게", () => {
  assert.equal(formatMonthDayHM("2026-12-07T01:12:00Z"), "12/7 10:12");
  const now = new Date("2026-12-07T10:00:00Z");
  assert.equal(lastAttempt([], now), null);
  // 사람이 열지 않고 카카오톡 미리보기만 읽었다
  const onlyPreview = lastAttempt([at("2026-12-07T09:05:32Z", "link_open", "link", "preview")], now);
  assert.equal(onlyPreview?.stage, "link_open");
  assert.match(onlyPreview!.text, /미리보기/);
  // 미리보기 뒤에 사람이 열었으면 사람이 연 줄
  assert.match(lastAttempt([at("2026-12-07T09:05:32Z", "link_open", "link", "preview"), at("2026-12-07T09:23:22Z", "link_open", "link", "kakao")], now)!.text, /카카오톡 안에서/);
  // 보냈는데 15분이 지나도 돌아오지 않음
  const lost = lastAttempt([at("2026-12-07T09:05:02Z", "start", "admin")], now)!;
  assert.equal(lost.stage, "no_return");
  assert.equal(lost.time, "12/7 18:05");
  assert.match(lost.text, /메타 화면에서 돌아오지 않았습니다/);
  // 15분 안이면 기다림
  assert.equal(lastAttempt([at("2026-12-07T09:55:00Z", "start", "link")], now)!.stage, "waiting");
  // 링크를 다시 열어도 '마지막 시도'는 결과 줄
  const done = lastAttempt([at("2026-12-07T09:23:30Z", "start", "link"), at("2026-12-07T09:28:03Z", "connected", "link"), at("2026-12-07T09:40:00Z", "link_closed", "link", "used")], now)!;
  assert.equal(done.stage, "connected");
  assert.equal(done.time, "12/7 18:28");
  assert.equal(attemptLines([at("2026-12-07T09:23:30Z", "start", "link"), at("2026-12-07T09:28:03Z", "connected", "link")])[0].text, "연결됐습니다");
});

test("4g 기록: 연결 길 세 곳이 단계마다 기록하고 값은 넘기지 않는다 · 표는 서버 키로만", () => {
  const cb = readFileSync("src/app/api/instagram/callback/route.ts", "utf8");
  for (const s of ["bad_state", "cancelled", "unconfigured", "exchange_failed", "connected"]) assert.ok(cb.includes(`recordAttempt("${s}"`), `callback ${s}`);
  // 위조 · 틀린 꼴의 state 는 남기지 않는다(우리가 서명한 state 가 만료 · 재사용일 때만)
  assert.match(cb, /if \(check\.reason === "expired" \|\| check\.reason === "used"\) await recordAttempt\("bad_state"\)/);
  assert.ok(/recordAttempt\(saved\.why === "meta" \? "account_failed" : saved\.why/.test(cb), "callback 계정 확인 결과");
  const link = readFileSync("src/app/instagram/connect/[token]/route.ts", "utf8");
  for (const s of ["link_open", "link_closed", "start", "unconfigured"]) assert.ok(link.includes(`recordAttempt("${s}"`), `link ${s}`);
  const admin = readFileSync("src/app/api/instagram/connect/route.ts", "utf8");
  assert.ok(admin.includes(`recordAttempt("start", { via: "admin" })`));
  for (const src of [cb, link, admin]) {
    for (const m of src.matchAll(/recordAttempt\(([^)]*)\)/g)) assert.ok(!/token|code|state|hash|url|request/i.test(m[1].replace(/saved\.why|"[a-z_]+"/g, "")), `기록에 값: ${m[1]}`);
  }
  const sql = readFileSync("supabase/migrations/20261207000001_instagram_connect_events.sql", "utf8");
  assert.match(sql, /enable row level security/);
  assert.match(sql, /revoke all on table public\.instagram_connect_events from anon, authenticated/);
  assert.ok(!/create policy/i.test(sql));
});

test("4g 직접 올리기: 주소는 https://www.instagram.com/p/ · /reel/ 만, 공유 꼬리는 뗀다", () => {
  assert.deepEqual(normalizePostUrl("https://www.instagram.com/p/DAbc123xyz/"), { ok: true, href: "https://www.instagram.com/p/DAbc123xyz/" });
  assert.deepEqual(normalizePostUrl(" https://www.instagram.com/reel/C9_xY-z12AB/?igsh=MWQ1ZGUxMzBkMA== "), { ok: true, href: "https://www.instagram.com/reel/C9_xY-z12AB/" });
  assert.deepEqual(normalizePostUrl("https://www.instagram.com/p/DAbc123xyz?utm_source=ig_web_copy_link#x"), { ok: true, href: "https://www.instagram.com/p/DAbc123xyz/" });
  for (const bad of [
    "",
    "DAbc123xyz",
    "http://www.instagram.com/p/DAbc123xyz/",
    "https://instagram.com/p/DAbc123xyz/",
    "https://www.instagram.com.evil.example/p/DAbc123xyz/",
    "https://evil.example/https://www.instagram.com/p/DAbc123xyz/",
    "https://www.instagram.com/wannab.homecare/",
    "https://www.instagram.com/stories/wannab.homecare/123/",
    "https://www.instagram.com/p/",
    "https://www.instagram.com/p/DAbc123xyz/extra/",
    ["https://user", ":pw", "@", "www.instagram.com/p/DAbc123xyz/"].join(""),
    "https://www.instagram.com:8443/p/DAbc123xyz/",
    "javascript:alert(1)//www.instagram.com/p/DAbc123xyz/",
    `https://www.instagram.com/p/${"a".repeat(400)}/`,
  ]) {
    assert.equal(normalizePostUrl(bad).ok, false, bad);
  }
  assert.equal(normalizePostUrl(42).ok, false);
});

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const mp = (n: number, test = false): ManualPost => ({ id: id(n), href: `https://www.instagram.com/p/CODE${n}xyz/`, path: manualPath(id(n), test), alt: "", createdAt: "" });

test("4g 직접 올리기: 9개까지 · 꼴이 틀린 줄은 뺀다 · 순서 바꾸기 · 경로", () => {
  assert.equal(MAX_MANUAL, 9);
  assert.equal(MANUAL_GUIDE, "@wannab.homecare 에 올라간 게시물 사진과 그 게시물 주소만 넣어 주세요.");
  const many = Array.from({ length: 12 }, (_, i) => mp(i + 1));
  assert.equal(normalizeManual(many).length, 9);
  assert.deepEqual(normalizeManual(null), []);
  const mixed = normalizeManual([mp(1), { ...mp(2), href: "https://evil.example/p/x/" }, { ...mp(3), path: "reviews/x.webp" }, { ...mp(4), id: "../x" }, mp(1), mp(5)]);
  assert.deepEqual(mixed.map((p) => p.id), [id(1), id(5)]);
  const list = [mp(1), mp(2), mp(3)];
  assert.deepEqual(moveManual(list, id(2), -1).map((p) => p.id), [id(2), id(1), id(3)]);
  assert.deepEqual(moveManual(list, id(3), 1).map((p) => p.id), [id(1), id(2), id(3)]);
  assert.deepEqual(moveManual(list, id(1), -1).map((p) => p.id), [id(1), id(2), id(3)]);
  assert.equal(manualPath(id(1), false), `instagram-manual/${id(1)}.webp`);
  assert.equal(manualPath(id(1), true), `e2e/instagram-manual/${id(1)}.webp`);
  assert.ok(ownManualPath(manualPath(id(1), true), true));
  assert.ok(!ownManualPath(manualPath(id(1), false), true), "격리 서버는 실제 사진을 지우지 못한다");
  assert.ok(!ownManualPath("instagram/1789.webp", false));
  assert.ok(!ownManualPath(`instagram-manual/../reviews/${id(1)}.webp`, false));
  assert.equal(cleanAlt("  욕실\n줄눈  작업 "), "욕실 줄눈 작업");
  assert.equal(cleanAlt("가".repeat(150)).length, 100);
  assert.equal(altOrDefault(""), "@wannab.homecare 인스타그램 게시물");
  assert.equal(altOrDefault("줄눈 시공 사진 ✨ #줄눈"), "줄눈 시공 사진");
});

test("4g 직접 올리기: 메인에 보일 차례 — 연결 + 자동 3개 이상이면 자동, 아니면 직접 3개 이상, 아니면 안내 한 칸", () => {
  const nine = Array.from({ length: 9 }, (_, i) => i);
  const eight = nine.slice(0, 8);
  assert.deepEqual(pickFeed(nine, nine.map((n) => n + 100)), { source: "auto", posts: nine });
  assert.deepEqual(pickFeed([1, 2], nine.map((n) => n + 100))?.source, "manual");
  assert.deepEqual(pickFeed(null, eight), { source: "manual", posts: eight.slice(0, 6) });
  assert.deepEqual(pickFeed(null, [1, 2, 3, 4, 5]), { source: "manual", posts: [1, 2, 3] });
  assert.equal(pickFeed(null, [1, 2]), null);
  assert.equal(pickFeed([], []), null);
});

test("4g 메인 구역: 자동 · 직접 게시물을 같은 칸으로, 방문자 브라우저에서 인스타그램을 부르지 않는다", () => {
  const src = readFileSync("src/components/landing/v2/InstagramSection.tsx", "utf8");
  assert.match(src, /data-instagram-source=\{source\}/);
  assert.ok(!/instagram\.com\/embed|cdninstagram|fbcdn|<script/i.test(src));
  const svc = readFileSync("src/lib/instagram/service.ts", "utf8");
  assert.match(svc, /return pickFeed\(auto, manual\)/);
  const admin = readFileSync("src/app/admin/instagram/ManualPosts.tsx", "utf8");
  assert.match(admin, /useSaving/);
  assert.ok(!/useTransition/.test(admin));
});
