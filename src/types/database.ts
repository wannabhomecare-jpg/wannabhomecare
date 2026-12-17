/**
 * DB 표 타입(수기). supabase/migrations 와 맞춘다.
 */
import type { ServiceKey } from "@/lib/services";

// ============================================================
// quote_requests — 30초 무료 견적 문의
// ============================================================

export type RequestStatus = "pending" | "quote" | "active" | "done";

export const STATUS_ORDER: readonly RequestStatus[] = ["pending", "quote", "active", "done"] as const;

export const STATUS_LABEL: Record<RequestStatus, string> = {
  pending: "견적접수",
  quote: "상담진행",
  active: "작업진행",
  done: "작업완료",
};

export type QuoteRequest = {
  id: string;
  created_at: string;
  updated_at: string;
  service: string;
  clean_type: string | null;
  building_type: string | null;
  building_other: string | null;
  business_type: string | null;
  business_other: string | null;
  rooms: number | null;
  bathrooms: number | null;
  balconies: number | null;
  structure: string | null;
  extra_services: string[];
  /** Phase 4i — 에어컨청소의 종류 · 대수. 예전 견적과 다른 서비스는 null */
  aircon_units: { type: string; count: number; other?: string }[] | null;
  /** 공급 평수(손님이 적은 글자 1–30자). 에어컨청소 · 줄눈 · 탄성코트는 묻지 않아 null(Phase 4d, 2026-12-05 요청) */
  area: string | null;
  sido: string;
  sigungu: string;
  address_detail: string;
  preferred_date: string;
  customer_name: string;
  masked_name: string;
  phone: string;
  message: string | null;
  image_paths: string[];
  consent_at: string;
  status: RequestStatus;
  admin_memo: string | null;
  visible_on_board: boolean;
  /** Phase 3 — 구글 시트에 넣은 시각 */
  sheet_synced_at: string | null;
  /** Phase 3 — 알림 메일을 보낸 시각 */
  notified_at: string | null;
  /** Phase 4i — 메일을 보내는 중으로 잡은 시각(두 번 가지 않게. 오래되면 다시 잡을 수 있다) */
  mail_claimed_at: string | null;
  /** Phase 4i — 메일 연결 전에 들어와 메일을 건너뛴 시각 */
  mail_skipped_at: string | null;
  sync_attempts: number;
  /** 오류 종류만(개인정보·키 없음) */
  last_sync_error: string | null;
  /** Phase 4c — 휴대폰 알림이 기기 한 대 이상에 받아들여진 시각 */
  push_sent_at: string | null;
  /** Phase 4c — 접수 후 첫 연락 시각([전화 걸기] · [문자 보내기] 또는 상태를 견적접수 밖으로 바꿀 때, 비어 있을 때만) */
  first_contact_at: string | null;
  /** Phase 7c — 관리자의 '실제 문의 아님' 표시. 켜면 공개 숫자 · 목록 · 대시보드 숫자 · 들어온 곳 숫자에서 빠진다 */
  not_real: boolean;
  /** Phase 7c — '어디서 오셨나'(source_stats submit)에 센 날(한국 날짜 YYYY-MM-DD). 세지 않았으면 null. 들어온 곳은 두지 않는다 */
  stat_day: string | null;
};

export type QuoteRequestInsert = Omit<
  QuoteRequest,
  | "sheet_synced_at"
  | "notified_at"
  | "sync_attempts"
  | "last_sync_error"
  | "push_sent_at"
  | "first_contact_at"
  | "id"
  | "created_at"
  | "updated_at"
  | "masked_name"
  | "status"
  | "admin_memo"
  | "visible_on_board"
  | "extra_services"
  | "image_paths"
  | "aircon_units"
  | "mail_claimed_at"
  | "mail_skipped_at"
  | "not_real"
  | "stat_day"
> & {
  extra_services?: string[];
  image_paths?: string[];
  aircon_units?: QuoteRequest["aircon_units"];
  status?: RequestStatus;
  visible_on_board?: boolean;
  stat_day?: string | null;
};

/** 공개 목록 뷰(quote_request_board)의 열. 성함 전체·연락처·나머지 주소·요청 내용·사진은 없다. */
/** 실제 접수 직접 넣기(Phase 4h) — 서버 키로만 읽고 쓴다. 받은 경로(channel)는 관리자만 본다 */
export type BoardManualEntryRow = {
  id: string;
  is_test: boolean;
  service: string;
  clean_type: string | null;
  sido: string;
  sigungu: string;
  surname: string;
  received_at: string;
  status: string;
  channel: string;
  created_at: string;
  updated_at: string;
};

export type QuoteBoardItem = {
  id: string;
  masked_name: string;
  region: string;
  service_label: string;
  status: RequestStatus;
  created_at: string;
};

// ============================================================
// site_content — 메인 문구(키-값)
// ============================================================

export type SiteContent = {
  key: string;
  value: unknown;
  updated_at: string;
};

export type SiteContentInsert = {
  key: string;
  value: unknown;
};

// ============================================================
// 사이트 콘텐츠 JSON 타입
// ============================================================

export type ImageFrame = {
  /** object-position (예: "left 20%") */
  position: string;
  /** 확대 배율(1 = 칸에 꽉 채움) */
  scale: number;
  /** 확대 기준점(transform-origin). 없으면 position 과 같다 */
  origin?: string;
};

export type HeroSlideData = {
  service: string;
  /** 세부 항목 버튼 */
  chips: string[];
  title1: string;
  title2?: string;
  /** 2–6장: 제목 아래 굵은 한 줄 */
  lead?: string;
  slogan1: string;
  slogan2: string;
  hashtags: string[];
  /** 사진 없으면 '사진 준비 중' 자리표시 */
  image: string | null;
  alt: string;
  /** cover: 칸에 꽉 / right: 오른쪽 78% 영역에 채우고 왼쪽은 brand-950 */
  layout: "cover" | "right";
  mobile: ImageFrame;
  desktop: ImageFrame;
};

export type PromiseCardData = {
  key: string;
  icon: "map" | "shield" | "none";
  visualText?: string;
  body: string;
  bodyMobile?: string;
  title: string;
};

export type PromiseSectionData = {
  kicker: string;
  title: string;
  cards: PromiseCardData[];
};

/** site-media 버킷에 있는 사진 한 장 */
export type MediaFile = {
  /** 공개 주소 */
  url: string;
  /** 버킷 안 경로 */
  path: string;
  width: number;
  height: number;
};

/** 전·후 보기 방식: 겹쳐 보기(손잡이) / 나란히 보기 */
export type BeforeAfterDisplay = "slider" | "side";

/**
 * 전·후 사진 종류(2026-12-04 규칙 변경).
 * real: 전·후 모두 실제 현장 사진 / staged: 전은 실제, 후는 오염만 지운 연출 / ai: 전·후 모두 AI 연출.
 * staged · ai 는 화면에 표시와 안내 문장이 항상 붙는다(끄는 기능 없음).
 */
export type BeforeAfterKind = "real" | "staged" | "ai";

/**
 * 효과용 점·선(0~1 비율 좌표). x2·y2 가 있으면 선.
 * gain: 이 선에서 나오는 양(연무의 분출 몫에 곱한다). 0.25 – 4, 없으면 1. 관리자에서 고치지 않는다
 */
export type BeforeAfterPoint = { x: number; y: number; x2?: number; y2?: number; gain?: number };

/** 전·후 사진 한 짝(site_content 키: before_after) */
export type BeforeAfterItem = {
  id: string;
  service: ServiceKey;
  label: string;
  caption?: string;
  before: MediaFile;
  after: MediaFile;
  order: number;
  published: boolean;
  /** 없으면 slider */
  display?: BeforeAfterDisplay;
  /** 없으면 real */
  kind?: BeforeAfterKind;
  /** staged 일 때 함께 보여 줄 실제 작업 후 사진(선택) */
  proof?: MediaFile;
  /**
   * proof 와 함께 크게 볼 실제 전 사진(선택). 겹쳐 보기의 전 사진을 연출 후 사진에 맞춰 잘라 썼을 때
   * 자르지 않은 원래 것. 없으면 before 를 쓴다
   */
  proofBefore?: MediaFile;
  /** 연출 효과(관리자에서 고치지 않는다): fumes = 유해물질 연무, sparkle = 줄눈 반짝임 */
  effect?: "fumes" | "sparkle";
  points?: BeforeAfterPoint[];
};

/** 고객 후기 캡처(site_content 키: review_captures). 이름·프로필은 가린 것만 */
export type ReviewCaptureData = {
  id: string;
  image: MediaFile;
  label: string;
  services: ServiceKey[];
  order: number;
  published: boolean;
};

/** Phase 1 의 옛 모양(읽을 때 새 모양으로 바꾼다) */
export type LegacyReviewCapture = {
  id: string;
  image: string;
  service: string;
  region: string;
  month: string;
  published: boolean;
};

export type LiveBoardSettings = {
  enabled: boolean;
};

export type ServiceOverride = {
  key: string;
  name?: string;
  summary?: string;
};

/** 방문 통계 한 줄: 한국 날짜 · 경로 · 종류(view · visit · tel · kakao · quote) · 숫자 */
export type PageStat = { day: string; path: string; kind: string; count: number };

/** Phase 4c — 들어온 곳(묶음 이름)별 숫자. 서버 키로만 읽고 쓴다 */
export type SourceStat = {
  day: string;
  source: string;
  kind: string;
  count: number;
};

/** Phase 4c — 휴대폰 알림을 받는 관리자 기기(서버 키로만 읽고 쓴다. endpoint 는 화면 · 기록에 쓰지 않는다) */
export type AdminPushSubscription = {
  id: string;
  created_at: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  label: string;
  last_success_at: string | null;
  fail_count: number;
};

/** Phase 5 — 인스타그램 연결(실제 줄 하나 · 시험 줄 하나). 토큰은 암호문만. 서버 키로만 읽고 쓴다 */
export type InstagramConnectionRow = {
  is_test: boolean;
  ig_user_id: string;
  username: string;
  token_ciphertext: string;
  token_expires_at: string | null;
  connected_at: string;
  connected_via: "owner" | "seed";
  checked_at: string | null;
  synced_at: string | null;
  manual_sync_at: string | null;
  status: "connected" | "needs_reconnect";
  last_error: string | null;
  updated_at: string;
};

/** Phase 5 — 옮겨 둔 인스타그램 게시물(사진은 site-media 의 instagram/<id>.webp) */
export type InstagramPostRow = {
  id: string;
  is_test: boolean;
  permalink: string;
  media_type: "IMAGE" | "VIDEO" | "CAROUSEL_ALBUM";
  caption: string | null;
  posted_at: string;
  image_path: string;
  position: number;
  created_at: string;
};

/** Phase 5 — 한 번만 쓰는 연결 표시(15분) */
export type InstagramOAuthStateRow = {
  value: string;
  is_test: boolean;
  created_at: string;
  expires_at: string;
  used_at: string | null;
  /** Phase 4e: 연결 링크에서 시작했으면 그 링크의 해시 */
  link_hash: string | null;
};

/** Phase 4e — 인스타그램 연결 링크(값은 두지 않고 SHA-256 해시만) */
export type InstagramConnectLinkRow = {
  token_hash: string;
  is_test: boolean;
  created_at: string;
  expires_at: string;
  used_at: string | null;
};

/** Phase 4g — 인스타그램 연결 시도 기록 한 줄(값 · 주소 · 기기 정보 없음) */
export type InstagramConnectEventRow = {
  id: number;
  is_test: boolean;
  created_at: string;
  via: "admin" | "link" | null;
  stage: import("@/lib/instagram/attempts").AttemptStage;
  detail: string | null;
};

/** Phase 4c — 작업 사례 사진 한 장(site-media 의 cases/<id>/ 경로) */
export type CasePhotoKind = "before" | "after" | "process";
export type CasePhoto = {
  path: string;
  width: number;
  height: number;
  alt: string;
  kind: CasePhotoKind | null;
};

/** Phase 4c — 작업 사례. 공개 키로는 공개된 것만 읽는다. 실제 배포는 is_test=false 만 본다 */
export type CaseRow = {
  no: number;
  id: string;
  created_at: string;
  updated_at: string;
  published: boolean;
  published_at: string | null;
  service: string;
  sido: string;
  sigungu: string;
  area_label: string | null;
  building: string | null;
  work_month: string | null;
  title: string;
  body: string | null;
  photos: CasePhoto[];
  is_test: boolean;
};
export type CaseInsert = Omit<CaseRow, "no" | "id" | "created_at" | "updated_at" | "published" | "published_at" | "photos"> &
  Partial<Pick<CaseRow, "id" | "published" | "published_at" | "photos">>;

// ============================================================
// Database 제네릭 — supabase-js 클라이언트에 넣는다
// ============================================================

export type Database = {
  public: {
    Tables: {
      quote_requests: {
        Row: QuoteRequest;
        Insert: QuoteRequestInsert;
        Update: Partial<QuoteRequestInsert> &
          Partial<
            Pick<
              QuoteRequest,
              "status" | "admin_memo" | "visible_on_board" | "sheet_synced_at" | "notified_at" | "mail_claimed_at" | "mail_skipped_at" | "aircon_units" | "sync_attempts" | "last_sync_error" | "push_sent_at" | "first_contact_at" | "not_real"
            >
          >;
        Relationships: [];
      };
      site_content: {
        Row: SiteContent;
        Insert: SiteContentInsert;
        Update: Partial<SiteContentInsert>;
        Relationships: [];
      };
      /** 방문 통계(숫자만) — 서버 키로만 읽고 쓴다 */
      page_stats: {
        Row: PageStat;
        Insert: PageStat;
        Update: Partial<PageStat>;
        Relationships: [];
      };
      source_stats: {
        Row: SourceStat;
        Insert: SourceStat;
        Update: Partial<SourceStat>;
        Relationships: [];
      };
      /** 작업 사례 — 공개 키는 공개된 것만 읽기, 쓰기는 서버 키만 */
      cases: {
        Row: CaseRow;
        Insert: CaseInsert;
        Update: Partial<Omit<CaseRow, "no" | "id" | "created_at" | "updated_at" | "is_test">>;
        Relationships: [];
      };
      /** 인스타그램 — 세 표 모두 서버 키로만 읽고 쓴다 */
      instagram_connection: {
        Row: InstagramConnectionRow;
        Insert: Pick<InstagramConnectionRow, "is_test" | "ig_user_id" | "username" | "token_ciphertext" | "connected_via"> &
          Partial<Omit<InstagramConnectionRow, "is_test" | "ig_user_id" | "username" | "token_ciphertext" | "connected_via">>;
        Update: Partial<Omit<InstagramConnectionRow, "is_test">>;
        Relationships: [];
      };
      instagram_posts: {
        Row: InstagramPostRow;
        Insert: Omit<InstagramPostRow, "created_at"> & Partial<Pick<InstagramPostRow, "created_at">>;
        Update: Partial<Omit<InstagramPostRow, "id" | "is_test">>;
        Relationships: [];
      };
      instagram_oauth_states: {
        Row: InstagramOAuthStateRow;
        Insert: Pick<InstagramOAuthStateRow, "value" | "is_test" | "expires_at"> & Partial<Pick<InstagramOAuthStateRow, "created_at" | "used_at" | "link_hash">>;
        Update: Partial<Pick<InstagramOAuthStateRow, "used_at">>;
        Relationships: [];
      };
      instagram_connect_links: {
        Row: InstagramConnectLinkRow;
        Insert: Pick<InstagramConnectLinkRow, "token_hash" | "is_test" | "expires_at"> & Partial<Pick<InstagramConnectLinkRow, "created_at" | "used_at">>;
        Update: Partial<Pick<InstagramConnectLinkRow, "expires_at" | "used_at">>;
        Relationships: [];
      };
      instagram_connect_events: {
        Row: InstagramConnectEventRow;
        Insert: Pick<InstagramConnectEventRow, "is_test" | "stage"> & Partial<Pick<InstagramConnectEventRow, "via" | "detail" | "created_at">>;
        Update: never;
        Relationships: [];
      };
      /** 실제 접수 직접 넣기(Phase 4h) — 서버 키로만 읽고 쓴다 */
      board_manual_entries: {
        Row: BoardManualEntryRow;
        Insert: Omit<BoardManualEntryRow, "id" | "created_at" | "updated_at" | "is_test"> & Partial<Pick<BoardManualEntryRow, "id" | "created_at" | "updated_at" | "is_test">>;
        Update: Partial<Omit<BoardManualEntryRow, "id" | "is_test" | "created_at">>;
        Relationships: [];
      };
      /** 휴대폰 알림 기기 — 서버 키로만 읽고 쓴다 */
      admin_push_subscriptions: {
        Row: AdminPushSubscription;
        Insert: Pick<AdminPushSubscription, "endpoint" | "p256dh" | "auth" | "label"> &
          Partial<Pick<AdminPushSubscription, "id" | "created_at" | "last_success_at" | "fail_count">>;
        Update: Partial<Pick<AdminPushSubscription, "p256dh" | "auth" | "label" | "last_success_at" | "fail_count">>;
        Relationships: [];
      };
    };
    Views: {
      quote_request_board: { Row: QuoteBoardItem; Relationships: [] };
      /** 직접 넣은 실제 문의의 줄(Phase 4h) — Phase 7c 부터 공개 키로 읽을 수 없다(공개 화면에 보이지 않는다) */
      board_manual_board: { Row: QuoteBoardItem; Relationships: [] };
      /** 홈페이지 견적 수(Phase 7c) — 줄 하나 · 열 하나. 시험 번호 2개 · 실제 문의 아님은 빼고 센다 */
      quote_request_count: { Row: { total: number }; Relationships: [] };
    };
    Functions: {
      bump_page_stat: { Args: { day: string; path: string; kind: string }; Returns: undefined };
      bump_source_stat: { Args: { day: string; source: string; kind: string }; Returns: undefined };
    };
  };
};
