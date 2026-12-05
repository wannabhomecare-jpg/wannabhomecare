"use server";

import { assertAdmin } from "@/lib/auth";
import { setSiteContent } from "@/lib/site-content";
import { MAX_TEMPLATES, normalizeTemplates, templatesError, type ReplyTemplate } from "@/lib/leads";

type Result = { ok: true; templates: ReplyTemplate[] } | { ok: false; error: string };

// 화면을 다시 그리지 않는다(revalidatePath 없음): 관리자 화면은 열 때마다 새로 그리고(force-dynamic),
// 이 화면은 저장 함수가 돌려준 값으로 바뀐다. 알림 설정 화면과 같은 이유(phase-4c 리포트).
/** 답장 문구 저장(최대 6개 · 이름 20자 · 내용 300자) */
export async function saveReplyTemplates(input: unknown): Promise<Result> {
  await assertAdmin();
  if (!Array.isArray(input) || input.length > MAX_TEMPLATES) return { ok: false, error: `문구는 ${MAX_TEMPLATES}개까지 둘 수 있습니다.` };
  const list = input.map((t) => {
    const o = (t && typeof t === "object" ? t : {}) as Record<string, unknown>;
    return { id: typeof o.id === "string" ? o.id : "", name: typeof o.name === "string" ? o.name : "", body: typeof o.body === "string" ? o.body : "" };
  });
  const err = templatesError(list);
  if (err) return { ok: false, error: err };
  const { templates } = normalizeTemplates({ templates: list.map((t) => ({ ...t, name: t.name.trim() })) });
  if (templates.length !== list.length) return { ok: false, error: "저장하지 못했습니다. 다시 열어 주세요." };
  await setSiteContent("reply_templates", { templates });
  return { ok: true, templates };
}

/** 기본 문구로 되돌리기(저장한 값을 지우지 않고 '기본'으로 표시) */
export async function resetReplyTemplates(): Promise<Result> {
  await assertAdmin();
  await setSiteContent("reply_templates", { reset: true });
  return { ok: true, templates: normalizeTemplates(null).templates };
}
