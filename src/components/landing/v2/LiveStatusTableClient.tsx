"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ScrollTime, useMinuteNow } from "@/components/ui/ScrollTime";
import { QuoteLink } from "@/components/common/QuoteLink";
import { ArrowRight } from "@/components/icons";
import { BOARD_HEAD, BOARD_ROWS, boardView, formatCount, isFresh, newestRows, REFRESH_MS, totalText, type BoardData, type BoardRow } from "@/lib/live-board";

type Props = {
  /** 서버가 읽은 값: 목록 줄(7일 안 · 최신순 · 최대 8)과 홈페이지 견적 수 */
  initial: BoardData;
  /** 서버가 그린 시각(ms). 붙기 전(하이드레이션 첫 화면)의 목록 · 숫자 카드 · NEW 를 서버 HTML 과 같게 정하는 데 쓴다 */
  serverNow?: number;
  /** false 면 다시 읽지 않는다(관리자 미리보기) */
  poll?: boolean;
  /** 홈페이지 견적이 0건일 때 대신 보일 것(견적 시작 카드). 없으면 아무것도 그리지 않는다 */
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

/** 48시간 안 접수가 없을 때: 숫자 카드 — "지금까지 홈페이지로 받은 견적 문의 N건" + [30초 무료 견적] */
function CountCard({ total }: { total: number }) {
  return (
    <div className="flex h-full flex-col justify-center bg-white px-5 py-8 sm:px-7" data-board-count={total}>
      <p className="text-brand-900" data-board-count-text>
        {/* 줄을 나눠 보여도 읽는 글자는 '지금까지 홈페이지로 받은 견적 문의 N건' 한 문장(띄어쓰기를 글자로 넣는다) */}
        <span className="block text-[15px] font-bold text-slate-700 sm:text-base">지금까지 홈페이지로 받은</span>{" "}
        <span className="mt-1 block">
          <span className="text-xl font-extrabold sm:text-2xl">견적 문의</span>{" "}
          <span className="text-5xl font-black tracking-tight tabular-nums sm:text-6xl">{formatCount(total)}</span>
          <span className="text-xl font-extrabold sm:text-2xl">건</span>
        </span>
      </p>
      <QuoteLink className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand-900 text-base font-extrabold text-white transition hover:bg-brand-800 sm:h-14">
        30초 무료 견적
        <ArrowRight aria-hidden className="size-5" strokeWidth={2.5} />
      </QuoteLink>
    </div>
  );
}

/**
 * 메인 첫 화면 오른쪽의 견적 현황(Phase 7c) — 실제 접수 · 실제 숫자만.
 * - 가장 새 실제 접수가 48시간 안: 숫자 한 줄(작게) + 최근 견적 접수 목록(7일 안 · 최대 8줄)
 * - 아니면 숫자 카드만. 홈페이지 견적이 0건이면 empty(견적 시작 카드)
 * - 시간 글자는 1분마다 다시 계산한다(ScrollTime). NEW 는 접수 1시간 안인 줄만. 48시간이 지나면 저절로 숫자 카드로 바뀐다.
 * - 60초마다 목록과 숫자를 함께 다시 읽는다(탭이 숨겨졌거나 화면 밖이면 읽지 않는다). 새 접수는 맨 위에 붙는다.
 */
export function LiveStatusTableClient({ initial, serverNow, poll = true, empty }: Props) {
  // 모양(목록 · 숫자 카드 · 시작 카드)이 바뀌어도 같은 상자를 지켜본다(화면 안에 있는지)
  const rootRef = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<BoardData>(() => ({ rows: initial.rows.slice(0, BOARD_ROWS), total: initial.total }));
  const known = useRef<Set<string>>(new Set(initial.rows.map((r) => r.id)));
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
        const body = (await res.json()) as Partial<BoardData> | null;
        if (!alive || !body || !Array.isArray(body.rows) || typeof body.total !== "number") return;
        const next = newestRows(body.rows);
        const arrived = next.filter((r) => !known.current.has(r.id)).map((r) => r.id);
        known.current = new Set(next.map((r) => r.id));
        setData({ rows: next, total: body.total });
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

  // 목록 · 숫자 카드 · NEW · 시간 글자는 1분마다 다시 정한다. 붙기 전(하이드레이션 첫 화면)에는 서버가 그린 시각(serverNow)으로 그려 서버 HTML 과 같게 한다(오류 418 방지)
  const minuteNow = useMinuteNow();
  const hydrated = useHydrated();
  const now = new Date(hydrated || serverNow === undefined ? minuteNow : serverNow);
  const view = boardView(data, now);

  return (
    <div ref={rootRef} className="h-full" data-board-mode={view.mode}>
      {view.mode === "start" ? (
        (empty ?? null)
      ) : view.mode === "count" ? (
        <CountCard total={view.total} />
      ) : (
        <div className="flex h-full flex-col overflow-hidden bg-white">
          {view.total > 0 && (
            <p className="shrink-0 border-b border-slate-200 bg-white px-4 py-2 text-[13px] font-bold text-slate-700 sm:px-5" data-board-total={view.total}>
              {totalText(view.total)}
            </p>
          )}
          <div className="relative z-10 flex shrink-0 items-center gap-2.5 border-b border-slate-200 bg-brand-50 px-4 py-3 sm:px-5" data-board-head="recent">
            <span className="text-sm font-bold text-brand-900 sm:text-[15px]">{BOARD_HEAD}</span>
          </div>

          <div role="list" aria-label="최근 견적 접수 목록" className="flex flex-1 flex-col" data-board-list>
            {view.rows.map((item, i) => (
              <Row key={item.id} item={item} now={now} first={i === 0} fill={view.rows.length >= BOARD_ROWS} justAdded={addedIds.has(item.id)} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
