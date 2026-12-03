/**
 * 사이트 화면에 쓰이는 글자 모음(관리자 화면 제외). 주석은 빼고 소스의 글자만 센다.
 * build-font.mjs 와 테스트가 같이 쓴다.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");

function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

function stripComments(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*)/.test(l))
    .map((l) => l.replace(/\s\/\/.*$/, ""))
    .join("\n");
}

/** 정렬된 코드포인트 목록: 출력 가능한 ASCII 전부 + 소스의 ASCII 밖 글자 */
export function siteCodePoints() {
  const set = new Set();
  for (let c = 0x20; c <= 0x7e; c++) set.add(c);
  const files = walk(path.join(root, "src")).filter(
    (f) =>
      /\.(tsx?|css)$/.test(f) &&
      !f.includes(`${path.sep}admin${path.sep}`) &&
      !f.includes(`components${path.sep}admin`),
  );
  for (const f of files) {
    for (const ch of stripComments(readFileSync(f, "utf8"))) {
      const cp = ch.codePointAt(0);
      // 이모지·서로게이트·제어 문자는 넣지 않는다(글꼴에 없음)
      if (cp > 0x7e && cp < 0xfff0 && !(cp >= 0xd800 && cp <= 0xdfff) && cp !== 0xfe0f) set.add(cp);
    }
  }
  return [...set].sort((a, b) => a - b);
}

/** 코드포인트 목록 → CSS unicode-range(이어진 것은 묶음) */
export function toUnicodeRange(cps) {
  const out = [];
  for (let i = 0; i < cps.length; i++) {
    let j = i;
    while (j + 1 < cps.length && cps[j + 1] === cps[j] + 1) j++;
    const a = cps[i].toString(16);
    out.push(i === j ? `U+${a}` : `U+${a}-${cps[j].toString(16)}`);
    i = j;
  }
  return out.join(", ");
}
