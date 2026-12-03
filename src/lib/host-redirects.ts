/**
 * 오픈 단계에서 Vercel 기본 주소(wannabhomecare.vercel.app)를 대표 도메인으로 보내는 규칙.
 * next.config.ts 가 빌드할 때 읽는다(순수 함수 — 테스트로 고정).
 *
 * - 단계가 production 이고 대표 주소가 *.vercel.app 이 아닐 때만 켠다. 미리보기 단계에서는 빈 목록.
 * - 같은 경로·쿼리로 308.
 * - 브랜치·커밋별 프리뷰 주소(wannabhomecare-<hash>-…vercel.app, wannabhomecare-git-…)는 host 가 달라 이동하지 않는다.
 * - /api/cron/* 은 이동하지 않는다(Vercel Cron 은 기본 주소로 부를 수 있다).
 * - www → 대표 주소 이동은 Vercel 도메인 설정(308)이 맡는다.
 */
export const VERCEL_PRODUCTION_HOSTS = ["wannabhomecare.vercel.app"] as const;

type Redirect = {
  source: string;
  destination: string;
  permanent: true;
  has: { type: "host"; value: string }[];
};

function escapeHost(h: string) {
  return h.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function hostRedirects(opts: {
  stage: string | undefined;
  siteUrl: string | undefined;
}): Redirect[] {
  if (opts.stage !== "production" || !opts.siteUrl) return [];
  let origin: URL;
  try {
    origin = new URL(opts.siteUrl);
  } catch {
    return [];
  }
  if (origin.protocol !== "https:" || origin.hostname.endsWith(".vercel.app")) return [];
  const base = origin.origin;
  return VERCEL_PRODUCTION_HOSTS.flatMap((host) => {
    const has = [{ type: "host" as const, value: `^${escapeHost(host)}$` }];
    return [
      { source: "/", destination: `${base}/`, permanent: true as const, has },
      // /api/cron/ 으로 시작하지 않는 모든 경로
      {
        source: "/:path((?!api/cron/).+)",
        destination: `${base}/:path`,
        permanent: true as const,
        has,
      },
    ];
  });
}
