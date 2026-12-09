#!/usr/bin/env node
/**
 * Claude Code PreToolUse 훅 — 실시간 티커 현황을 Claude 가 열거나 고치지 못하게 막는다.
 *
 * 사용자 결정(2026-12-09): 메인 '실시간 접수 현황'(티커 목록)과 관리자 '실시간 현황판'은 사용자가 손으로만 고친다.
 * 규칙 전문은 CLAUDE.md '실시간 티커 현황' 절. 함께 막는 것: .claude/settings.json 의 Read · Edit 금지 규칙
 * (Read · Edit · Write 도구를 막고, Grep · Glob 결과에서도 이 파일을 뺀다).
 *
 * 이 훅이 막는 것
 *  1) 파일 도구 · 검색 도구 · 웹 주소 · Bash 명령에 티커 경로나 이름이 나오는 호출
 *  2) 티커를 빼지 않은 git 패치 보기(diff · show · log -p · stash show -p · format-patch 등)와 git grep
 *  3) 티커 폴더를 품는 Bash 검색(grep -r · rg · ag · ack. 파일 이름 · 개수만 찍는 -l · -c 는 된다)과,
 *     티커 파일에 걸리는 글롭으로 내용을 찍거나 고치는 명령(cat · sed -i · rm · cp 등), xargs 로 여러 파일을 읽거나 고치는 명령
 *  4) 사용자가 고치는 중인 티커 파일까지 바꾸는 명령: 저장소 전체 prettier --write · eslint --fix · npm run format,
 *     git checkout · restore(작업 파일) · stash · reset --hard · clean, find -exec · -delete
 * 막으면 종료 코드 2 + 이유(stderr) → Claude Code 가 그 호출을 막고 이유를 Claude 에게 보인다.
 * 통과하거나 입력을 못 읽으면 종료 코드 0(이 훅 때문에 다른 일이 멈추지 않게).
 *
 * 도우미: `node .claude/hooks/guard-ticker.mjs --git-exclude` 는 git 빼기 경로를 한 줄에 하나씩 찍는다.
 *   예) git diff -- . $(node .claude/hooks/guard-ticker.mjs --git-exclude)
 *
 * 참고: Bash sandbox 를 켜면 Read 금지 규칙이 sandbox 안 명령에도 걸려 빌드 · 시험 도구가 이 파일을 못 읽는다.
 *   sandbox 를 켜야 하면 sandbox.filesystem.allowRead 로 TICKER_PATHS 만 다시 열어 준다(Claude 의 파일 도구는 그대로 막힌다).
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** 티커만 쓰는 경로(저장소 기준, 폴더는 '/' 로 끝난다). .claude/settings.json 의 금지 규칙과 같은 목록이다. */
const TICKER_PATHS = [
  "src/app/admin/live-board/",
  "src/app/api/board/",
  "src/components/admin/BoardVisibilityToggle.tsx",
  "src/components/landing/v2/LiveStatusTableClient.tsx",
  "src/components/landing/v2/LiveStatusTicker.tsx",
  "src/lib/board.ts",
  "src/lib/board-manual.ts",
  "src/lib/live-board.ts",
  "src/lib/live-board-rand.ts",
  "src/data/live-board-demo.ts",
  "src/data/liveStatusConfig.ts",
  "supabase/migrations/20261207000003_board_manual_entries.sql",
  "tests/live-board.test.ts",
  "tests/board-manual.test.ts",
  "tests/e2e/board-fill.mjs",
  "tests/e2e/board-manual.mjs",
  "tests/e2e/live-board.mjs",
  "tests/e2e/live-board-watch.mjs",
  "tests/e2e/lib/board-flow.mjs",
  "docs/handover/img/05-manual-entry.webp",
  "docs/handover/img/06-board-switch.webp",
];

/** 이 이름이 보이면 티커로 본다: 위 경로, 사용자가 나중에 더한 비슷한 이름, 빌드 결과물, DB 이름, 관리자 · API 주소. */
const TICKER_NAME =
  /live[-_]?board|live[-_]?status|boardvisibility|board[-_]manual|board-(?:fill|flow|switch)|quote_request_board|lib\/board\b|api\/board\b|05-manual-entry/i;

const ROOT = process.env.CLAUDE_PROJECT_DIR || fileURLToPath(new URL("../..", import.meta.url));

const REASON = [
  "막힘: 실시간 티커 현황은 사용자만 다룹니다(CLAUDE.md '실시간 티커 현황' 절, 2026-12-09 사용자 결정).",
  "이 파일 · DB 값 · 주소를 열거나 고치거나 시험하지 마세요. 다른 명령 · 경로 표기 · 복사본으로 우회하지도 마세요.",
  "티커가 필요한 일이면 하지 말고 '사용자가 할 일'에 적으세요.",
  "저장소 검색은 Grep 도구로 하세요(금지 규칙이 티커 파일을 빼 줍니다).",
  "diff 는 티커를 빼고 보세요: git diff -- . $(node .claude/hooks/guard-ticker.mjs --git-exclude)",
].join("\n");

const strip = (p) => p.replace(/\/+$/, "");
const TICKER_DIRS = TICKER_PATHS.filter((p) => p.endsWith("/")).map(strip);

/** 티커 경로를 품는 폴더(저장소 기준): src, src/app, src/app/admin … */
const ANCESTORS = new Set();
for (const p of TICKER_PATHS) {
  const parts = strip(p).split("/");
  for (let i = 1; i < parts.length; i++) ANCESTORS.add(parts.slice(0, i).join("/"));
}

let tickerFilesCache = null;
/** 티커 파일 전체(폴더 안 파일 이름까지). 글롭이 티커 파일에 걸리는지 볼 때만 읽는다(이름만, 내용은 읽지 않는다). */
function tickerFiles() {
  if (tickerFilesCache) return tickerFilesCache;
  const out = TICKER_PATHS.filter((p) => !p.endsWith("/"));
  for (const dir of TICKER_DIRS) {
    try {
      for (const entry of readdirSync(path.join(ROOT, dir), { recursive: true })) out.push(`${dir}/${String(entry).split(path.sep).join("/")}`);
    } catch {
      // 폴더가 없으면 건너뛴다
    }
  }
  tickerFilesCache = out;
  return out;
}

/** 글롭(*, **, ?, [...]) → 정규식 */
function globRe(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*") {
      if (glob[i + 1] === "*") {
        re += ".*";
        i++;
        if (glob[i + 1] === "/") i++;
      } else re += "[^/]*";
    } else if (c === "?") re += "[^/]";
    else if (c === "[" && glob.indexOf("]", i) > i) {
      const j = glob.indexOf("]", i);
      re += glob.slice(i, j + 1).replace(/^\[!/, "[^");
      i = j;
    } else re += c.replace(/[.+^${}()|\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}

/** 저장소 기준 경로(저장소 밖이면 null) */
function repoRel(word, cwd) {
  const rel = path.relative(ROOT, path.resolve(cwd, word)).split(path.sep).join("/");
  return rel.startsWith("..") || path.isAbsolute(rel) ? null : rel;
}

/** 경로 낱말 하나가 티커를 품는지. recursive 면 티커를 품는 폴더(src 등)도 '품는다'로 본다. */
function coversTicker(word, cwd, recursive) {
  if (/^:(?:!|\^|\(exclude\))/.test(word)) return false; // git 빼기 경로
  const rel = repoRel(word.replace(/^:(?:\/|\(top\))/, "") || ".", cwd);
  if (rel === null) return false;
  const t = strip(rel);
  if (t === "") return recursive; // 저장소 전체
  if (/[*?[]/.test(t)) {
    const re = globRe(t);
    if (tickerFiles().some((f) => re.test(f))) return true;
    return recursive && [...ANCESTORS, ...TICKER_DIRS].some((d) => re.test(d));
  }
  if (tickerFiles().includes(t) || TICKER_DIRS.some((d) => t === d || t.startsWith(`${d}/`))) return true;
  return recursive && ANCESTORS.has(t);
}

/** 명령을 한 명령씩 나누고 낱말로 자른다(따옴표 · 역슬래시를 고려한 간단한 셸 분해, here-doc 본문은 뺀다). */
function commands(source) {
  const text = source.replace(/<<-?\s*(['"]?)([A-Za-z_]\w*)\1[^\n]*\n[\s\S]*?\n[ \t]*\2[ \t]*(?=\n|$)/g, " ");
  const out = [];
  let words = [];
  let word = "";
  let has = false;
  let quote = null;
  const endWord = () => {
    if (has) words.push(word);
    word = "";
    has = false;
  };
  const endCommand = () => {
    endWord();
    if (words.length) out.push(words);
    words = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote) quote = null;
      else if (c === "\\" && quote === '"' && i + 1 < text.length) word += text[++i];
      else word += c;
    } else if (c === "'" || c === '"') {
      quote = c;
      has = true;
    } else if (c === "\\" && i + 1 < text.length) {
      if (text[i + 1] !== "\n") {
        word += text[i + 1];
        has = true;
      }
      i++;
    } else if (c === "\n") endCommand();
    else if (/\s/.test(c)) endWord();
    else if ("|;&()`{}".includes(c)) endCommand();
    else if (c === "$" && text[i + 1] === "(") {
      endCommand();
      i++;
    } else {
      word += c;
      has = true;
    }
  }
  endCommand();
  return out;
}

/** 앞말(변수 지정, sudo · env · time · xargs 등)을 떼고 실제 명령부터 돌려준다. viaXargs: xargs 를 거쳤는지. */
function realCommand(words) {
  const wrap = new Set(["sudo", "command", "builtin", "exec", "time", "nice", "nohup", "env", "npx", "bunx", "pnpx", "xargs", "parallel", "!", "then", "do", "else"]);
  let i = 0;
  let viaXargs = false;
  while (i < words.length) {
    const w = words[i];
    if (/^[A-Za-z_]\w*=/.test(w)) i++;
    else if (wrap.has(w)) {
      if (w === "xargs" || w === "parallel") viaXargs = true;
      i++;
      while (i < words.length && words[i].startsWith("-")) i += /^-[nILPsdaE]$/.test(words[i]) ? 2 : 1;
    } else break;
  }
  return { words: words.slice(i), viaXargs };
}

/** 검색 명령의 위치 인자(패턴 · 경로)를 고른다. */
function positionals(args, valueShort, valueLong) {
  const pos = [];
  let explicit = false;
  let afterDashes = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (afterDashes || a === "-" || !a.startsWith("-")) pos.push(a);
    else if (a === "--") afterDashes = true;
    else if (a.startsWith("--")) {
      const name = a.split("=")[0];
      if (name === "--regexp" || name === "--file") explicit = true;
      if (!a.includes("=") && valueLong.has(name)) i++;
    } else {
      for (let k = 1; k < a.length; k++) {
        if (a[k] === "e" || a[k] === "f") explicit = true;
        if (valueShort.includes(a[k])) {
          if (k === a.length - 1) i++;
          break;
        }
      }
    }
  }
  return explicit ? pos : pos.slice(1);
}

const LONG_VALUES = new Set([
  "--regexp", "--file", "--max-count", "--after-context", "--before-context", "--context", "--include", "--exclude",
  "--exclude-dir", "--exclude-from", "--glob", "--iglob", "--type", "--type-not", "--type-add", "--max-depth", "--sort",
  "--sortr", "--threads", "--max-columns", "--label", "--ignore-file", "--pre", "--pre-glob", "--encoding", "--engine",
  "--replace", "--directories", "--devices",
]);

/** grep · rg 등이 파일 이름 · 개수만 찍는지(-l · -c · -q 등) */
function namesOnly(cmd, args) {
  const short = (letters) => args.some((a) => new RegExp(`^-[A-Za-z0-9]*[${letters}]`).test(a) && !a.startsWith("--"));
  const long = (names) => args.some((a) => names.includes(a.split("=")[0]));
  return cmd === "rg"
    ? short("lcq") || long(["--files", "--files-with-matches", "--files-without-match", "--count", "--count-matches", "--quiet"])
    : short("lLcq") || long(["--files-with-matches", "--files-without-match", "--count", "--quiet", "--silent"]);
}

/** grep · rg 등이 티커를 품는 곳의 내용을 찍는지(파일 이름 · 개수만 찍으면 아니다) */
function searchCovers(cmd, args, cwd) {
  if (namesOnly(cmd, args)) return false;
  if (cmd === "rg" || cmd === "ag" || cmd === "ack") {
    const paths = positionals(args, "efgtTmABCjMrEd", LONG_VALUES);
    return paths.length === 0 || paths.some((p) => coversTicker(p, cwd, true));
  }
  const recursive = args.some(
    (a) => a === "--recursive" || a === "--dereference-recursive" || a === "--directories=recurse" || (/^-[A-Za-z0-9]*[rR]/.test(a) && !a.startsWith("--")),
  );
  const paths = positionals(args, "efmABCdD", LONG_VALUES);
  if (paths.length === 0) return recursive; // 경로가 없으면 재귀일 때 현재 폴더 전체, 아니면 표준 입력
  return paths.some((p) => coversTicker(p, cwd, recursive));
}

const SUMMARY_ONLY = /^(?:--(?:stat|shortstat|numstat|name-only|name-status|summary|no-patch|dirstat|raw|quiet|exit-code|no-index)(?:=.*)?|-s|--oneline)$/;
const PATCH_FLAG = /^(?:-p|-u|--patch|--patch-with-stat|--patch-with-raw|--cc|-c)$/;
const PATCH_SUBS = new Set(["diff", "show", "format-patch", "range-diff", "whatchanged", "difftool"]);

/** 티커를 빼지 않은 git 패치 보기 · git grep 인지 */
function gitProblem(args, cwd) {
  let i = 0;
  while (i < args.length && args[i].startsWith("-")) i += /^(?:-C|-c|--git-dir|--work-tree|--namespace|--exec-path)$/.test(args[i]) ? 2 : 1;
  const sub = args[i];
  const rest = args.slice(i + 1);
  const dashes = rest.indexOf("--");
  const spec = dashes >= 0 ? rest.slice(dashes + 1) : [];
  const specClear = spec.length > 0 && !spec.some((s) => coversTicker(s, cwd, true));
  if (sub === "grep") return specClear || rest.some((w) => /^(?:-[lLcq]|--(?:name-only|files-with-matches|files-without-match|count|quiet))$/.test(w)) ? null : "git grep";
  // 작업 파일을 바꾸는 명령: 사용자가 고치는 중인 티커 파일까지 되돌리거나 치운다
  const pathArgs = (dashes >= 0 ? spec : rest.filter((w) => !w.startsWith("-"))).filter((w) => w !== "HEAD");
  if (sub === "checkout" && (dashes >= 0 || rest.some((w) => w === ".")) && pathArgs.some((s) => coversTicker(s, cwd, true))) return "git checkout(작업 파일 되돌리기)";
  if (sub === "restore" && !(rest.includes("--staged") && !rest.some((w) => w === "--worktree" || w === "-W")) && (pathArgs.length === 0 || pathArgs.some((s) => coversTicker(s, cwd, true)))) return "git restore(작업 파일 되돌리기)";
  if (sub === "reset" && rest.includes("--hard")) return "git reset --hard";
  if (sub === "clean" && !rest.some((w) => /^-[A-Za-z]*n|^--dry-run$/.test(w)) && (pathArgs.length === 0 || pathArgs.some((s) => coversTicker(s, cwd, true)))) return "git clean";
  if (sub === "stash" && (rest.length === 0 || ["push", "save", "-u", "--include-untracked", "-a", "--all", "-k", "--keep-index", "-m", "--message"].includes(rest[0])) && !specClear) return "git stash(작업 파일 치우기)";
  const patch = rest.some((w) => PATCH_FLAG.test(w));
  if (sub === "log") {
    if (!patch) return null;
  } else if (sub === "stash") {
    if (!(rest[0] === "show" && rest.some((w) => w === "-p" || w === "--patch"))) return null;
  } else if (!PATCH_SUBS.has(sub)) return null;
  if (!patch && rest.some((w) => SUMMARY_ONLY.test(w))) return null; // 파일 이름 · 숫자만
  if (sub === "show" && !patch && rest.some((w) => !w.startsWith("-") && /^[^:]+:./.test(w))) return null; // <rev>:<파일> 하나 보기
  return specClear ? null : `git ${sub}`;
}

const CONTENT_CMDS = new Set([
  "cat", "head", "tail", "less", "more", "sed", "awk", "gawk", "nl", "bat", "tac", "xxd", "od", "hexdump", "strings", "sort",
  "uniq", "cut", "paste", "diff", "cmp", "column", "fold", "fmt", "jq", "base64", "cp", "mv", "rm", "tee", "vi", "vim", "nano",
]);

/** Bash 명령이 티커를 건드리는지. 건드리면 이유, 아니면 null. */
function bashProblem(command, cwd) {
  if (TICKER_NAME.test(command)) return "명령에 티커 경로 · 이름";
  const helper = /guard-ticker\.mjs\s+--git-exclude/.test(command);
  for (const parts of commands(command)) {
    const { words: w, viaXargs } = realCommand(parts);
    if (!w.length) continue;
    const cmd = path.basename(w[0]);
    const args = w.slice(1);
    const pathArgs = args.filter((a) => !a.startsWith("-"));
    if (viaXargs && (CONTENT_CMDS.has(cmd) || ["perl", "prettier", "grep", "egrep", "fgrep", "rg"].includes(cmd))) {
      if (!(["grep", "egrep", "fgrep", "rg"].includes(cmd) && namesOnly(cmd, args))) return `xargs ${cmd}: 어떤 파일을 읽거나 고칠지 알 수 없음(대상 파일을 직접 적으세요)`;
    }
    if (cmd === "find" && args.some((a) => /^-(?:exec|execdir|ok|okdir|delete)$/.test(a))) {
      const starts = args.slice(0, Math.max(0, args.findIndex((a) => a.startsWith("-") || a === "(" || a === "!")));
      if (starts.length === 0 || starts.some((s) => coversTicker(s, cwd, true))) return "find -exec · -delete: 티커 폴더를 품는 곳";
    }
    if ((cmd === "prettier" && args.some((a) => a === "--write" || a === "-w")) || (cmd === "eslint" && args.some((a) => a === "--fix"))) {
      const targets = pathArgs.filter((a) => !/^\d+$/.test(a));
      if (targets.length === 0 || targets.some((t) => coversTicker(t, cwd, true))) return `${cmd}: 티커 파일까지 고침`;
    }
    if (["npm", "pnpm", "yarn", "bun"].includes(cmd) && (args.includes("format") || /(?:^|\s)run\s+format(?:\s|$)/.test(args.join(" ")))) return `${cmd} run format: 저장소 전체(티커 포함)를 고침`;
    if (cmd === "perl" && args.some((a) => /^-[A-Za-z]*i/.test(a)) && args.some((a) => /[*?[]/.test(a) && coversTicker(a, cwd, false))) return "perl -i: 티커 파일에 걸리는 글롭";
    if ((cmd === "bash" || cmd === "sh" || cmd === "zsh") && args.includes("-c")) {
      const inner = args[args.indexOf("-c") + 1];
      const r = inner ? bashProblem(inner, cwd) : null;
      if (r) return r;
    } else if (cmd === "git") {
      const r = helper ? null : gitProblem(args, cwd);
      if (r) return `${r}: 티커를 빼지 않았거나 티커 파일까지 바꾸는 git 명령`;
    } else if (["grep", "egrep", "fgrep", "rg", "ag", "ack"].includes(cmd)) {
      if (searchCovers(cmd, args, cwd)) return `${cmd}: 티커를 품는 곳 검색`;
    } else if (CONTENT_CMDS.has(cmd)) {
      if (args.some((a) => !a.startsWith("-") && /[*?[]/.test(a) && coversTicker(a, cwd, false))) return `${cmd}: 티커 파일에 걸리는 글롭`;
    }
  }
  return null;
}

/** 파일 · 검색 · 웹 도구 입력이 티커를 가리키는지 */
function toolProblem(input, cwd) {
  for (const [key, value] of Object.entries(input ?? {})) {
    if (typeof value !== "string" || !/path|file|url|glob|pattern|notebook/i.test(key)) continue;
    const resolved = /url/i.test(key) ? value : path.resolve(cwd, value);
    if (TICKER_NAME.test(value) || TICKER_NAME.test(resolved)) return `${key}: 티커 경로 · 이름`;
    if (/path|file|notebook/i.test(key) && coversTicker(value, cwd, false)) return `${key}: 티커 경로`;
  }
  return null;
}

if (process.argv.includes("--git-exclude")) {
  process.stdout.write(`${TICKER_PATHS.map((p) => `:(exclude)${strip(p)}`).join("\n")}\n`);
  process.exit(0);
}

let payload;
try {
  payload = JSON.parse(readFileSync(0, "utf8"));
} catch {
  process.exit(0);
}
const cwd = typeof payload?.cwd === "string" && payload.cwd ? payload.cwd : ROOT;
const tool = String(payload?.tool_name ?? "");
const problem = tool === "Bash" ? bashProblem(String(payload?.tool_input?.command ?? ""), cwd) : toolProblem(payload?.tool_input, cwd);
if (problem) {
  process.stderr.write(`${REASON}\n(${tool} · ${problem})\n`);
  process.exit(2);
}
process.exit(0);
