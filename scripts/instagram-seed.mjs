#!/usr/bin/env node
/**
 * Phase 5 · 예비 길(나): 팀장이 메타 앱 화면에서 만든 토큰을 DB 로 옮긴다.
 *
 *   node --env-file=.env.local scripts/instagram-seed.mjs
 *
 * 1. .env.local 의 INSTAGRAM_SEED_TOKEN 으로 계정을 확인한다(GET /me/assigned_instagram_accounts).
 *    계정 이름이 wannab.homecare 가 아니면 저장하지 않고 멈춘다.
 * 2. INSTAGRAM_TOKEN_KEY 로 암호화해 DB(instagram_connection)에 저장한다.
 * 3. 실제 주소의 POST /api/instagram/sync(CRON_SECRET)를 불러 첫 가져오기를 시킨다.
 * 4. 계정 이름과 게시물 수만 출력한다. 토큰은 어떤 모양으로도 출력하지 않는다.
 * 끝나면 .env.local 에서 INSTAGRAM_SEED_TOKEN 줄을 지운다(사람이). Vercel 에는 올리지 않는다.
 *
 * 격리된 로컬 e2e 서버 시험(SITE_CONTENT_NS=e2e)에서는 시험 줄에 저장하고, 가짜 메타 서버와 BASE_URL(로컬)을 쓴다.
 */
import { register } from "tsx/esm/api";

register();
const { isTestRows } = await import("../src/lib/instagram/config.ts");
const { saveToken } = await import("../src/lib/instagram/service.ts");

const token = process.env.INSTAGRAM_SEED_TOKEN?.trim();
if (!token) {
  console.log("INSTAGRAM_SEED_TOKEN 이 없어 건너뜁니다.");
  process.exit(0);
}
const test = isTestRows();
const base = (test ? process.env.BASE_URL || "http://localhost:3200" : "https://wannabhomecare.com").replace(/\/$/, "");
if (test && !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base)) {
  console.error("시험(SITE_CONTENT_NS=e2e)은 로컬 격리 서버에만 보냅니다.");
  process.exit(2);
}

const saved = await saveToken(token, "seed");
if (!saved.ok) {
  const why = {
    other_account: "다른 계정입니다(wannab.homecare 가 아님). 저장하지 않았습니다.",
    no_account: "이 토큰에 연결된 인스타그램 계정이 없습니다. 저장하지 않았습니다.",
    unconfigured: "INSTAGRAM_TOKEN_KEY 가 없거나 모양이 다릅니다. 저장하지 않았습니다.",
    meta: `메타가 계정 확인을 거절했습니다(${saved.error ?? "오류"}). 저장하지 않았습니다.`,
  }[saved.why];
  console.error(why);
  process.exit(1);
}
console.log(`계정 @${saved.username} 연결을 저장했습니다(암호화)${test ? " — 시험 줄" : ""}.`);

const secret = process.env.CRON_SECRET;
if (!secret) {
  console.error("CRON_SECRET 이 없어 첫 가져오기를 부르지 못했습니다. 다음 날 Cron 이 가져옵니다.");
  process.exit(1);
}
const res = await fetch(`${base}/api/instagram/sync`, { method: "POST", headers: { authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(90_000) });
const body = await res.json().catch(() => ({}));
if (!res.ok || !body.ok) {
  console.error(`첫 가져오기 실패: HTTP ${res.status} · ${body.why ?? ""} ${body.error ?? ""}`.trim());
  process.exit(1);
}
console.log(`첫 가져오기: 게시물 ${body.count}개(새로 옮김 ${body.added}개).`);
