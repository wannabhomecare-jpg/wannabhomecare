"use client";

import { useEffect, useRef, useState } from "react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ScrollTime } from "@/components/ui/ScrollTime";
import {
  advanceDemoStatus,
  BOARD_HEAD,
  BOARD_NOTE,
  hasRecent,
  isFresh,
  mergeRealRows,
  NEW_BADGE_MS,
  REFRESH_MS,
  ROW_INTERVAL_MS,
  STATUS_INTERVAL_MS,
  type BoardRow,
} from "@/lib/live-board";
import type { QuoteBoardItem } from "@/types/database";

type Props = {
  initial: BoardRow[];
  /** preview 단계: 예전 움직임 그대로(예시 행이 들어오고 상태가 넘어감, '예시' 표시) */
  preview: boolean;
  live: boolean;
  rows?: number;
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

/**
 * 실시간 접수 목록.
 * - preview: 기반 그대로 2.5초마다 맨 위에 한 줄(NEW 2초), 1.5초마다 한 줄의 상태가 넘어감, 마우스를 올리면 멈춤.
 * - production(Phase 4e): 움직임이 없다. 실제 줄은 실제 시각 · 상태 그대로 맨 위(10분 안이면 NEW), 60초마다 새 접수를 읽어 맨 위에 더한다.
 *   예시 줄은 그 아래 남는 칸에만, 시각 대신 '예시'. NEW · 상태 바뀜 · 새 줄 연출 없음. 같은 줄은 두 번 보이지 않는다.
 */
export function LiveStatusTableClient({ initial, preview, live: initialLive, rows = 8 }: Props) {
  const pool = useRef(initial);
  const cursor = useRef(rows % Math.max(initial.length, 1));
  const [visible, setVisible] = useState<BoardRow[]>(() => initial.slice(0, rows));
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const [changedRowId, setChangedRowId] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [live, setLive] = useState(initialLive);
  const reduced = usePrefersReducedMotion();
  const stopped = paused || reduced;

  // preview: 맨 위에 예시 한 줄
  useEffect(() => {
    if (!preview || stopped || pool.current.length <= rows) return;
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
    }, ROW_INTERVAL_MS);
    return () => clearInterval(t);
  }, [stopped, preview, rows]);

  // preview: 예시 행만 상태를 넘긴다(견적접수 → 상담진행)
  useEffect(() => {
    if (!preview || stopped) return;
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
  }, [preview, stopped]);

  // production: 60초마다 새 요청을 다시 읽어 실제 줄 맨 위에 올린다(예시 줄은 아래에서 하나씩 빠진다)
  useEffect(() => {
    if (preview) return;
    const t = setInterval(async () => {
      try {
        const res = await fetch("/api/board", { cache: "no-store" });
        if (!res.ok) return;
        const items = (await res.json()) as QuoteBoardItem[];
        setVisible((prev) => mergeRealRows(prev, items, rows));
        setLive(hasRecent(items, new Date()));
      } catch {
        // 다음 주기에 다시 읽는다
      }
    }, REFRESH_MS);
    return () => clearInterval(t);
  }, [preview, rows]);

  const now = new Date();
  const hasDemo = visible.some((r) => r.demo);
  const listLabel = preview ? "견적 접수 목록(예시)" : hasDemo ? "최근 견적 접수 목록(예시 포함)" : "최근 견적 접수 목록";

  return (
    <div
      className="flex h-full flex-col overflow-hidden bg-white"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div
        className="flex shrink-0 items-center gap-2.5 border-b border-slate-200 bg-brand-50 px-4 py-3 sm:px-5"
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
        {(preview || hasDemo) && (
          <span
            className="ml-auto rounded-full border border-brand-600 bg-white px-2.5 py-0.5 text-xs font-bold text-brand-700"
            data-board-demo-chip
          >
            예시
          </span>
        )}
      </div>

      <ul aria-label={listLabel} className="flex flex-1 flex-col divide-y divide-slate-100">
        {visible.map((item) => {
          const demoRow = !preview && item.demo;
          const showNew = preview ? item.id === justAddedId : !item.demo && isFresh(item.created_at, now);
          const newPill = (extra: string) => (
            <span
              className={`${preview ? "live-new-pill " : ""}inline-flex items-center rounded-full bg-live px-1.5 py-px text-[10px] font-black tracking-wider text-white ${extra}`}
              data-board-new
            >
              NEW
            </span>
          );
          const when = demoRow ? (
            <span className="inline-flex items-center rounded bg-slate-100 px-1.5 py-px text-[11px] font-bold text-slate-600" data-board-demo-tag>
              예시
            </span>
          ) : (
            <ScrollTime date={item.created_at} variant={item.time_variant} />
          );
          return (
            <li
              key={item.id}
              data-row-id={item.id}
              data-demo={item.demo ? "true" : "false"}
              data-just-added={item.id === justAddedId ? "true" : "false"}
              data-status-changed={item.id === changedRowId ? "true" : "false"}
              className={`flex min-h-[58px] shrink-0 items-center lg:min-h-[44px] ${preview ? "" : "flex-1"}`}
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
            </li>
          );
        })}
      </ul>

      {!preview && hasDemo && (
        <p className="shrink-0 border-t border-slate-100 px-4 py-2 text-[11px] leading-snug text-slate-600 sm:px-5 sm:text-xs" data-board-note>
          {BOARD_NOTE}
        </p>
      )}
    </div>
  );
}
