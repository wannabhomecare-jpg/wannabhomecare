/**
 * 커밋의 Vercel 배포가 끝날 때까지 기다린다(READY · ERROR · CANCELED). 토큰은 환경변수로만.
 * 사용: node --env-file=.env.local scripts/lib/wait-deploy.mjs <커밋 앞자리> [production|preview] [최대 초]
 */
const [sha, target = "production", maxSec = "900"] = process.argv.slice(2);
if (!sha) throw new Error("커밋을 주세요");
const { VERCEL_TOKEN: T, VERCEL_PROJECT_ID: P, VERCEL_TEAM_ID: TEAM } = process.env;
const end = Date.now() + Number(maxSec) * 1000;
let last = "";
while (Date.now() < end) {
  try {
    const r = await fetch(
      `https://api.vercel.com/v6/deployments?projectId=${P}&teamId=${TEAM}&limit=10&target=${target}`,
      {
        headers: { Authorization: `Bearer ${T}` },
      },
    );
    const j = await r.json();
    const d = j.deployments?.find((x) => x.meta?.githubCommitSha?.startsWith(sha));
    const state = d?.state ?? d?.readyState ?? "없음";
    if (state !== last) console.log(new Date().toISOString().slice(11, 19), state, d?.url ?? "");
    last = state;
    if (["READY", "ERROR", "CANCELED"].includes(state)) process.exit(state === "READY" ? 0 : 1);
  } catch {
    // 잠깐 끊긴 것은 다시 시도
  }
  await new Promise((r) => setTimeout(r, 10_000));
}
console.log("시간 초과");
process.exit(2);
