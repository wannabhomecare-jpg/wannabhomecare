"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { assertAdmin } from "@/lib/auth";
import { listFolder, removeFiles, store } from "@/lib/media-store";
import { SERVICE_KEYS } from "@/lib/services";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { CASES_PATH, caseFolder, casePath, checkCaseInput, checkCasePhotos, publishProblems, type CaseErrors, type CaseInput } from "@/lib/cases";
import { casesTestFlag, getAdminCase } from "@/lib/cases-store";

/**
 * 작업 사례 저장(Phase 4c 5단계). 모두 관리자만.
 * 격리된 로컬 e2e 서버는 시험 표시 줄(is_test=true)만 만들고 고친다. 실제 배포는 실제 줄만.
 */

/** 사례는 공개 화면 여러 곳에 나온다: 목록 · 글 · 카테고리 구역 · 푸터 링크(모든 공개 화면) · 사이트맵 */
function revalidatePublic(nos: number[] = []) {
  for (const p of ["/", ...SERVICE_KEYS.map((k) => `/${k}`), "/privacy", "/terms", CASES_PATH, ...nos.map(casePath), "/sitemap.xml"]) {
    revalidatePath(p);
  }
  // 글마다 '같은 서비스의 다른 사례'가 있어 모든 글을 다시 그린다(다음에 열 때)
  revalidatePath(`${CASES_PATH}/[no]`, "page");
  revalidatePath("/admin/cases");
}

const FAIL = "저장하지 못했습니다. 잠시 후 다시 해 주세요.";

export type CaseSaveResult =
  | { ok: true; id: string; no: number; published: boolean }
  | { ok: false; error: string; errors?: CaseErrors };

/** 새 사례를 임시 저장 상태로 만든다(사진을 올릴 폴더 이름을 먼저 받는다) */
export async function createCase(input: CaseInput): Promise<CaseSaveResult> {
  await assertAdmin();
  const v = checkCaseInput(input);
  if (!v.ok) return { ok: false, error: "고칠 칸이 있습니다. 칸 아래 안내를 봐 주세요.", errors: v.errors };
  const sb = createSupabaseAdminClient();
  const { data, error } = await sb
    .from("cases")
    .insert({ ...v.value, is_test: casesTestFlag() })
    .select("id, no")
    .single();
  if (error || !data) return { ok: false, error: FAIL };
  revalidatePath("/admin/cases");
  return { ok: true, id: data.id, no: data.no, published: false };
}

export type PhotoUploadResult = { ok: true; photo: { path: string; width: number; height: number } } | { ok: false; error: string };

/** 사진 한 장(브라우저에서 긴 변 1600px WebP 로 줄인 것). 저장 이름은 서버가 정하고, 사진 정보가 남아 있으면 뺀다 */
export async function uploadCasePhoto(fd: FormData): Promise<PhotoUploadResult> {
  await assertAdmin();
  const row = await getAdminCase(String(fd.get("id") ?? "")).catch(() => null);
  if (!row) return { ok: false, error: "작업 사례를 찾지 못했습니다." };
  try {
    const f = await store(fd.get("file"), `${caseFolder(row.id)}${randomUUID()}.webp`, { stripMetadata: true });
    return { ok: true, photo: { path: f.path, width: f.width, height: f.height } };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "사진을 올리지 못했습니다." };
  }
}

/**
 * 저장: 내용 · 사진 목록(순서 · 전/후/과정)과 공개 여부.
 * publish=true 로 저장하려면 사진 한 장 이상과 확인 둘이 필요하다(서버도 확인).
 * 저장한 뒤 폴더에서 목록에 없는 사진(뺀 사진 · 올리다 만 사진)을 지운다.
 */
export async function saveCase(p: {
  id: string;
  input: CaseInput;
  photos: unknown;
  publish: boolean;
  consents: boolean[];
}): Promise<CaseSaveResult> {
  await assertAdmin();
  const row = await getAdminCase(p.id).catch(() => null);
  if (!row) return { ok: false, error: "작업 사례를 찾지 못했습니다." };
  const v = checkCaseInput(p.input);
  if (!v.ok) return { ok: false, error: "고칠 칸이 있습니다. 칸 아래 안내를 봐 주세요.", errors: v.errors };
  const ph = checkCasePhotos(p.photos, row.id, v.value.title);
  if (!ph.ok) return { ok: false, error: ph.error };
  const publish = p.publish === true;
  if (publish) {
    const problems = publishProblems(ph.value, Array.isArray(p.consents) ? p.consents : []);
    if (problems.length) return { ok: false, error: problems.join(" ") };
  }
  const sb = createSupabaseAdminClient();
  const { error } = await sb
    .from("cases")
    .update({
      ...v.value,
      photos: ph.value,
      published: publish,
      published_at: publish ? (row.published_at ?? new Date().toISOString()) : row.published_at,
    })
    .eq("id", row.id)
    .eq("is_test", casesTestFlag());
  if (error) return { ok: false, error: FAIL };
  // 목록에 없는 사진 파일 정리(실패해도 저장은 끝났다)
  try {
    const keep = new Set(ph.value.map((x) => x.path));
    await removeFiles((await listFolder(caseFolder(row.id))).filter((f) => !keep.has(f)));
  } catch {
    // 다음 저장이나 지우기 때 다시 정리한다
  }
  revalidatePublic([row.no]);
  return { ok: true, id: row.id, no: row.no, published: publish };
}

/**
 * 사례와 그 사진을 모두 지운다. 먼저 공개를 내리고 사진을 지운 뒤 글을 지운다
 * (중간에 실패해도 공개 화면에 깨진 사진이 나오지 않고, 다시 누르면 이어서 지운다).
 */
export async function deleteCase(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  await assertAdmin();
  const row = await getAdminCase(id).catch(() => null);
  if (!row) return { ok: false, error: "작업 사례를 찾지 못했습니다." };
  const sb = createSupabaseAdminClient();
  const again = "지우지 못했습니다. 잠시 후 다시 눌러 주세요.";
  if (row.published) {
    const { error } = await sb.from("cases").update({ published: false }).eq("id", row.id).eq("is_test", casesTestFlag());
    if (error) return { ok: false, error: again };
    revalidatePublic([row.no]);
  }
  try {
    await removeFiles(await listFolder(caseFolder(row.id)));
  } catch {
    return { ok: false, error: again };
  }
  const { error } = await sb.from("cases").delete().eq("id", row.id).eq("is_test", casesTestFlag());
  if (error) return { ok: false, error: again };
  revalidatePublic([row.no]);
  return { ok: true };
}
