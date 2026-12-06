-- Phase 4e · 인스타그램 연결 링크(관리자 로그인 없이 대표님이 연결을 시작하는 링크)
-- 팀장님이 관리자에서 만들고 카카오톡으로 보낸다. 48시간 동안만 쓸 수 있고, 연결에 한 번 쓰면 끝난다.
-- 새로 만들면 전 링크는 끝난다(끝 시각을 지금으로). 링크 값은 두지 않고 SHA-256 해시만 둔다.
-- 서버 키로만 읽고 쓴다(RLS 켬 · 공개 정책 없음 · anon/authenticated 권한 없음).
-- 실제 배포는 is_test = false 만, 격리된 로컬 e2e 서버는 is_test = true 만 쓴다.

create table if not exists public.instagram_connect_links (
  -- 링크 값의 SHA-256(16진수 64자)
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  is_test boolean not null default false,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);

create index if not exists instagram_connect_links_open_idx on public.instagram_connect_links (is_test, expires_at) where used_at is null;

alter table public.instagram_connect_links enable row level security;
revoke all on table public.instagram_connect_links from anon, authenticated;

-- 일회용 연결 표시(15분)에 어느 링크에서 시작했는지(링크 해시). 관리자 단추로 시작하면 비어 있다
alter table public.instagram_oauth_states
  add column if not exists link_hash text check (link_hash is null or link_hash ~ '^[0-9a-f]{64}$');
