"use server";

import { assertAdmin } from "@/lib/auth";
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
