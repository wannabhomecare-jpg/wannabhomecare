/**
 * 개인정보처리방침의 문장 — 방침 화면(/privacy)과 견적 폼의 동의 안내가 같은 문장을 쓴다.
 * - 국외 이전 절(Phase 3, 2026-11-30). draft 가 true 인 동안은 사람 확인 전 초안이다.
 *   미리보기에서만 '초안' 표시가 보이고, check:launch 가 실패로 센다. 2026-12-04 확인됨 → false.
 * - 문장을 바꾸면 방침 화면의 시행일(src/app/privacy/page.tsx)도 함께 바꾼다.
 */

export const PRIVACY_OVERSEAS_DRAFT = false;

/** 1. 받는 개인정보 */
export const PRIVACY_ITEMS = {
  required:
    "성함, 휴대폰 번호, 작업할 주소(시·도, 시·군·구, 나머지 주소), 원하시는 날짜, 공급 평수, 고르신 견적 항목",
  optional: "특이사항·요청사항, 현장 사진(최대 3장)",
  /** 2026-12-04 더함(리포트 안건, 고객 확인) */
  auto: "접속 기록(서버 운영사 보관)",
};

/** 2. 쓰는 곳 */
export const PRIVACY_PURPOSES = ["견적 안내와 상담", "작업 일정 조율과 진행 안내"];

/** 3. 보관 기간 */
export const PRIVACY_RETENTION = "작업이 끝난 날부터 1년 동안 보관한 뒤 지웁니다.";
export const PRIVACY_RETENTION_LAW = "법령에서 따로 정한 보관 기간이 있으면 그 기간을 따릅니다.";

export type OverseasTransfer = {
  company: string;
  items: string;
  country: string;
  when: string;
  contact: { label: string; href: string };
  purpose: string;
  retention: string;
};

const WHEN = "견적을 접수할 때 네트워크로 보냅니다.";

export const OVERSEAS_TRANSFERS: OverseasTransfer[] = [
  {
    company: "Supabase Inc.",
    items: "견적 문의 전체 항목(성함, 휴대폰 번호, 주소, 날짜, 평수, 고르신 항목, 요청사항), 현장 사진",
    country: "대한민국(서울) 데이터센터에 저장. 운영 회사는 미국에 있습니다.",
    when: WHEN,
    contact: { label: "Supabase 개인정보 안내", href: "https://supabase.com/privacy" },
    purpose: "견적 문의와 사진 보관(데이터베이스·파일 저장)",
    retention: "작업이 끝난 날부터 1년",
  },
  {
    company: "Vercel Inc.",
    items: "견적 문의 전체 항목, 현장 사진(접수를 처리하는 동안만 거칩니다)",
    country: "미국(서버 지역: 미국 동부 워싱턴 D.C.). 접속하신 곳에 따라 가까운 Vercel 네트워크(예: 싱가포르)를 거칠 수 있습니다.",
    when: WHEN,
    contact: { label: "Vercel 개인정보 안내", href: "https://vercel.com/legal/privacy-policy" },
    purpose: "홈페이지 운영과 접수 처리(서버)",
    retention: "따로 저장하지 않습니다. 접속 기록은 Vercel 의 보관 기간에 따릅니다.",
  },
  {
    company: "Google LLC",
    items: "견적 문의 항목(성함, 휴대폰 번호, 주소, 날짜, 평수, 고르신 항목, 요청사항, 사진 장수). 사진은 보내지 않습니다.",
    country: "미국 등 Google 이 운영하는 데이터센터",
    when: WHEN,
    contact: { label: "Google 개인정보 문의", href: "https://support.google.com/policies/contact/general_privacy_form" },
    purpose: "견적 문의 사본을 회사의 구글 시트에 저장",
    retention: "작업이 끝난 날부터 1년",
  },
  {
    company: "Resend, Inc.",
    items: "서비스, 세부 항목, 평수, 시·도와 시·군·구, 원하시는 날짜, 성함, 휴대폰 번호, 요청사항, 사진 장수. 나머지 주소와 사진은 보내지 않습니다.",
    country: "일본(도쿄, 발송 지역). 운영 회사는 미국에 있습니다.",
    when: WHEN,
    contact: { label: "Resend 개인정보 안내", href: "https://resend.com/legal/privacy-policy" },
    purpose: "새 견적 문의 알림 메일을 회사에 보냄",
    retention: "발송 기록은 Resend 의 보관 기간이 지나면 지워집니다.",
  },
];

export const OVERSEAS_REFUSAL =
  "국외 이전을 원하지 않으시면 온라인 접수 대신 전화로 상담하실 수 있습니다. 이 경우 온라인 견적 접수는 쓸 수 없습니다.";
