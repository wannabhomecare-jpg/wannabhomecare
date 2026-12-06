/**
 * 목적격 조사 '을' · '를'(Phase 2h). 화면 글자에 '을(를)' 같은 괄호 조사를 쓰지 않는다(CLAUDE.md).
 * 마지막 글자에 받침이 있으면 '을', 없으면 '를'.
 * 한글이 아닌 글자로 끝나면 '를'을 돌려준다. 견적 항목 이름 12개는 모두 한글로 끝나고,
 * 한글이 아닌 글자로 끝나는 항목이 생기면 tests/josa.test.ts 가 실패한다(그때 조사를 정한다).
 */
const HANGUL_FIRST = 0xac00;
const HANGUL_LAST = 0xd7a3;

/** 마지막 글자가 한글 음절(가 – 힣)인지 */
export function endsWithHangul(word: string): boolean {
  const cp = word.trim().codePointAt(word.trim().length - 1) ?? 0;
  return cp >= HANGUL_FIRST && cp <= HANGUL_LAST;
}

/** '을' 또는 '를' */
export function eulReul(word: string): "을" | "를" {
  const w = word.trim();
  const cp = w.codePointAt(w.length - 1) ?? 0;
  if (cp < HANGUL_FIRST || cp > HANGUL_LAST) return "를";
  return (cp - HANGUL_FIRST) % 28 === 0 ? "를" : "을";
}
