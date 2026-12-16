/**
 * 관리자 › 인스타그램 '마지막 자동 가져오기'의 쉬운 말(Phase 7b).
 * Cron 기록(src/lib/cron/run.ts)의 인스타그램 결과 낱말을 한 줄로 바꾼다. 관리자 화면 전용 글자라 이 폴더에 둔다(공개 화면 글꼴에 넣지 않는다).
 */
const KIND: Record<string, string> = {
  token: "연결을 다시 해 주세요",
  permission: "연결을 다시 해 주세요",
  rate: "메타 호출이 많았습니다. 다음 날 다시 합니다",
  network: "메타에 연결하지 못했습니다",
  invalid: "메타 응답이 달랐습니다",
  account: "계정을 찾지 못했습니다",
  key: "암호화 열쇠가 맞지 않습니다",
  run: "가져오는 중 오류가 났습니다",
};

export function autoSyncText(result: string, ok: boolean): string {
  const count = result.match(/^ok:(\d+)$/);
  if (ok && count) return `성공(게시물 ${count[1]}개)`;
  if (result === "timeout") return "실패 · 시간 안에 끝나지 않았습니다";
  if (result === "not-connected") return "연결 전이라 건너뛰었습니다";
  const [why, kind] = result.split(":");
  if (why === "reconnect") return "실패 · 연결을 다시 해 주세요";
  if (why === "unconfigured") return kind === "key" ? `실패 · ${KIND.key}` : "실패 · 설정 전입니다";
  return `실패 · ${KIND[kind ?? ""] ?? "가져오지 못했습니다"}`;
}
