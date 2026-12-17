"use server";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { contentNamespace } from "@/lib/content-ns";
import { formatPhone, isTestPhone } from "@/lib/quote";
import { quotePayloadSchema } from "@/lib/quote-schema";
import { isValidRegion } from "@/lib/regions-kr";
import { hit } from "@/lib/rate-limit";
import { headers } from "next/headers";
import { after } from "next/server";
import { syncRequest } from "@/lib/sync";
import { notifyNewQuote } from "@/lib/push/notify";
import { COOKIE_NAME } from "@/lib/auth";
import { normalizeSource } from "@/lib/source";
import { statsDay, visitSkipReason } from "@/lib/visit-stats";
import type { QuoteRequestInsert } from "@/types/database";

/** 30초 무료 견적 문의 — 13번 화면에서 한 번에 제출한다. 저장은 서버(서버 키)에서만 한다. */

const ALLOWED_MIME = ["image/jpeg", "image/png", "image/webp"] as const;
const MAX_IMAGES = 3;
const MAX_TOTAL_BYTES = 4 * 1024 * 1024;
const REQUEST_BUCKET = "request-images";

export type SubmitQuoteState = { status: "idle" } | { status: "success" } | { status: "error"; message: string };

function pickImages(formData: FormData): File[] {
  return formData.getAll("images").filter((v): v is File => v instanceof File && v.size > 0);
}

function objectPath(mime: string): string {
  const now = new Date();
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const rand = Array.from(crypto.getRandomValues(new Uint8Array(8)))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
  return `requests/${yyyy}/${mm}/${now.getTime()}-${rand}.${ext}`;
}

export async function submitQuote(_prev: SubmitQuoteState, formData: FormData): Promise<SubmitQuoteState> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
  const limited = hit(`quote:${ip}`, 8, 10 * 60_000);
  if (!limited.allowed) {
    return { status: "error", message: "잠시 후 다시 시도해 주세요." };
  }

  let raw: unknown;
  try {
    raw = JSON.parse(String(formData.get("payload") ?? ""));
  } catch {
    return { status: "error", message: "입력하신 내용을 확인해 주세요." };
  }
  const parsed = quotePayloadSchema.safeParse(raw);
  if (!parsed.success) {
    return { status: "error", message: "입력하신 내용을 확인해 주세요." };
  }
  const p = parsed.data;
  if (!isValidRegion(p.sido, p.sigungu)) {
    return { status: "error", message: "주소의 시·도와 시·군·구를 다시 골라 주세요." };
  }

  const files = pickImages(formData);
  if (files.length > MAX_IMAGES) return { status: "error", message: "사진은 최대 3장까지 첨부할 수 있어요." };
  if (files.some((f) => !ALLOWED_MIME.includes(f.type as (typeof ALLOWED_MIME)[number]))) {
    return { status: "error", message: "JPG, PNG, WEBP 사진만 첨부할 수 있어요." };
  }
  if (files.reduce((n, f) => n + f.size, 0) > MAX_TOTAL_BYTES) {
    return { status: "error", message: "사진 용량이 너무 커요. 사진 수를 줄여 다시 시도해 주세요." };
  }

  let supabase: ReturnType<typeof createSupabaseAdminClient>;
  try {
    supabase = createSupabaseAdminClient();
  } catch (err) {
    console.error("[submit-quote] supabase config:", err instanceof Error ? err.message : "unknown");
    return { status: "error", message: "지금은 접수할 수 없어요. 잠시 후 다시 시도하거나 전화로 문의해 주세요." };
  }

  const paths: string[] = [];
  for (const file of files) {
    const path = objectPath(file.type);
    const { error } = await supabase.storage
      .from(REQUEST_BUCKET)
      .upload(path, file, { contentType: file.type, upsert: false });
    if (error) {
      console.error("[submit-quote] upload error:", error.message);
      if (paths.length) await supabase.storage.from(REQUEST_BUCKET).remove(paths);
      return { status: "error", message: "사진을 올리지 못했어요. 사진을 빼고 다시 시도해 주세요." };
    }
    paths.push(path);
  }

  // 시험 번호(Phase 4h): 저장은 하되 공개 목록 · 통계 · 휴대폰 알림 · 메일 · 시트에서 뺀다. 메타 Lead 는 브라우저가 그대로 보낸다
  const testRow = isTestPhone(p.phone);
  // 들어온 곳별 '견적 접수' 숫자(Phase 4c 3단계). 폼이 보낸 묶음 이름 하나만 쓰고, 견적 요청 행에는 넣지 않는다.
  // 세지 않는 조건은 방문 통계(/api/visit)와 같다: 단계 · Origin · 봇 · 관리자 쿠키. 격리 서버는 시험 날짜에만 센다. 시험 번호는 세지 않는다.
  // 센 날(stat_day)만 견적 줄에 남긴다(Phase 7c) — '실제 문의 아님'을 켜면 그 날의 접수 수에서 뺀다. 들어온 곳은 남기지 않는다.
  const source = normalizeSource(formData.get("src"));
  const isolated = !!contentNamespace();
  const skip = visitSkipReason({
    isolated,
    requestOrigin: isolated ? `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host") ?? ""}` : null,
    stage: process.env.NEXT_PUBLIC_SITE_STAGE,
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL,
    origin: h.get("origin"),
    userAgent: h.get("user-agent"),
    hasAdminCookie: new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=`).test(h.get("cookie") ?? ""),
  });
  const statDay = !testRow && !skip ? statsDay(isolated) : null;
  const row: QuoteRequestInsert = {
    service: p.service,
    clean_type: p.cleanType ?? null,
    building_type: p.buildingType ?? null,
    building_other: p.buildingOther || null,
    business_type: p.businessType ?? null,
    business_other: p.businessOther || null,
    rooms: p.rooms ?? null,
    bathrooms: p.bathrooms ?? null,
    balconies: p.balconies ?? null,
    structure: p.structure ?? null,
    extra_services: p.extras ?? [],
    aircon_units: p.airconUnits?.length ? p.airconUnits : null,
    // 에어컨청소 · 줄눈 · 탄성코트는 평수를 묻지 않아 비워 둔다(검증에서 이미 뺐다)
    area: p.area || null,
    sido: p.sido,
    sigungu: p.sigungu,
    address_detail: p.addressDetail,
    preferred_date: p.preferredDate,
    customer_name: p.customerName,
    phone: formatPhone(p.phone),
    message: p.message || null,
    image_paths: paths,
    consent_at: new Date().toISOString(),
    stat_day: statDay,
    // 격리된 로컬 e2e 서버의 접수와 시험 번호(010-0000-0000)의 접수는 공개 목록에 보이지 않게(Phase 4h)
    ...(contentNamespace() || testRow ? { visible_on_board: false } : {}),
  };

  const { data: saved, error } = await supabase.from("quote_requests").insert(row).select("id").single();
  if (error || !saved) {
    console.error("[submit-quote] insert error:", error?.message ?? "no row");
    if (paths.length) await supabase.storage.from(REQUEST_BUCKET).remove(paths);
    return { status: "error", message: "접수를 저장하지 못했어요. 잠시 후 다시 시도해 주세요." };
  }

  // 시험 번호는 시트 · 메일 · 휴대폰 알림 · '어디서 오셨나' 숫자 모두 건너뛴다
  if (testRow) return { status: "success" };

  // 시트·메일은 응답 뒤에 처리한다. 실패해도 접수는 성공이다(기록해 두고 나중에 다시 시도).
  const id = saved.id;
  after(async () => {
    try {
      await syncRequest(id);
    } catch (e) {
      console.warn("[submit-quote] sync:", e instanceof Error ? e.name : "unknown");
    }
  });
  // 휴대폰 알림(Phase 4c)도 응답 뒤에, 시트·메일과 따로 보낸다. 한쪽이 실패해도 다른 쪽은 그대로 간다.
  // 실제 배포(Vercel Production)에서만 보낸다(src/lib/push/config.ts).
  after(async () => {
    try {
      await notifyNewQuote(id);
    } catch (e) {
      console.warn("[submit-quote] push:", e instanceof Error ? e.name : "unknown");
    }
  });

  // 들어온 곳별 '견적 접수' 숫자(Phase 4c 3단계) — 세는지 · 어느 날로 세는지는 저장 전에 정했다(statDay)
  if (statDay) {
    const day = statDay;
    after(async () => {
      try {
        await supabase.rpc("bump_source_stat", { day, source, kind: "submit" });
      } catch {
        // 숫자는 접수에 영향을 주지 않는다
      }
    });
  }

  return { status: "success" };
}
