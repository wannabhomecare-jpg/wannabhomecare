/**
 * 시험 격리(Phase 2g 보완 1, 2026-12-05) — 사이트가 열린 뒤에는 시험이 실제 주소가 읽는 값을 바꾸지 않는다.
 *
 * 값을 쓰는 시험(관리자 · 견적 제출)은 격리된 로컬 e2e 서버에서만 돌린다. 그 서버는 SITE_CONTENT_NS=e2e 로 띄우고,
 * - site_content 의 키 앞에 "e2e:" 를 붙여 읽고 쓴다(시험 전에 실제 값을 복사하고 끝나면 지운다 — tests/e2e/run-isolated.mjs)
 * - 견적 요청은 공개 목록에 보이지 않게(visible_on_board=false) 저장한다
 * - 시트 · 메일을 보내지 않는다
 * - 사진 파일을 지울 때 실제 키의 값이 쓰는 파일은 지우지 않는다(복사한 값이 같은 파일을 가리키므로)
 * Vercel(production · preview)에서는 값이 있어도 쓰지 않는다. 값이 없으면 예전과 똑같다.
 */
export const TEST_NS = "e2e";

type Env = Record<string, string | undefined>;

/** 지금 서버의 시험 이름표("e2e") — 격리된 로컬 e2e 서버가 아니면 null */
export function contentNamespace(env: Env = process.env): typeof TEST_NS | null {
  if (env.VERCEL) return null;
  return env.SITE_CONTENT_NS?.trim() === TEST_NS ? TEST_NS : null;
}

/**
 * 격리 서버에서만: 오픈 단계 규칙으로 그리는 부분(실시간 접수 목록)을 시험하려고 E2E_PRODUCTION=1 로 띄운다(Phase 4e).
 * 메타 픽셀은 이 값과 상관없이 격리 서버에서 싣지 않는다.
 * 로컬 빌드는 .env.local 의 단계(미리보기)로 만들어지므로, 이 값이 없으면 그 부분을 오픈 단계로 시험할 수 없다.
 * Vercel(production · preview)과 평소 로컬 서버에서는 값이 있어도 false.
 */
export function e2eProduction(env: Env = process.env): boolean {
  return contentNamespace(env) !== null && env.E2E_PRODUCTION?.trim() === "1";
}

/**
 * 격리 서버에서만: 메타 픽셀의 늦은 로딩 · Lead · fbclid 를 시험하려고 E2E_PIXEL=1 로 띄운다(Phase 4g).
 * 이때도 메타 코드 · 메타 주소는 쓰지 않는다 — 시험 ID 와 가짜 라이브러리 주소(시험 브라우저가 가로챈다)만 쓰고,
 * 시험 브라우저가 표시(window.__E2E_PIXEL__)를 세운 창에서만 돈다. Vercel 과 평소 로컬 서버에서는 값이 있어도 false.
 */
export function e2ePixel(env: Env = process.env): boolean {
  return contentNamespace(env) !== null && env.E2E_PIXEL?.trim() === "1";
}

/** site_content 에서 실제로 읽고 쓰는 키: 격리 서버면 "e2e:<키>", 아니면 그대로 */
export function contentKey(key: string, ns: string | null = contentNamespace()): string {
  return ns ? `${ns}:${key}` : key;
}

/** 격리 서버에서 지우려는 파일 가운데, 실제 키(이름표 없는 키)의 값이 쓰는 파일은 뺀다 */
export function deletablePaths(paths: string[], rows: { key: string; value: unknown }[], ns: string | null): string[] {
  if (!ns) return paths;
  const real = JSON.stringify(rows.filter((r) => !r.key.startsWith(`${ns}:`)).map((r) => r.value));
  return paths.filter((p) => !real.includes(p));
}
