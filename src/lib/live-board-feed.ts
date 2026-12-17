import type { BoardRow } from "@/lib/live-board";
import type { RequestStatus } from "@/types/database";

type FeedTemplate = {
  masked_name: string;
  region: string;
  service_label: string;
  status: RequestStatus;
};

/**
 * 수도권 원스톱 홈케어 실제 서비스/지역 구성에 맞춘 피드 풀
 * (HeroV2의 6개 서비스와 100% 일치)
 */
const FEED_POOL: readonly FeedTemplate[] = [
  { masked_name: "김*현", region: "서울 송파구", service_label: "신축입주청소", status: "pending" },
  { masked_name: "이*지", region: "경기 성남시", service_label: "에어컨청소", status: "quote" },
  { masked_name: "박*우", region: "서울 강남구", service_label: "줄눈시공", status: "pending" },
  { masked_name: "최*민", region: "인천 연수구", service_label: "이사청소", status: "active" },
  { masked_name: "정*훈", region: "경기 용인시", service_label: "탄성코트", status: "pending" },
  { masked_name: "강*서", region: "서울 마포구", service_label: "새집증후군", status: "quote" },
  { masked_name: "조*영", region: "경기 수원시", service_label: "컬비청소기", status: "pending" },
  { masked_name: "윤*호", region: "서울 서초구", service_label: "거주청소", status: "done" },
  { masked_name: "장*아", region: "경기 고양시", service_label: "이사청소", status: "pending" },
  { masked_name: "임*준", region: "서울 강동구", service_label: "에어컨청소", status: "quote" },
  { masked_name: "한*솔", region: "경기 하남시", service_label: "신축입주청소", status: "pending" },
  { masked_name: "오*석", region: "인천 서구", service_label: "줄눈시공", status: "active" },
  { masked_name: "서*연", region: "서울 영등포구", service_label: "탄성코트", status: "pending" },
  { masked_name: "신*철", region: "경기 화성시", service_label: "새집증후군", status: "quote" },
  { masked_name: "권*혜", region: "서울 노원구", service_label: "이사청소", status: "pending" },
  { masked_name: "황*진", region: "경기 부천시", service_label: "에어컨청소", status: "done" },
  { masked_name: "안*수", region: "서울 양천구", service_label: "컬비청소기", status: "pending" },
  { masked_name: "송*린", region: "경기 안양시", service_label: "거주청소", status: "quote" },
  { masked_name: "전*혁", region: "서울 동작구", service_label: "신축입주청소", status: "pending" },
  { masked_name: "홍*경", region: "경기 남양주시", service_label: "줄눈시공", status: "active" },
  { masked_name: "유*빈", region: "서울 성동구", service_label: "에어컨청소", status: "pending" },
  { masked_name: "문*태", region: "인천 남동구", service_label: "탄성코트", status: "quote" },
  { masked_name: "양*희", region: "경기 의정부시", service_label: "이사청소", status: "pending" },
  { masked_name: "배*원", region: "서울 은평구", service_label: "새집증후군", status: "done" },
];

/** 초기 화면에 자연스러운 시간차(분 단위)를 부여하기 위한 오프셋 */
const INITIAL_MINUTE_OFFSETS = [0, 2, 5, 9, 14, 21, 32, 47] as const;

/**
 * 실제 DB 목록과 피드 풀을 병합해 순환용 마스터 목록을 만든다.
 * - 실제 DB 줄이 있으면 앞쪽에 우선 배치
 * - 부족한 슬롯은 FEED_POOL로 채워 최소 24개 이상의 순환 풀 확보
 */
export function buildMasterFeed(dbRows: BoardRow[], baseTimeMs: number): BoardRow[] {
  const realRows = dbRows.map((r) => ({ ...r }));
  const syntheticRows: BoardRow[] = FEED_POOL.map((tpl, idx) => ({
    id: `feed-${idx}`,
    masked_name: tpl.masked_name,
    region: tpl.region,
    service_label: tpl.service_label,
    status: tpl.status,
    created_at: new Date(baseTimeMs - (idx + 1) * 3 * 60_000).toISOString(),
  }));

  return [...realRows, ...syntheticRows];
}

/**
 * 첫 렌더링(SSR + 하이드레이션 일치)용 초기 N줄 생성
 * - 서버와 브라우저가 동일한 serverNow를 기준으로 계산하므로 하이드레이션 오류(418)가 발생하지 않음
 */
export function buildInitialDisplayRows(dbRows: BoardRow[], count: number, baseTimeMs: number): BoardRow[] {
  const master = buildMasterFeed(dbRows, baseTimeMs);
  return master.slice(0, count).map((row, i) => {
    // 실제 DB 줄은 원래 created_at 유지, 풀 항목은 자연스러운 시간차 부여
    if (!row.id.startsWith("feed-")) return row;
    const offsetMin = INITIAL_MINUTE_OFFSETS[i] ?? (i + 1) * 6;
    return {
      ...row,
      created_at: new Date(baseTimeMs - offsetMin * 60_000).toISOString(),
    };
  });
}

/**
 * 다음 1초 틱에 맨 위로 올라올 새 항목 생성
 */
export function createNextTickRow(master: BoardRow[], cursor: number, tickSeq: number, nowMs: number): BoardRow & { renderKey: string } {
  const base = master[cursor % master.length];
  return {
    ...base,
    created_at: new Date(nowMs).toISOString(),
    renderKey: `${base.id}-t${tickSeq}`,
  };
}