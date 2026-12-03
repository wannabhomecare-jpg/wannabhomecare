/**
 * 오픈 전환 — npm run launch
 *
 *   npm run launch                 점검 → production 환경변수 2개 바꿈 → 다시 배포 → 실제 주소 확인
 *   npm run launch -- --allow=sync Phase 3(시트·메일·메일 도메인 인증) 실패만 예외로 두고 오픈(사용자가 지시했을 때만)
 *   npm run launch -- --rollback   두 값을 미리보기로 되돌리고 다시 배포
 *   npm run launch -- --verify     바꾸지 않고 실제 주소 확인만
 *   npm run launch -- --plan       바꾸지 않고 점검 결과 · 도메인 상태 · 바꿀 환경변수만 보여 줌
 *
 * - 바꾸는 값은 Vercel production 의 NEXT_PUBLIC_SITE_STAGE · NEXT_PUBLIC_SITE_URL 둘뿐. preview 환경은 그대로.
 * - 토큰·ID 는 .env.local(환경변수)에서 읽고 출력하지 않는다.
 * - 도메인이 Vercel 에서 '설정 안 됨'이면 바꾸지 않고 멈춘다.
 */
import tls from "node:tls";
import { runLaunchChecks, printLaunchChecks } from "./check-launch";

const DOMAIN = "wannabhomecare.com";
const SITE = `https://${DOMAIN}`;
const VERCEL_APP = "wannabhomecare.vercel.app";

const args = process.argv.slice(2);
const ROLLBACK = args.includes("--rollback");
const VERIFY_ONLY = args.includes("--verify");
const PLAN = args.includes("--plan");
const allowArg = args.find((a) => a.startsWith("--allow="))?.slice("--allow=".length);
if (allowArg && allowArg !== "sync") {
  console.error(`--allow 는 sync 만 쓸 수 있습니다(받은 값: ${allowArg}).`);
  process.exit(2);
}
const ALLOW_SYNC = allowArg === "sync";

const { VERCEL_TOKEN, VERCEL_TEAM_ID, VERCEL_PROJECT_ID } = process.env;
if (!VERCEL_TOKEN || !VERCEL_TEAM_ID || !VERCEL_PROJECT_ID) {
  console.error(
    "VERCEL_TOKEN · VERCEL_TEAM_ID · VERCEL_PROJECT_ID 가 .env.local 에 있어야 합니다.",
  );
  process.exit(2);
}
const Q = `teamId=${VERCEL_TEAM_ID}`;

async function api<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(`https://api.vercel.com${path}${path.includes("?") ? "&" : "?"}${Q}`, {
        ...init,
        headers: {
          Authorization: `Bearer ${VERCEL_TOKEN}`,
          "Content-Type": "application/json",
          ...(init.headers ?? {}),
        },
      });
      const text = await r.text();
      if (!r.ok)
        throw Object.assign(
          new Error(`Vercel API ${r.status} ${path.split("?")[0]}: ${text.slice(0, 200)}`),
          { fatal: r.status < 500 },
        );
      return (text ? JSON.parse(text) : {}) as T;
    } catch (e) {
      if ((e as { fatal?: boolean }).fatal || i >= 3) throw e;
      await sleep(2000);
    }
  }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------- 환경변수 ----------
type EnvVar = { id: string; key: string; target: string[]; type: string; value?: string };

async function listEnv(): Promise<EnvVar[]> {
  return (await api<{ envs: EnvVar[] }>(`/v10/projects/${VERCEL_PROJECT_ID}/env`)).envs;
}
async function envValue(id: string): Promise<string | undefined> {
  return (await api<EnvVar>(`/v1/projects/${VERCEL_PROJECT_ID}/env/${id}`)).value;
}

/** production 값만 바꾼다. production·preview 를 함께 가진 항목이면 preview 로 좁히고 production 항목을 새로 만든다 */
async function setProductionEnv(key: string, value: string) {
  const all = (await listEnv()).filter((e) => e.key === key && e.target.includes("production"));
  if (all.length === 0) {
    await api(`/v10/projects/${VERCEL_PROJECT_ID}/env`, {
      method: "POST",
      body: JSON.stringify({ key, value, type: "plain", target: ["production"] }),
    });
    return "새로 만듦";
  }
  const e = all[0];
  if (e.target.length === 1) {
    await api(`/v9/projects/${VERCEL_PROJECT_ID}/env/${e.id}`, {
      method: "PATCH",
      body: JSON.stringify({ value, type: "plain", target: ["production"] }),
    });
    return "값 바꿈";
  }
  const others = e.target.filter((t) => t !== "production");
  await api(`/v9/projects/${VERCEL_PROJECT_ID}/env/${e.id}`, {
    method: "PATCH",
    body: JSON.stringify({ target: others }),
  });
  await api(`/v10/projects/${VERCEL_PROJECT_ID}/env`, {
    method: "POST",
    body: JSON.stringify({ key, value, type: "plain", target: ["production"] }),
  });
  return `${others.join("·")} 는 그대로 두고 production 항목을 따로 만듦`;
}

async function previewValue(key: string): Promise<string | undefined> {
  const e = (await listEnv()).find((x) => x.key === key && x.target.includes("preview"));
  return e ? envValue(e.id) : undefined;
}

// ---------- 도메인 ----------
type DomainConfig = { misconfigured: boolean };
async function domainsReady(): Promise<string[]> {
  const problems: string[] = [];
  for (const d of [DOMAIN, `www.${DOMAIN}`]) {
    const c = await api<DomainConfig>(
      `/v6/domains/${d}/config?projectIdOrName=${VERCEL_PROJECT_ID}`,
    );
    if (c.misconfigured)
      problems.push(`${d}: Vercel 에서 '설정 안 됨'(가비아 DNS 입력 전이거나 반영 전)`);
  }
  return problems;
}

// ---------- 배포 ----------
type Deployment = {
  uid?: string;
  id?: string;
  url: string;
  state?: string;
  readyState?: string;
  meta?: { githubCommitSha?: string };
};

async function redeployProduction(): Promise<Deployment> {
  const { deployments } = await api<{ deployments: Deployment[] }>(
    `/v6/deployments?projectId=${VERCEL_PROJECT_ID}&target=production&limit=10&state=READY`,
  );
  const last = deployments[0];
  if (!last) throw new Error("다시 배포할 production 배포가 없습니다.");
  const project = await api<{ name: string }>(`/v9/projects/${VERCEL_PROJECT_ID}`);
  const d = await api<Deployment>(`/v13/deployments?forceNew=1`, {
    method: "POST",
    body: JSON.stringify({
      name: project.name,
      deploymentId: last.uid ?? last.id,
      target: "production",
    }),
  });
  console.log(`다시 배포 시작: 커밋 ${last.meta?.githubCommitSha?.slice(0, 7) ?? "?"} → ${d.url}`);
  return d;
}

async function waitReady(d: Deployment) {
  const id = d.id ?? d.uid;
  const end = Date.now() + 15 * 60_000;
  let last = "";
  while (Date.now() < end) {
    const x = await api<Deployment>(`/v13/deployments/${id}`);
    const s = x.readyState ?? x.state ?? "";
    if (s !== last) console.log(`  배포 상태: ${s}`);
    last = s;
    if (s === "READY") return;
    if (s === "ERROR" || s === "CANCELED") throw new Error(`배포 실패(${s})`);
    await sleep(10_000);
  }
  throw new Error("배포가 15분 안에 끝나지 않았습니다.");
}

// ---------- 실제 주소 확인 ----------
type Row = { what: string; ok: boolean; value: string };

async function get(url: string) {
  let r: Response;
  try {
    r = await fetch(`${url}${url.includes("?") ? "&" : "?"}launchcheck=${Date.now()}`, {
      redirect: "manual",
    });
  } catch (e) {
    // 도메인이 아직 없거나 인증서 오류 — 실패 줄로 보여 준다
    const cause = (e as { cause?: { code?: string } }).cause?.code ?? String((e as Error).message);
    return { status: 0, location: `접속 실패(${cause})`, robotsHeader: "", text: "" };
  }
  return {
    status: r.status,
    location: r.headers.get("location") ?? "",
    robotsHeader: r.headers.get("x-robots-tag") ?? "",
    text: r.status === 200 ? await r.text() : "",
  };
}

function certInfo(host: string): Promise<{ ok: boolean; value: string }> {
  return new Promise((resolve) => {
    const s = tls.connect({ host, port: 443, servername: host, timeout: 10_000 }, () => {
      const c = s.getPeerCertificate();
      const days = Math.floor((new Date(c.valid_to).getTime() - Date.now()) / 86_400_000);
      resolve({
        ok: s.authorized && days > 7,
        value: `${s.authorized ? "유효" : `오류 ${s.authorizationError}`} · ${c.issuer?.O ?? ""} · 남은 ${days}일`,
      });
      s.end();
    });
    s.on("error", (e) => resolve({ ok: false, value: String(e.message) }));
    s.on("timeout", () => {
      s.destroy();
      resolve({ ok: false, value: "시간 초과" });
    });
  });
}

const sameRedirect = (loc: string, path: string) =>
  loc.replace(/[?&]launchcheck=\d+/, "").replace(/\?$/, "") === `${SITE}${path}`;

async function verifyOpen(): Promise<Row[]> {
  const rows: Row[] = [];
  const add = (what: string, ok: boolean, value: string) => rows.push({ what, ok, value });

  const home = await get(`${SITE}/`);
  add(`${SITE} 200`, home.status === 200, home.status ? String(home.status) : home.location);
  const www = await get(`https://www.${DOMAIN}/clean`);
  add(
    "www → 도메인 같은 경로 308",
    www.status === 308 && sameRedirect(www.location, "/clean"),
    `${www.status} ${www.location}`,
  );
  const va = await get(`https://${VERCEL_APP}/clean`);
  add(
    "vercel.app → 도메인 같은 경로 308",
    va.status === 308 && sameRedirect(va.location, "/clean"),
    `${va.status} ${va.location}`,
  );
  const vaRoot = await get(`https://${VERCEL_APP}/`);
  add(
    "vercel.app / → 도메인 308",
    vaRoot.status === 308 && sameRedirect(vaRoot.location, "/"),
    `${vaRoot.status} ${vaRoot.location}`,
  );

  const noindexMeta = /<meta name="robots" content="[^"]*noindex/.test(home.text);
  add(
    "noindex 메타 없음",
    home.status === 200 && !noindexMeta,
    noindexMeta ? "noindex 있음" : "없음",
  );
  add(
    "X-Robots-Tag noindex 없음",
    home.status === 200 && !/noindex/i.test(home.robotsHeader),
    home.robotsHeader || "없음",
  );
  const robots = await get(`${SITE}/robots.txt`);
  add(
    "robots 허용 + 사이트맵 주소가 도메인",
    /Allow: \//.test(robots.text) && robots.text.includes(`Sitemap: ${SITE}/sitemap.xml`),
    robots.text.replace(/\s+/g, " ").slice(0, 120),
  );
  const sm = await get(`${SITE}/sitemap.xml`);
  const locs = [...sm.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  add(
    "사이트맵 주소가 모두 도메인",
    locs.length >= 9 && locs.every((l) => l.startsWith(`${SITE}/`)),
    `${locs.length}개`,
  );

  add(
    "미리보기 띠 없음",
    home.status === 200 && !home.text.includes("data-preview-banner"),
    home.text.includes("data-preview-banner") ? "있음" : "없음",
  );
  add(
    "예시 접수 목록 숨김",
    home.status === 200 && !home.text.includes("견적 접수 목록(예시)"),
    home.text.includes("견적 접수 목록(예시)") ? "예시 목록 있음" : "없음",
  );
  let badges = 0;
  let loaded = 0;
  for (const path of [
    "/clean",
    "/aircon",
    "/kirby",
    "/grout",
    "/coating",
    "/newhome",
    "/privacy",
  ]) {
    const p = await get(`${SITE}${path}`);
    if (p.status === 200) loaded++;
    badges += (p.text.match(/data-draft-badge/g) ?? []).length;
  }
  add(
    "초안 배지 0(카테고리 6 + 개인정보처리방침)",
    loaded === 7 && badges === 0,
    `${badges}개 · 열린 화면 ${loaded}/7`,
  );
  const canonical = /<link rel="canonical" href="([^"]+)"/.exec(home.text)?.[1] ?? "";
  add("canonical 이 도메인", canonical === `${SITE}` || canonical === `${SITE}/`, canonical);

  for (const host of [DOMAIN, `www.${DOMAIN}`]) {
    const c = await certInfo(host);
    add(`인증서 ${host}`, c.ok, c.value);
  }
  return rows;
}

async function verifyPreview(): Promise<Row[]> {
  const rows: Row[] = [];
  const r = await get(`https://${VERCEL_APP}/`);
  rows.push({
    what: `${VERCEL_APP} 200(이동 없음)`,
    ok: r.status === 200,
    value: String(r.status),
  });
  rows.push({
    what: "noindex 유지",
    ok: /noindex/.test(r.robotsHeader) || /<meta name="robots" content="[^"]*noindex/.test(r.text),
    value: r.robotsHeader || "메타",
  });
  rows.push({
    what: "미리보기 띠 보임",
    ok: r.text.includes("data-preview-banner"),
    value: r.text.includes("data-preview-banner") ? "보임" : "없음",
  });
  return rows;
}

function printRows(rows: Row[]) {
  console.log("\n| 무엇을 | 결과 | 값 |\n| --- | --- | --- |");
  for (const r of rows)
    console.log(`| ${r.what} | ${r.ok ? "통과" : "실패"} | ${r.value.replace(/\|/g, "/")} |`);
}

async function verifyWithRetry(fn: () => Promise<Row[]>, minutes = 5): Promise<Row[]> {
  const end = Date.now() + minutes * 60_000;
  let rows: Row[] = [];
  while (true) {
    rows = await fn();
    if (rows.every((r) => r.ok) || Date.now() > end) return rows;
    console.log(
      `  아직 ${rows.filter((r) => !r.ok).length}개 항목이 바뀌지 않았습니다. 30초 뒤 다시 봅니다(캐시·도메인 반영 대기).`,
    );
    await sleep(30_000);
  }
}

// ---------- 실행 ----------
async function main() {
  if (VERIFY_ONLY) {
    const rows = await verifyOpen();
    printRows(rows);
    process.exit(rows.every((r) => r.ok) ? 0 : 1);
  }

  if (PLAN) {
    const checks = await runLaunchChecks();
    const blocking = checks.fails.filter(
      (f) => f.group === "other" || (f.group === "sync" && !ALLOW_SYNC),
    );
    console.log(
      `점검: 실패 ${checks.fails.length}줄 — 단계 ${checks.fails.filter((f) => f.group === "stage").length} · Phase 3 ${checks.fails.filter((f) => f.group === "sync").length} · 그 밖 ${checks.fails.filter((f) => f.group === "other").length}`,
    );
    console.log(`오픈을 막는 줄: ${blocking.length}${ALLOW_SYNC ? "(--allow=sync)" : ""}`);
    for (const f of blocking.slice(0, 50)) console.log(`  - ${f.text}`);
    const dp = await domainsReady();
    console.log(`도메인: ${dp.length ? dp.join(" / ") : "두 도메인 모두 설정됨"}`);
    for (const key of ["NEXT_PUBLIC_SITE_STAGE", "NEXT_PUBLIC_SITE_URL"]) {
      const es = (await listEnv()).filter((e) => e.key === key);
      console.log(
        `${key}: ${es.map((e) => `[${e.target.join("·")}]`).join(" ")} → production 만 ${key.endsWith("STAGE") ? "production" : SITE} 로 바꿀 예정`,
      );
    }
    process.exit(blocking.length || dp.length ? 1 : 0);
  }

  if (ROLLBACK) {
    const url = (await previewValue("NEXT_PUBLIC_SITE_URL")) ?? `https://${VERCEL_APP}`;
    console.log("되돌리기: production 의 단계 → preview, 대표 주소 → 미리보기 환경과 같은 값");
    console.log(
      `  NEXT_PUBLIC_SITE_STAGE: ${await setProductionEnv("NEXT_PUBLIC_SITE_STAGE", "preview")}`,
    );
    console.log(`  NEXT_PUBLIC_SITE_URL: ${await setProductionEnv("NEXT_PUBLIC_SITE_URL", url)}`);
    await waitReady(await redeployProduction());
    const rows = await verifyWithRetry(verifyPreview, 3);
    printRows(rows);
    process.exit(rows.every((r) => r.ok) ? 0 : 1);
  }

  // 1) 점검: 남은 실패가 '단계 preview' 한 줄뿐(--allow=sync 면 Phase 3 항목도 허용)
  const checks = await runLaunchChecks();
  const blocking = checks.fails.filter(
    (f) => f.group === "other" || (f.group === "sync" && !ALLOW_SYNC),
  );
  const allowed = checks.fails.filter((f) => f.group === "sync" && ALLOW_SYNC);
  if (blocking.length) {
    printLaunchChecks(checks);
    console.log(
      `\n오픈하지 않았습니다. 위 실패 중 단계 줄${ALLOW_SYNC ? "과 Phase 3 항목" : ""}을 뺀 ${blocking.filter((f) => !f.text.startsWith("  ")).length}건을 먼저 끝내야 합니다.`,
    );
    process.exit(1);
  }
  const domainProblems = await domainsReady();
  if (domainProblems.length) {
    console.log(
      "오픈하지 않았습니다. 도메인이 아직 준비되지 않았습니다:\n- " + domainProblems.join("\n- "),
    );
    process.exit(1);
  }
  if (allowed.length) {
    console.log(
      "예외로 두고 오픈하는 Phase 3 항목(오픈 뒤 남은 일):\n- " +
        allowed.map((f) => f.text).join("\n- "),
    );
  }

  // 2) production 환경변수 두 개
  console.log("production 환경변수를 바꿉니다(preview 는 그대로).");
  console.log(
    `  NEXT_PUBLIC_SITE_STAGE: ${await setProductionEnv("NEXT_PUBLIC_SITE_STAGE", "production")}`,
  );
  console.log(`  NEXT_PUBLIC_SITE_URL: ${await setProductionEnv("NEXT_PUBLIC_SITE_URL", SITE)}`);

  // 3) 다시 배포
  await waitReady(await redeployProduction());

  // 4) 실제 주소 확인
  const rows = await verifyWithRetry(verifyOpen, 5);
  printRows(rows);
  if (!rows.every((r) => r.ok)) {
    console.log("\n확인에 실패한 항목이 있습니다. 되돌리려면: npm run launch -- --rollback");
    process.exit(1);
  }
  const final = await runLaunchChecks({
    ...process.env,
    NEXT_PUBLIC_SITE_STAGE: "production",
    NEXT_PUBLIC_SITE_URL: SITE,
  });
  const left = final.fails.filter((f) => !(ALLOW_SYNC && f.group === "sync"));
  console.log(
    `\n오픈 단계 값으로 다시 본 check:launch: 실패 ${final.fails.length}건${ALLOW_SYNC ? `(Phase 3 예외 ${final.fails.length - left.length}건)` : ""}`,
  );
  console.log("오픈 완료.");
}

main().catch((e) => {
  console.error(String(e?.message ?? e));
  process.exit(1);
});
