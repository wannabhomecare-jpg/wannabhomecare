import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Header } from "@/components/landing/Header";
import { Footer } from "@/components/landing/Footer";
import { MobileBottomBar } from "@/components/landing/v2/MobileBottomBar";
import { Container } from "@/components/ui/Container";
import { CasesBrowser } from "@/components/cases/CasesBrowser";
import { CASES_INTRO, CASES_PATH, CASES_TITLE } from "@/lib/cases";
import { getPublishedCases } from "@/lib/cases-store";
import { casePhotoUrl, toCaseCard } from "@/lib/cases-view";
import { getServices } from "@/lib/site-content";
import { pageMetadata } from "@/lib/seo/meta";
import { breadcrumbJsonLd, safeJsonLd } from "@/lib/seo/jsonld";

/** 작업 사례 목록(Phase 4c 5단계). 공개 사례가 0건이면 404 */
export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const cases = await getPublishedCases();
  // 0건이면 404 화면이다(목록의 제목 · canonical 을 내보내지 않는다)
  if (cases.length === 0) return { title: "찾을 수 없음 (404)", robots: { index: false, follow: false } };
  const cover = cases[0].photos[0];
  return pageMetadata({
    title: CASES_TITLE,
    description: "워너비홈케어가 직접 작업한 현장의 실제 작업 사진입니다. 서비스별로 볼 수 있습니다.",
    path: CASES_PATH,
    image: cover ? { url: casePhotoUrl(cover.path), width: cover.width, height: cover.height, alt: cover.alt } : undefined,
  });
}

export default async function CasesPage() {
  const [cases, services] = await Promise.all([getPublishedCases(), getServices()]);
  if (cases.length === 0) notFound();
  const nameOf = (key: string) => services.find((s) => s.key === key)?.name ?? key;
  const withCases = services.filter((s) => cases.some((c) => c.service === s.key)).map((s) => ({ key: s.key, name: s.name }));
  return (
    <>
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbJsonLd([{ name: CASES_TITLE, path: CASES_PATH }])) }}
      />
      <Header />
      <main className="flex-1" data-cases-page>
        <section aria-labelledby="cases-title" className="bg-white py-12 md:py-20">
          <Container>
            <h1 id="cases-title" className="text-[1.75rem] font-black tracking-tight text-brand-900 sm:text-4xl lg:text-[2.6rem]">
              {CASES_TITLE}
            </h1>
            <p className="mt-3 text-[15px] leading-7 text-slate-600 sm:text-lg">{CASES_INTRO}</p>
            <CasesBrowser cases={cases.map((c) => toCaseCard(c, nameOf(c.service)))} services={withCases} />
          </Container>
        </section>
      </main>
      <Footer />
      <MobileBottomBar />
    </>
  );
}
