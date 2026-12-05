import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { ChevronRight } from "@/components/icons";
import { BUSINESS } from "@/lib/business";
import { getNoticeBar } from "@/lib/site-content";
import { NOTICE_CLOSED_KEY, noticeEndMs, noticeTarget, noticeVisible } from "@/lib/notice";
import { SERVICE_KEYS } from "@/lib/services";
import { NoticeClose } from "./NoticeClose";

/** 스크립트 안에 넣는 글자(따옴표 · '<' 막기) */
const js = (v: string) => JSON.stringify(v).replace(/</g, "\\u003c");

/**
 * 안내 띠(Phase 4c 4단계) — 공개 화면 맨 위(헤더 위)에 한 줄. 공개 헤더 안에서만 그리므로 관리자 화면에는 없다.
 * - 서버에서 그린다(화면이 밀리지 않게). 값이 없거나 꺼져 있거나 기간 밖이면 아무것도 그리지 않는다(기본 문구 없음).
 * - 공개 화면은 60초마다 새로 그리고(revalidate 60), 관리자에서 저장하면 바로 다시 그린다.
 * - 띠 앞의 짧은 스크립트가, 이번 방문에 닫은 띠와 끝나는 날이 지난 띠를 그리기 전에 숨긴다
 *   (오래된 캐시 화면이 나가도 끝나는 날이 지나면 보이지 않는다).
 * - 높이는 휴대폰 52px(두 줄까지) · 넓은 화면 44px(닫기 단추 높이)로 같아, 글꼴이 바뀌어도 아래가 밀리지 않는다.
 */
export async function NoticeBar() {
  const n = await getNoticeBar();
  if (!n || !noticeVisible(n)) return null;
  const target = noticeTarget(n.link, {
    tel: BUSINESS.contact.phone?.tel,
    kakaoUrl: BUSINESS.contact.kakao?.url,
    slugs: SERVICE_KEYS,
  });
  const id = n.updatedAt || n.text;
  const endMs = n.end ? noticeEndMs(n.end) : 0;
  const script = `(function(){try{var d=document.documentElement;if(sessionStorage.getItem(${js(NOTICE_CLOSED_KEY)})===${js(id)}||(${endMs}>0&&Date.now()>=${endMs}))d.setAttribute("data-notice-off","")}catch(e){}})();`;
  const linkClass = "underline-offset-2 hover:underline";
  const label = (
    <>
      {n.text}
      {target && <ChevronRight aria-hidden size={15} strokeWidth={2.5} className="ml-0.5 inline-block align-[-3px]" />}
    </>
  );
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: script }} />
      <div data-notice-bar className="border-b border-brand-100 bg-brand-50 text-brand-900">
        <Container className="flex min-h-[52px] items-center gap-1 pr-0 sm:min-h-11 sm:pr-1 lg:pr-2">
          <span aria-hidden className="hidden w-11 shrink-0 sm:block" />
          <p data-notice-text className="min-w-0 flex-1 py-1.5 text-center text-[13px] leading-5 font-bold [overflow-wrap:anywhere]">
            {!target ? (
              label
            ) : target.external || target.href.startsWith("tel:") ? (
              <a
                href={target.href}
                className={linkClass}
                data-track={target.track}
                {...(target.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              >
                {label}
              </a>
            ) : (
              <Link href={target.href} className={linkClass} data-track={target.track}>
                {label}
              </Link>
            )}
          </p>
          <NoticeClose id={id} endMs={endMs} />
        </Container>
      </div>
    </>
  );
}
