"use server";

import { revalidatePath } from "next/cache";
import { assertAdmin } from "@/lib/auth";
import { setSiteContent } from "@/lib/site-content";
import { SERVICE_KEYS } from "@/lib/services";
import {
  CHANNEL_FIELDS,
  CHANNELS_KEY,
  NOTICE_KEY,
  checkChannelUrl,
  checkNoticeInput,
  riskyWords,
  type ChannelKey,
  type Channels,
  type NoticeInput,
} from "@/lib/notice";

/** 띠 · 채널은 모든 공개 화면(헤더 · 푸터)에 나온다: 저장하면 공개 화면을 바로 다시 그린다 */
function revalidatePublic() {
  for (const p of ["/", ...SERVICE_KEYS.map((k) => `/${k}`), "/privacy", "/terms"]) revalidatePath(p);
}

export type NoticeSaveResult =
  | { ok: true; updatedAt: string }
  | { ok: false; error: string }
  | { ok: false; confirm: true; words: string[] };

/**
 * 안내 띠 저장. 확인하기 어려운 표현이 있으면 confirmed 가 아닐 때 저장하지 않고 되묻는다.
 * 격리된 로컬 e2e 서버에서는 'e2e:notice_bar' 에 저장한다(src/lib/content-ns.ts).
 */
export async function saveNoticeBar(input: NoticeInput, confirmed = false): Promise<NoticeSaveResult> {
  await assertAdmin();
  const v = checkNoticeInput(input, SERVICE_KEYS);
  if (!v.ok) return { ok: false, error: v.error };
  const words = riskyWords(v.value.text);
  if (words.length && confirmed !== true) return { ok: false, confirm: true, words };
  const updatedAt = new Date().toISOString();
  try {
    await setSiteContent(NOTICE_KEY, { ...v.value, updatedAt });
  } catch {
    return { ok: false, error: "저장하지 못했습니다. 잠시 후 다시 해 주세요." };
  }
  revalidatePublic();
  return { ok: true, updatedAt };
}

export type ChannelsSaveResult =
  | { ok: true; saved: Channels }
  | { ok: false; errors: Partial<Record<ChannelKey, string>>; error?: string };

/** 채널 주소 저장. 칸마다 그 서비스의 호스트일 때만 받는다(빈 칸은 지움) */
export async function saveChannels(input: Partial<Record<ChannelKey, string>>): Promise<ChannelsSaveResult> {
  await assertAdmin();
  const saved: Channels = {};
  const errors: Partial<Record<ChannelKey, string>> = {};
  for (const f of CHANNEL_FIELDS) {
    const r = checkChannelUrl(f.key, String(input?.[f.key] ?? ""));
    if (!r.ok) errors[f.key] = r.error;
    else if (r.url) saved[f.key] = r.url;
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  try {
    await setSiteContent(CHANNELS_KEY, saved);
  } catch {
    return { ok: false, errors: {}, error: "저장하지 못했습니다. 잠시 후 다시 해 주세요." };
  }
  revalidatePublic();
  return { ok: true, saved };
}
