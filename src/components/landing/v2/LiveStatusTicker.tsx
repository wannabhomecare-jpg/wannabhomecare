"use client";

/**
 * 실시간 접수 현황 티커 — 설정 배열(또는 fetchFeed)을 순환해 한 줄씩 위로 흘린다.
 *
 * 동작
 *  - 줄 수가 maxRows 보다 많을 때만 flowIntervalMs 간격으로 한 줄씩 위로 올라오고(slide + fade),
 *    오래된 줄은 아래에서 사라진다. 줄이 적으면 흐르지 않고 그대로 보여 준다.
 *  - 마우스를 올리면(또는 화면 밖 · 다른 탭 · 동작 줄이기) 멈춘다.
 *
 * 정직성(기존 live-board 규칙과 같다)
 *  - 실제 줄(kind:"real")은 진짜 접수 시각을 그대로 보여 준다. 최근 10분 안이면 NEW.
 *  - 예시 줄(kind:"sample")은 시각 자리에 '예시'로 보인다. '방금 전'으로 찍지 않는다.
 *  - LIVE 표시는 24시간 안에 실제 접수가 있을 때만.
 *
 * 데이터는 src/data/liveStatusConfig.ts 에서 주입받는다(fetchFeed 어댑터).
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ScrollTime } from "@/components/ui/ScrollTime";
import {
  fetchFeed as defaultFetchFeed,
  liveStatusConfig,
  type LiveStatusItem,
} from "@/data/liveStatusConfig";

const DAY_MS = 24 * 60 * 60 * 1000;

/** 실제 줄은 최신순으로 먼저, 예시 줄은 그 뒤. 같은 id 는 한 번만 */
function orderFeed(items: LiveStatusItem[]): LiveStatusItem[] {
  const seen = new Set<string>();
  const unique = items.filter((it) => (seen.has(it.id) ? false : (seen.add(it.id), true)));
  const reals = unique
    .filter((it) => it.kind === "real")
    .sort((a, b) => (b.occurredAt ?? "").localeCompare(a.occurredAt ?? ""));
  const samples = unique.filter((it) => it.kind !== "real");
  return [...reals, ...samples];
}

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

type Props = {
  /** 데이터 어댑터 — 없으면 config 의 fetchFeed. 백엔드 연동은 여기(또는 config)에서 */
  fetchFeed?: () => Promise<LiveStatusItem[]>;
  /** 머리줄 제목. null 이면 머리줄을 그리지 않는다 */
  title?: string | null;
  className?: string;
};

export function LiveStatusTicker({
  fetchFeed = defaultFetchFeed,
  title = "최근 접수 현황",
  className = "",
}: Props) {
  const { maxRows, flowIntervalMs, slideMs, newWindowMs } = liveStatusConfig;
  const [items, setItems] = useState<LiveStatusItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [tick, setTick] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [hovered, setHovered] = useState(false);

  const boxRef = useRef<HTMLDivElement | null>(null);
  const reduced = usePrefersReducedMotion();
  const tabHidden = useTabHidden();
  const onScreen = useOnScreen(boxRef);

  // 데이터 읽기(어댑터). 한 번만 — 실제 연동 시 여기서 주기적으로 다시 읽게 바꿀 수 있다.
  useEffect(() => {
    let alive = true;
    fetchFeed()
      .then((rows) => {
        if (alive) {
          setItems(rows);
          setLoaded(true);
        }
      })
      .catch(() => {
        if (alive) setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [fetchFeed]);

  const ordered = useMemo(() => orderFeed(items), [items]);
  const n = ordered.length;
  const flows = n > maxRows;
  const paused = hovered || reduced || !onScreen || tabHidden;

  // 흐름: 줄이 maxRows 보다 많고 멈춤 조건이 없을 때만 한 줄씩 올린다
  useEffect(() => {
    if (!flows || paused) return;
    const id = setInterval(() => setTick((t) => t + 1), flowIntervalMs);
    return () => clearInterval(id);
  }, [flows, paused, flowIntervalMs]);

  // NEW 표시를 위한 가벼운 시계(실제 줄이 있을 때만, 20초마다)
  useEffect(() => {
    if (!ordered.some((it) => it.kind === "real")) return;
    const id = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(id);
  }, [ordered]);

  // 보이는 줄: 흐를 때는 tick 만큼 위로 돌린 창, 아니면 앞에서부터 maxRows
  const visible = useMemo(() => {
    if (n === 0) return [];
    if (!flows) return ordered.slice(0, Math.min(n, maxRows));
    const start = ((-tick % n) + n) % n;
    return Array.from({ length: maxRows }, (_, i) => ordered[(start + i) % n]);
  }, [ordered, n, flows, tick, maxRows]);

  const live = useMemo(
    () =>
      ordered.some(
        (it) =>
          it.kind === "real" &&
          it.occurredAt != null &&
          now - new Date(it.occurredAt).getTime() <= DAY_MS,
      ),
    [ordered, now],
  );

  if (loaded && n === 0) return null;

  return (
    <div
      ref={boxRef}
      className={`rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4 ${className}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{ ["--ticker-slide" as string]: `${slideMs}ms` }}
    >
      {title != null && (
        <div className="mb-2 flex items-center justify-between px-1">
          <h3 className="text-sm font-bold text-slate-800">{title}</h3>
          {live && (
            <span className="text-live inline-flex items-center gap-1.5 text-xs font-bold">
              <span className="relative flex h-2 w-2">
                <span className="bg-live absolute inline-flex h-full w-full animate-ping rounded-full opacity-60" />
                <span className="bg-live relative inline-flex h-2 w-2 rounded-full" />
              </span>
              LIVE
            </span>
          )}
        </div>
      )}

      <ul
        className="flex flex-col overflow-hidden"
        style={{ minHeight: `${maxRows * 3.25}rem` }}
        aria-live="off"
      >
        {visible.map((item, i) => {
          const fresh =
            item.kind === "real" &&
            item.occurredAt != null &&
            now - new Date(item.occurredAt).getTime() <= newWindowMs;
          return (
            <li
              key={flows ? `${item.id}-${tick}-${i}` : item.id}
              data-ticker-row-in={flows && i === 0 ? "true" : undefined}
              className="grid grid-cols-[auto_1fr_auto] items-center gap-2 border-b border-slate-100 py-2.5 last:border-b-0 sm:gap-3"
            >
              <StatusBadge status={item.status} />

              <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm">
                <span className="font-semibold text-slate-900">{item.region}</span>
                {item.service && <span className="text-slate-600">{item.service}</span>}
                {item.maskedName && <span className="text-slate-400">{item.maskedName}</span>}
              </div>

              <div className="flex items-center gap-1.5 text-xs whitespace-nowrap text-slate-400">
                {item.kind === "real" && fresh && (
                  <span className="bg-live rounded-full px-1.5 py-0.5 text-[0.625rem] font-bold text-white">
                    NEW
                  </span>
                )}
                {item.kind === "real" && item.occurredAt ? (
                  <ScrollTime date={item.occurredAt} variant="board" />
                ) : (
                  <span className="text-slate-300">예시</span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
