import type { MetadataRoute } from "next";
import { siteConfig } from "@/lib/env";
import { SERVICE_KEYS } from "@/lib/services";
import { lastCommitDate } from "@/lib/seo/last-commit";
import { CASES_PATH, casePath } from "@/lib/cases";
import { getPublishedCases } from "@/lib/cases-store";

/** 작업 사례가 바뀌면 관리자 저장이 바로 다시 만든다. 그 밖에도 1시간마다 다시 만든다 */
export const revalidate = 3600;

/**
 * 주소는 NEXT_PUBLIC_SITE_URL 을 따른다. lastmod 는 마지막 커밋 날짜.
 * 작업 사례(Phase 4c 5단계): 공개 사례가 있을 때만 목록과 글(lastmod 는 고친 날짜)
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteConfig.url;
  const [lastModified, cases] = await Promise.all([lastCommitDate(), getPublishedCases()]);
  const lm = lastModified ? { lastModified } : {};
  const newest = cases.reduce<string | null>((m, c) => (!m || c.updated_at > m ? c.updated_at : m), null);
  return [
    { url: `${base}/`, ...lm, changeFrequency: "weekly", priority: 1 },
    ...SERVICE_KEYS.map((slug) => ({ url: `${base}/${slug}`, ...lm, changeFrequency: "weekly" as const, priority: 0.8 })),
    { url: `${base}/privacy`, ...lm, changeFrequency: "yearly", priority: 0.2 },
    { url: `${base}/terms`, ...lm, changeFrequency: "yearly", priority: 0.2 },
    ...(cases.length > 0
      ? [
          { url: `${base}${CASES_PATH}`, lastModified: newest ? new Date(newest) : undefined, changeFrequency: "weekly" as const, priority: 0.6 },
          ...cases.map((c) => ({ url: `${base}${casePath(c.no)}`, lastModified: new Date(c.updated_at), changeFrequency: "monthly" as const, priority: 0.5 })),
        ]
      : []),
  ];
}
