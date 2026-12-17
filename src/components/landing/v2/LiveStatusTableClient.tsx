"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ScrollTime, useMinuteNow } from "@/components/ui/ScrollTime";
import {
  BOARD_HEAD,
  BOARD_ROWS,
  isFresh,
  newestRows,
  REFRESH_MS,
  TICK_MS,
  totalText,
  type BoardData,
  type BoardRow,
} from "@/lib/live-board";
import { buildInitialDisplayRows, buildMasterFeed, createNextTickRow } from "@/lib/live-board-feed";

type Props = {
  /** 서버가 읽은 값: 목록 줄과 홈페이지 견적 수 */
  initial: BoardData;
  /** 서버가 그린 시각(ms). 하이드레이션 일치용 */
  serverNow?: number;
  /** false 면 폴링과 1초 롤링을 끈다(관리자 미리보기) */
  poll?: boolean;
  /** 필요 시 빈 상태 슬롯 (호환성 유지) */
  empty?: ReactNode;
};

type DisplayRow = BoardRow & {
  renderKey: string;
  justAdded: boolean;
};

const noopSubscribe = () => () => {};
function useHydrated() {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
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
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting), { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return on;
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return reduced;
}

function Row({
  item,
  now,
  first,
  fill,
  justAdded,
}: {
  item: BoardRow;
  now: Date;
  first: boolean;
  fill: boolean;
  justAdded: boolean;
}) {
  const showNew = justAdded || isFresh(item.created_at, now);
  const newPill = (extra: string) => (
    <span
      className={`inline-flex items-center rounded-full bg-live px-1.5 py-px text-[10px] font-black tracking-wider text-white ${extra}`}
      data-board-new
    >
      NEW
    </span>
  );
  const when = <ScrollTime date={item.created_at} variant="board" />;

  return (
    <div
      role="listitem"
      data-row-id={item.id}
      data-just-added={justAdded ? "true" : "false"}
      className={`flex h-16 shrink-0 items-center border-t border-slate-100 transition-colors duration-500 lg:min-h-[44px] ${
        fill ? "lg:h-auto lg:flex-1 lg:basis-0" : "lg:h-14"
      } ${first ? "border-t-0" : ""} ${justAdded ? "animate-board-slide-in" : "bg-white"}`}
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

export function LiveStatusTableClient({ initial, serverNow, poll = true }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const baseTime = serverNow ?? Date.now();

  // 실제 DB 원본 상태
  const [dbData, setDbData] = useState<BoardData>(() => ({
    rows: initial.rows.slice(0, BOARD_ROWS),
    total: initial.total,
  }));

  // 화면에 표시되는 8줄 (SSR과 하이드레이션 100% 일치)
  const [displayRows, setDisplayRows] = useState<DisplayRow[]>(() =>
    buildInitialDisplayRows(initial.rows, BOARD_ROWS, baseTime).map((r) => ({
      ...r,
      renderKey: r.id,
      justAdded: false,
    })),
  );

  // 마우스 호버 시 일시정지
  const [hovered, setHovered] = useState(false);

  // 순환 풀 및 신규 실제 접수 대기열
  const masterFeed = useMemo(() => buildMasterFeed(dbData.rows, baseTime), [dbData.rows, baseTime]);
  const masterRef = useRef<BoardRow[]>(masterFeed);
  masterRef.current = masterFeed;

  const knownDbIdsRef = useRef<Set<string>>(new Set(initial.rows.map((r) => r.id)));
  const priorityQueueRef = useRef<BoardRow[]>([]);
  const cursorRef = useRef<number>(BOARD_ROWS);
  const tickSeqRef = useRef<number>(0);

  const tabHidden = useTabHidden();
  const onScreen = useOnScreen(rootRef);
  const reducedMotion = usePrefersReducedMotion();
  const hydrated = useHydrated();
  const minuteNow = useMinuteNow();

  // 1) 60초마다 실제 /api/board 폴링 (신규 실제 문의가 들어오면 priorityQueue에 즉시 적재)
  useEffect(() => {
    if (!poll || tabHidden || !onScreen) return;
    let alive = true;

    const read = async () => {
      try {
        const res = await fetch("/api/board", { cache: "no-store" });
        if (!res.ok || !alive) return;
        const body = (await res.json()) as Partial<BoardData> | null;
        if (!alive || !body || !Array.isArray(body.rows) || typeof body.total !== "number") return;

        const next = newestRows(body.rows);
        const arrived = next.filter((r) => !knownDbIdsRef.current.has(r.id));
        if (arrived.length > 0) {
          knownDbIdsRef.current = new Set([...knownDbIdsRef.current, ...arrived.map((r) => r.id)]);
          priorityQueueRef.current.push(...arrived);
        }
        setDbData({ rows: next, total: body.total });
      } catch {
        // 일시적 네트워크 오류는 다음 주기에 재시도
      }
    };

    const t = setInterval(read, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [poll, tabHidden, onScreen]);

  // 2) 1초마다 맨 위로 새 항목이 올라오는 실시간 티커
  useEffect(() => {
    if (!poll || !hydrated || tabHidden || !onScreen || hovered || reducedMotion) return;

    const timer = setInterval(() => {
      tickSeqRef.current += 1;
      const nowMs = Date.now();

      // 방금 들어온 실제 DB 문의가 있으면 최우선으로 맨 위에 올림
      const urgentReal = priorityQueueRef.current.shift();
      const nextItem: DisplayRow = urgentReal
        ? {
            ...urgentReal,
            renderKey: `${urgentReal.id}-real-${tickSeqRef.current}`,
            justAdded: true,
          }
        : {
            ...createNextTickRow(masterRef.current, cursorRef.current++, tickSeqRef.current, nowMs),
            justAdded: true,
          };

      setDisplayRows((prev) =>
        [nextItem, ...prev.map((r) => ({ ...r, justAdded: false }))].slice(0, BOARD_ROWS),
      );
    }, TICK_MS);

    return () => clearInterval(timer);
  }, [poll, hydrated, tabHidden, onScreen, hovered, reducedMotion]);

  const now = new Date(hydrated || serverNow === undefined ? minuteNow : serverNow);

  return (
    <div
      ref={rootRef}
      className="h-full"
      data-board-mode="list"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="flex h-full flex-col overflow-hidden bg-white">
        {dbData.total > 0 && (
          <p
            className="shrink-0 border-b border-slate-200 bg-white px-4 py-2 text-[13px] font-bold text-slate-700 sm:px-5"
            data-board-total={dbData.total}
          >
            {totalText(dbData.total)}
          </p>
        )}

        <div
          className="relative z-10 flex shrink-0 items-center justify-between border-b border-slate-200 bg-brand-50 px-4 py-3 sm:px-5"
          data-board-head="recent"
        >
          <div className="flex items-center gap-2.5">
            <span className="relative flex size-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-live opacity-75" />
              <span className="relative inline-flex size-2 rounded-full bg-live" />
            </span>
            <span className="text-sm font-bold text-brand-900 sm:text-[15px]">{BOARD_HEAD}</span>
          </div>
          {hovered && poll && (
            <span className="text-[11px] font-medium text-slate-500">일시정지</span>
          )}
        </div>

        <div
          role="list"
          aria-label="최근 견적 접수 목록"
          aria-live="off"
          className="flex flex-1 flex-col overflow-hidden"
          data-board-list
        >
          {displayRows.map((item, i) => (
            <Row
              key={item.renderKey}
              item={item}
              now={now}
              first={i === 0}
              fill={displayRows.length >= BOARD_ROWS}
              justAdded={item.justAdded}
            />
          ))}
        </div>
      </div>
    </div>
  );
}