import { execSync } from "node:child_process";

/**
 * 사이트맵 lastmod: 마지막 커밋 날짜(빌드할 때 한 번).
 * 1) 저장소의 git 기록 2) Vercel 빌드면 공개 저장소의 커밋 정보(GitHub API) 3) 못 구하면 lastmod 를 빼고 낸다.
 */
export async function lastCommitDate(): Promise<Date | undefined> {
  try {
    const out = execSync("git log -1 --format=%cI", {
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 5000,
    })
      .toString()
      .trim();
    const d = parseDate(out);
    if (d) return d;
  } catch {
    // git 이 없으면 다음 방법
  }
  const {
    VERCEL_GIT_REPO_OWNER: owner,
    VERCEL_GIT_REPO_SLUG: repo,
    VERCEL_GIT_COMMIT_SHA: sha,
  } = process.env;
  if (owner && repo && sha && /^[0-9a-f]{7,40}$/.test(sha)) {
    try {
      const r = await fetch(`https://api.github.com/repos/${owner}/${repo}/commits/${sha}`, {
        headers: { Accept: "application/vnd.github+json" },
        signal: AbortSignal.timeout(5000),
      });
      if (r.ok) {
        const j = (await r.json()) as { commit?: { committer?: { date?: string } } };
        return parseDate(j.commit?.committer?.date);
      }
    } catch {
      // 못 구하면 lastmod 없이
    }
  }
  return undefined;
}

export function parseDate(v: string | undefined | null): Date | undefined {
  if (!v) return undefined;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : d;
}
