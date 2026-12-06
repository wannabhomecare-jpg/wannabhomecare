import { IS_PREVIEW } from "@/lib/env";
import { getReviewCaptures } from "@/lib/site-content";
import type { ReviewCaptureData } from "@/types/database";
import type { ServiceKey } from "@/lib/services";
import { publishedReviews } from "@/lib/media-items";

/**
 * 후기 블록을 보일지 정한다.
 * - 후기: 공개된 캡처가 있거나 미리보기 단계(자리표시)면 보인다. 오픈 단계에서 0건이면 숨긴다.
 * - 인스타그램(Phase 5)은 DB 의 연결 상태와 옮겨 둔 게시물 수로 InstagramSection 이 직접 정한다(lib/instagram/service).
 */

export async function getPublishedReviews(service?: ServiceKey): Promise<ReviewCaptureData[]> {
  return publishedReviews(await getReviewCaptures(), service);
}

export async function getSectionVisibility() {
  const reviews = await getPublishedReviews();
  return {
    reviews: reviews.length > 0 || IS_PREVIEW,
  };
}
