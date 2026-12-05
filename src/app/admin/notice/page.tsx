import { assertAdmin } from "@/lib/auth";
import { BUSINESS } from "@/lib/business";
import { kstToday } from "@/lib/notice";
import { getChannels, getNoticeBar, getServices } from "@/lib/site-content";
import { ChannelsEditor } from "./ChannelsEditor";
import { NoticeEditor } from "./NoticeEditor";

export const dynamic = "force-dynamic";

/** 사이트 설정 › 안내 띠 · 채널(Phase 4c 4단계). 둘 다 비어 있으면 공개 화면은 그대로다 */
export default async function AdminNoticePage() {
  await assertAdmin();
  const [notice, channels, services] = await Promise.all([getNoticeBar(), getChannels(), getServices()]);
  return (
    <>
      <header>
        <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">안내 띠 · 채널</h1>
        <p className="mt-1 text-sm text-slate-600">
          공개 화면 맨 위의 안내 띠와 푸터의 채널 주소를 정합니다. 비워 두면 공개 화면에는 아무것도 나오지 않습니다.
        </p>
      </header>
      <NoticeEditor
        initial={notice}
        services={services.map((s) => ({ slug: s.slug, name: s.name }))}
        hasTel={Boolean(BUSINESS.contact.phone)}
        hasKakao={Boolean(BUSINESS.contact.kakao)}
        today={kstToday()}
      />
      <ChannelsEditor initial={channels} />
    </>
  );
}
