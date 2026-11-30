/** 동기화 오류. code 는 종류만 적는다(예: sheet_http_403, network). 개인정보·키·응답 본문은 넣지 않는다. */
export class SyncError extends Error {
  constructor(public code: string) {
    super(code);
    this.name = "SyncError";
  }
}

export function errorCode(err: unknown): string {
  return err instanceof SyncError ? err.code : "unknown";
}
