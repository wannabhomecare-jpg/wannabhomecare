"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { readShoot, subscribeShoot, writeShoot } from "@/lib/board-shoot";
import { formatMonthDayHM } from "@/lib/time";

const getServerSnapshot = () => null;
const getSnapshot = () => readShoot();

/**
 * 촬영용 보기 스위치(2026-12-07 팀장님 요청 · 잠깐 기능 · src/lib/board-shoot.ts).
 * 이 브라우저의 localStorage 에만 쓴다. 서버에 저장하는 값이 없어 방문자가 보는 화면은 바뀌지 않는다.
 * 켠 때부터 24시간 뒤에 저절로 꺼진다.
 */
export function BoardShootToggle() {
  const until = useSyncExternalStore(subscribeShoot, getSnapshot, getServerSnapshot);
  const [error, setError] = useState<string | null>(null);
  const on = until !== null;
  return (
    <div data-board-shoot-state={on ? "on" : "off"}>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          role="switch"
          aria-checked={on}
          data-board-shoot-switch
          onClick={() => {
            const next = !on;
            const result = writeShoot(next);
            setError(next && result === null ? "이 브라우저에서는 켤 수 없습니다." : null);
          }}
          className={`relative h-8 w-14 shrink-0 rounded-full transition ${on ? "bg-brand-600" : "bg-slate-300"}`}
        >
          <span className={`absolute top-1 size-6 rounded-full bg-white shadow transition-all ${on ? "left-7" : "left-1"}`} />
          <span className="sr-only">촬영용 보기</span>
        </button>
        <span className="text-sm font-semibold text-slate-800" data-board-shoot-text>
          {on ? `촬영용 보기 — 켜짐(${formatMonthDayHM(until)}까지)` : "촬영용 보기 — 꺼짐"}
        </span>
        {on && (
          <Link href="/" target="_blank" className="text-sm font-bold text-brand-700 underline" data-board-shoot-open>
            메인 열기
          </Link>
        )}
        {error && <span className="text-sm font-semibold text-live">{error}</span>}
      </div>
      <p className="mt-3 text-sm text-slate-700">
        광고 영상을 찍을 때 씁니다. 켜면 이 브라우저에서만 메인 접수 목록의 &apos;예시&apos; 글자가 보이지 않습니다. 방문자가 보는 화면은 바뀌지 않습니다.
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-600">
        <li>24시간 뒤에 저절로 꺼집니다.</li>
        <li>다른 휴대폰이나 브라우저에서 찍을 때는 그 브라우저에서 로그인해 켜 주세요.</li>
        <li>영상에는 &apos;화면은 예시입니다&apos; 같은 자막을 함께 넣어 주세요. 예시 줄이 실제 접수처럼 보이면 거짓 · 과장 광고로 볼 수 있습니다.</li>
      </ul>
    </div>
  );
}
