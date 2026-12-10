/**
 * 새 견적 문의 알림 메일 — 팀 구글 계정(Gmail)의 SMTP(smtp.gmail.com, 앱 비밀번호)로 보낸다(Phase 4i).
 * 본문은 HTML + 글자판. 이미지·추적 없음. 나머지 주소(address_detail)와 사진 주소는 넣지 않는다.
 */
import nodemailer from "nodemailer";
import { MAIL_COLORS as C } from "../theme-tokens";
import type { MailConfig } from "./config";
import { SyncError } from "./errors";
import { adminLink, detailLine, kstShort, photoCount, requestNo, serviceLabel, type SheetSource } from "./row";

export type MailMessage = { subject: string; html: string; text: string };

export const SMTP_HOST = "smtp.gmail.com";
export const SMTP_PORT = 465;

/** 보내는 길(시험에서 가짜로 바꾼다) */
export type MailTransport = {
  sendMail(m: { from: string; to: string[]; subject: string; html: string; text: string }): Promise<unknown>;
  verify(): Promise<unknown>;
};

export function createGmailTransport(cfg: Pick<MailConfig, "user" | "pass">): MailTransport {
  return nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: true,
    auth: { user: cfg.user, pass: cfg.pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
}

/** 보내기 오류를 종류로만(계정 · 비밀번호 · 본문 값은 남기지 않는다). 인증 실패는 'auth' */
export function mailErrorCode(e: unknown): string {
  const x = e as { code?: string; responseCode?: number } | null;
  if (x?.code === "EAUTH" || x?.responseCode === 535 || x?.responseCode === 534) return "auth";
  if (typeof x?.responseCode === "number") return `smtp_${x.responseCode}`;
  return "network";
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export const MAIL_NOTE = "자세한 주소와 사진은 관리자 화면에서 볼 수 있습니다.";
export const MAIL_FOOTER = "홈페이지에 견적 문의가 들어오면 자동으로 보내는 메일입니다.";

/** 메일에 들어가는 칸만 고른다(나머지 주소는 아예 받지 않는다) */
export type MailSource = Omit<SheetSource, "address_detail">;

export function buildNotifyEmail(r: MailSource, siteUrl: string, opts: { test?: boolean } = {}): MailMessage {
  const service = serviceLabel(r.service);
  const subject = `${opts.test ? "[시험] " : ""}[워너비홈케어] 새 견적 문의 · ${service} · ${r.sigungu} · ${kstShort(r.created_at)}`;
  const link = adminLink(siteUrl, r.id);
  const phoneTel = r.phone.replace(/\D/g, "");
  const rows: [string, string, string?][] = [
    ["서비스", service],
    ["세부 항목", detailLine({ ...r, address_detail: "" })],
    // 에어컨청소 · 줄눈 · 탄성코트는 평수를 묻지 않아 그 줄을 뺀다(2026-12-05)
    ...(r.area?.trim() ? [["공급 평수", r.area] as [string, string]] : []),
    ["지역", `${r.sido} ${r.sigungu}`],
    ["희망 날짜", r.preferred_date],
    ["성함", r.customer_name],
    ["연락처", r.phone, `tel:${phoneTel}`],
    ["요청사항", r.message?.trim() || "없음"],
    ["사진", photoCount(r)],
  ];

  const td = `padding:10px 12px;border-bottom:1px solid ${C.line};font-size:14px;vertical-align:top;`;
  const htmlRows = rows
    .map(
      ([k, v, href]) =>
        `<tr><th align="left" style="${td}width:96px;color:${C.muted};font-weight:600;white-space:nowrap;">${esc(k)}</th>` +
        `<td style="${td}color:${C.ink};white-space:pre-wrap;">${
          href ? `<a href="${esc(href)}" style="color:${C.brand};font-weight:700;">${esc(v)}</a>` : esc(v)
        }</td></tr>`,
    )
    .join("");

  const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:${C.bg};font-family:-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;">
<div style="max-width:560px;margin:0 auto;padding:24px 16px;">
<div style="background:${C.white};border:1px solid ${C.line};border-radius:12px;padding:20px;">
<p style="margin:0 0 4px;font-size:12px;color:${C.muted};">접수 번호 ${esc(requestNo(r.id))}</p>
<h1 style="margin:0 0 16px;font-size:18px;color:${C.ink};">${opts.test ? "[시험] " : ""}새 견적 문의가 들어왔습니다</h1>
<table role="presentation" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;">${htmlRows}</table>
<p style="margin:20px 0 8px;"><a href="${esc(link)}" style="display:inline-block;background:${C.brand};color:${C.white};text-decoration:none;font-weight:700;padding:12px 18px;border-radius:8px;">관리자에서 보기</a></p>
<p style="margin:8px 0 0;font-size:13px;color:${C.text};">${esc(MAIL_NOTE)}</p>
</div>
<p style="margin:16px 0 0;font-size:12px;color:${C.muted};text-align:center;">${esc(MAIL_FOOTER)}</p>
</div></body></html>`;

  const text = [
    opts.test ? "[시험] 새 견적 문의가 들어왔습니다" : "새 견적 문의가 들어왔습니다",
    `접수 번호 ${requestNo(r.id)}`,
    "",
    ...rows.map(([k, v]) => `${k}: ${v}`),
    "",
    `관리자에서 보기: ${link}`,
    MAIL_NOTE,
    "",
    MAIL_FOOTER,
  ].join("\n");

  return { subject, html, text };
}

export async function sendMail(
  cfg: MailConfig,
  msg: MailMessage,
  transport: MailTransport = createGmailTransport(cfg),
): Promise<void> {
  try {
    await transport.sendMail({ from: cfg.from, to: cfg.to, subject: msg.subject, html: msg.html, text: msg.text });
  } catch (e) {
    throw new SyncError(mailErrorCode(e));
  }
}

/** 로그인만 확인한다(메일은 보내지 않는다) */
export async function verifyMail(cfg: MailConfig, transport: MailTransport = createGmailTransport(cfg)): Promise<void> {
  try {
    await transport.verify();
  } catch (e) {
    throw new SyncError(mailErrorCode(e));
  }
}
