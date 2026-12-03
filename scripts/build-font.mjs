#!/usr/bin/env node
/**
 * 메인 속도(Phase 6): 사이트에 쓰는 글자만 담은 Pretendard 가변 글꼴 하나를 만든다.
 *
 * - 원본: node_modules/pretendard 의 PretendardVariable.woff2 (SIL Open Font License 1.1)
 * - 결과: public/fonts/wannab-core-sans.woff2, src/app/fonts/core-font.css(@font-face · unicode-range),
 *         src/app/fonts/core-chars.txt(담은 글자 — 테스트가 소스와 대조), core-absent.txt(원본에도 없는 글자),
 *         public/fonts/OFL.txt
 * - 'Pretendard' 는 예약 글꼴 이름이라 고친 판(부분 집합)은 다른 이름(Wannab Core Sans)으로 낸다.
 *   글자 모양은 같다. 이 글꼴에 없는 글자는 다음 글꼴(Pretendard 동적 분할)이 그린다.
 * - pyftsubset(fonttools, brotli)이 필요하다: pip install fonttools brotli
 *
 * 실행: npm run build:font  (화면 문구를 바꾼 뒤 테스트가 '글자 빠짐'을 알리면 다시 실행)
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { siteCodePoints, toUnicodeRange } from "./lib/site-chars.mjs";

const root = path.resolve(import.meta.dirname, "..");
const src = path.join(
  root,
  "node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2",
);
const outFont = path.join(root, "public/fonts/wannab-core-sans.woff2");
const FAMILY = "Wannab Core Sans";

// 원본 글꼴에 없는 글자(예: │)는 빼고 따로 적는다 — 넣으면 이 글꼴을 받고도 다음 글꼴을 또 찾는다
const inSource = new Set(
  JSON.parse(
    execFileSync("python3", [
      "-c",
      "import sys,json;from fontTools.ttLib import TTFont;print(json.dumps(list(TTFont(sys.argv[1]).getBestCmap())))",
      src,
    ]).toString(),
  ),
);
const wanted = siteCodePoints();
const cps = wanted.filter((c) => inSource.has(c));
const absent = wanted.filter((c) => !inSource.has(c));
const tmp = mkdtempSync(path.join(tmpdir(), "core-font-"));
const unicodes = path.join(tmp, "unicodes.txt");
writeFileSync(unicodes, cps.map((c) => `U+${c.toString(16).padStart(4, "0")}`).join("\n"));
const subset = path.join(tmp, "subset.woff2");
mkdirSync(path.dirname(outFont), { recursive: true });

execFileSync(
  "pyftsubset",
  [
    src,
    `--unicodes-file=${unicodes}`,
    "--flavor=woff2",
    "--layout-features=*",
    "--no-hinting",
    "--desubroutinize",
    `--output-file=${subset}`,
  ],
  { stdio: "inherit" },
);

// 이름 표의 글꼴 이름을 바꾼다(예약 글꼴 이름을 쓰지 않음). 저작권 고지(이름 0)와 라이선스(13·14)는 그대로 둔다.
const py = `
import sys
from fontTools.ttLib import TTFont
f = TTFont(sys.argv[1])
name = f["name"]
fam = ${JSON.stringify(FAMILY)}
ps = fam.replace(" ", "")
for rec in list(name.names):
    if rec.nameID in (1, 16, 21):
        rec.string = fam
    elif rec.nameID in (3,):
        rec.string = ps + "-Subset"
    elif rec.nameID in (4,):
        rec.string = fam
    elif rec.nameID in (6, 20):
        rec.string = ps
f.flavor = "woff2"
f.save(sys.argv[2])
`;
execFileSync("python3", ["-c", py, subset, outFont], { stdio: "inherit" });

const css = `/*
 * 만든 파일 — 손으로 고치지 않는다(npm run build:font).
 * Wannab Core Sans: Pretendard Variable(© Kil Hyung-jin, SIL Open Font License 1.1, /fonts/OFL.txt)에서
 * 이 사이트 화면에 쓰는 글자만 남긴 부분 집합. 이 글꼴에 없는 글자는 다음 글꼴(Pretendard Variable)이 그린다.
 */
@font-face {
  font-family: "${FAMILY}";
  font-style: normal;
  font-display: swap;
  font-weight: 45 920;
  src: url("/fonts/wannab-core-sans.woff2") format("woff2-variations");
  unicode-range: ${toUnicodeRange(cps)};
}
`;
mkdirSync(path.join(root, "src/app/fonts"), { recursive: true });
writeFileSync(path.join(root, "src/app/fonts/core-font.css"), css);
writeFileSync(path.join(root, "src/app/fonts/core-chars.txt"), String.fromCodePoint(...cps) + "\n");
writeFileSync(
  path.join(root, "src/app/fonts/core-absent.txt"),
  String.fromCodePoint(...absent) + "\n",
);
copyFileSync(
  path.join(root, "node_modules/pretendard/dist/LICENSE.txt"),
  path.join(root, "public/fonts/OFL.txt"),
);
console.log(
  `글자 ${cps.length}개 → public/fonts/wannab-core-sans.woff2 (원본에 없어 뺀 글자 ${absent.length}개)`,
);
