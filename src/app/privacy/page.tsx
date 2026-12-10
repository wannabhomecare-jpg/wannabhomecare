import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo/meta";
import { Container } from "@/components/ui/Container";
import { Header } from "@/components/landing/Header";
import { Footer } from "@/components/landing/Footer";
import { BUSINESS } from "@/lib/business";
import { DraftBadge } from "@/components/category/DraftBadge";
import {
  META_PIXEL_SECTION,
  OVERSEAS_REFUSAL,
  OVERSEAS_TRANSFERS,
  PRIVACY_ITEMS,
  PRIVACY_OVERSEAS_DRAFT,
  PRIVACY_PURPOSES,
  PRIVACY_RETENTION,
  PRIVACY_RETENTION_LAW,
} from "@/content/privacy";

/** Phase 4c: 머리말 위 안내 띠의 시작일 · 끝나는 날이 1시간 안에 반영되게 1시간마다 다시 그린다(글은 그대로) */
export const revalidate = 3600;

export const metadata: Metadata = pageMetadata({
  title: "개인정보처리방침",
  description: `${BUSINESS.name}의 개인정보 수집·이용 안내`,
  path: "/privacy",
});

/** 시행일. 내용을 바꾸면 함께 바꾼다. */
const EFFECTIVE_DATE = "2026-12-10";

export default function PrivacyPage() {
  const phone = BUSINESS.contact.phone;
  return (
    <>
      <Header />
      <main className="flex-1 pb-24">
        <Container className="max-w-3xl py-12 sm:py-16">
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">개인정보처리방침</h1>
          <p className="mt-2 text-sm text-slate-600">시행일: {EFFECTIVE_DATE}</p>

          <div className="prose prose-slate prose-headings:font-extrabold prose-headings:text-slate-900 prose-a:text-brand-700 mt-8 max-w-none">
            <p>
              {BUSINESS.legalName}(이하 “회사”)는 견적 문의를 처리하는 데 필요한 개인정보만 받습니다.
              「개인정보 보호법」 등 관련 법령을 지킵니다.
            </p>

            <h2>1. 받는 개인정보</h2>
            <ul>
              <li>필수: {PRIVACY_ITEMS.required}</li>
              <li>선택: {PRIVACY_ITEMS.optional}</li>
              <li>자동으로 남는 정보: {PRIVACY_ITEMS.auto}</li>
            </ul>

            <h2>2. 쓰는 곳</h2>
            <ul>
              {PRIVACY_PURPOSES.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>

            <h2>3. 보관 기간</h2>
            <p>
              {PRIVACY_RETENTION} {PRIVACY_RETENTION_LAW}
            </p>

            <h2>4. 다른 곳에 주는 경우</h2>
            <p>회사는 개인정보를 다른 곳에 주지 않습니다. 법령에 따라 요구가 있을 때만 예외로 합니다.</p>
            <p>다만 홈페이지 방문 정보는 메타 픽셀을 통해 Meta 가 직접 수집해 갑니다. 아래 &lsquo;8. 자동 수집 장치와 행태정보&rsquo;를 봐 주세요.</p>

            <h2>5. 처리를 맡기는 곳</h2>
            <ul>
              <li>Supabase Inc.: 견적 요청과 사진 보관(데이터베이스·파일 저장)</li>
              <li>Vercel Inc.: 홈페이지 운영(서버)</li>
              <li>
                Google LLC: 견적 문의 사본을 회사의 구글 시트에 저장하고, 새 견적 문의 알림 메일 발송(Gmail)
                <DraftBadge draft={PRIVACY_OVERSEAS_DRAFT} />
              </li>
            </ul>

            <h2 id="overseas">
              5-1. 국외 이전
              <DraftBadge draft={PRIVACY_OVERSEAS_DRAFT} />
            </h2>
            <p>견적 문의를 처리하고 광고 성과를 재려고 아래 회사에 개인정보를 보냅니다.</p>
            {OVERSEAS_TRANSFERS.map((t) => (
              <div key={t.company} data-overseas={t.company}>
                <h3>{t.company}</h3>
                <ul>
                  <li>옮기는 항목: {t.items}</li>
                  <li>나라: {t.country}</li>
                  <li>때와 방법: {t.when}</li>
                  <li>
                    받는 곳과 연락처: {t.company} ·{" "}
                    <a href={t.contact.href} target="_blank" rel="noopener noreferrer">
                      {t.contact.label}
                    </a>
                  </li>
                  <li>쓰는 목적: {t.purpose}</li>
                  <li>보관 기간: {t.retention}</li>
                  {t.refusal && <li>거부하는 방법: {t.refusal}</li>}
                </ul>
              </div>
            ))}
            <p>견적 문의의 국외 이전을 거부하는 방법과 그 결과: {OVERSEAS_REFUSAL}</p>

            <h2>6. 이용자의 권리</h2>
            <p>언제든지 본인 정보의 열람·정정·삭제와 처리 정지를 요청하실 수 있습니다. 아래 문의처로 연락해 주세요.</p>

            <h2>7. 안전하게 지키는 방법</h2>
            <ul>
              <li>모든 전송은 암호화(HTTPS)합니다.</li>
              <li>견적 요청은 관리자만 볼 수 있습니다. 공개 화면에는 가린 이름과 시·구만 보입니다.</li>
              <li>현장 사진은 비공개 저장소에 두고, 관리자 화면에서만 잠깐 열리는 주소로 봅니다.</li>
            </ul>

            <h2 id="behavior">{META_PIXEL_SECTION.title}</h2>
            {META_PIXEL_SECTION.intro.map((line) => (
              <p key={line}>{line}</p>
            ))}
            <ul data-meta-pixel-rows>
              {META_PIXEL_SECTION.rows.map((r) => (
                <li key={r.label}>
                  {r.label}: {r.value}
                </li>
              ))}
            </ul>
            <p>{META_PIXEL_SECTION.notSent}</p>
            <p>{META_PIXEL_SECTION.notWhere}</p>
            <p>
              자세한 내용은{" "}
              <a href={META_PIXEL_SECTION.metaPolicy.href} target="_blank" rel="noopener noreferrer">
                {META_PIXEL_SECTION.metaPolicy.label}
              </a>
              에서 보실 수 있습니다.
            </p>
            <h3>거부하는 방법</h3>
            <p>{META_PIXEL_SECTION.refusalIntro}</p>
            {META_PIXEL_SECTION.refusal.map((g) => (
              <div key={g.head}>
                <p className="font-bold">{g.head}</p>
                <ul>
                  {g.items.map((i) => (
                    <li key={i}>{i}</li>
                  ))}
                </ul>
              </div>
            ))}
            <p>{META_PIXEL_SECTION.refusalNote}</p>
            <p>
              {META_PIXEL_SECTION.metaAdsText}{" "}
              <a href={META_PIXEL_SECTION.metaAds.href} target="_blank" rel="noopener noreferrer">
                {META_PIXEL_SECTION.metaAds.label}
              </a>
            </p>

            <h2>9. 문의처</h2>
            <ul>
              <li>개인정보 보호 책임자: {BUSINESS.representative} (대표)</li>
              {phone && (
                <li>
                  전화: <a href={`tel:${phone.tel}`}>{phone.display}</a>
                </li>
              )}
            </ul>

            <p className="mt-8 text-xs text-slate-600">내용이 바뀌면 이 화면에 알립니다.</p>
            <h2>변경 이력</h2>
            <ul>
              <li>2026-12-10: 새 견적 알림 메일을 Google(Gmail)이 처리하도록 바꾸고, 처리를 맡기는 곳과 국외 이전 표에서 이전 메일 발송 회사를 뺐습니다.</li>
            </ul>
          </div>
        </Container>
      </main>
      <Footer />
    </>
  );
}
