-- Phase 4g · 인스타그램 연결 시도 기록
-- 연결을 시도할 때마다 시각 · 멈춘 단계 · 오류 종류만 남긴다. 관리자 › 사이트 설정 › 인스타그램에 쉬운 말로 보인다.
-- 토큰 · 코드 · state · 링크 값 · 링크 해시 · 주소 · IP · 기기 정보는 두지 않는다(어느 브라우저였는지만 '카카오톡' · '브라우저' · '미리보기' 묶음으로).
-- 서버 키로만 읽고 쓴다(RLS 켬 · 공개 정책 없음 · anon/authenticated 권한 없음). 90일 지난 줄은 넣을 때 함께 지운다.
-- 실제 배포는 is_test = false 만, 격리된 로컬 e2e 서버는 is_test = true 만 쓴다.

create table if not exists public.instagram_connect_events (
  id bigint generated always as identity primary key,
  is_test boolean not null default false,
  created_at timestamptz not null default now(),
  -- 어디서 시작했나: admin(관리자 단추) · link(연결 링크)
  via text check (via is null or via in ('admin', 'link')),
  stage text not null check (stage in (
    'link_open',      -- 연결 링크 화면을 열었다(detail: kakao · browser · preview)
    'link_closed',    -- 끝난 링크 · 쓴 링크를 열었다(detail: expired · used)
    'start',          -- 메타 로그인 화면으로 보냈다
    'cancelled',      -- 메타 화면에서 허용하지 않고 돌아왔다
    'bad_state',      -- 돌아온 연결 확인 값이 맞지 않거나 15분이 지났다
    'unconfigured',   -- 메타 앱 값이 없다
    'exchange_failed',-- 코드를 토큰으로 바꾸지 못했다(detail: 오류 종류)
    'account_failed', -- 계정을 확인하지 못했다(detail: 오류 종류)
    'no_account',     -- 메타 계정 목록에 인스타그램 계정이 없다
    'other_account',  -- 메타 계정 목록에 wannab.homecare 가 없다(다른 계정만)
    'connected'       -- 연결됐다
  )),
  -- 오류 종류 같은 짧은 글자만(예: token:190, network). 값 · 주소는 넣지 않는다
  detail text check (detail is null or detail ~ '^[a-z_]{1,20}(:[0-9]{1,6}(/[0-9]{1,8})?)?$')
);

create index if not exists instagram_connect_events_recent_idx on public.instagram_connect_events (is_test, created_at desc);

alter table public.instagram_connect_events enable row level security;
revoke all on table public.instagram_connect_events from anon, authenticated;
