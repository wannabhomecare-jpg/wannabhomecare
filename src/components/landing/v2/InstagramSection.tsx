import Image from "next/image";
import type { ReactNode } from "react";
import { Container } from "@/components/ui/Container";
import { InstagramGlyph } from "@/components/icons/BrandLogos";
import { Copy, Play } from "@/components/icons";
import { BUSINESS } from "@/lib/business";
import { IS_PREVIEW } from "@/lib/env";
import { getInstagramFeed, type FeedPost } from "@/lib/instagram/service";

/**
 * 인스타그램 — 계정 줄 + 최신 게시물 9칸(Phase 5).
 * - 연결돼 있고 옮겨 둔 게시물이 3개 이상일 때만 보인다(3 · 6 · 9개로 끊는다). 아니면 숨긴다.
 * - 미리보기 단계는 연결 전이면 예전처럼 자리표시로 보인다(실제 주소에는 자리표시가 나오지 않는다).
 * - 사진은 우리 저장소(site-media 의 instagram/)에서 온다. 방문자 브라우저는 인스타그램 · 페이스북 서버를 부르지 않는다.
 *   칸을 누르면 그 게시물이 새 창으로 열린다(링크일 뿐 미리 불러오지 않는다).
 */
export async function InstagramSection() {
  const posts = await getInstagramFeed();
  if (!posts) return IS_PREVIEW ? <Frame>{placeholder}</Frame> : null;
  return (
    <Frame>
      <ul data-instagram-grid={posts.length} className={`mt-5 grid grid-cols-3 gap-2 sm:gap-3 ${GRID[posts.length as 3 | 6 | 9]}`}>
        {posts.map((p) => (
          <Tile key={p.id} post={p} />
        ))}
      </ul>
    </Frame>
  );
}

/** PC 한 줄: 9개는 9칸, 6개는 6칸, 3개는 3칸(너무 커지지 않게 폭을 줄인다) */
const GRID: Record<3 | 6 | 9, string> = {
  9: "lg:grid-cols-9",
  6: "lg:grid-cols-6",
  3: "lg:max-w-2xl",
};

const KIND_LABEL: Record<FeedPost["kind"], string | null> = { IMAGE: null, VIDEO: "영상", CAROUSEL_ALBUM: "여러 장" };

function Tile({ post }: { post: FeedPost }) {
  const kind = KIND_LABEL[post.kind];
  return (
    <li>
      <a
        href={post.href}
        target="_blank"
        rel="noopener noreferrer"
        data-instagram-post
        className="relative block aspect-square overflow-hidden rounded-xl bg-brand-100 outline-offset-2 focus-visible:outline-2 focus-visible:outline-brand-600"
      >
        <Image src={post.src} alt={post.alt} fill sizes="(min-width: 1024px) 128px, 33vw" className="object-cover" />
        {kind && (
          <span className="absolute top-1.5 right-1.5 flex size-6 items-center justify-center rounded-full bg-brand-900/60 text-white" aria-hidden>
            {post.kind === "VIDEO" ? <Play size={13} fill="currentColor" /> : <Copy size={13} />}
          </span>
        )}
        <span className="sr-only">{kind ? ` · ${kind}` : ""} (새 창)</span>
      </a>
    </li>
  );
}

const placeholder = (
  <ul className="mt-5 grid grid-cols-3 gap-2 sm:gap-3 lg:grid-cols-9">
    {Array.from({ length: 9 }).map((_, i) => (
      <li key={i} className="flex aspect-square flex-col items-center justify-center gap-1.5 rounded-xl bg-brand-100 text-brand-800">
        <InstagramGlyph aria-hidden className="size-6" />
        <span className="text-[13px] font-bold">게시물 {i + 1}</span>
      </li>
    ))}
  </ul>
);

function Frame({ children }: { children: ReactNode }) {
  return (
    <section id="instagram" aria-labelledby="instagram-title" className="scroll-mt-24 border-b border-slate-200 bg-white py-12 md:py-16">
      <Container>
        <div className="flex items-center gap-3 sm:gap-4">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-full border-2 border-brand-600 bg-white sm:size-14">
            <Image src="/logo/logo-mark.svg" alt="" width={34} height={26} unoptimized />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="instagram-title" className="truncate text-lg font-black text-brand-900 sm:text-xl">
              @{BUSINESS.instagramHandle}
            </h2>
            <p className="text-[13px] text-slate-600 sm:text-[15px]">인스타그램 최신 게시물 9개 · 자동 업데이트</p>
          </div>
          <a
            href={BUSINESS.instagramUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="인스타그램 팔로우 (새 창)"
            className="shrink-0 rounded-xl bg-brand-600 px-4 py-2.5 text-[15px] font-bold text-white transition hover:bg-brand-700 sm:px-6"
          >
            팔로우
          </a>
        </div>
        {children}
      </Container>
    </section>
  );
}
