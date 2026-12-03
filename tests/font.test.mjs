import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { siteCodePoints } from "../scripts/lib/site-chars.mjs";

test("부분 집합 글꼴에 화면 글자가 모두 있다(빠지면 npm run build:font)", () => {
  const read = (f) => [...readFileSync(f, "utf8").replace(/\n$/, "")].map((c) => c.codePointAt(0));
  const have = new Set([
    ...read("src/app/fonts/core-chars.txt"),
    ...read("src/app/fonts/core-absent.txt"),
  ]);
  const missing = siteCodePoints().filter((c) => !have.has(c));
  assert.deepEqual(
    missing.map((c) => String.fromCodePoint(c)).join(""),
    "",
    "npm run build:font 로 다시 만드세요",
  );
});

test("부분 집합 글꼴: 다른 이름, 라이선스 동봉, 전역 글꼴 목록 맨 앞", () => {
  assert.ok(existsSync("public/fonts/wannab-core-sans.woff2"));
  assert.match(readFileSync("public/fonts/OFL.txt", "utf8"), /SIL OPEN FONT LICENSE/i);
  const css = readFileSync("src/app/fonts/core-font.css", "utf8");
  assert.match(css, /font-family: "Wannab Core Sans"/);
  assert.match(css, /unicode-range: U\+20-7e/);
  const g = readFileSync("src/app/globals.css", "utf8");
  assert.match(g, /--font-sans:\s*"Wannab Core Sans", "Pretendard Variable"/);
  assert.ok(
    g.indexOf("pretendardvariable-dynamic-subset.css") < g.indexOf("./fonts/core-font.css"),
  );
});
