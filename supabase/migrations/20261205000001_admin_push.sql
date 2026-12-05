-- Phase 4c: 새 견적 휴대폰 알림(Web Push)
-- 관리자 기기의 구독 정보만 둔다. 공개 키(anon · authenticated)로는 읽기 · 쓰기 모두 안 된다.
-- 기기 주소(endpoint)는 화면 · 기록 · 리포트에 쓰지 않는다.
create table if not exists public.admin_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  endpoint text not null unique check (char_length(endpoint) between 1 and 1000 and endpoint like 'https://%'),
  p256dh text not null check (char_length(p256dh) between 40 and 200),
  auth text not null check (char_length(auth) between 8 and 100),
  label text not null default 'PC' check (char_length(label) between 1 and 40),
  last_success_at timestamptz,
  fail_count integer not null default 0 check (fail_count >= 0)
);

comment on table public.admin_push_subscriptions is '관리자 휴대폰 알림을 받는 기기(최대 10대). 서버가 service_role 로만 읽고 쓴다';

alter table public.admin_push_subscriptions enable row level security;
revoke all on table public.admin_push_subscriptions from anon, authenticated;

-- 기기는 10대까지. 이미 있는 기기를 다시 등록(같은 endpoint)하는 것은 막지 않는다.
create or replace function public.admin_push_subscriptions_limit()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if (select count(*) from public.admin_push_subscriptions) >= 10
     and not exists (select 1 from public.admin_push_subscriptions s where s.endpoint = new.endpoint) then
    raise exception 'admin_push_subscriptions: 기기는 10대까지입니다' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function public.admin_push_subscriptions_limit() from public, anon, authenticated;

drop trigger if exists admin_push_subscriptions_limit on public.admin_push_subscriptions;
create trigger admin_push_subscriptions_limit
  before insert on public.admin_push_subscriptions
  for each row execute function public.admin_push_subscriptions_limit();

-- 견적마다: 알림이 기기 한 대 이상에 받아들여진 시각
alter table public.quote_requests
  add column if not exists push_sent_at timestamptz;
