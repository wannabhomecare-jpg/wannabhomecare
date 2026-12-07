import { Fragment } from "react";
import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { Logo } from "@/components/ui/Logo";
import { MapPin } from "@/components/icons";
import { BUSINESS } from "@/lib/business";
import { getSectionVisibility } from "@/lib/visibility";
import { getChannels, getMetaPixelSettings } from "@/lib/site-content";
import { SITE_STAGE, siteConfig } from "@/lib/env";
import { contentNamespace, e2ePixel } from "@/lib/content-ns";
import { pixelIdForPage, TEST_PIXEL_ID } from "@/lib/meta-pixel";
import { MetaPixel } from "@/components/common/MetaPixel";
import { channelLinks } from "@/lib/notice";
import { CASES_PATH, CASES_TITLE } from "@/lib/cases";
import { getPublishedCases } from "@/lib/cases-store";

/** 푸터 — 세로 로고, 링크, 작업 지역, 사업자 정보, 저작권, AI 이미지 안내 · 메타 픽셀(Phase 4e) */
/**
 * withAdminValues: 404 화면은 배포 때 한 번 그려 두는 화면이라, 관리자에서 바꾸는 값(채널 주소 · 작업 사례 링크)을 넣지 않는다.
 * 작업 사례 링크는 공개 사례가 1건 이상일 때만 나온다(Phase 4c 5단계).
 */
export async function Footer({ withAdminValues = true }: { withAdminValues?: boolean } = {}) {
  const [vis, channels, cases, pixel] = await Promise.all([
    getSectionVisibility(),
    getChannels(),
    withAdminValues ? getPublishedCases() : Promise.resolve([]),
    withAdminValues ? getMetaPixelSettings() : Promise.resolve(null),
  ]);
  // 메타 픽셀(Phase 4e): 공개 화면의 푸터에만 싣는다(관리자 화면에는 푸터가 없다). 오픈 단계 · 격리 서버가 아님 · 켬 · 맞는 ID 일 때만
  // 격리 서버 시험(E2E_PIXEL=1, Phase 4g)은 시험 ID · 가짜 라이브러리로만(메타 코드 · 메타 주소 0)
  const testPixel = withAdminValues && e2ePixel();
  const pixelId = testPixel ? TEST_PIXEL_ID : pixel ? pixelIdForPage({ stage: SITE_STAGE, isolated: contentNamespace() !== null, settings: pixel }) : null;
  const phone = BUSINESS.contact.phone;
  const menu = [
    { href: "/#services", label: "서비스 안내" },
    ...(cases.length > 0 ? [{ href: CASES_PATH, label: CASES_TITLE }] : []),
    ...(vis.reviews ? [{ href: "/#reviews", label: "고객 후기" }] : []),
    { href: "/#quote", label: "견적 문의", track: "quote" },
    { href: "/privacy", label: "개인정보처리방침" },
    { href: "/terms", label: "이용약관" },
  ];

  return (
    <footer className="bg-brand-950 pb-28 text-brand-100 md:pb-0">
      <Container className="py-12 text-center sm:py-16">
        <div className="flex justify-center">
          <Logo variant="vertical-white" height={96} />
        </div>

        <nav aria-label="푸터 메뉴" className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[15px] font-bold text-white">
          {menu.map((m) => (
            <Link key={m.href} href={m.href} className="hover:underline" data-track={"track" in m ? m.track : undefined}>
              {m.label}
            </Link>
          ))}
        </nav>

        <div className="mt-9 flex flex-col items-center gap-3">
          <p className="text-xs font-extrabold tracking-[0.18em] text-brand-300">SERVICE AREA</p>
          <ul className="flex flex-wrap items-center justify-center gap-2">
            {BUSINESS.serviceAreas.map((r) => (
              <li
                key={r}
                className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-bold text-white ring-1 ring-brand-200/30 ring-inset sm:text-sm"
              >
                <MapPin aria-hidden className="size-4 text-brand-300" strokeWidth={2.25} />
                {r}
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-9 space-y-1.5 text-[13px] leading-6 text-brand-100 sm:text-sm">
          <p className="flex flex-wrap justify-center gap-x-2">
            <span>상호 {BUSINESS.legalName}</span>
            <span aria-hidden className="text-brand-300/50">│</span>
            <span>대표 {BUSINESS.representative}</span>
            <span aria-hidden className="text-brand-300/50">│</span>
            <span>사업자등록번호 {BUSINESS.businessRegNo}</span>
          </p>
          <p className="flex flex-wrap justify-center gap-x-2">
            <span>주소 {BUSINESS.address}</span>
            {phone && (
              <>
                <span aria-hidden className="text-brand-300/50">│</span>
                <span>
                  전화{" "}
                  <a href={`tel:${phone.tel}`} className="hover:underline" data-track="tel">
                    {phone.display}
                  </a>
                </span>
              </>
            )}
            <span aria-hidden className="text-brand-300/50">│</span>
            <span>
              인스타그램{" "}
              <a href={BUSINESS.instagramUrl} target="_blank" rel="noopener noreferrer" className="hover:underline">
                @{BUSINESS.instagramHandle}
              </a>
            </span>
            {/* Phase 4c: 관리자에서 넣은 채널 주소(없으면 아무것도 없다) */}
            {(withAdminValues ? channelLinks(channels) : []).map((c) => (
              <Fragment key={c.key}>
                <span aria-hidden className="text-brand-300/50">│</span>
                <a href={c.url} target="_blank" rel="noopener noreferrer" className="hover:underline" data-channel={c.key}>
                  {c.label}
                </a>
              </Fragment>
            ))}
          </p>
        </div>

        <p className="mt-6 text-xs text-brand-200">COPYRIGHT © {BUSINESS.legalName}. ALL RIGHTS RESERVED.</p>
        <p className="mt-3 text-xs text-brand-200">일부 이미지는 AI로 제작한 연출 이미지입니다.</p>
      </Container>
      {pixelId && <MetaPixel id={pixelId} siteHost={new URL(siteConfig.url).hostname.toLowerCase().replace(/^www\./, "")} test={testPixel || undefined} />}
    </footer>
  );
}
