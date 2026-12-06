-- Phase 5 · 인스타그램 최신 게시물 9칸
-- @wannab.homecare 의 최신 게시물 9개를 하루 한 번 가져와 사진을 우리 저장소(site-media 버킷 instagram/)에 옮겨 둔다.
-- 세 표 모두 서버 키로만 읽고 쓴다(RLS 켬 · 공개 정책 없음 · anon/authenticated 권한 없음).
-- 실제 배포는 is_test = false 만, 격리된 로컬 e2e 서버는 is_test = true 만 쓴다.

-- 연결: 실제 줄 하나와 시험 줄 하나(is_test 가 열쇠). 토큰은 암호문만 둔다
create table if not exists public.instagram_connection (
  is_test boolean primary key,
  ig_user_id text not null check (char_length(ig_user_id) between 1 and 64),
  username text not null check (char_length(username) between 1 and 64),
  -- 접근 토큰은 AES-256-GCM 으로 암호화한 글자만 둔다(열쇠는 서버 환경변수 INSTAGRAM_TOKEN_KEY)
  token_ciphertext text not null check (token_ciphertext like 'v1.%'),
  token_expires_at timestamptz,
  connected_at timestamptz not null default now(),
  -- owner: 대표님이 관리자에서 직접 연결, seed: 팀장이 넣은 토큰을 옮김
  connected_via text not null check (connected_via in ('owner', 'seed')),
  checked_at timestamptz,
  synced_at timestamptz,
  -- 관리자 [지금 새로 가져오기]를 누른 때(1분에 한 번까지)
  manual_sync_at timestamptz,
  status text not null default 'connected' check (status in ('connected', 'needs_reconnect')),
  -- 오류 종류 이름과 메타 오류 코드만(예: 'token:190/463'). 토큰 · 주소 · 문장은 넣지 않는다
  last_error text check (last_error is null or char_length(last_error) <= 60),
  updated_at timestamptz not null default now()
);

create trigger instagram_connection_updated_at
  before update on public.instagram_connection
  for each row execute function public.set_updated_at();

-- 옮겨 둔 게시물(최신 9개까지)
create table if not exists public.instagram_posts (
  id text not null check (char_length(id) between 1 and 64),
  is_test boolean not null default false,
  permalink text not null check (permalink ~ '^https://(www\.)?instagram\.com/'),
  media_type text not null check (media_type in ('IMAGE', 'VIDEO', 'CAROUSEL_ALBUM')),
  caption text check (caption is null or char_length(caption) <= 200),
  posted_at timestamptz not null,
  image_path text not null check (char_length(image_path) between 1 and 200),
  position smallint not null check (position between 0 and 8),
  created_at timestamptz not null default now(),
  primary key (is_test, id)
);

create index if not exists instagram_posts_order_idx on public.instagram_posts (is_test, position);

-- 한 번만 쓰는 연결 표시(15분)
create table if not exists public.instagram_oauth_states (
  value text primary key check (char_length(value) between 16 and 64),
  is_test boolean not null default false,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);

create index if not exists instagram_oauth_states_expires_idx on public.instagram_oauth_states (expires_at);

alter table public.instagram_connection enable row level security;
alter table public.instagram_posts enable row level security;
alter table public.instagram_oauth_states enable row level security;
revoke all on table public.instagram_connection from anon, authenticated;
revoke all on table public.instagram_posts from anon, authenticated;
revoke all on table public.instagram_oauth_states from anon, authenticated;
