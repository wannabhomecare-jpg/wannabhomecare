"use client";

import { useEffect, useState } from "react";
import { CASES_PAGE_SIZE } from "@/lib/cases";
import { CaseCard, type CaseCardData } from "./CaseCard";

/**
 * /cases 목록: 서비스별 고르기 · 12개씩 보기. 주소는 하나(/cases)이고 고르기는 화면 안에서만 한다
 * (서비스마다 따로 주소를 만들지 않는다). 카테고리 화면의 '더 보기'는 ?service= 로 그 서비스를 먼저 고른다.
 */
export function CasesBrowser({ cases, services }: { cases: CaseCardData[]; services: { key: string; name: string }[] }) {
  const [filter, setFilter] = useState<string>("all");
  const [shown, setShown] = useState(CASES_PAGE_SIZE);
  useEffect(() => {
    const s = new URLSearchParams(window.location.search).get("service");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 주소의 ?service= 로 처음 고르기만 맞춘다
    if (s && services.some((x) => x.key === s)) setFilter(s);
  }, [services]);
  const list = filter === "all" ? cases : cases.filter((c) => c.service === filter);
  const pick = (key: string) => {
    setFilter(key);
    setShown(CASES_PAGE_SIZE);
  };
  const chip = (active: boolean) =>
    `inline-flex min-h-11 items-center rounded-full px-4 text-[15px] font-bold transition-colors ${
      active ? "bg-brand-900 text-white" : "bg-white text-brand-900 ring-1 ring-slate-300 ring-inset hover:bg-brand-50"
    }`;
  return (
    <div className="mt-8 sm:mt-10">
      {services.length > 1 && (
        <div role="group" aria-label="서비스별로 보기" className="flex flex-wrap gap-2" data-case-filter>
          <button type="button" aria-pressed={filter === "all"} className={chip(filter === "all")} onClick={() => pick("all")}>
            전체
          </button>
          {services.map((s) => (
            <button key={s.key} type="button" aria-pressed={filter === s.key} className={chip(filter === s.key)} onClick={() => pick(s.key)}>
              {s.name}
            </button>
          ))}
        </div>
      )}
      <p className="sr-only" role="status" aria-live="polite">
        작업 사례 {list.length}개
      </p>
      <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-case-list>
        {list.slice(0, shown).map((c) => (
          <li key={c.no}>
            <CaseCard c={c} headingLevel="h2" sizes="(min-width: 1024px) 380px, (min-width: 640px) 50vw, 100vw" />
          </li>
        ))}
      </ul>
      {list.length > shown && (
        <div className="mt-8 flex justify-center">
          <button
            type="button"
            className="inline-flex min-h-12 items-center rounded-xl bg-white px-6 text-[15px] font-bold text-brand-900 ring-1 ring-slate-300 ring-inset hover:bg-brand-50"
            onClick={() => setShown((n) => n + CASES_PAGE_SIZE)}
            data-case-more
          >
            더 보기({list.length - shown}개 남음)
          </button>
        </div>
      )}
    </div>
  );
}
