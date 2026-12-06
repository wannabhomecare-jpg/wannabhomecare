/**
 * 개인정보처리방침의 문장 — 방침 화면(/privacy)과 견적 폼의 동의 안내가 같은 문장을 쓴다.
 * - 국외 이전 절(Phase 3, 2026-11-30). draft 가 true 인 동안은 사람 확인 전 초안이다.
 *   미리보기에서만 '초안' 표시가 보이고, check:launch 가 실패로 센다. 2026-12-04 확인됨 → false.
 * - 메타 픽셀 절(Phase 4e, 2026-12-06): 제3자(Meta)가 자동 수집 장치로 행태정보를 수집하도록 허용하는 경우의 안내
 *   (개인정보 처리방침 작성지침 2026.4 의 14 · 15 항목). 보유 기간은 지어내지 않고 Meta 의 방침을 가리킨다.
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
  /** 이 회사만의 거부 방법(없으면 아래 공통 문장) */
  refusal?: string;
};

const WHEN = "견적을 접수할 때 네트워크로 보냅니다.";

/** 메타 픽셀이 수집해 가는 항목(방침의 8절과 국외 이전 표가 같은 문장을 쓴다) */
export const META_PIXEL_ITEMS =
  "방문한 화면의 주소와 들어오기 전 화면의 주소, 방문 시각, 브라우저와 기기 정보(브라우저 종류, 화면 크기 등), IP 주소, 쿠키 식별값, 견적 접수 완료 여부와 고르신 서비스 이름";

/** 8. 자동 수집 장치와 행태정보(메타 픽셀) */
export const META_PIXEL_SECTION = {
  title: "8. 자동 수집 장치와 행태정보",
  intro: [
    "회사는 광고 성과를 재려고 홈페이지에 Meta 의 '메타 픽셀'을 둡니다.",
    "메타 픽셀은 홈페이지에서 Meta 가 행태정보를 직접 수집해 가도록 하는 자동 수집 장치입니다.",
    "쿠키는 홈페이지가 브라우저에 남기는 작은 기록입니다. 같은 브라우저인지 알아보는 데 쓰입니다.",
  ],
  rows: [
    { label: "장치 이름", value: "메타 픽셀(Meta Pixel)" },
    { label: "장치 종류", value: "자바스크립트(웹페이지)와 쿠키(_fbp 등)" },
    { label: "수집해 가는 회사", value: "Meta Platforms, Inc." },
    { label: "수집해 가는 정보", value: META_PIXEL_ITEMS },
    { label: "수집해 가는 때", value: "홈페이지 화면을 열 때, 견적 접수가 끝났을 때" },
    { label: "수집해 가는 목적", value: "메타(페이스북 · 인스타그램) 광고의 성과 측정과 광고 대상 설정(맞춤형 광고)" },
    { label: "보관 기간", value: "Meta 의 개인정보처리방침에서 정한 기간에 따릅니다." },
  ],
  notSent: "성함, 휴대폰 번호, 주소, 평수, 요청사항, 현장 사진은 메타 픽셀로 보내지 않습니다.",
  notWhere: "관리자 화면에서는 메타 픽셀을 불러오지 않습니다.",
  refusalIntro: "아래 방법으로 수집을 막거나 맞춤형 광고를 줄일 수 있습니다. 막아도 홈페이지와 견적 접수는 그대로 쓰실 수 있습니다.",
  refusal: [
    {
      head: "웹 브라우저(PC)",
      items: [
        "크롬: 오른쪽 위 ⋮ → 설정 → 개인정보 보호 및 보안 → 서드 파티 쿠키 → 서드 파티 쿠키 차단. 쿠키를 아예 남기지 않으려면 ⋮ → 새 시크릿 창.",
        "엣지: 오른쪽 위 ··· → 설정 → 개인 정보, 검색 및 서비스 → 추적 방지(균형 또는 엄격). 쿠키를 아예 남기지 않으려면 ··· → 새 InPrivate 창.",
      ],
    },
    {
      head: "휴대폰 브라우저",
      items: [
        "크롬: 오른쪽 위 ⋮ → 새 시크릿 탭",
        "사파리: 휴대폰 설정 → 앱 → Safari → 고급 → 모든 쿠키 차단",
        "삼성 인터넷: 아래쪽 탭 아이콘 → 비밀 모드 켜기",
      ],
    },
    {
      head: "휴대폰 광고 추적 제한",
      items: [
        "안드로이드: 설정 → 보안 및 개인정보 보호 → 개인정보 보호 → 기타 개인정보 설정 → 광고 → 광고 ID 재설정 또는 삭제",
        "아이폰: 설정 → 개인정보 보호 및 보안 → 추적 → 앱이 추적을 요청하도록 허용 끄기",
      ],
    },
  ],
  refusalNote: "휴대폰 운영체제 버전에 따라 메뉴 이름과 순서가 조금 다를 수 있습니다.",
  metaAds: { label: "Meta 광고 기본 설정", href: "https://www.facebook.com/adpreferences/" },
  metaAdsText: "페이스북 · 인스타그램에서 보는 광고는 Meta 의 광고 기본 설정에서 바꾸실 수 있습니다.",
  metaPolicy: { label: "Meta 개인정보처리방침", href: "https://www.facebook.com/privacy/policy/" },
} as const;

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
  {
    company: "Meta Platforms, Inc.",
    items: META_PIXEL_ITEMS,
    country: "미국 등 Meta 가 운영하는 데이터센터",
    when: "홈페이지 화면을 열 때와 견적 접수가 끝났을 때, 메타 픽셀이 브라우저에서 네트워크로 보냅니다.",
    contact: { label: "Meta 개인정보처리방침", href: "https://www.facebook.com/privacy/policy/" },
    purpose: "메타(페이스북 · 인스타그램) 광고의 성과 측정과 광고 대상 설정",
    retention: "Meta 의 개인정보처리방침에서 정한 기간에 따릅니다.",
    refusal: "아래 '8. 자동 수집 장치와 행태정보'의 거부 방법으로 막을 수 있습니다. 막아도 홈페이지와 견적 접수는 그대로 쓰실 수 있습니다.",
  },
];

export const OVERSEAS_REFUSAL =
  "국외 이전을 원하지 않으시면 온라인 접수 대신 전화로 상담하실 수 있습니다. 이 경우 온라인 견적 접수는 쓸 수 없습니다.";
