import type { Metadata } from "next";
import { IS_PREVIEW, publicEnv, siteConfig } from "@/lib/env";

export const SITE_TITLE = `${siteConfig.name} | 서울·경기·인천 원스톱 홈케어`;
export const SITE_DESCRIPTION =
  "청소 · 에어컨청소 · 컬비청소 · 줄눈 · 탄성코트 · 새집증후군. 서울·경기·인천에서 직영팀이 작업합니다. 30초 무료 견적 문의.";

/** 사이트 전역 메타. 미리보기 단계에서는 검색 수집을 막는다. */
export const baseMetadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: { default: SITE_TITLE, template: `%s | ${siteConfig.name}` },
  description: SITE_DESCRIPTION,
  applicationName: siteConfig.name,
  alternates: { canonical: "/" },
  icons: {
    icon: [
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
  openGraph: {
    type: "website",
    locale: "ko_KR",
    url: siteConfig.url,
    siteName: siteConfig.name,
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: [{ url: "/og-image.png", width: 1200, height: 630, alt: `${siteConfig.name} 로고` }], // = DEFAULT_OG_IMAGE
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: ["/og-image.png"],
  },
  robots: IS_PREVIEW
    ? { index: false, follow: false, googleBot: { index: false, follow: false } }
    : {
        index: true,
        follow: true,
        googleBot: { index: true, follow: true, "max-image-preview": "large" },
      },
  verification: {
    google: publicEnv.NEXT_PUBLIC_GOOGLE_VERIFICATION,
    other: publicEnv.NEXT_PUBLIC_NAVER_VERIFICATION
      ? { "naver-site-verification": publicEnv.NEXT_PUBLIC_NAVER_VERIFICATION }
      : undefined,
  },
};

export type OgImage = { url: string; width: number; height: number; alt: string };

export const DEFAULT_OG_IMAGE: OgImage = {
  url: "/og-image.png",
  width: 1200,
  height: 630,
  alt: `${siteConfig.name} 로고`,
};

/** 카테고리 공유 이미지: 상단 사진으로 만든 public/og/<slug>.jpg(npm run build:og) */
export function categoryOgImage(c: {
  slug: string;
  name: string;
  hero: { image: { src: string } };
}): OgImage {
  if (!c.hero.image.src) return DEFAULT_OG_IMAGE;
  return {
    url: `/og/${c.slug}.jpg`,
    width: 1200,
    height: 630,
    alt: `${siteConfig.name} ${c.name}`,
  };
}

/**
 * 화면별 메타: 제목 · 설명 · canonical(NEXT_PUBLIC_SITE_URL 기준, metadataBase) · OG · 트위터.
 * 부모의 openGraph 를 그대로 물려받으면 메인 제목이 겹치므로 화면마다 다시 적는다.
 */
export function pageMetadata(p: {
  title: string;
  absoluteTitle?: boolean;
  description: string;
  path: string;
  image?: OgImage;
}): Metadata {
  const image = p.image ?? DEFAULT_OG_IMAGE;
  const fullTitle = p.absoluteTitle ? p.title : `${p.title} | ${siteConfig.name}`;
  return {
    title: p.absoluteTitle ? { absolute: p.title } : p.title,
    description: p.description,
    alternates: { canonical: p.path },
    openGraph: {
      ...baseMetadata.openGraph,
      title: fullTitle,
      description: p.description,
      url: p.path,
      images: [image],
    },
    twitter: {
      ...baseMetadata.twitter,
      title: fullTitle,
      description: p.description,
      images: [image.url],
    },
  };
}
