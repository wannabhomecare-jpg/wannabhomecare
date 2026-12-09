/**
 * 실시간 접수 현황 티커(LiveStatusTicker)의 데이터 · 설정 — 컴포넌트와 분리한다.
 *
 * 채우는 곳은 두 배열뿐이다.
 *   - REAL_ITEMS  : 실제 접수(가린 이름 + 진짜 접수 시각). 라벨 없이 진짜 시각으로 보인다.
 *   - SAMPLE_ITEMS: 화면 이해를 돕는 예시. 시각 자리에 '예시'로 보이고, '방금 전'으로 찍지 않는다.
 *
 * 백엔드 · DB 연동: fetchFeed() 의 본문만 바꾼다(아래 주석 참고). 컴포넌트는 손대지 않는다.
 *
 * ── 왜 kind 로 나누나(중요) ────────────────────────────────────────────────
 * 이 티커는 각 줄을 '방금 접수된 실시간 건'처럼 보이게 움직인다. 그래서 줄에 담기는 내용은
 * 둘 중 하나여야 한다. (1) 진짜 접수(real) — 진짜 시각을 그대로 보여 준다. (2) 예시(sample)
 * — '예시'로 표시해 실제 접수가 아님을 밝힌다. 예시 줄에는 시각을 찍지 않는다. 지어낸 접수를
 * 진짜 실시간 접수인 것처럼(가짜 '방금 전' + 라벨 없음) 보이지 않게 하려는 구분이다.
 * → 라벨이 전혀 없는 티커를 원하면, REAL_ITEMS 에 '실제' 접수를 채우거나 fetchFeed 를 DB 에
 *    연결하면 된다. 실제 줄에는 '예시' 표시가 붙지 않는다.
 */

import type { RequestStatus, QuoteBoardItem } from "@/types/database";
import { STATUS_LABEL } from "@/types/database";

/** 티커 한 줄 */
export interface LiveStatusItem {
  /** 줄마다 다른 값(React key · 중복 제거에 쓴다) */
  id: string;
  /** 상태: "pending" 견적접수 | "quote" 상담진행 | "active" 작업진행 | "done" 작업완료 */
  status: RequestStatus;
  /** 지역명 — 예: "서울 성동구" (REGIONS 참고) */
  region: string;
  /** 서비스 항목 — 예: "입주청소" (SERVICES 참고) */
  service: string;
  /** 고객명(반드시 가린 표기) — 예: "김○○". 실명 · 실제 연락처 금지 */
  maskedName: string;
  /**
   * 이 줄의 종류.
   *  - "real"  : 실제 접수. occurredAt(진짜 접수 시각)을 반드시 넣는다. 시각이 그대로 보이고 라벨이 없다.
   *  - "sample": 예시. 시각 자리에 '예시'로 보인다. occurredAt 은 넣지 않는다(넣어도 화면엔 '예시').
   */
  kind: "real" | "sample";
  /** 실제 접수 시각(ISO 8601). kind:"real" 일 때만. 상대 시각("25분 전")이 여기서 계산된다 */
  occurredAt?: string;
}

/** 화면 · 동작 설정 */
export const liveStatusConfig = {
  /** 한 번에 보이는 최대 줄 수(오래된 줄은 아래에서 사라진다) */
  maxRows: 6,
  /** 한 줄이 위로 올라오는 간격(ms). 줄이 maxRows 보다 많을 때만 흐른다 */
  flowIntervalMs: 1000,
  /** 한 줄이 미끄러져 들어오는 시간(ms) */
  slideMs: 450,
  /** 실제 접수가 이 시간(ms) 안이면 NEW 를 붙인다(예시 줄에는 안 붙는다) */
  newWindowMs: 10 * 60_000,
  /** 상태 글자 — 다른 말로 바꾸고 싶으면 여기서 바꾼다(기본: 사이트 공통 STATUS_LABEL) */
  statusLabels: STATUS_LABEL as Record<RequestStatus, string>,
} as const;

/**
 * 지역 목록(선택) — 예시 줄을 채울 때 참고용. 항목은 자유 문자열이라 이 목록을 꼭 쓸 필요는 없다.
 * 비워 두고 직접 적어도 된다.
 */
export const REGIONS: readonly string[] = [
  // "서울 중구", "경기 고양시", "인천 연수구", ...
];

/**
 * 서비스 항목(선택) — 예시 줄을 채울 때 참고용.
 * 더 많은 예시 묶음이 필요하면 src/data/live-board-demo.ts 의 DEMO_SERVICE_LABELS · DEMO_POOL 를 참고.
 */
export const SERVICES: readonly string[] = [
  // "입주청소", "이사청소", "에어컨청소", "줄눈", "탄성코트", ...
];

/**
 * 실제 접수 줄. 기본값은 비어 있다.
 * - 여기에 직접 적을 때: 가린 이름 + occurredAt(진짜 접수 시각)을 넣는다. 이 줄들은 라벨 없이 진짜 시각으로 보인다.
 * - 보통은 비워 두고 fetchFeed() 를 DB 에 연결한다(아래).
 */
export const REAL_ITEMS: LiveStatusItem[] = [
  // {
  //   id: "r-0001",
  //   status: "pending",
  //   region: "서울 성동구",
  //   service: "입주청소",
  //   maskedName: "김○○",
  //   kind: "real",
  //   occurredAt: "2026-12-08T09:20:00+09:00",
  // },
];

/**
 * 예시 줄 — 내가 직접 채운다. 각 줄은 화면에서 시각 대신 '예시'로 표시된다('방금 전'으로 찍히지 않는다).
 * 아래 두 줄은 형태를 보여 주는 최소 예시다. 지우고 필요한 만큼 채우거나, 더 많은 예시가 필요하면
 * src/data/live-board-demo.ts 의 DEMO_POOL(가린 이름 24줄)을 옮겨 쓰면 된다.
 */
export const SAMPLE_ITEMS: LiveStatusItem[] = [
  { id: "s-01", status: "pending", region: "", service: "", maskedName: "", kind: "sample" },
  { id: "s-02", status: "quote", region: "", service: "", maskedName: "", kind: "sample" },
];

/** DB 의 공개 목록 행(QuoteBoardItem)을 티커 줄로 바꾼다 — fetchFeed 를 DB 에 연결할 때 쓴다 */
export function boardItemToLive(it: QuoteBoardItem): LiveStatusItem {
  return {
    id: it.id,
    status: it.status,
    region: it.region,
    service: it.service_label,
    maskedName: it.masked_name,
    kind: "real",
    occurredAt: it.created_at,
  };
}

/**
 * 데이터 어댑터 — 티커가 보여 줄 줄을 돌려준다.
 * 지금은 config 의 REAL_ITEMS + SAMPLE_ITEMS 를 돌려준다.
 *
 * 백엔드 · DB 연동: 이 함수 '본문만' 바꾸면 컴포넌트는 그대로 붙는다. 예)
 *
 *   export async function fetchFeed(): Promise<LiveStatusItem[]> {
 *     const res = await fetch("/api/live-board", { cache: "no-store" });
 *     const board: QuoteBoardItem[] = await res.json();
 *     return board.map(boardItemToLive);           // 실제 접수만, 라벨 없이 진짜 시각
 *     // 접수가 적을 때 예시로 칸을 채우려면: return [...board.map(boardItemToLive), ...SAMPLE_ITEMS];
 *   }
 */
export async function fetchFeed(): Promise<LiveStatusItem[]> {
  return [...REAL_ITEMS, ...SAMPLE_ITEMS];
}
