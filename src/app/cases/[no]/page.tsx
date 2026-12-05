import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Header } from "@/components/landing/Header";
import { Footer } from "@/components/landing/Footer";
import { MobileBottomBar } from "@/components/landing/v2/MobileBottomBar";
import { Container } from "@/components/ui/Container";
import { QuoteLink } from "@/components/common/QuoteLink";
import { CaseCard } from "@/components/cases/CaseCard";
import { CasePhotos } from "@/components/cases/CasePhotos";
import { CASES_PATH, CASES_TITLE, caseMetaLine, casePath, otherCases, parseCaseNo } from "@/lib/cases";
import { getPublishedCase, getPublishedCases } from "@/lib/cases-store";
import { casePhotoUrl, toCaseCard, toPhotoViews } from "@/lib/cases-view";
import { getServices } from "@/lib/site-content";
import { pageMetadata } from "@/lib/seo/meta";
import { breadcrumbJsonLd, safeJsonLd } from "@/lib/seo/jsonld";

/** 작업 사례 글(Phase 4c 5단계). 공개 전 · 없는 번호는 404. 처음 열 때 그리고 60초마다 새로 그린다 */
export const revalidate = 60;

export function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ no: string }> };

async function load(params: Props["params"]) {
  const no = parseCaseNo((await params).no);
  return no ? await getPublishedCase(no) : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = await load(params);
  if (!c) return { title: "찾을 수 없음 (404)", robots: { index: false, follow: false } };
  const name = (await getServices()).find((s) => s.key === c.service)?.name ?? "";
  const cover = c.photos[0];
  const first = c.body?.split("\n")[0]?.trim();
  return pageMetadata({
    title: c.title,
    description: first ? Array.from(first).slice(0, 110).join("") : `${caseMetaLine(c)} ${name} 작업 사례입니다.`,
    path: casePath(c.no),
    image: cover ? { url: casePhotoUrl(cover.path), width: cover.width, height: cover.height, alt: cover.alt } : undefined,
  });
}

export default async function CasePage({ params }: Props) {
  const c = await load(params);
  if (!c) notFound();
  const [services, all] = await Promise.all([getServices(), getPublishedCases()]);
  const nameOf = (key: string) => services.find((s) => s.key === key)?.name ?? key;
  const serviceName = nameOf(c.service);
  const others = otherCases(all, c);
  return (
    <>
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{
          __html: safeJsonLd(
            breadcrumbJsonLd([
              { name: CASES_TITLE, path: CASES_PATH },
              { name: c.title, path: casePath(c.no) },
            ]),
          ),
        }}
      />
      <Header />
      <main className="flex-1" data-case-page={c.no}>
        <article aria-labelledby="case-title" className="bg-white py-10 md:py-16">
          <Container>
            <div className="mx-auto max-w-4xl">
            <nav aria-label="현재 위치" className="text-[14px] text-slate-600">
              <Link href={CASES_PATH} className="font-bold text-brand-600 hover:underline">
                {CASES_TITLE}
              </Link>
              <span aria-hidden className="mx-1.5">
                ›
              </span>
              <span>{serviceName}</span>
            </nav>
            <h1 id="case-title" className="mt-3 text-[1.6rem] leading-tight font-black tracking-tight text-brand-900 sm:text-4xl">
              {c.title}
            </h1>
            <p className="mt-2 text-[15px] text-slate-600" data-case-meta>
              {`${caseMetaLine(c)} · ${serviceName}`}
            </p>
            <div className="mt-6">
              <CasePhotos photos={toPhotoViews(c)} />
            </div>
            {c.body && <p className="mt-6 text-[16px] leading-8 whitespace-pre-line text-slate-800">{c.body}</p>}
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <QuoteLink
                service={c.service}
                className="inline-flex min-h-13 items-center justify-center rounded-xl bg-brand-600 px-6 text-[16px] font-extrabold text-white hover:bg-brand-700"
              >
                {serviceName} 30초 무료 견적
              </QuoteLink>
              <Link
                href={`/${c.service}`}
                className="inline-flex min-h-13 items-center justify-center rounded-xl bg-white px-6 text-[16px] font-bold text-brand-900 ring-1 ring-slate-300 ring-inset hover:bg-brand-50"
              >
                {serviceName} 안내 보기
              </Link>
            </div>
            </div>
          </Container>
        </article>
        {others.length > 0 && (
          <section aria-labelledby="case-others" className="bg-brand-50 py-12 md:py-16">
            <Container>
              <h2 id="case-others" className="text-[1.35rem] font-black tracking-tight text-brand-900 sm:text-2xl">
                {serviceName}의 다른 작업 사례
              </h2>
              <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {others.map((o) => (
                  <li key={o.no}>
                    <CaseCard c={toCaseCard(o, serviceName)} sizes="(min-width: 1024px) 380px, (min-width: 640px) 50vw, 100vw" />
                  </li>
                ))}
              </ul>
            </Container>
          </section>
        )}
      </main>
      <Footer />
      <MobileBottomBar service={c.service} />
    </>
  );
}
