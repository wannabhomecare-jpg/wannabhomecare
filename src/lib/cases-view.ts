/** 작업 사례 → 화면에 넘기는 모양(공개 주소 · 카드 · 사진). 서버에서 만든다 */
import { caseMetaLine, PHOTO_KIND_LABEL } from "@/lib/cases";
import { publicMediaUrl } from "@/lib/media-items";
import type { CaseCardData } from "@/components/cases/CaseCard";
import type { CasePhotoView } from "@/components/cases/CasePhotos";
import type { CaseRow } from "@/types/database";

export const casePhotoUrl = (path: string) => publicMediaUrl(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "", path);

export function toCaseCard(c: CaseRow, serviceName: string): CaseCardData {
  const p = c.photos[0];
  return {
    no: c.no,
    service: c.service,
    serviceName,
    title: c.title,
    meta: caseMetaLine(c),
    cover: p ? { url: casePhotoUrl(p.path), width: p.width, height: p.height } : null,
  };
}

export function toPhotoViews(c: CaseRow): CasePhotoView[] {
  return c.photos.map((p) => ({
    url: casePhotoUrl(p.path),
    width: p.width,
    height: p.height,
    alt: p.alt,
    tag: p.kind ? `작업 ${PHOTO_KIND_LABEL[p.kind]}` : null,
  }));
}
