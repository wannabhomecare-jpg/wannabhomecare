import type { MetadataRoute } from "next";
import { siteConfig } from "@/lib/env";
import { SERVICE_KEYS } from "@/lib/services";
import { lastCommitDate } from "@/lib/seo/last-commit";

/** 주소는 NEXT_PUBLIC_SITE_URL 을 따른다. lastmod 는 마지막 커밋 날짜 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteConfig.url;
  const lastModified = await lastCommitDate();
  const lm = lastModified ? { lastModified } : {};
  return [
    { url: `${base}/`, ...lm, changeFrequency: "weekly", priority: 1 },
    ...SERVICE_KEYS.map((slug) => ({ url: `${base}/${slug}`, ...lm, changeFrequency: "weekly" as const, priority: 0.8 })),
    { url: `${base}/privacy`, ...lm, changeFrequency: "yearly", priority: 0.2 },
    { url: `${base}/terms`, ...lm, changeFrequency: "yearly", priority: 0.2 },
  ];
}
