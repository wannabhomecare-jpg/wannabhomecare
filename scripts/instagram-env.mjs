#!/usr/bin/env node
/**
 * 인스타그램 연결용 값(Phase 5) — .env.local 확인과 Vercel Production 넣기.
 *
 *   node scripts/instagram-env.mjs            .env.local 에 4개가 있는지 본다. INSTAGRAM_TOKEN_KEY 가 없으면 무작위 32바이트로 만든다
 *   node scripts/instagram-env.mjs --vercel   그 값을 Vercel 프로젝트의 Production 에만 넣는다(없을 때만)
 *     META_APP_ID · META_LOGIN_CONFIG_ID: encrypted(비밀은 아니지만 서버에서만 쓴다)
 *     META_APP_SECRET · INSTAGRAM_TOKEN_KEY: sensitive
 *   Preview · Development 에는 넣지 않는다. 다른 대상에 이미 있으면 멈춘다(손으로 확인).
 *
 * INSTAGRAM_TOKEN_KEY 는 다시 만들지 않는다(바꾸면 저장된 토큰을 풀 수 없어 다시 연결해야 한다).
 * 값은 출력하지 않는다(이름 · 종류 · 길이만). 토큰은 환경변수(.env.local)로만 읽는다.
 * 인스타그램 접근 토큰 자체는 Vercel 에 넣지 않는다(DB 에 암호화해서만 둔다).
 */
import { randomBytes } from "node:crypto";
import { appendFile, readFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const ENV_FILE = path.join(root, ".env.local");
const KEYS = [
  ["META_APP_ID", "encrypted"],
  ["META_LOGIN_CONFIG_ID", "encrypted"],
  ["META_APP_SECRET", "sensitive"],
  ["INSTAGRAM_TOKEN_KEY", "sensitive"],
];

function readEnvFile(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}

async function local() {
  const text = await readFile(ENV_FILE, "utf8").catch(() => "");
  const env = readEnvFile(text);
  const has = (k) => typeof env[k] === "string" && env[k].length > 0;
  if (!has("INSTAGRAM_TOKEN_KEY")) {
    const key = randomBytes(32).toString("base64");
    const sep = text.length === 0 || text.endsWith("\n") ? "" : "\n";
    await appendFile(ENV_FILE, `${sep}# Phase 5 인스타그램 토큰 암호화 열쇠 — 다시 만들지 않는다\nINSTAGRAM_TOKEN_KEY=${key}\n`, { mode: 0o600 });
    env.INSTAGRAM_TOKEN_KEY = key;
    console.log(`.env.local: INSTAGRAM_TOKEN_KEY 만듦(${key.length})`);
  }
  const missing = KEYS.map(([k]) => k).filter((k) => !has(k));
  for (const [k] of KEYS) console.log(`.env.local ${k}: ${env[k] ? `있음(${env[k].length})` : "없음"}`);
  return { env, missing };
}

async function vercel(env) {
  const token = process.env.VERCEL_TOKEN ?? env.VERCEL_TOKEN;
  const team = process.env.VERCEL_TEAM_ID ?? env.VERCEL_TEAM_ID;
  const project = process.env.VERCEL_PROJECT_ID ?? env.VERCEL_PROJECT_ID;
  if (!token || !team || !project) {
    console.error("VERCEL_TOKEN · VERCEL_TEAM_ID · VERCEL_PROJECT_ID 가 필요합니다(.env.local).");
    process.exit(1);
  }
  const api = (p, init = {}) =>
    fetch(`https://api.vercel.com${p}${p.includes("?") ? "&" : "?"}teamId=${team}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    });
  const list = await api(`/v10/projects/${project}/env`);
  if (!list.ok) {
    console.error(`Vercel 환경변수 목록을 읽지 못했습니다(${list.status}).`);
    process.exit(1);
  }
  const envs = (await list.json()).envs ?? [];
  for (const [key, type] of KEYS) {
    const rows = envs.filter((e) => e.key === key);
    const bad = rows.filter((e) => (e.target ?? []).some((t) => t !== "production"));
    if (bad.length) {
      console.error(`${key}: Production 밖(${bad.map((e) => (e.target ?? []).join("·")).join(", ")})에도 있습니다. 손으로 확인해야 합니다. 멈춥니다.`);
      process.exit(1);
    }
    if (rows.length) {
      console.log(`Vercel ${key}: 이미 있음(Production, ${rows[0].type}) — 그대로 둡니다`);
      continue;
    }
    const res = await api(`/v10/projects/${project}/env`, {
      method: "POST",
      body: JSON.stringify({ key, value: env[key], type, target: ["production"] }),
    });
    if (!res.ok) {
      console.error(`Vercel ${key}: 넣지 못했습니다(${res.status}).`);
      process.exit(1);
    }
    console.log(`Vercel ${key}: 넣음(Production 만, ${type}, 길이 ${env[key].length})`);
  }
}

const { env, missing } = await local();
if (process.argv.includes("--vercel")) {
  if (missing.length) {
    console.error(`.env.local 에 없는 값: ${missing.join(" · ")} — Vercel 에 넣지 않고 멈춥니다(팀장님이 .env.local 에 넣은 뒤 다시).`);
    process.exit(1);
  }
  await vercel(env);
}
