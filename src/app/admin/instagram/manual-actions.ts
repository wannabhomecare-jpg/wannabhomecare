"use server";

/**
 * 관리자 › 인스타그램 › 게시물 직접 올리기(Phase 4g).
 * 확인 순서: 관리자 확인 → 게시물 주소 확인 → 사진 확인(JPG · PNG · WebP, 5MB) → 1:1 WebP 로 site-media 에 저장 → site_content 갱신 → 메인 다시 만들기.
 * 결과는 이 함수가 돌려준 값으로 화면 안에서 보여 준다(useSaving — 저장 뒤 멈춤 방지).
 */
import { revalidatePath } from "next/cache";
import { assertAdmin } from "@/lib/auth";
import { addManual, deleteManualPost, getManualAdmin, moveManualPost, type ManualAdmin } from "@/lib/instagram/manual-service";

export type ManualResult = { ok: true; state: ManualAdmin; message: string } | { ok: false; error: string; state: ManualAdmin };

const ID_RE = /^[0-9a-f-]{36}$/;

async function run(fn: () => Promise<unknown>, message: string): Promise<ManualResult> {
  try {
    await fn();
    revalidatePath("/");
    return { ok: true, state: await getManualAdmin(), message };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (!/[가-힣]/.test(msg)) console.warn(`[instagram] manual: ${msg.slice(0, 30)}`);
    return { ok: false, error: /[가-힣]/.test(msg) ? msg : "처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.", state: await getManualAdmin() };
  }
}

export async function addManualPost(fd: FormData): Promise<ManualResult> {
  await assertAdmin();
  return run(() => addManual({ file: fd.get("image"), url: fd.get("url"), alt: fd.get("alt") }), "넣었습니다.");
}

export async function moveManual(id: string, dir: -1 | 1): Promise<ManualResult> {
  await assertAdmin();
  if (!ID_RE.test(String(id)) || (dir !== -1 && dir !== 1)) return { ok: false, error: "입력값을 확인해 주세요.", state: await getManualAdmin() };
  return run(() => moveManualPost(id, dir), "순서를 바꿨습니다.");
}

export async function deleteManual(id: string): Promise<ManualResult> {
  await assertAdmin();
  if (!ID_RE.test(String(id))) return { ok: false, error: "입력값을 확인해 주세요.", state: await getManualAdmin() };
  return run(() => deleteManualPost(id), "지웠습니다.");
}
