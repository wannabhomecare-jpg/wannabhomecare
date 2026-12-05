import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { SectionHead } from "@/components/category/SectionHead";
import { CASES_PATH, CASES_RECENT } from "@/lib/cases";
import { getPublishedCases } from "@/lib/cases-store";
import { toCaseCard } from "@/lib/cases-view";
import { CaseCard } from "./CaseCard";

/** 카테고리 화면: 전 · 후 사진 구역 바로 아래 '최근 작업 사례' 3개와 더 보기. 그 서비스의 공개 사례가 없으면 구역 전체가 없다 */
export async function RecentCases({ service, serviceName }: { service: string; serviceName: string }) {
  const list = (await getPublishedCases()).filter((c) => c.service === service).slice(0, CASES_RECENT);
  if (list.length === 0) return null;
  return (
    <section id="cases" aria-labelledby="cases-title" className="scroll-mt-24 bg-white py-14 md:py-24" data-recent-cases>
      <Container>
        <SectionHead id="cases-title" kicker="CASES" title="최근 작업 사례" />
        <ul className="mt-8 grid gap-4 sm:mt-10 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((c) => (
            <li key={c.no}>
              <CaseCard c={toCaseCard(c, serviceName)} sizes="(min-width: 1024px) 380px, (min-width: 640px) 50vw, 100vw" />
            </li>
          ))}
        </ul>
        <div className="mt-8 flex justify-center">
          <Link
            href={`${CASES_PATH}?service=${service}`}
            className="inline-flex min-h-12 items-center rounded-xl bg-white px-6 text-[15px] font-bold text-brand-900 ring-1 ring-slate-300 ring-inset hover:bg-brand-50"
            data-case-more-link
          >
            {serviceName} 작업 사례 더 보기
          </Link>
        </div>
      </Container>
    </section>
  );
}
