/**
 * Lighthouse 모바일 성능 점수 — 읽기만 한다(화면을 열기만 한다).
 * Phase 2g 와 같은 방법: Lighthouse 12.8.2 · 모바일 기본값(느린 4G · CPU 4배 느리게 흉내) · 화면마다 여러 번 재고 중간값.
 * Lighthouse 는 봇 UA(Chrome-Lighthouse)라 방문 숫자를 올리지 않는다.
 *
 * 실행: BASE_URL=http://localhost:3200 LH_PATHS=/clean,/grout LH_RUNS=3 node tests/e2e/lighthouse.mjs
 *   격리 서버에서 잴 때는 러너로: node --env-file=.env.local tests/e2e/run-isolated.mjs --only=lighthouse
 *   OUT=<파일.json> 이면 결과를 파일로도 남긴다
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const LH = "lighthouse@12.8.2";
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor((s.length - 1) / 2)];
};

/**
 * LH_PIXEL=1(Phase 4e): 메타 픽셀이 실리는 조건으로 잰다 — 보통 휴대폰 UA · webdriver 끔.
 * 메타로 가는 이벤트(facebook.com/tr)와 방문 숫자(/api/visit)는 막는다(메타 코드 · 설정 파일만 받는다).
 */
const PIXEL_ON = process.env.LH_PIXEL === "1";
const PHONE_UA = "Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const EXTRA = PIXEL_ON ? [`--emulated-user-agent=${PHONE_UA}`, "--blocked-url-patterns=*facebook.com/tr*", "--blocked-url-patterns=*/api/visit*"] : [];

/** 한 번 재기 */
export function lighthouseOnce(url) {
  const out = execFileSync(
    "npx",
    ["-y", LH, url, "--quiet", "--only-categories=performance", "--output=json", "--output-path=stdout", `--chrome-flags=--headless=new --no-sandbox${PIXEL_ON ? " --disable-blink-features=AutomationControlled" : ""}`, ...EXTRA],
    { env: { ...process.env, CHROME_PATH: chromium.executablePath() }, maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] },
  );
  const r = JSON.parse(out.toString());
  if (r.runtimeError) throw new Error(`Lighthouse: ${r.runtimeError.code} ${r.runtimeError.message ?? ""}`);
  const a = (id) => r.audits[id]?.numericValue ?? NaN;
  return {
    score: Math.round((r.categories.performance.score ?? 0) * 100),
    fcp: a("first-contentful-paint"),
    lcp: a("largest-contentful-paint"),
    tbt: a("total-blocking-time"),
    cls: a("cumulative-layout-shift"),
    // 이 기계의 CPU 빠르기(Lighthouse 가 잰 값, 클수록 빠름) — 다른 때 잰 값과 견줄 때 본다
    bench: Math.round(r.environment?.benchmarkIndex ?? 0),
    // 메타 코드(fbevents.js)를 받았는가 — LH_PIXEL=1 로 잴 때 픽셀이 실제로 실렸는지 본다
    pixel: (r.audits["network-requests"]?.details?.items ?? []).some((i) => /connect\.facebook\.net\/.*fbevents\.js/.test(i.url ?? "")),
  };
}

/** 여러 번 재고 중간값(점수 기준으로 고른 번의 수치) */
export function lighthouseMedian(url, runs = 3) {
  const all = [];
  for (let i = 0; i < runs; i++) all.push(lighthouseOnce(url));
  const m = median(all.map((x) => x.score));
  const pick = all.find((x) => x.score === m);
  return { url, runs: all.map((x) => x.score), median: m, at: pick, pixels: all.filter((x) => x.pixel).length, bench: median(all.map((x) => x.bench)) };
}

export function formatRow(r) {
  const s = (ms) => `${(ms / 1000).toFixed(1)}초`;
  return `| \`${new URL(r.url).pathname}\` | ${r.runs.join(" · ")} → **${r.median}** | ${s(r.at.fcp)} · ${s(r.at.lcp)} · ${Math.round(r.at.tbt)}ms · ${r.at.cls.toFixed(3)}${PIXEL_ON ? ` · 메타 코드 ${r.pixels}/${r.runs.length}번` : ""}${r.bench ? ` · CPU ${r.bench}` : ""} |`;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const BASE = (process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
  const PATHS = (process.env.LH_PATHS || "/clean").split(",").filter(Boolean);
  const RUNS = Number(process.env.LH_RUNS || 3);
  const results = [];
  for (const p of PATHS) {
    // 처음 한 번은 캐시를 채우려고 열기만 한다(재지 않는다)
    await fetch(`${BASE}${p}`).catch(() => null);
    results.push(lighthouseMedian(`${BASE}${p}`, RUNS));
  }
  console.log(`Lighthouse ${LH} 모바일 기본값 · ${BASE} · 화면마다 ${RUNS}번\n| 화면 | 성능(→ 중간값) | 중간값 FCP · LCP · TBT · CLS |\n| --- | --- | --- |\n${results.map(formatRow).join("\n")}`);
  if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify({ base: BASE, lighthouse: LH, at: new Date().toISOString(), results }, null, 2));
}
