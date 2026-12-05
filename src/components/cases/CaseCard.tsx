import Image from "next/image";
import Link from "next/link";
import { casePath } from "@/lib/cases";

export type CaseCardData = {
  no: number;
  service: string;
  serviceName: string;
  title: string;
  /** '서울 강남구 · 2026년 12월' */
  meta: string;
  /** 대표 사진(첫 사진). 카드 안에서는 제목이 같은 내용을 말하므로 대체 텍스트를 비운다 */
  cover: { url: string; width: number; height: number } | null;
};

/** 작업 사례 카드: 대표 사진 4:3 · 서비스 · 제목 · 지역과 달(카테고리 화면 카드와 같은 모양) */
export function CaseCard({ c, sizes, headingLevel = "h3" }: { c: CaseCardData; sizes: string; headingLevel?: "h2" | "h3" }) {
  const H = headingLevel;
  return (
    <Link
      href={casePath(c.no)}
      data-case-card={c.no}
      className="group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition-shadow hover:shadow-md focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
    >
      <div className="relative aspect-[4/3] w-full bg-slate-100">
        {c.cover && <Image src={c.cover.url} alt="" fill sizes={sizes} className="object-cover" />}
      </div>
      <div className="flex flex-1 flex-col px-4 py-3.5">
        <p className="text-[13px] font-bold text-brand-600">{c.serviceName}</p>
        <H className="mt-1 text-[16px] leading-6 font-extrabold text-brand-900 group-hover:underline">{c.title}</H>
        <p className="mt-1 text-[13px] text-slate-600">{c.meta}</p>
      </div>
    </Link>
  );
}
