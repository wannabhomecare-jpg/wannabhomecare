#!/usr/bin/env node
/**
 * 대표님용 안내서 PDF 만들기(Phase 4i 관리자 사용 안내, Phase 7a 계정 · 로그인 안내).
 * docs/handover/ 의 마크다운을 통째로 HTML 로 바꿔 Chromium 으로 A4 세로 PDF 로 인쇄한다.
 * 글꼴은 한글 전체가 든 오픈 라이선스 Noto Sans CJK KR(OFL)을 쓰고, 인쇄할 때 PDF 에 넣는다(embedded).
 * 사용: node scripts/build-owner-guide-pdf.mjs [owner|account]   (기본 owner)
 */
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";

const DOCS = {
  owner: { md: "owner-guide.md", pdf: "워너비홈케어-관리자-사용-안내.pdf", title: "워너비홈케어 관리자 사용 안내" },
  // 계정 안내는 2쪽 안: 표가 쪽을 넘어가도 되게(줄은 끊지 않음) 하고 칸 너비를 정한다
  account: {
    md: "account-guide.md", pdf: "워너비홈케어-계정-안내.pdf", title: "워너비홈케어 계정 · 로그인 안내",
    css: "table { break-inside: auto; table-layout: fixed; } tr { break-inside: avoid; } th:nth-child(1) { width: 26%; } th:nth-child(2) { width: 28%; } th:nth-child(3) { width: 22%; } th:nth-child(4) { width: 24%; } td code { overflow-wrap: anywhere; }",
  },
};
const which = process.argv[2] ?? "owner";
const doc = DOCS[which];
if (!doc) throw new Error(`알 수 없는 문서: ${which} (owner | account)`);

const root = path.resolve(import.meta.dirname, "..");
const MD = path.join(root, "docs/handover", doc.md);
const OUT = path.join(root, "docs/handover", doc.pdf);

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function inline(s) {
  let t = esc(s);
  t = t.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt, src) => `<img alt="${alt}" src="${src}">`);
  t = t.replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a href="$2">$1</a>');
  t = t.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  t = t.replace(/`([^`]+)`/g, "<code>$1</code>");
  return t;
}

/** 이 안내서에 쓰인 마크다운 모양만 바꾼다: 제목 · 목록(번호 · 점, 한 단계 안쪽) · 표 · 그림 · 인용 · 문단 */
function toHtml(md) {
  const lines = md.split(/\r?\n/);
  const out = [];
  let i = 0;
  const flushPara = (buf) => buf.length && out.push(`<p>${inline(buf.join(" "))}</p>`);
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    const h = line.match(/^(#{1,3}) (.*)$/);
    if (h) { out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); i++; continue; }
    if (/^\|/.test(line)) {
      const rows = [];
      while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++]);
      const cells = (r) => r.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const head = cells(rows[0]);
      const body = rows.slice(2).map(cells);
      out.push(`<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
      continue;
    }
    if (/^> /.test(line)) {
      const buf = [];
      while (i < lines.length && /^> /.test(lines[i])) buf.push(lines[i++].slice(2));
      out.push(`<blockquote>${inline(buf.join(" "))}</blockquote>`);
      continue;
    }
    if (/^!\[/.test(line)) { out.push(`<figure>${inline(line)}</figure>`); i++; continue; }
    if (/^(\d+\. |- )/.test(line)) {
      // 한 목록: 같은 종류의 줄과 그 아래 들여쓴 줄
      const ordered = /^\d+\. /.test(line);
      const items = [];
      while (i < lines.length && (/^(\d+\. |- )/.test(lines[i]) || /^ {2,}- /.test(lines[i]))) {
        const l = lines[i++];
        const sub = l.match(/^ {2,}- (.*)$/);
        if (sub) items[items.length - 1].sub.push(sub[1]);
        else items.push({ text: l.replace(/^(\d+\. |- )/, ""), sub: [] });
      }
      const tag = ordered ? "ol" : "ul";
      out.push(`<${tag}>${items.map((it) => `<li>${inline(it.text)}${it.sub.length ? `<ul>${it.sub.map((s) => `<li>${inline(s)}</li>`).join("")}</ul>` : ""}</li>`).join("")}</${tag}>`);
      continue;
    }
    const buf = [];
    while (i < lines.length && lines[i].trim() && !/^(#|\||> |!\[|\d+\. |- )/.test(lines[i])) buf.push(lines[i++]);
    flushPara(buf);
  }
  return out.join("\n");
}

const CSS = `
@page { size: A4 portrait; margin: 18mm 16mm; }
html { font-family: "Noto Sans CJK KR", "Noto Sans KR", sans-serif; font-size: 12pt; line-height: 1.6; color: #1b2430; }
h1 { font-size: 22pt; margin: 0 0 8mm; color: #142A4F; }
h2 { font-size: 16pt; margin: 9mm 0 3mm; color: #142A4F; border-bottom: 1.5px solid #356BA7; padding-bottom: 1mm; break-after: avoid; }
h3 { font-size: 13pt; margin: 6mm 0 2mm; color: #356BA7; break-after: avoid; }
p, li { margin: 1.2mm 0; }
ul, ol { padding-left: 6mm; margin: 2mm 0; }
code { font-family: "Noto Sans CJK KR", monospace; background: #eef3f9; padding: 0 1mm; border-radius: 1mm; }
blockquote { margin: 3mm 0; padding: 2mm 4mm; background: #f3f8fd; border-left: 1.5mm solid #356BA7; }
table { border-collapse: collapse; width: 100%; margin: 3mm 0; font-size: 11pt; break-inside: avoid; }
th, td { border: 0.3mm solid #b8c4d4; padding: 1.5mm 2.5mm; text-align: left; vertical-align: top; }
th { background: #eef3f9; }
figure { margin: 3mm 0; text-align: center; break-inside: avoid; }
figure img { width: 60%; border: 0.3mm solid #d0d8e4; }
a { color: #356BA7; }
`;

const dir = mkdtempSync(path.join(tmpdir(), "owner-guide-"));
const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${doc.title}</title><base href="file://${path.join(root, "docs/handover")}/"><style>${CSS}${doc.css ?? ""}</style></head><body>${toHtml(readFileSync(MD, "utf8"))}</body></html>`;
const file = path.join(dir, "guide.html");
writeFileSync(file, html);
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(`file://${file}`, { waitUntil: "load" });
  await page.evaluate(() => Promise.all([...document.images].map((im) => (im.complete ? 0 : new Promise((r) => (im.onload = im.onerror = r))))));
  await page.pdf({ path: OUT, format: "A4", printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true,
    headerTemplate: "<span></span>",
    footerTemplate: `<div style="font-size:8px;width:100%;text-align:center;color:#667">${doc.title} · <span class="pageNumber"></span> / <span class="totalPages"></span></div>` });
  console.log("PDF:", path.relative(root, OUT));
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}
