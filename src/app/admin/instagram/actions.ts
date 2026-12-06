"use server";

import { headers } from "next/headers";
import { assertAdmin } from "@/lib/auth";
import { contentNamespace } from "@/lib/content-ns";
import { siteConfig } from "@/lib/env";
import { createConnectLink, kakaoMessage, LINK_PATH } from "@/lib/instagram/link";
import { disconnect, getInstagramAdmin, manualSync, type AdminState } from "@/lib/instagram/service";

export type PanelResult = { ok: boolean; message: string; state: AdminState };

/** [지금 새로 가져오기] — 1분에 한 번까지. 결과와 새 상태를 돌려준다(화면은 이 값으로 바꾼다) */
export async function refreshInstagram(): Promise<PanelResult> {
  await assertAdmin();
  const r = await manualSync();
  const state = await getInstagramAdmin();
  return r.ok ? { ok: true, message: `가져왔습니다. 게시물 ${r.count}개.`, state } : { ok: false, message: r.message, state };
}

/** [연결 끊기] — 토큰 · 게시물 줄 · 옮겨 둔 사진을 지운다. 메인의 인스타그램 구역이 숨는다 */
export async function disconnectInstagram(): Promise<PanelResult> {
  await assertAdmin();
  try {
    const r = await disconnect();
    return { ok: true, message: `연결을 끊었습니다. 게시물 ${r.removedPosts}개와 사진을 지웠습니다.`, state: await getInstagramAdmin() };
  } catch (e) {
    console.warn(`[instagram] disconnect: ${e instanceof Error ? e.message.slice(0, 40) : "unknown"}`);
    return { ok: false, message: "연결을 끊지 못했습니다. 잠시 뒤 다시 눌러 주세요.", state: await getInstagramAdmin() };
  }
}

export type LinkResult = { ok: true; url: string; message: string; expiresAt: string } | { ok: false; message: string };

/**
 * [연결 링크 만들기](Phase 4e) — 48시간짜리 링크를 만들어 이번에 한 번만 돌려준다(DB 에는 해시만). 전 링크는 끝난다.
 * 연결 전 · 다시 연결 필요일 때만 만든다. 링크 값은 기록하지 않는다.
 */
export async function createInstagramConnectLink(): Promise<LinkResult> {
  await assertAdmin();
  const state = await getInstagramAdmin();
  if (state.kind !== "disconnected" && state.kind !== "reconnect") {
    return { ok: false, message: state.kind === "unconfigured" ? "메타 앱 값이 아직 없어 링크를 만들 수 없습니다." : "이미 연결돼 있습니다." };
  }
  try {
    const { token, expiresAt } = await createConnectLink();
    const url = `${await siteOrigin()}${LINK_PATH}/${token}`;
    return { ok: true, url, message: kakaoMessage(url), expiresAt: expiresAt.toISOString() };
  } catch (e) {
    console.warn(`[instagram] link create: ${e instanceof Error ? e.message.slice(0, 20) : "unknown"}`);
    return { ok: false, message: "링크를 만들지 못했습니다. 잠시 뒤 다시 눌러 주세요." };
  }
}

/** 링크 앞부분: 실제 배포는 대표 주소, 격리된 로컬 e2e 서버는 그 서버 주소 */
async function siteOrigin(): Promise<string> {
  if (!contentNamespace()) return siteConfig.url;
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host") ?? "localhost"}`;
}
