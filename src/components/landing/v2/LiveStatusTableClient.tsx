"use client";

import { useEffect, useRef, useState, type CSSProperties, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ScrollTime } from "@/components/ui/ScrollTime";
import {
  advanceDemoStatus,
  BOARD_HEAD,
  BOARD_NOTE,
  demoWindow,
  FLOW_INTERVAL_MS,
  FLOW_SLIDE_MS,
  flowStopped,
  hasRecent,
  isFresh,
  NEW_BADGE_MS,
  newestReal,
  realFlowOn,
  realRows,
  REFRESH_MS,
  ROW_INTERVAL_MS,
  SHOWCASE_ROW_INTERVAL_MS,
  STATUS_INTERVAL_MS,
  type BoardRow,
} from "@/lib/live-board";
import { watchShoot } from "@/lib/board-shoot";
import type { QuoteBoardItem } from "@/types/database";

type Props = {
  initial: BoardRow[];
  /** preview 단계: 예전 움직임 그대로(예시 행이 들어오고 상태가 넘어감, '예시' 표시) */
  preview: boolean;
  live: boolean;
  rows?: number;
  /** production · 예시 줄 켬: 그날의 예시 줄 전체 순서(흐름, Phase 4g). 없으면 예시 줄이 흐르지 않는다 */
  demoCycle?: BoardRow[];
  /** production: 실제 줄 전체(최신순, 최대 40줄 · Phase 4h). 보이는 칸 + 2줄 이상이면 실제 줄만으로 흐른다. 없으면 initial 의 실제 줄 */
  allReals?: BoardRow[];
  /**
   * 관리자 시연 화면 전용(/admin/live-board/demo, 2026-12-07): 실제 접수가 이어질 때의 모습을 보여 준다.
   * 줄이 맨 위로 들어오고(NEW · '방금') 상태가 넘어가며 '예시' 글자가 없다. 실제 접수를 읽지 않는다.
   * 공개 화면(메인)은 이 값을 넘기지 않는다 — 방문자에게는 예시 줄이 늘 '예시' 표시와 함께 보인다.
   */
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

/** 탭이 숨겨졌는가(다른 탭 · 앱으로 감) */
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

/** 이 목록이 화면 안에 보이는가(스크롤해서 지나가면 false) */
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

/**
 * 흐름 박자(Phase 4g · 4h): active 인 동안 약 1초마다 한 줄 올라가고(0.45초), 다 올라가면 창을 한 줄 내린다(setOffset +1).
 * 돌려주는 값은 '올라가는 중'(transform 을 쓰는 동안)
 */
function useFlowTicker(active: boolean, setOffset: Dispatch<SetStateAction<number>>): boolean {
  const [moving, setMoving] = useState(false);
  useEffect(() => {
    if (!active) return;
    let slide: ReturnType<typeof setTimeout> | null = null;
    const finish = () => {
      slide = null;
      setOffset((o) => o + 1);
      setMoving(false);
    };
    const t = setInterval(() => {
      setMoving(true);
      slide = setTimeout(finish, FLOW_SLIDE_MS);
    }, FLOW_INTERVAL_MS);
    return () => {
      clearInterval(t);
      // 올라가는 중에 멈추면(마우스 · 화면 밖 등) 그 한 줄은 끝낸 자리로 둔다
      if (slide) {
        clearTimeout(slide);
        finish();
      }
    };
  }, [active, setOffset]);
  return moving;
}

/** 흐름 칸: k 칸 높이에 k+1 줄(맨 아래 한 줄은 들어올 줄)을 그리고 transform 으로만 한 줄씩 올린다 */
function flowStyles(k: number, moving: boolean): { outer: CSSProperties; inner: CSSProperties } {
  return {
    outer: { "--k": String(k), flex: `${k} 1 0%` } as CSSProperties,
    inner: {
      height: `${((k + 1) / Math.max(k, 1)) * 100}%`,
      transform: moving ? `translateY(-${100 / (k + 1)}%)` : "none",
      transition: moving ? `transform ${FLOW_SLIDE_MS}ms ease-in-out` : "none",
    },
  };
}

/** 한 줄의 높이: 휴대폰 64px(테두리 포함) 고정, PC 는 44px 이상으로 칸을 나눠 채운다 */
const ROW = "flex h-16 shrink-0 items-center border-t border-slate-100 lg:h-auto lg:min-h-[44px] lg:flex-1 lg:basis-0";

function Row({ item, preview, now, justAdded, statusChanged, incoming, first }: { item: BoardRow; preview: boolean; now: Date; justAdded: boolean; statusChanged: boolean; incoming?: boolean; first?: boolean }) {
  const demoRow = !preview && item.demo;
  const showNew = preview ? justAdded : !item.demo && isFresh(item.created_at, now);
  const newPill = (extra: string) => (
    <span
      className={`${preview ? "live-new-pill " : ""}inline-flex items-center rounded-full bg-live px-1.5 py-px text-[10px] font-black tracking-wider text-white ${extra}`}
      data-board-new
    >
      NEW
    </span>
  );
  const when: ReactNode = demoRow ? (
    <span className="inline-flex items-center rounded bg-slate-100 px-1.5 py-px text-[11px] font-bold text-slate-600" data-board-demo-tag>
      예시
    </span>
  ) : (
    <ScrollTime date={item.created_at} variant={item.time_variant} />
  );
  return (
    <div
      role="listitem"
      data-row-id={item.id}
      data-demo={item.demo ? "true" : "false"}
      data-just-added={justAdded ? "true" : "false"}
      data-status-changed={statusChanged ? "true" : "false"}
      data-incoming={incoming ? "true" : undefined}
      aria-hidden={incoming || undefined}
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

/**
 * 실시간 접수 목록.
 * - preview: 기반 그대로 2.5초마다 맨 위에 한 줄(NEW 2초), 1.5초마다 한 줄의 상태가 넘어감, 마우스를 올리면 멈춤.
 * - production(Phase 4e · 4g):
 *   - 실제 줄은 맨 위에 고정이고 흐르지 않는다. 실제 시각 · 실제 상태 그대로(10분 안이면 NEW). 15초마다 다시 읽는다(탭이 숨겨져 있으면 쉰다).
 *   - 예시 줄은 그 아래 남는 칸에만, 시각 대신 '예시'. NEW · '방금' · 상태 바뀜 없음.
 *     예시 줄 묶음은 약 1초마다 한 줄씩 위로 부드럽게 올라가고, 맨 아래에 그날 순서의 다음 예시 줄이 들어온다(한 화면에 같은 줄 두 번 없음).
 *     마우스를 올림 · 동작 줄이기 · 화면 밖 · 탭 숨김이면 흐르지 않는다. 줄 높이는 그대로라 화면이 밀리지 않는다(transform 만 움직인다).
 *   - (Phase 4h) 실제 줄이 보이는 칸 + 2줄 이상이면 예시 줄 없이 실제 줄만으로 같은 간격으로 흐른다(끝에 닿으면 처음으로, 한 화면에 같은 줄 두 번 없음).
 *     실제 시각 · 상태 · NEW(10분) 그대로. 다시 읽었을 때 새 실제 줄이 있으면 맨 위(최신)부터 다시 흐른다. 멈추는 조건은 예시 줄 흐름과 같다.
 */
export function LiveStatusTableClient({ initial, preview, live: initialLive, rows = 8, demoCycle = [], allReals, showcase = false }: Props) {
  // 줄이 맨 위로 들어오는 움직임을 쓰는가(미리보기 단계 · 관리자 시연 화면)
  const lively = preview || showcase;
  const pool = useRef(initial);
  const cursor = useRef(rows % Math.max(initial.length, 1));
  const rootRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState<BoardRow[]>(() => initial.slice(0, rows));
  // 실제 줄 전체(최신순). 고정해서 보일 때는 앞의 rows 줄만, 실제 줄만으로 흐를 때는 전체를 돈다
  const [reals, setReals] = useState<BoardRow[]>(() => allReals ?? initial.filter((r) => !r.demo));
  const knownReal = useRef<Set<string>>(new Set((allReals ?? initial.filter((r) => !r.demo)).map((r) => r.id)));
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const [changedRowId, setChangedRowId] = useState<string | null>(null);
  const [hovered, setHovered] = useState(false);
  const [live, setLive] = useState(initialLive);
  const [offset, setOffset] = useState(0);
  const [realOffset, setRealOffset] = useState(0);
  const reduced = usePrefersReducedMotion();
  const tabHidden = useTabHidden();
  const onScreen = useOnScreen(rootRef);
  const stopped = hovered || reduced;

  // 실제 줄만으로 흐르는가(Phase 4h): production 이고 실제 줄이 보이는 칸 + 2줄 이상
  const realFlow = !lively && realFlowOn(reals.length, rows);
  const flowMode = !lively && !realFlow && demoCycle.length > 0;
  const demoSlots = flowMode ? Math.max(0, rows - reals.length) : 0;
  const flowing = flowMode && !flowStopped({ hovered, reducedMotion: reduced, onScreen, tabHidden, demoSlots });
  const realFlowing = realFlow && !flowStopped({ hovered, reducedMotion: reduced, onScreen, tabHidden, demoSlots: rows });
  const moving = useFlowTicker(flowing, setOffset);
  const realMoving = useFlowTicker(realFlowing, setRealOffset);

  // preview: 맨 위에 예시 한 줄
  useEffect(() => {
    if (!lively || stopped || pool.current.length <= rows) return;
    const t = setInterval(() => {
      const idx = cursor.current % pool.current.length;
      const candidate = pool.current[idx];
      cursor.current = idx + 1;
      const fresh: BoardRow = {
        ...candidate,
        id: `${candidate.id}-${Date.now()}`,
        created_at: new Date().toISOString(),
        status: "pending",
        time_variant: "relative",
      };
      setJustAddedId(fresh.id);
      setVisible((prev) => [fresh, ...prev].slice(0, rows));
      setTimeout(() => setJustAddedId(null), NEW_BADGE_MS);
    }, showcase ? SHOWCASE_ROW_INTERVAL_MS : ROW_INTERVAL_MS);
    return () => clearInterval(t);
  }, [stopped, lively, showcase, rows]);

  // preview: 예시 행만 상태를 넘긴다(견적접수 → 상담진행)
  useEffect(() => {
    if (!lively || stopped) return;
    const t = setInterval(() => {
      let picked: string | null = null;
      setVisible((prev) => {
        const candidates = prev.filter((r) => r.demo && r.status === "pending");
        if (candidates.length === 0) return prev;
        const pick = candidates[Math.floor(Math.random() * candidates.length)];
        picked = pick.id;
        return prev.map((r) => (r.id === pick.id ? { ...r, status: advanceDemoStatus(r.status) } : r));
      });
      if (picked) {
        setChangedRowId(picked);
        setTimeout(() => setChangedRowId(null), 900);
      }
    }, STATUS_INTERVAL_MS);
    return () => clearInterval(t);
  }, [lively, stopped]);

  // production: 15초마다 실제 접수를 다시 읽는다 — 서버가 준 최신 실제 줄이 맨 위(실제 시각 · 상태 그대로).
  // 탭이 숨겨졌거나 목록이 화면 밖이면 쉰다(Phase 4h). 돌아왔을 때 마지막으로 읽은 지 15초가 지났으면 바로 읽고, 아니면 15초가 차는 때 읽는다
  const readPaused = tabHidden || !onScreen;
  const lastRead = useRef(0);
  useEffect(() => {
    lastRead.current = Date.now(); // 서버가 준 목록을 첫 번째 읽기로 친다
  }, []);
  useEffect(() => {
    if (lively || readPaused) return;
    let alive = true;
    const read = async () => {
      lastRead.current = Date.now();
      try {
        const res = await fetch("/api/board", { cache: "no-store" });
        if (!res.ok || !alive) return;
        const items = (await res.json()) as QuoteBoardItem[];
        if (!alive || !Array.isArray(items)) return;
        const fresh = realRows(newestReal(items));
        // 새 실제 줄이 들어왔으면 실제 줄 흐름은 맨 위(최신)부터 다시
        if (fresh.some((r) => !knownReal.current.has(r.id))) setRealOffset(0);
        knownReal.current = new Set(fresh.map((r) => r.id));
        setReals(fresh);
        setVisible((prev) => [...fresh.slice(0, rows), ...prev.filter((r) => r.demo)].slice(0, rows));
        setLive(hasRecent(items, new Date()));
      } catch {
        // 다음 주기에 다시 읽는다
      }
    };
    let t: ReturnType<typeof setInterval> | null = null;
    const first = setTimeout(
      () => {
        void read();
        t = setInterval(read, REFRESH_MS);
      },
      Math.max(0, lastRead.current + REFRESH_MS - Date.now()),
    );
    return () => {
      alive = false;
      clearTimeout(first);
      if (t) clearInterval(t);
    };
  }, [lively, rows, readPaused]);

  // 촬영용 보기(잠깐 기능 · src/lib/board-shoot.ts): 관리자에서 켠 브라우저면 <html> 속성으로 '예시' 표시를 숨긴다.
  // 이 부품이 그리는 것은 그대로다 — 방문자에게는 예시 줄이 늘 '예시' 표시와 함께 보인다
  useEffect(() => watchShoot(), []);

  const now = new Date();
  const shownDemo = flowMode ? demoSlots > 0 : !realFlow && visible.some((r) => r.demo);
  const listLabel = showcase ? "견적 접수 목록(시연)" : preview ? "견적 접수 목록(예시)" : shownDemo ? "최근 견적 접수 목록(예시 포함)" : "최근 견적 접수 목록";
  // 흐름 창: 보이는 예시 칸 + 아래에서 들어오는 한 줄
  const flowRows = flowMode && demoSlots > 0 ? demoWindow(demoCycle, offset, demoSlots + 1) : [];
  const demoFlow = flowStyles(demoSlots, moving);
  // 실제 줄 흐름 창(Phase 4h): 보이는 칸 전체 + 아래에서 들어오는 한 줄(실제 줄이 칸 + 2줄 이상이라 한 창에 같은 줄이 없다)
  const realFlowRows = realFlow ? demoWindow(reals, realOffset, rows + 1) : [];
  const realFlowBox = flowStyles(rows, realMoving);

  return (
    <div ref={rootRef} className="flex h-full flex-col overflow-hidden bg-white" data-board-showcase={showcase ? "true" : undefined} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
      <div
        className="relative z-10 flex shrink-0 items-center gap-2.5 border-b border-slate-200 bg-brand-50 px-4 py-3 sm:px-5"
        data-board-head={live ? "live" : "recent"}
      >
        {live ? (
          <>
            <span aria-hidden className="live-dot text-live" />
            <span className="live-blink text-sm font-black tracking-wider text-live">LIVE</span>
            <span className="text-sm font-bold text-brand-900 sm:text-[15px]">{BOARD_HEAD.live}</span>
          </>
        ) : (
          <span className="text-sm font-bold text-brand-900 sm:text-[15px]">{BOARD_HEAD.recent}</span>
        )}
        {!showcase && (preview || shownDemo) && (
          <span
            className="ml-auto rounded-full border border-brand-600 bg-white px-2.5 py-0.5 text-xs font-bold text-brand-700"
            data-board-demo-chip
          >
            예시
          </span>
        )}
      </div>

      <div role="list" aria-label={listLabel} className="flex flex-1 flex-col" data-board-list>
        {realFlow ? (
          <div
            className="relative min-h-[calc(var(--k)*64px)] overflow-hidden lg:min-h-[calc(var(--k)*44px)]"
            style={realFlowBox.outer}
            data-board-flow={realFlowing ? "on" : "off"}
            data-flow-kind="real"
            data-flow-offset={realOffset}
          >
            <div className="absolute inset-x-0 top-0 flex flex-col will-change-transform" style={realFlowBox.inner}>
              {realFlowRows.map((item, i) => (
                <Row key={item.id} item={item} preview={false} now={now} justAdded={false} statusChanged={false} incoming={i === rows} />
              ))}
            </div>
          </div>
        ) : flowMode ? (
          <>
            {reals.slice(0, rows).map((item, i) => (
              <Row key={item.id} item={item} preview={false} now={now} justAdded={false} statusChanged={false} first={i === 0} />
            ))}
            {demoSlots > 0 && (
              <div
                className="relative min-h-[calc(var(--k)*64px)] overflow-hidden lg:min-h-[calc(var(--k)*44px)]"
                style={demoFlow.outer}
                data-board-flow={flowing ? "on" : "off"}
                data-flow-offset={offset}
              >
                <div className="absolute inset-x-0 top-0 flex flex-col will-change-transform" style={demoFlow.inner}>
                  {flowRows.map((item, i) => (
                    <Row
                      key={item.id}
                      item={item}
                      preview={false}
                      now={now}
                      justAdded={false}
                      statusChanged={false}
                      incoming={i === demoSlots}
                    />
                  ))}
                </div>
              </div>
            )}
          </>
        ) : (
          visible.map((item, i) => (
            <Row
              key={item.id}
              item={item}
              preview={lively}
              now={now}
              justAdded={item.id === justAddedId}
              statusChanged={item.id === changedRowId}
              first={i === 0}
            />
          ))
        )}
      </div>

      {!lively && shownDemo && (
        <p className="relative z-10 shrink-0 border-t border-slate-100 bg-white px-4 py-2 text-[11px] leading-snug text-slate-600 sm:px-5 sm:text-xs" data-board-note>
          {BOARD_NOTE}
        </p>
      )}
    </div>
  );
}
