"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ScrollTime, useMinuteNow } from "@/components/ui/ScrollTime";
import { BOARD_HEAD, BOARD_ROWS, isFresh, newestRows, REFRESH_MS, type BoardRow } from "@/lib/live-board";
import type { QuoteBoardItem } from "@/types/database";

type Props = {
  /** 서버가 읽은 실제 줄(최신순, 최대 8) */
  initial: BoardRow[];
  /** 서버가 이 목록을 그린 시각(ms). 붙기 전(하이드레이션 첫 화면)의 NEW 를 서버 HTML 과 같게 정하는 데 쓴다 */
  serverNow?: number;
  /** false 면 새 접수를 다시 읽지 않는다(관리자 미리보기) */
  poll?: boolean;
  /** 줄이 하나도 없을 때 대신 보일 것(빈 상자를 두지 않는다). 없으면 아무것도 그리지 않는다 */
  empty?: ReactNode;
};

const noopSubscribe = () => () => {};
/** 서버 HTML · 하이드레이션 첫 화면에서는 false, 붙은 뒤에는 true(useSyncExternalStore 의 서버 값 · 브라우저 값) */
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
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return on;
}

function Row({ item, now, first, fill, justAdded }: { item: BoardRow; now: Date; first: boolean; fill: boolean; justAdded: boolean }) {
  const showNew = isFresh(item.created_at, now);
  const newPill = (extra: string) => (
    <span className={`inline-flex items-center rounded-full bg-live px-1.5 py-px text-[10px] font-black tracking-wider text-white ${extra}`} data-board-new>
      NEW
    </span>
  );
  const when = <ScrollTime date={item.created_at} variant="board" />;

  return (
    <div
      role="listitem"
      data-row-id={item.id}
      data-just-added={justAdded ? "true" : "false"}
      className={`flex h-16 shrink-0 items-center border-t border-slate-100 lg:min-h-[44px] ${fill ? "lg:h-auto lg:flex-1 lg:basis-0" : "lg:h-14"} ${first ? "border-t-0" : ""}`}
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

/**
 * 최근 견적 접수 현황(Phase 4j) — 실제 접수만. 만든 줄 · 1초 타이머 · 상태 자동 넘김 없음.
 * - 시간 글자는 1분마다 다시 계산한다(ScrollTime). NEW 는 접수 1시간 안인 줄만.
 * - 60초마다 새 실제 접수를 읽어 맨 위에 붙인다(탭이 숨겨졌거나 화면 밖이면 읽지 않는다).
 */
export function LiveStatusTableClient({ initial, serverNow, poll = true, empty }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState<BoardRow[]>(() => initial.slice(0, BOARD_ROWS));
  const known = useRef<Set<string>>(new Set(initial.map((r) => r.id)));
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set());
  const tabHidden = useTabHidden();
  const onScreen = useOnScreen(rootRef);

  useEffect(() => {
    if (!poll || tabHidden || !onScreen) return;
    let alive = true;
    const read = async () => {
      try {
        const res = await fetch("/api/board", { cache: "no-store" });
        if (!res.ok || !alive) return;
        const items = (await res.json()) as QuoteBoardItem[];
        if (!alive || !Array.isArray(items)) return;
        const next = newestRows(items);
        const arrived = next.filter((r) => !known.current.has(r.id)).map((r) => r.id);
        known.current = new Set(next.map((r) => r.id));
        setRows(next);
        if (arrived.length > 0) {
          setAddedIds(new Set(arrived));
          setTimeout(() => setAddedIds(new Set()), 2_300);
        }
      } catch {
        // 다음 주기에 다시 읽는다
      }
    };
    const t = setInterval(read, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [poll, tabHidden, onScreen]);

  // NEW · 시간 글자는 1분마다 다시 계산한다. 붙기 전(하이드레이션 첫 화면)에는 서버가 그린 시각(serverNow)으로 그려 서버 HTML 과 같게 한다(오류 418 방지)
  const minuteNow = useMinuteNow();
  const hydrated = useHydrated();
  const now = new Date(hydrated || serverNow === undefined ? minuteNow : serverNow);

  // 줄이 하나도 없으면 상자를 숨기고 대신 놓을 것(견적 시작 카드)만 — 새 접수를 읽는 일은 계속한다
  if (rows.length === 0) {
    return (
      <div ref={rootRef} className="h-full" data-board-empty>
        {empty ?? null}
      </div>
    );
  }

  return (
    <div ref={rootRef} className="flex h-full flex-col overflow-hidden bg-white">
      <div className="relative z-10 flex shrink-0 items-center gap-2.5 border-b border-slate-200 bg-brand-50 px-4 py-3 sm:px-5" data-board-head="recent">
        <span className="text-sm font-bold text-brand-900 sm:text-[15px]">{BOARD_HEAD}</span>
      </div>

      <div role="list" aria-label="최근 견적 접수 목록" className="flex flex-1 flex-col" data-board-list>
        {rows.map((item, i) => (
          <Row key={item.id} item={item} now={now} first={i === 0} fill={rows.length >= BOARD_ROWS} justAdded={addedIds.has(item.id)} />
        ))}
      </div>
    </div>
  );
}
