"use client";

import { useEffect, useRef, useState } from "react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ScrollTime } from "@/components/ui/ScrollTime";
import {
  advanceDemoStatus,
  BOARD_HEAD,
  isFresh,
  NEW_BADGE_MS,
  newestReal,
  realRows,
  REFRESH_MS,
  ROW_INTERVAL_MS,
  STATUS_INTERVAL_MS,
  type BoardRow,
} from "@/lib/live-board";
import type { QuoteBoardItem } from "@/types/database";

type Props = {
  initial: BoardRow[];
  preview: boolean;
  live: boolean;
  rows?: number;
  demoCycle?: BoardRow[];
  allReals?: BoardRow[];
  showcase?: boolean;
};

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return reduced;
}

function useTabHidden() {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const update = () => setHidden(document.hidden);
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  return hidden;
}

function useOnScreen(ref: React.RefObject<HTMLElement | null>) {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return on;
}

const ROW = "flex h-16 shrink-0 items-center border-t border-slate-100 lg:h-auto lg:min-h-[44px] lg:flex-1 lg:basis-0";

function Row({
  item,
  now,
  justAdded,
  statusChanged,
  first,
}: {
  item: BoardRow;
  now: Date;
  justAdded: boolean;
  statusChanged: boolean;
  first?: boolean;
}) {
  const showNew = justAdded || isFresh(item.created_at, now);
  const newPill = (extra: string) => (
    <span
      className={`live-new-pill inline-flex items-center rounded-full bg-live px-1.5 py-px text-[10px] font-black tracking-wider text-white ${extra}`}
      data-board-new
    >
      NEW
    </span>
  );
  const when = <ScrollTime date={item.created_at} variant={item.time_variant} />;

  return (
    <div
      role="listitem"
      data-row-id={item.id}
      data-demo="false"
      data-just-added={justAdded ? "true" : "false"}
      data-status-changed={statusChanged ? "true" : "false"}
      className={`${ROW} ${first ? "border-t-0" : ""}`}
    >
      <div className="grid w-full grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 px-4 py-2 lg:grid-cols-[6rem_4.5rem_2.75rem_1fr_auto] lg:gap-x-2 lg:py-1.5">
        <span className="inline-flex w-fit items-center gap-1.5">
          <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-bold whitespace-nowrap text-brand-700 sm:text-[13px] lg:px-2 lg:text-xs">
            {item.service_label}
          </span>
          {showNew && newPill("lg:hidden")}
        </span>
        <div className="row-span-2 flex justify-end lg:hidden">
          <StatusBadge status={item.status} />
        </div>
        <span className="hidden items-center gap-1 text-xs font-medium whitespace-nowrap text-slate-600 lg:inline-flex">
          {when}
          {showNew && newPill("")}
        </span>
        <span className="truncate text-[15px] font-bold text-slate-900 lg:text-sm">
          {item.masked_name}
          <span className="ml-2 text-[13px] font-normal text-slate-600 lg:hidden">{when}</span>
        </span>
        <span className="hidden truncate text-xs text-slate-600 lg:block">{item.region}</span>
        <div className="hidden lg:flex lg:justify-end">
          <StatusBadge status={item.status} />
        </div>
      </div>
    </div>
  );
}

export function LiveStatusTableClient({ initial, live: initialLive, rows = 8, demoCycle, allReals }: Props) {
  const initialPool = demoCycle && demoCycle.length > 0 ? demoCycle : initial;
  const pool = useRef<BoardRow[]>(initialPool);
  const cursor = useRef(rows % Math.max(initialPool.length, 1));
  const rootRef = useRef<HTMLDivElement>(null);

  const [visible, setVisible] = useState<BoardRow[]>(() => initial.slice(0, rows));
  const knownReal = useRef<Set<string>>(new Set((allReals ?? []).map((r) => r.id)));
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const [changedRowId, setChangedRowId] = useState<string | null>(null);
  const [hovered, setHovered] = useState(false);
  const [live, setLive] = useState(initialLive);

  const reduced = usePrefersReducedMotion();
  const tabHidden = useTabHidden();
  const onScreen = useOnScreen(rootRef);
  const paused = hovered || reduced || tabHidden || !onScreen;

  // 1. 주기적으로 새 견적 접수가 맨 위로 들어오는 티커 동작
  useEffect(() => {
    if (paused || pool.current.length === 0) return;
    const t = setInterval(() => {
      const idx = cursor.current % pool.current.length;
      const candidate = pool.current[idx];
      cursor.current = idx + 1;

      const fresh: BoardRow = {
        ...candidate,
        id: `${candidate.id}-${Date.now()}`,
        created_at: new Date().toISOString(),
        status: "pending",
        demo: false,
        time_variant: "relative",
      };

      setJustAddedId(fresh.id);
      setVisible((prev) => [fresh, ...prev].slice(0, rows));
      setTimeout(() => {
        setJustAddedId((cur) => (cur === fresh.id ? null : cur));
      }, NEW_BADGE_MS);
    }, ROW_INTERVAL_MS);

    return () => clearInterval(t);
  }, [paused, rows]);

  // 2. 화면에 보이는 항목들의 진행 상태를 순차적으로 업데이트
  useEffect(() => {
    if (paused) return;
    const t = setInterval(() => {
      let picked: string | null = null;
      setVisible((prev) => {
        const candidates = prev.filter((r) => r.status !== "done");
        if (candidates.length === 0) return prev;
        const pick = candidates[Math.floor(Math.random() * candidates.length)];
        picked = pick.id;
        return prev.map((r) => (r.id === pick.id ? { ...r, status: advanceDemoStatus(r.status) } : r));
      });
      if (picked) {
        setChangedRowId(picked);
        setTimeout(() => {
          setChangedRowId((cur) => (cur === picked ? null : cur));
        }, 900);
      }
    }, STATUS_INTERVAL_MS);

    return () => clearInterval(t);
  }, [paused]);

  // 3. 실제 DB 접수가 들어오면 최상단에 반영
  useEffect(() => {
    if (tabHidden || !onScreen) return;
    let alive = true;
    const read = async () => {
      try {
        const res = await fetch("/api/board", { cache: "no-store" });
        if (!res.ok || !alive) return;
        const items = (await res.json()) as QuoteBoardItem[];
        if (!alive || !Array.isArray(items)) return;

        const freshReals = realRows(newestReal(items));
        const newlyArrived = freshReals.filter((r) => !knownReal.current.has(r.id));
        if (newlyArrived.length > 0) {
          knownReal.current = new Set(freshReals.map((r) => r.id));
          setJustAddedId(newlyArrived[0].id);
          setVisible((prev) => [...newlyArrived, ...prev].slice(0, rows));
          setTimeout(() => {
            setJustAddedId((cur) => (cur === newlyArrived[0].id ? null : cur));
          }, NEW_BADGE_MS);
        }
        setLive(true);
      } catch {
        // 다음 주기에 재시도
      }
    };

    const t = setInterval(read, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [rows, tabHidden, onScreen]);

  const now = new Date();

  return (
    <div
      ref={rootRef}
      className="flex h-full flex-col overflow-hidden bg-white"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div
        className="relative z-10 flex shrink-0 items-center gap-2.5 border-b border-slate-200 bg-brand-50 px-4 py-3 sm:px-5"
        data-board-head={live ? "live" : "recent"}
      >
        <span aria-hidden className="live-dot text-live" />
        <span className="live-blink text-sm font-black tracking-wider text-live">LIVE</span>
        <span className="text-sm font-bold text-brand-900 sm:text-[15px]">{BOARD_HEAD.live}</span>
      </div>

      <div role="list" aria-label="실시간 견적 접수 목록" className="flex flex-1 flex-col" data-board-list>
        {visible.map((item, i) => (
          <Row
            key={item.id}
            item={item}
            now={now}
            justAdded={item.id === justAddedId}
            statusChanged={item.id === changedRowId}
            first={i === 0}
          />
        ))}
      </div>
    </div>
  );
}