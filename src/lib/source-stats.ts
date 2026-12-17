/**
 * 어디서 오셨나(Phase 4c 3단계) — 대시보드 표 · 견적 진행 계산(순수 함수, 테스트로 고정).
 */
import { STEP_LABEL, type StepId } from "@/lib/quote";
import { normalizeSource, SOURCE_IDS, type SourceId } from "@/lib/source";

export type SourceStatRow = { day: string; source: string; kind: string; count: number };

export const SOURCE_COLUMNS = [
  { kind: "visit", label: "방문" },
  { kind: "tel", label: "전화" },
  { kind: "kakao", label: "카톡" },
  { kind: "quote", label: "견적 버튼" },
  { kind: "submit", label: "견적 접수" },
] as const;
export type SourceColumn = (typeof SOURCE_COLUMNS)[number]["kind"];

export type SourceLine = { source: SourceId } & Record<SourceColumn, number>;

/** 묶음별 합계: 방문 많은 순(같으면 견적 접수 · 고정 목록 순), 모두 0 인 줄은 뺀다 */
export function summarizeSources(rows: SourceStatRow[], from: string, to: string): SourceLine[] {
  const lines = new Map<SourceId, SourceLine>();
  for (const r of rows) {
    if (r.day < from || r.day > to) continue;
    const col = SOURCE_COLUMNS.find((c) => c.kind === r.kind)?.kind;
    if (!col) continue;
    const source = normalizeSource(r.source);
    const line = lines.get(source) ?? { source, visit: 0, tel: 0, kakao: 0, quote: 0, submit: 0 };
    line[col] += Number(r.count) || 0;
    lines.set(source, line);
  }
  return [...lines.values()]
    .filter((l) => SOURCE_COLUMNS.some((c) => l[c.kind] > 0))
    .sort(
      (a, b) =>
        b.visit - a.visit || b.submit - a.submit || SOURCE_IDS.indexOf(a.source) - SOURCE_IDS.indexOf(b.source),
    );
}

/**
 * 늘 보이는 질문 · 청소 견적에서만 나오는 질문(답한 수가 있을 때만 보인다).
 * 평수는 청소 · 새집증후군에서만 묻는다(2026-12-05 부터). 늘 보이되, 카드에 그 안내를 한 줄 둔다(AREA_NOTE)
 */
export const COMMON_STEPS: StepId[] = ["service", "area", "address", "date", "contact", "message"];
export const FUNNEL_MIN = 20;
export const AREA_NOTE = "평수는 청소 · 새집증후군 견적에서만 묻습니다(2026-12-05부터).";

export type FunnelStep = { step: StepId; label: string; count: number; cleanOnly: boolean };
export type Funnel = { steps: FunnelStep[]; submitted: number; first: number; enough: boolean };

/** 견적 진행: 질문 순서대로 답한 수, 마지막에 접수 수. 첫 질문에 답한 수가 20 미만이면 enough=false */
export function summarizeFunnel(rows: SourceStatRow[], from: string, to: string): Funnel {
  const byStep = new Map<string, number>();
  let submitted = 0;
  for (const r of rows) {
    if (r.day < from || r.day > to) continue;
    const n = Number(r.count) || 0;
    if (r.kind === "submit") submitted += n;
    else if (r.kind.startsWith("a:")) byStep.set(r.kind.slice(2), (byStep.get(r.kind.slice(2)) ?? 0) + n);
  }
  const steps: FunnelStep[] = [];
  for (const step of Object.keys(STEP_LABEL) as StepId[]) {
    const count = byStep.get(step) ?? 0;
    const cleanOnly = !COMMON_STEPS.includes(step);
    if (cleanOnly && count === 0) continue;
    steps.push({ step, label: STEP_LABEL[step], count, cleanOnly });
  }
  const first = byStep.get("service") ?? 0;
  return { steps, submitted, first, enough: first >= FUNNEL_MIN };
}

/**
 * '실제 문의 아님'(Phase 7c): 이 기간에 '어디서 오셨나'로 센 접수(stat_day) 가운데 실제 문의 아님으로 표시한 수를 견적 접수에서 뺀다.
 * 들어온 곳은 견적 줄에 남기지 않아(Phase 4c) 들어온 곳마다 빼지 못한다 — 표에는 '실제 문의 아님' 한 줄로 따로 뺀다.
 */
export function withoutNotReal(funnel: Funnel, notReal: number): Funnel {
  const n = Number.isInteger(notReal) && notReal > 0 ? notReal : 0;
  return { ...funnel, submitted: Math.max(0, funnel.submitted - n) };
}

/** 표 아래 '실제 문의 아님' 줄의 견적 접수 칸 글자 */
export function notRealCell(n: number): string {
  return `-${n.toLocaleString("ko-KR")}`;
}
