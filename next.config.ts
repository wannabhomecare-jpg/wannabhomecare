import type { NextConfig } from "next";
import { hostRedirects } from "./src/lib/host-redirects";

// 이 프로젝트 Supabase 의 공개 사진(site-media 버킷)만 이미지 최적화를 허용한다
const supabaseHost = (() => {
  try {
    return process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname : null;
  } catch {
    return null;
  }
})();

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      // 견적 사진은 브라우저에서 줄여 합계 4MB 이하로 보낸다(Vercel 함수 본문 한도 4.5MB).
      bodySizeLimit: "4.4mb",
    },
  },
  images: {
    deviceSizes: [640, 750, 828, 1080, 1200, 1600, 1920],
    formats: ["image/avif", "image/webp"],
    remotePatterns: supabaseHost
      ? [{ protocol: "https", hostname: supabaseHost, pathname: "/storage/v1/object/public/site-media/**" }]
      : [],
  },
  compiler: {
    removeConsole: process.env.NODE_ENV === "production" ? { exclude: ["error", "warn"] } : false,
  },
  // 오픈 단계에서만 wannabhomecare.vercel.app → 대표 도메인(같은 경로로 308). 미리보기에서는 빈 목록
  async redirects() {
    return hostRedirects({ stage: process.env.NEXT_PUBLIC_SITE_STAGE, siteUrl: process.env.NEXT_PUBLIC_SITE_URL });
  },
  async headers() {
    return [
      {
        // *.vercel.app 주소는 단계와 상관없이 항상 검색 수집을 막는다.
        source: "/:path*",
        has: [{ type: "host", value: "(?<host>.*\\.vercel\\.app)" }],
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      {
        source: "/admin/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
};

export default nextConfig;
