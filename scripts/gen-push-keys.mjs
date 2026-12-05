#!/usr/bin/env node
/**
 * 휴대폰 알림(Web Push) VAPID 키 한 쌍 — Phase 4c.
 *
 *   node scripts/gen-push-keys.mjs            .env.local 에 WEB_PUSH_PUBLIC_KEY · WEB_PUSH_PRIVATE_KEY 가 없을 때만 만든다
 *   node scripts/gen-push-keys.mjs --vercel   그 값을 Vercel 프로젝트의 Production 에만 넣는다(없을 때만)
 *                                             공개 키는 plain, 개인 키는 sensitive. Preview · Development 에는 넣지 않는다
 *
 * 키는 다시 만들지 않는다(이미 등록한 휴대폰의 구독이 모두 쓸모없어진다). 하나만 있으면 멈춘다.
 * 값은 출력하지 않는다(이름 · 길이만). 토큰은 환경변수(.env.local)로만 읽는다.
 */
import { readFile, appendFile } from "node:fs/promises";
import path from "node:path";
import { generateVAPIDKeys } from "web-push";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const ENV_FILE = path.join(root, ".env.local");
const PUB = "WEB_PUSH_PUBLIC_KEY";
const PRIV = "WEB_PUSH_PRIVATE_KEY";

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
  if (has(PUB) && has(PRIV)) {
    console.log(`.env.local: ${PUB} 있음(${env[PUB].length}) · ${PRIV} 있음(${env[PRIV].length}) — 그대로 둡니다`);
    return env;
  }
  if (has(PUB) !== has(PRIV)) {
    console.error(`.env.local 에 ${has(PUB) ? PUB : PRIV} 하나만 있습니다. 짝이 맞지 않아 멈춥니다(다시 만들지 않음).`);
    process.exit(1);
  }
  const { publicKey, privateKey } = generateVAPIDKeys();
  const sep = text.length === 0 || text.endsWith("\n") ? "" : "\n";
  await appendFile(ENV_FILE, `${sep}# Phase 4c 휴대폰 알림(VAPID) — 다시 만들지 않는다\n${PUB}=${publicKey}\n${PRIV}=${privateKey}\n`, { mode: 0o600 });
  console.log(`.env.local: ${PUB} 만듦(${publicKey.length}) · ${PRIV} 만듦(${privateKey.length})`);
  return { ...env, [PUB]: publicKey, [PRIV]: privateKey };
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
  for (const [key, type] of [
    [PUB, "plain"],
    [PRIV, "sensitive"],
  ]) {
    const rows = envs.filter((e) => e.key === key);
    const bad = rows.filter((e) => e.target.some((t) => t !== "production"));
    if (bad.length) {
      console.error(`${key}: Production 밖(${bad.map((e) => e.target.join("·")).join(", ")})에도 있습니다. 손으로 확인해야 합니다. 멈춥니다.`);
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

const env = await local();
if (process.argv.includes("--vercel")) await vercel(env);
